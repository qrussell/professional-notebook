/**
 * Template gallery and "save as template" sheet, used for note templates
 * (new note) and page templates (a note's page menu).
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';
import { getBlockType, cloneBlock } from '../blocks';
import { BLOCK_LISTS } from '../blocks/lists';

const tabsOf = (content) => {
    if (!content) return [];
    if (Array.isArray(content)) return [{ id: 't', title: '', blocks: content }];
    return Array.isArray(content.tabs) ? content.tabs : [];
};

/** "Checklist · 6 items" style summary of one block. */
const blockSummary = (block) => {
    const def = getBlockType(block.type);
    const label = def ? def.label : block.type;
    const list = BLOCK_LISTS[block.type];
    const count = list && Array.isArray(block[list]) ? block[list].length : 0;
    const name = block.title ? `${label}: ${block.title}` : label;
    return { icon: def ? def.icon : '▫️', text: count ? `${name} · ${sprintf(_n('%d item', '%d items', count, 'professional-notebook'), count)}` : name };
};

/** Short line under a card: "3 pages · Links, Contacts". */
export const templateMeta = (tpl) => {
    const tabs = tabsOf(tpl.content);
    const labels = [...new Set(tabs.flatMap(t => (t.blocks || []).map(b => { const d = getBlockType(b.type); return d ? d.label : b.type; })))];
    const pages = tpl.kind === 'page' ? '' : sprintf(_n('%d page', '%d pages', tabs.length, 'professional-notebook'), tabs.length);
    return [pages, labels.slice(0, 3).join(', ')].filter(Boolean).join(' · ');
};

/** A page from a page template, with fresh ids so it can be added to any note. */
export const pageFromTemplate = (tpl) => {
    const tab = tabsOf(tpl.content)[0] || { title: tpl.title, blocks: [] };
    return {
        id: `tab_${Date.now()}`,
        title: tab.title || tpl.title,
        blocks: (tab.blocks || []).map(b => cloneBlock(b)),
    };
};

/**
 * Pick a template. kind: note or page. onPick(template) receives the chosen
 * template, or null for "Blank note" when allowBlank is set.
 */
