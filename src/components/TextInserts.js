/**
 * Extra text formats for the text block and the slash menu that inserts them:
 * divider, callout, collapsible section, code, link to another note and date chip.
 *
 * Stored HTML (all allowed by wp_kses_post):
 *   <hr>
 *   <div class="pn-callout" data-tone="info|warn|tip"><p>…</p></div>
 *   <details class="pn-collapse"><summary>Title</summary><p>…</p></details>
 *   <pre class="pn-code"><code>…</code></pre>
 *   <a class="pn-note-link" data-note="123" data-folder="4" data-ws="1" href="#/w/1/f/4/n/123">Title</a>
 *   <time class="pn-date" datetime="2026-12-24">Thu, Dec 24, 2026</time>
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

// ---------------------------------------------------------------------------
// Slash menu items
// ---------------------------------------------------------------------------
/** What the slash menu offers. `run` gets the editor helpers (see RichTextEditor). */
export const slashItems = () => [
    { id: 'h1', icon: 'H1', label: __('Heading 1', 'professional-notebook'), keywords: 'title big' },
    { id: 'h2', icon: 'H2', label: __('Heading 2', 'professional-notebook'), keywords: 'subtitle' },
    { id: 'h3', icon: 'H3', label: __('Heading 3', 'professional-notebook'), keywords: 'small heading' },
    { id: 'bullets', icon: '•', label: __('Bulleted list', 'professional-notebook'), keywords: 'ul list' },
    { id: 'numbers', icon: '1.', label: __('Numbered list', 'professional-notebook'), keywords: 'ol list ordered' },
    { id: 'todo', icon: '☑', label: __('To-do list', 'professional-notebook'), keywords: 'checkbox task check' },
    { id: 'quote', icon: '❝', label: __('Quote', 'professional-notebook'), keywords: 'blockquote' },
    { id: 'divider', icon: '—', label: __('Divider', 'professional-notebook'), keywords: 'line hr separator rule' },
    { id: 'callout-info', icon: 'ℹ️', label: __('Callout: note', 'professional-notebook'), keywords: 'info box callout' },
    { id: 'callout-warn', icon: '⚠️', label: __('Callout: warning', 'professional-notebook'), keywords: 'alert allergy box callout' },
    { id: 'callout-tip', icon: '💡', label: __('Callout: tip', 'professional-notebook'), keywords: 'idea hint box callout' },
    { id: 'collapse', icon: '▸', label: __('Collapsible section', 'professional-notebook'), keywords: 'toggle details fold hide' },
    { id: 'code', icon: '</>', label: __('Code / monospace', 'professional-notebook'), keywords: 'pre password wifi preformatted' },
    { id: 'note-link', icon: '📝', label: __('Link to note', 'professional-notebook'), keywords: 'page reference' },
    { id: 'date', icon: '📅', label: __('Date', 'professional-notebook'), keywords: 'day when calendar time' },
];

export const filterSlashItems = (items, q) => {
    const s = String(q || '').trim().toLowerCase();
    if (!s) return items;
    const hits = items.filter((it) => (it.label + ' ' + it.keywords + ' ' + it.id).toLowerCase().includes(s));
    // Labels that start with what was typed come first.
    return hits.sort((a, b) => (a.label.toLowerCase().startsWith(s) ? 0 : 1) - (b.label.toLowerCase().startsWith(s) ? 0 : 1));
};

// ---------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TOP_LEVEL = 'p,h1,h2,h3,blockquote,ul,ol,pre,div.pn-callout,details,hr';

/** The top-level line (direct child of the editor) holding the caret, if any. */
export const topLineOf = (node, root) => {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    while (el && el.parentElement && el.parentElement !== root) el = el.parentElement;
    return el && el.parentElement === root ? el : null;
};

/** The innermost line that holds the caret (inside callouts and sections too). */
export const lineOf = (node, root) => {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    while (el && el !== root) {
        if (el.matches && el.matches('p,h1,h2,h3,blockquote,li,pre,summary')) return el;
        el = el.parentElement;
    }
    return null;
};

export const placeCaret = (node, atEnd = false) => {
    const sel = window.getSelection();
    const r = document.createRange();
    r.selectNodeContents(node);
    r.collapse(!atEnd);
    sel.removeAllRanges();
    sel.addRange(r);
};

/**
 * Put a block element where the caret is: it replaces the caret's line when that
 * line is empty, otherwise it goes right after it. Returns the inserted element.
 */
