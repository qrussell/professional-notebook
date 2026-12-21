/**
 * Links block: bookmarks grouped by category. Each link shows a letter tile, its
 * title, its site and an optional note; pinned links come first. People who can
 * edit the note can add, edit, pin and delete links while viewing it, the same way
 * Checklist items are ticked.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, ActionMenu, useIsMobile } from '../components/ui';
import { newId } from './lists';
import { normalizeUrl, domainOf } from './urls';
import { lazyComponent } from '../lazy';

export { normalizeUrl, domainOf };

// Bookmark import (file reading and parsing) loads only when someone opens it.
const ImportForm = lazyComponent(() => import(/* webpackChunkName: "bookmark-import" */ './BookmarkImportForm'));

// A stable colour per site, so the same site always gets the same tile.
const TILE_COLORS = ['#0284c7', '#7c3aed', '#db2777', '#ea580c', '#16a34a', '#0d9488', '#4f46e5', '#b45309', '#dc2626', '#475569'];
export const tileColor = (text) => {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return TILE_COLORS[h % TILE_COLORS.length];
};

const config = () => window.pronbAppConfig || {};

const LinkForm = ({ link, categories, onSave, onCancel, onDelete }) => {
    const [url, setUrl] = useState(link ? link.url : '');
    const [title, setTitle] = useState(link ? link.title : '');
    const [note, setNote] = useState(link ? link.note || '' : '');
    const [category, setCategory] = useState(link ? link.category || '' : '');
    const [error, setError] = useState('');

    const submit = (e) => {
        e.preventDefault();
        const clean = normalizeUrl(url);
        if (!clean) { setError(__('Enter a web address that starts with http:// or https://, like example.com.', 'professional-notebook')); return; }
        onSave({ url: clean, title: title.trim() || domainOf(clean), note: note.trim(), category: category.trim() });
    };

    return (
        <form className="pn-form" onSubmit={submit}>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-link-url">{__('Web address', 'professional-notebook')}</label>
                <input id="pn-link-url" className="pn-input" type="text" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck="false"
                    value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder="https://" autoFocus={!link} />
                {error && <span className="pn-field-error" role="alert">{error}</span>}
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-link-title">{__('Title', 'professional-notebook')}</label>
                <input id="pn-link-title" className="pn-input" type="text" value={title} onChange={(e) => setTitle(e.target.value)}
                    placeholder={domainOf(normalizeUrl(url)) || __('Defaults to the site name', 'professional-notebook')} />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-link-note">{__('Note (optional)', 'professional-notebook')}</label>
                <input id="pn-link-note" className="pn-input" type="text" value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder={__('e.g. Login is on the fridge list', 'professional-notebook')} />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-link-cat">{__('Category (optional)', 'professional-notebook')}</label>
                <input id="pn-link-cat" className="pn-input" type="text" list="pn-link-cats" value={category} onChange={(e) => setCategory(e.target.value)} />
                <datalist id="pn-link-cats">{categories.map(c => <option key={c} value={c} />)}</datalist>
            </div>
            <div className="pn-form-actions">
                {onDelete && <button type="button" className="pn-btn pn-btn-danger" onClick={onDelete}>{__('Delete', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{link ? __('Save', 'professional-notebook') : __('Add Link', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const copyText = (text) => {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } finally { document.body.removeChild(ta); }
    return Promise.resolve();
};

const LinksBlock = ({ block, updateBlock, isEditMode, canEdit = true }) => {
    const isMobile = useIsMobile();
    const items = Array.isArray(block.items) ? block.items : [];
    const [editing, setEditing] = useState(null); // null | 'new' | 'import' | link id
    const [imported, setImported] = useState('');
    const [copied, setCopied] = useState(null);

    const categories = [...new Set([
        ...items.map(i => (i.category || '').trim()),
        ...(Array.isArray(block.categoryHints) ? block.categoryHints : []),
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b));

    const save = (newItems) => updateBlock(block.id, { items: newItems });

    const handleSave = (data) => {
        if (editing === 'new') {
            const me = config().currentUser || {};
            save([...items, { id: newId('link'), ...data, pinned: false, addedBy: me.id || 0, addedAt: new Date().toISOString().slice(0, 10) }]);
        } else {
            save(items.map(i => i.id === editing ? { ...i, ...data } : i));
        }
        setEditing(null);
    };

    const handleDelete = (id) => {
        const link = items.find(i => i.id === id);
        if (!window.confirm(sprintf(__('Delete the link "%s"?', 'professional-notebook'), link ? link.title || link.url : ''))) return;
        save(items.filter(i => i.id !== id));
        setEditing(null);
    };

    const handleImport = (links) => {
        const me = config().currentUser || {};
        const today = new Date().toISOString().slice(0, 10);
        save([...items, ...links.map(l => ({
            id: newId('link'), url: l.url, title: l.title, note: '', category: l.category || '',
            pinned: false, addedBy: me.id || 0, addedAt: l.addedAt || today,
        }))]);
        setEditing(null);
        setImported(sprintf(_n('Imported %d link.', 'Imported %d links.', links.length, 'professional-notebook'), links.length));
        setTimeout(() => setImported(''), 4000);
    };

    const togglePin = (id) => save(items.map(i => i.id === id ? { ...i, pinned: !i.pinned } : i));

    const handleCopy = (link) => copyText(link.url).then(() => {
        setCopied(link.id);
        setTimeout(() => setCopied(c => (c === link.id ? null : c)), 1500);
    }).catch(() => window.prompt(__('Copy this link:', 'professional-notebook'), link.url));

    // Group by category; pinned links first within each group, then by title.
    const groups = {};
    items.forEach(i => {
        const cat = (i.category || '').trim();
        (groups[cat] = groups[cat] || []).push(i);
    });
    const groupNames = Object.keys(groups).sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
    groupNames.forEach(g => groups[g].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)));

    const editingLink = editing && editing !== 'new' && editing !== 'import' ? items.find(i => i.id === editing) : null;
    const heading = (block.title || '').trim() || __('Links', 'professional-notebook');

    return (
        <div className="pn-org-block pn-links-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder={__('Links', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}

            {items.length === 0 && (
                <p className="pn-org-empty">{canEdit ? __('No links yet. Add sites you visit often, like a client portal, a booking page or a shared folder.', 'professional-notebook') : __('No links yet.', 'professional-notebook')}</p>
            )}

            {groupNames.map(cat => (
                <div key={`cat-${cat}`} className="pn-org-group">
                    {cat && <div className="pn-org-group-head">{cat}</div>}
                    <ul className="pn-org-list">
                        {groups[cat].map(link => {
                            const domain = domainOf(link.url);
                            const safe = normalizeUrl(link.url);
                            const actions = [
                                { label: copied === link.id ? __('Copied', 'professional-notebook') : __('Copy Link', 'professional-notebook'), icon: '📋', onClick: () => handleCopy(link) },
                                { label: __('Edit', 'professional-notebook'), icon: '✎', onClick: () => setEditing(link.id), hidden: !canEdit },
                                { label: link.pinned ? __('Unpin', 'professional-notebook') : __('Pin to Top', 'professional-notebook'), icon: '📌', onClick: () => togglePin(link.id), hidden: !canEdit },
                                { label: __('Delete', 'professional-notebook'), icon: '🗑️', onClick: () => handleDelete(link.id), danger: true, hidden: !canEdit },
                            ];
                            return (
                                <li key={link.id} className="pn-org-row">
                                    <span className="pn-link-tile" style={{ background: tileColor(domain || link.title || '?') }} aria-hidden="true">
                                        {(link.title || domain || '?').trim().charAt(0).toUpperCase()}
                                    </span>
                                    <span className="pn-org-main">
                                        {safe ? (
                                            <a className="pn-org-name" href={safe} target="_blank" rel="noopener noreferrer nofollow">{link.title || domain}</a>
                                        ) : (
                                            <span className="pn-org-name">{link.title || link.url}</span>
                                        )}
                                        <span className="pn-org-meta">
                                            {link.pinned && <span className="pn-pin" title={__('Pinned', 'professional-notebook')}>📌 </span>}
                                            {domain}{link.note ? ` · ${link.note}` : ''}
                                        </span>
                                    </span>
                                    <ActionMenu items={actions} isMobile={isMobile} label={__('Link actions', 'professional-notebook')} title={link.title || domain} />
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ))}

            {imported && <p className="pn-upload-progress" role="status">{imported}</p>}
            {canEdit && (
                <div className="pn-org-add-row pn-hide-print">
                    <button type="button" className="pn-org-add" onClick={() => setEditing('new')}>+ {__('Add Link', 'professional-notebook')}</button>
                    <button type="button" className="pn-org-add" onClick={() => setEditing('import')}>⤓ {__('Import Bookmarks', 'professional-notebook')}</button>
                </div>
            )}

            {editing && (editing === 'new' || editingLink) && (
                <Sheet title={editing === 'new' ? __('Add Link', 'professional-notebook') : __('Edit Link', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <LinkForm link={editingLink} categories={categories} onSave={handleSave} onCancel={() => setEditing(null)}
                        onDelete={editingLink ? () => handleDelete(editingLink.id) : null} />
                </Sheet>
            )}
            {editing === 'import' && (
                <Sheet title={__('Import Bookmarks', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <ImportForm existing={items} onImport={handleImport} onCancel={() => setEditing(null)} />
                </Sheet>
            )}
        </div>
    );
};

export default LinksBlock;