export const TemplateGallery = ({ workspaceId, kind = 'note', canEdit = false, allowBlank = false, onPick, onClose }) => {
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [preview, setPreview] = useState(null);

    const load = () => apiFetch({ path: `/professional-notebook/v1/templates?workspace_id=${workspaceId}&kind=${kind}` })
        .then(setList)
        .catch(err => { setList([]); setError((err && err.message) || __('Could not load templates.', 'professional-notebook')); });
    useEffect(() => { load(); }, [workspaceId, kind]);

    const remove = (tpl) => {
        if (!window.confirm(sprintf(__('Delete the template "%s"?', 'professional-notebook'), tpl.title))) return;
        apiFetch({ path: `/professional-notebook/v1/templates/${tpl.id}`, method: 'DELETE' })
            .then(() => { setPreview(null); load(); })
            .catch(err => window.alert((err && err.message) || __('Could not delete the template.', 'professional-notebook')));
    };

    const all = list || [];
    const packs = [...new Set(all.filter(t => t.builtin).map(t => t.category).filter(Boolean))];
    const own = all.filter(t => !t.builtin);
    const q = query.trim().toLowerCase();
    const shown = all.filter(t => {
        if (filter === 'saved' && t.builtin) return false;
        if (filter !== 'all' && filter !== 'saved' && !(t.builtin && t.category === filter)) return false;
        if (!q) return true;
        return [t.title, t.description, t.category].some(s => (s || '').toLowerCase().includes(q));
    });
    const sections = filter === 'all' && !q
        ? [{ id: 'saved', label: __('Saved in this workspace', 'professional-notebook'), items: shown.filter(t => !t.builtin) },
           ...packs.map(p => ({ id: p, label: p, items: shown.filter(t => t.builtin && t.category === p) }))]
        : [{ id: 'results', label: '', items: shown }];

    const title = kind === 'page' ? __('Add a page from a template', 'professional-notebook') : __('Choose a template', 'professional-notebook');
    const defaultIcon = kind === 'page' ? '📄' : '📝';

    const card = (tpl) => (
        <li key={tpl.id}>
            <button type="button" className="pn-tpl-card" onClick={() => setPreview(tpl)}>
                <span className="pn-tpl-icon" aria-hidden="true">{tpl.icon || defaultIcon}</span>
                <span className="pn-tpl-title">{tpl.title}</span>
                {tpl.description && <span className="pn-tpl-desc">{tpl.description}</span>}
                <span className="pn-tpl-meta">{[!tpl.builtin && tpl.category, templateMeta(tpl)].filter(Boolean).join(' · ')}</span>
            </button>
        </li>
    );

    if (preview) {
        const tabs = tabsOf(preview.content);
        return (
            <Sheet title={title} onClose={onClose} wide>
                <div className="pn-tpl-preview">
                    <button type="button" className="pn-btn pn-tpl-back" onClick={() => setPreview(null)}>← {__('All templates', 'professional-notebook')}</button>
                    <div className="pn-tpl-preview-head">
                        <span className="pn-tpl-icon" aria-hidden="true">{preview.icon || defaultIcon}</span>
                        <div>
                            <h4>{preview.title}</h4>
                            <p className="pn-tpl-desc">{preview.description || (preview.builtin ? '' : __('Saved in this workspace.', 'professional-notebook'))}</p>
                            <p className="pn-tpl-meta">{preview.builtin ? sprintf(__('Built-in · %s', 'professional-notebook'), preview.category) : (preview.category || __('Saved template', 'professional-notebook'))}</p>
                        </div>
                    </div>
                    <ol className="pn-tpl-pages">
                        {tabs.map((tab, i) => (
                            <li key={tab.id || i}>
                                <strong>{tab.title || sprintf(__('Page %d', 'professional-notebook'), i + 1)}</strong>
                                <ul>
                                    {(tab.blocks || []).length === 0 && <li className="pn-tpl-meta">{__('Empty page', 'professional-notebook')}</li>}
                                    {(tab.blocks || []).map((b, j) => { const s = blockSummary(b); return <li key={b.id || j}><span aria-hidden="true">{s.icon}</span> {s.text}</li>; })}
                                </ul>
                            </li>
                        ))}
                    </ol>
                    <p className="pn-tpl-note">{__('Using a template makes a copy. Changing it later never changes the template.', 'professional-notebook')}</p>
                    <div className="pn-form-actions">
                        {!preview.builtin && canEdit && <button type="button" className="pn-btn pn-btn-danger" onClick={() => remove(preview)}>🗑️ {__('Delete Template', 'professional-notebook')}</button>}
                        <button type="button" className="pn-btn pn-btn-primary" onClick={() => onPick(preview)}>{__('Use This Template', 'professional-notebook')}</button>
                    </div>
                </div>
            </Sheet>
        );
    }

    return (
        <Sheet title={title} onClose={onClose} wide>
            <div className="pn-tpl-gallery">
                <input type="search" className="pn-input" placeholder={__('Search templates', 'professional-notebook')} aria-label={__('Search templates', 'professional-notebook')} value={query} onChange={(e) => setQuery(e.target.value)} />
                <div className="pn-tpl-filters" role="tablist" aria-label={__('Template categories', 'professional-notebook')}>
                    {[{ id: 'all', label: __('All', 'professional-notebook') }, ...(own.length ? [{ id: 'saved', label: __('Saved', 'professional-notebook') }] : []), ...packs.map(p => ({ id: p, label: p }))].map(f => (
                        <button type="button" key={f.id} role="tab" aria-selected={filter === f.id} className={`pn-chip-btn ${filter === f.id ? 'is-on' : ''}`} onClick={() => setFilter(f.id)}>{f.label}</button>
                    ))}
                </div>
                {list === null && <p className="pn-tpl-note">{__('Loading...', 'professional-notebook')}</p>}
                {error && <p className="pn-tpl-error" role="alert">{error}</p>}
                {allowBlank && filter === 'all' && !q && (
                    <ul className="pn-tpl-grid">
                        <li>
                            <button type="button" className="pn-tpl-card is-blank" onClick={() => onPick(null)}>
                                <span className="pn-tpl-icon" aria-hidden="true">＋</span>
                                <span className="pn-tpl-title">{__('Blank Note', 'professional-notebook')}</span>
                                <span className="pn-tpl-desc">{__('Start with an empty page.', 'professional-notebook')}</span>
                            </button>
                        </li>
                    </ul>
                )}
                {sections.filter(s => s.items.length > 0).map(s => (
                    <div key={s.id} className="pn-tpl-section">
                        {s.label && <h4 className="pn-tpl-head">{s.label}</h4>}
                        <ul className="pn-tpl-grid">{s.items.map(card)}</ul>
                    </div>
                ))}
                {list !== null && shown.length === 0 && <p className="pn-tpl-note">{__('No templates match.', 'professional-notebook')}</p>}
            </div>
        </Sheet>
    );
};