export const insertBlockAt = (root, range, el) => {
    const line = range ? lineOf(range.startContainer, root) : null;
    // Never nest blocks inside list items or headings: work at the line's container level.
    let anchor = line;
    if (anchor && anchor.tagName === 'LI') anchor = anchor.closest('ul,ol');
    if (anchor && anchor.tagName === 'SUMMARY') anchor = anchor.parentElement;
    if (!anchor || !root.contains(anchor)) {
        root.appendChild(el);
    } else if (!anchor.textContent.trim() && !anchor.querySelector('li,hr,time') && anchor.tagName === 'P') {
        anchor.replaceWith(el);
    } else {
        anchor.after(el);
    }
    return el;
};

const p = (html = '<br>') => { const e = document.createElement('p'); e.innerHTML = html; return e; };

export const makeCallout = (tone) => {
    const d = document.createElement('div');
    d.className = 'pn-callout';
    d.setAttribute('data-tone', tone);
    d.appendChild(p());
    return d;
};

export const makeCollapse = () => {
    const d = document.createElement('details');
    d.className = 'pn-collapse';
    d.setAttribute('open', '');
    const s = document.createElement('summary');
    s.textContent = __('Section title', 'professional-notebook');
    d.appendChild(s);
    d.appendChild(p());
    return d;
};

export const makeCode = (text = '') => {
    const pre = document.createElement('pre');
    pre.className = 'pn-code';
    const code = document.createElement('code');
    code.textContent = text || '​';
    pre.appendChild(code);
    return pre;
};

export const noteHref = (ws, folder, note) => `#/w/${encodeURIComponent(ws)}/f/${Number(folder)}/n/${Number(note)}`;

export const noteLinkHtml = (ws, note) => `<a class="pn-note-link" data-note="${Number(note.id)}" data-folder="${Number(note.parent_id)}" data-ws="${escapeHtml(ws)}" href="${escapeHtml(noteHref(ws, note.parent_id, note.id))}">${escapeHtml(note.title || __('Untitled note', 'professional-notebook'))}</a>&nbsp;`;

const dateLabel = (iso) => {
    const d = new Date(iso + 'T12:00:00');
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
};

export const dateChipHtml = (iso) => `<time class="pn-date" datetime="${escapeHtml(iso)}">${escapeHtml(dateLabel(iso))}</time>&nbsp;`;

/** "today", "tomorrow", "in 5 days", "3 days ago" for a YYYY-MM-DD date. */
export const relativeDay = (iso, now = new Date()) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '';
    const day = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const diff = Math.round((day - today) / 86400000);
    if (diff === 0) return __('today', 'professional-notebook');
    if (diff === 1) return __('tomorrow', 'professional-notebook');
    if (diff === -1) return __('yesterday', 'professional-notebook');
    if (diff > 1) return sprintf(_n('in %d day', 'in %d days', diff, 'professional-notebook'), diff);
    return sprintf(_n('%d day ago', '%d days ago', -diff, 'professional-notebook'), -diff);
};

/** Show how far away each date chip is. The data-rel attribute is never saved. */
export const decorateDates = (root) => {
    if (!root) return;
    root.querySelectorAll('time.pn-date[datetime]').forEach((t) => {
        const rel = relativeDay(t.getAttribute('datetime'));
        if (t.getAttribute('data-rel') !== rel) t.setAttribute('data-rel', rel);
        t.setAttribute('contenteditable', 'false');
    });
    root.querySelectorAll('a.pn-note-link').forEach((a) => a.removeAttribute('target'));
};

/** Editor HTML as it should be stored: without display-only attributes. */
export const stripDisplayAttrs = (html) => html
    .replace(/\sdata-rel="[^"]*"/g, '')
    .replace(/(<time\b[^>]*?)\scontenteditable="false"/g, '$1')
    .replace(/​/g, '');

