/**
 * Text templates (snippets): saved pieces of formatted text, such as "Client meeting"
 * or "Phone call", inserted into a text block from the insert menu.
 * Placeholders are filled in when one is inserted: {{date}}, {{time}}, {{me}},
 * {{note}}, {{workspace}}.
 *
 * Stored as pronb_template posts marked kind "snippet" with content { kind, html };
 * the plugin also ships a few built-in ones (GET /templates?kind=snippet).
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

// ---------------------------------------------------------------------------
// Loading, with a small per-workspace cache so the insert menu can list them
// ---------------------------------------------------------------------------
const cache = {};
const listeners = new Set();

export const loadSnippets = (workspaceId, force = false) => {
    const key = String(workspaceId);
    if (!force && cache[key]) return cache[key];
    cache[key] = apiFetch({ path: `/professional-notebook/v1/templates?workspace_id=${encodeURIComponent(workspaceId)}&kind=snippet` })
        .then((list) => (Array.isArray(list) ? list : []))
        .catch(() => { delete cache[key]; return []; });
    cache[key].then(() => listeners.forEach((fn) => fn(key)));
    return cache[key];
};

/** The workspace's snippets, kept fresh when one is added or deleted. */
export const useSnippets = (workspaceId, enabled = true) => {
    const [list, setList] = useState(null);
    useEffect(() => {
        if (!enabled || !workspaceId) return undefined;
        let live = true;
        const refresh = (key) => { if (key === undefined || key === String(workspaceId)) loadSnippets(workspaceId).then((l) => live && setList(l)); };
        refresh();
        listeners.add(refresh);
        return () => { live = false; listeners.delete(refresh); };
    }, [workspaceId, enabled]);
    return list;
};

// ---------------------------------------------------------------------------
// Placeholders
// ---------------------------------------------------------------------------
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const fillPlaceholders = (html, ctx = {}, now = new Date()) => {
    const me = ctx.me || ((window.pronbAppConfig || {}).currentUser || {}).name || '';
    const values = {
        date: now.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }),
        time: now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
        me,
        note: ctx.note || '',
        workspace: ctx.workspace || '',
    };
    return String(html || '').replace(/\{\{\s*(date|time|me|note|workspace)\s*\}\}/gi, (m, k) => escapeHtml(values[k.toLowerCase()]));
};

export const snippetPreview = (html) => {
    const d = document.createElement('div');
    d.innerHTML = String(html || '').replace(/<\/(p|h\d|li|div|summary)>/g, ' </$1>');
    const t = d.textContent.replace(/\s+/g, ' ').trim();
    return t.length > 90 ? t.slice(0, 90) + '…' : t;
};

// ---------------------------------------------------------------------------
// Picker sheet: insert, save the selection as a new one, delete
// ---------------------------------------------------------------------------
export const SnippetPicker = ({ workspaceId, selectionHtml, onPick, onClose }) => {
    const list = useSnippets(workspaceId);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const canSave = !!(selectionHtml && snippetPreview(selectionHtml));

    const save = (e) => {
        e.preventDefault();
        if (!name.trim()) { setError(__('Give the template a name.', 'professional-notebook')); return; }
        setBusy(true);
        apiFetch({ path: '/professional-notebook/v1/templates', method: 'POST', data: { title: name.trim(), kind: 'snippet', workspace_id: workspaceId, content: { html: selectionHtml } } })
            .then(() => { setName(''); setError(''); return loadSnippets(workspaceId, true); })
            .catch((err) => setError((err && err.message) || __('Could not save the template.', 'professional-notebook')))
            .then(() => setBusy(false));
    };

    const remove = (s) => {
        if (!window.confirm(sprintf(__('Delete the text template "%s"?', 'professional-notebook'), s.title))) return;
        apiFetch({ path: `/professional-notebook/v1/templates/${s.id}`, method: 'DELETE' })
            .then(() => loadSnippets(workspaceId, true))
            .catch((err) => window.alert((err && err.message) || __('Could not delete the template.', 'professional-notebook')));
    };

    const own = (list || []).filter((s) => !s.builtin);
    const builtin = (list || []).filter((s) => s.builtin);
    const row = (s) => (
        <li key={s.id} className="pn-snippet-row">
            <button type="button" className="pn-search-hit" onClick={() => onPick(s)}>
                <span className="pn-search-title">📋 {s.title}</span>
                <span className="pn-search-snippet">{snippetPreview(s.content && s.content.html)}</span>
            </button>
            {!s.builtin && Number(s.workspace_id) === Number(workspaceId) && (
                <button type="button" className="pn-icon-btn pn-snippet-del" onClick={() => remove(s)} aria-label={sprintf(__('Delete %s', 'professional-notebook'), s.title)} title={__('Delete', 'professional-notebook')}>🗑️</button>
            )}
        </li>
    );

    return (
        <Sheet title={__('Text templates', 'professional-notebook')} onClose={onClose} wide>
            {list === null && <p className="pn-search-note">{__('Loading...', 'professional-notebook')}</p>}
            {own.length > 0 && (<><h4 className="pn-snippet-head">{__('This workspace', 'professional-notebook')}</h4><ul className="pn-search-results">{own.map(row)}</ul></>)}
            {builtin.length > 0 && (<><h4 className="pn-snippet-head">{__('Built-in', 'professional-notebook')}</h4><ul className="pn-search-results">{builtin.map(row)}</ul></>)}
            <div className="pn-snippet-save">
                {canSave ? (
                    <form className="pn-form" onSubmit={save}>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-snippet-name">{__('Save the selected text as a template', 'professional-notebook')}</label>
                            <input id="pn-snippet-name" className="pn-input" type="text" value={name} onChange={(e) => { setName(e.target.value); setError(''); }}
                                placeholder={__('Template name, e.g. School pickup', 'professional-notebook')} />
                            <span className="pn-search-note">{snippetPreview(selectionHtml)}</span>
                            {error && <span className="pn-field-error" role="alert">{error}</span>}
                        </div>
                        <button type="submit" className="pn-btn pn-btn-primary" disabled={busy}>{busy ? __('Saving...', 'professional-notebook') : __('Save Template', 'professional-notebook')}</button>
                    </form>
                ) : (
                    <p className="pn-search-note">{__('Tip: select some text before opening this to save it as a new template. Use {{date}}, {{time}}, {{me}}, {{note}} or {{workspace}} to fill them in when it is inserted.', 'professional-notebook')}</p>
                )}
            </div>
        </Sheet>
    );
};

export const snippetStyles = `
.pn-snippet-head { margin: 12px 0 4px !important; font-size: 12px !important; text-transform: uppercase; letter-spacing: .05em; color: #64748b !important; }
.pn-snippet-row { display: flex; align-items: center; gap: 6px; }
.pn-snippet-row .pn-search-hit { flex: 1; min-width: 0; }
.pn-snippet-del { flex: 0 0 auto; }
.pn-snippet-save { margin-top: 16px; padding-top: 14px; border-top: 1px solid #e2e8f0; }
`;