const ICONS = ['📝', '📋', '✅', '🏠', '🎒', '🩺', '✈️', '🍳', '🛒', '🎉', '📅', '💡', '🔗', '📇', '⭐', '🐶'];

/**
 * Save a note or one page as a template, with a name, description, category and icon.
 * content: { tabs: [...] }. onSaved(template) gets the server's answer.
 */
export const SaveTemplateSheet = ({ workspaceId, kind = 'note', defaultTitle = '', content, onSaved, onClose }) => {
    const [name, setName] = useState(defaultTitle);
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('');
    const [icon, setIcon] = useState(kind === 'page' ? '📄' : '📝');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const save = (e) => {
        e.preventDefault();
        if (!name.trim()) { setError(__('Give the template a name.', 'professional-notebook')); return; }
        setBusy(true);
        apiFetch({ path: '/professional-notebook/v1/templates', method: 'POST', data: { title: name.trim(), kind, workspace_id: workspaceId, description: description.trim(), category: category.trim(), icon, content } })
            .then((saved) => { if (onSaved) onSaved(saved); onClose(); })
            .catch((err) => { setError((err && err.message) || __('Could not save the template.', 'professional-notebook')); setBusy(false); });
    };

    return (
        <Sheet title={kind === 'page' ? __('Save Page as Template', 'professional-notebook') : __('Save Note as Template', 'professional-notebook')} onClose={onClose}>
            <form className="pn-form" onSubmit={save}>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-tpl-name">{__('Name', 'professional-notebook')}</label>
                    <input id="pn-tpl-name" className="pn-input" type="text" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} autoFocus />
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-tpl-desc">{__('Description (optional)', 'professional-notebook')}</label>
                    <input id="pn-tpl-desc" className="pn-input" type="text" maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={__('What is it for?', 'professional-notebook')} />
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-tpl-cat">{__('Category (optional)', 'professional-notebook')}</label>
                    <input id="pn-tpl-cat" className="pn-input" type="text" maxLength={40} value={category} onChange={(e) => setCategory(e.target.value)} placeholder={__('e.g. School', 'professional-notebook')} />
                </div>
                <div className="pn-field">
                    <span className="pn-label" id="pn-tpl-icon-label">{__('Icon', 'professional-notebook')}</span>
                    <div className="pn-tpl-icons" role="radiogroup" aria-labelledby="pn-tpl-icon-label">
                        {ICONS.map(i => (
                            <button type="button" key={i} role="radio" aria-checked={icon === i} aria-label={i} className={icon === i ? 'is-on' : ''} onClick={() => setIcon(i)}>{i}</button>
                        ))}
                    </div>
                </div>
                <p className="pn-tpl-note">{kind === 'page'
                    ? __('Everyone who can edit this workspace can add this page to their notes. Ticked items are saved unticked.', 'professional-notebook')
                    : __('Everyone who can edit this workspace can start a note from it. Ticked items are saved unticked.', 'professional-notebook')}</p>
                {error && <p className="pn-tpl-error" role="alert">{error}</p>}
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button type="submit" className="pn-btn pn-btn-primary" disabled={busy}>{busy ? __('Saving...', 'professional-notebook') : __('Save Template', 'professional-notebook')}</button>
                </div>
            </form>
        </Sheet>
    );
};

/** Form field for a new note: shows the chosen template and opens the gallery. */
export const TemplateField = ({ id, value, onOpen, onClear }) => (
    <div className="pn-tpl-field">
        <button type="button" id={id} className="pn-input pn-tpl-field-btn" onClick={onOpen} aria-haspopup="dialog">
            <span aria-hidden="true">{value ? (value.icon || '📝') : '＋'}</span>
            <span className="pn-tpl-field-text">{value ? value.title : __('Blank Note', 'professional-notebook')}</span>
            <span className="pn-tpl-field-more">{__('Browse templates', 'professional-notebook')}</span>
        </button>
        {value && <button type="button" className="pn-icon-btn" onClick={onClear} aria-label={__('Use a blank note instead', 'professional-notebook')}>✕</button>}
    </div>
);