// ---------------------------------------------------------------------------
// Pickers
// ---------------------------------------------------------------------------
export const NotePicker = ({ workspaceId, onPick, onClose }) => {
    const [notes, setNotes] = useState(null);
    const [q, setQ] = useState('');
    useEffect(() => {
        apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspaceId}` })
            .then((list) => setNotes(Array.isArray(list) ? list : []))
            .catch(() => setNotes([]));
    }, [workspaceId]);
    const folders = (notes || []).filter((n) => Number(n.parent_id) === 0);
    const folderName = (id) => { const f = folders.find((x) => Number(x.id) === Number(id)); return f ? f.title : ''; };
    const s = q.trim().toLowerCase();
    const shown = (notes || []).filter((n) => Number(n.parent_id) !== 0 && (!s || (n.title || '').toLowerCase().includes(s) || folderName(n.parent_id).toLowerCase().includes(s)));
    return (
        <Sheet title={__('Link to note', 'professional-notebook')} onClose={onClose}>
            <input className="pn-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
                placeholder={__('Find a note', 'professional-notebook')} aria-label={__('Find a note', 'professional-notebook')} />
            {notes === null && <p className="pn-search-note">{__('Loading notes...', 'professional-notebook')}</p>}
            {notes !== null && shown.length === 0 && <p className="pn-search-note">{__('No notes match.', 'professional-notebook')}</p>}
            <ul className="pn-search-results" style={{ marginTop: '8px' }}>
                {shown.slice(0, 60).map((n) => (
                    <li key={n.id}>
                        <button type="button" className="pn-search-hit" onClick={() => onPick(n)}>
                            <span className="pn-search-title">📝 {n.title}</span>
                            <span className="pn-search-where">📁 {folderName(n.parent_id)}</span>
                        </button>
                    </li>
                ))}
            </ul>
        </Sheet>
    );
};

const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const DatePicker = ({ onPick, onClose }) => {
    const [value, setValue] = useState(todayIso());
    return (
        <Sheet title={__('Insert date', 'professional-notebook')} onClose={onClose}>
            <form className="pn-form" onSubmit={(e) => { e.preventDefault(); if (/^\d{4}-\d{2}-\d{2}$/.test(value)) onPick(value); }}>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-date-pick">{__('Date', 'professional-notebook')}</label>
                    <input id="pn-date-pick" className="pn-input" type="date" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
                    {value && <span className="pn-search-note">{relativeDay(value)}</span>}
                </div>
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button type="submit" className="pn-btn pn-btn-primary">{__('Insert', 'professional-notebook')}</button>
                </div>
            </form>
        </Sheet>
    );
};

export const textInsertStyles = `
.pn-rte-content hr { border: none; border-top: 2px solid #e2e8f0; margin: 1em 0; }
.pn-rte-content .pn-callout { position: relative; margin: .6em 0; padding: 10px 14px 10px 42px; border-radius: 10px; border: 1px solid #bae6fd; background: #f0f9ff; color: #0c4a6e; }
.pn-rte-content .pn-callout::before { content: 'ℹ️'; position: absolute; left: 13px; top: 10px; font-size: 18px; line-height: 1.4; }
.pn-rte-content .pn-callout[data-tone="warn"] { border-color: #fcd34d; background: #fffbeb; color: #78350f; }
.pn-rte-content .pn-callout[data-tone="warn"]::before { content: '⚠️'; }
.pn-rte-content .pn-callout[data-tone="tip"] { border-color: #bbf7d0; background: #f0fdf4; color: #14532d; }
.pn-rte-content .pn-callout[data-tone="tip"]::before { content: '💡'; }
.pn-rte-content .pn-callout > :last-child { margin-bottom: 0; }
.pn-rte-content details { margin: .6em 0; padding: 6px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #f8fafc; }
.pn-rte-content details > summary { cursor: pointer; font-weight: 700; color: #0f172a; padding: 2px 0; }
.pn-rte-content details[open] > summary { margin-bottom: 6px; }
.pn-rte-content details > :last-child { margin-bottom: 4px; }
.pn-rte-content pre { margin: .6em 0; padding: 10px 14px; border-radius: 8px; background: #0f172a; color: #e2e8f0; font: 14px/1.5 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.pn-rte-content pre code { font: inherit; background: none; color: inherit; padding: 0; }
.pn-rte-content :not(pre) > code { font: .92em ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 4px; }
.pn-rte-content a.pn-note-link { text-decoration: none; background: color-mix(in srgb, var(--pn-accent, #0284c7) 10%, white); border-radius: 6px; padding: 1px 6px; }
.pn-rte-content a.pn-note-link::before { content: '📝 '; }
.pn-rte-content time.pn-date { display: inline-block; background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 6px; padding: 0 6px; font-size: .95em; white-space: nowrap; }
.pn-rte-content time.pn-date::before { content: '📅 '; }
.pn-rte-content time.pn-date[data-rel]:not([data-rel=""])::after { content: ' · ' attr(data-rel); color: #64748b; font-size: .9em; }
.pn-slash { position: absolute; z-index: 45; width: 270px; max-height: 300px; overflow-y: auto; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 16px 36px -12px rgba(15,23,42,.35); padding: 6px; }
.pn-slash-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 8px; border: none; background: none; border-radius: 8px; cursor: pointer; color: #0f172a; font: inherit; font-size: 15px; text-align: left; }
.pn-slash-item.is-active, .pn-slash-item:hover { background: #f1f5f9; }
.pn-slash-icon { flex: 0 0 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #e2e8f0; border-radius: 7px; background: #fff; font-size: 13px; font-weight: 700; color: #475569; }
.pn-slash-empty { padding: 8px; color: #64748b; font-size: 14px; }
.pn-rte-toolbar.is-phone ~ .pn-slash, .pn-slash.is-phone { position: fixed; left: 8px; right: 8px; width: auto; }
@media print { .pn-rte-content details { border: none; padding: 0; } .pn-rte-content pre { background: #f1f5f9; color: #0f172a; } }
`;
