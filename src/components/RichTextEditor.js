/**
 * Text block editor, OneNote style: click into the text and type, it saves on its own.
 *
 * - Toolbar: undo/redo, text style, bold/italic/underline/strike, highlight, text colour,
 *   bullets, numbers, to-do checkboxes, indent, link, alignment, clear formatting.
 *   On desktop it sticks to the top of the block while you type; on phones it rides
 *   just above the on-screen keyboard as one scrolling row.
 * - Shortcuts follow OneNote (Ctrl/Cmd+1 to-do, Ctrl+. bullets, Ctrl+/ numbers,
 *   Ctrl+Alt+1..3 headings, Ctrl+K link, Ctrl+Alt+H highlight, Ctrl+- strikethrough,
 *   Ctrl+Shift+N clear formatting, Tab / Shift+Tab indent).
 * - Typing "- ", "* ", "1. ", "[] ", "# ", "## ", "### " or "> " at the start of a line
 *   turns it into a list, to-do, heading or quote.
 * - Typing "/" at the start of a line (or the + button) opens the insert menu: headings,
 *   lists, quote, divider, callouts, collapsible section, code, link to note, date
 *   (see TextInserts.js). "``` " starts a code block and "--- " a divider.
 * - Paste keeps headings, lists, links and bold/italic/underline but drops fonts,
 *   colours, images and layout from other apps.
 *
 * Content is stored as HTML in block.content, as before. While someone is typing the
 * note poller leaves the page alone (see isTextEditing), and edits are sent through the
 * note's normal save path, so offline queueing and remote-change merges still apply.
 */
import { __ } from '@wordpress/i18n';
import { useState, useEffect, useRef, useLayoutEffect } from '@wordpress/element';
import { useIsMobile } from './ui';
import { navigate } from '../nav';
import {
    slashItems, filterSlashItems, insertBlockAt, placeCaret, lineOf, makeCallout, makeCollapse, makeCode,
    noteLinkHtml, dateChipHtml, decorateDates, stripDisplayAttrs, NotePicker, DatePicker, textInsertStyles,
} from './TextInserts';
import { SnippetPicker, useSnippets, fillPlaceholders, snippetStyles } from './Snippets';

// ---------------------------------------------------------------------------
// Editing state shared with the note editor
// ---------------------------------------------------------------------------
const busyEditors = new Set();
/** True while any text block has focus or has typing that is not saved yet. */
export const isTextEditing = () => busyEditors.size > 0;

const SAVE_DELAY_MS = 900;
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const MOD = isMac ? '⌘' : 'Ctrl+';
const ALT = isMac ? '⌥' : 'Alt+';
const SHIFT = isMac ? '⇧' : 'Shift+';

const HIGHLIGHTS = [
    { color: '#fef08a', label: __('Yellow', 'professional-notebook') },
    { color: '#bbf7d0', label: __('Green', 'professional-notebook') },
    { color: '#bae6fd', label: __('Blue', 'professional-notebook') },
    { color: '#fbcfe8', label: __('Pink', 'professional-notebook') },
    { color: '#fed7aa', label: __('Orange', 'professional-notebook') },
];
const TEXT_COLORS = [
    { color: '#dc2626', label: __('Red', 'professional-notebook') },
    { color: '#ea580c', label: __('Orange', 'professional-notebook') },
    { color: '#16a34a', label: __('Green', 'professional-notebook') },
    { color: '#2563eb', label: __('Blue', 'professional-notebook') },
    { color: '#7c3aed', label: __('Purple', 'professional-notebook') },
    { color: '#475569', label: __('Gray', 'professional-notebook') },
];
const STYLES = [
    { tag: 'P', label: __('Normal text', 'professional-notebook'), keys: `${MOD}${SHIFT}N` },
    { tag: 'H1', label: __('Heading 1', 'professional-notebook'), keys: `${MOD}${ALT}1` },
    { tag: 'H2', label: __('Heading 2', 'professional-notebook'), keys: `${MOD}${ALT}2` },
    { tag: 'H3', label: __('Heading 3', 'professional-notebook'), keys: `${MOD}${ALT}3` },
    { tag: 'BLOCKQUOTE', label: __('Quote', 'professional-notebook'), keys: '' },
];

// ---------------------------------------------------------------------------
// Icons (24px stroke icons)
// ---------------------------------------------------------------------------
const svg = (children, extra = {}) => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...extra}>{children}</svg>
);
const I = {
    undo: svg(<><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></>),
    redo: svg(<><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></>),
    bold: svg(<path d="M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z" />, { strokeWidth: 2.6 }),
    italic: svg(<><line x1="19" y1="4" x2="10" y2="4" /><line x1="14" y1="20" x2="5" y2="20" /><line x1="15" y1="4" x2="9" y2="20" /></>),
    underline: svg(<><path d="M6 4v6a6 6 0 0 0 12 0V4" /><line x1="4" y1="21" x2="20" y2="21" /></>),
    strike: svg(<><path d="M16 4H9a3 3 0 0 0-2.83 4" /><path d="M14 12a4 4 0 0 1 0 8H6" /><line x1="4" y1="12" x2="20" y2="12" /></>),
    highlight: svg(<><path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" /></>),
    color: svg(<><path d="M5 18 12 4l7 14" /><line x1="7.5" y1="13" x2="16.5" y2="13" /></>),
    bullets: svg(<><line x1="9" y1="6" x2="20" y2="6" /><line x1="9" y1="12" x2="20" y2="12" /><line x1="9" y1="18" x2="20" y2="18" /><circle cx="4.5" cy="6" r="1" fill="currentColor" /><circle cx="4.5" cy="12" r="1" fill="currentColor" /><circle cx="4.5" cy="18" r="1" fill="currentColor" /></>),
    numbers: svg(<><line x1="10" y1="6" x2="21" y2="6" /><line x1="10" y1="12" x2="21" y2="12" /><line x1="10" y1="18" x2="21" y2="18" /><path d="M4 6h1v4" /><path d="M4 10h2" /><path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" /></>),
    todo: svg(<><rect x="3" y="4" width="7" height="7" rx="1.5" /><path d="m4.5 15.5 1.5 1.5 3-3" /><line x1="14" y1="7.5" x2="21" y2="7.5" /><line x1="14" y1="16" x2="21" y2="16" /></>),
    outdent: svg(<><polyline points="7 8 3 12 7 16" /><line x1="21" y1="12" x2="11" y2="12" /><line x1="21" y1="6" x2="11" y2="6" /><line x1="21" y1="18" x2="11" y2="18" /></>),
    indent: svg(<><polyline points="3 8 7 12 3 16" /><line x1="21" y1="12" x2="11" y2="12" /><line x1="21" y1="6" x2="11" y2="6" /><line x1="21" y1="18" x2="11" y2="18" /></>),
    link: svg(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>),
    alignLeft: svg(<><line x1="21" y1="6" x2="3" y2="6" /><line x1="15" y1="12" x2="3" y2="12" /><line x1="17" y1="18" x2="3" y2="18" /></>),
    alignCenter: svg(<><line x1="21" y1="6" x2="3" y2="6" /><line x1="17" y1="12" x2="7" y2="12" /><line x1="19" y1="18" x2="5" y2="18" /></>),
    alignRight: svg(<><line x1="21" y1="6" x2="3" y2="6" /><line x1="21" y1="12" x2="9" y2="12" /><line x1="21" y1="18" x2="7" y2="18" /></>),
    clear: svg(<><path d="M4 7V4h16v3" /><path d="M5 20h6" /><path d="M13 4 8 20" /><line x1="15" y1="15" x2="21" y2="21" /><line x1="21" y1="15" x2="15" y2="21" /></>),
    chevron: svg(<polyline points="6 9 12 15 18 9" />, { width: 12, height: 12, strokeWidth: 2.5 }),
    open: svg(<><path d="M15 3h6v6" /><path d="M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></>, { width: 15, height: 15 }),
    done: svg(<polyline points="20 6 9 17 4 12" />),
    plus: svg(<><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>),
};

// ---------------------------------------------------------------------------
// HTML helpers
// ---------------------------------------------------------------------------
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A link the user typed: add https:// to bare domains, refuse script URLs. */
export const normalizeUrl = (raw) => {
    const url = String(raw || '').trim();
    if (!url) return '';
    if (/^(https?:|mailto:|tel:)/i.test(url)) return url;
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return ''; // javascript:, data: and friends
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url)) return `mailto:${url}`;
    return `https://${url.replace(/^\/+/, '')}`;
};
const looksLikeUrl = (text) => /^(https?:\/\/|www\.)\S+$/i.test(String(text).trim());

const KEEP = { P: 'p', BR: 'br', B: 'strong', STRONG: 'strong', I: 'em', EM: 'em', U: 'u', S: 's', STRIKE: 's', DEL: 's', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', UL: 'ul', OL: 'ol', LI: 'li', A: 'a', BLOCKQUOTE: 'blockquote', MARK: 'mark', PRE: 'pre', CODE: 'code', HR: 'hr', SUB: 'sub', SUP: 'sup' };
const BLOCKISH = /^(DIV|SECTION|ARTICLE|HEADER|FOOTER|TR|DT|DD|FIGURE|FIGCAPTION|ASIDE|NAV|MAIN|ADDRESS)$/;
const DROP = /^(SCRIPT|STYLE|META|LINK|TITLE|HEAD|IMG|SVG|VIDEO|AUDIO|IFRAME|OBJECT|EMBED|CANVAS|INPUT|BUTTON|SELECT|TEXTAREA|FORM|NOSCRIPT|TEMPLATE|O:P)$/;

/**
 * Clean HTML pasted from web pages, Word, Google Docs and OneNote: keep structure and
 * simple emphasis, drop fonts, sizes, colours, classes, images and anything active.
 */
export const cleanPastedHtml = (html) => {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const out = document.createDocumentFragment();

    const walk = (node, parent) => {
        node.childNodes.forEach((child) => {
            if (child.nodeType === 3) { parent.appendChild(document.createTextNode(parent.closest && parent.closest('pre') ? child.nodeValue : child.nodeValue.replace(/\s+/g, ' '))); return; }
            if (child.nodeType !== 1) return;
            const tag = child.tagName.toUpperCase();
            if (DROP.test(tag)) return;
            if (tag === 'PRE') {
                const pre = document.createElement('pre');
                pre.className = 'pn-code';
                const code = document.createElement('code');
                code.textContent = child.textContent;
                pre.appendChild(code);
                parent.appendChild(pre);
                return;
            }
            let target = parent;
            if (KEEP[tag]) {
                const el = document.createElement(KEEP[tag]);
                if (tag === 'A') {
                    const href = normalizeUrl(child.getAttribute('href') || '');
                    if (!href || href.startsWith('#')) { walk(child, parent); return; }
                    el.setAttribute('href', href);
                    el.setAttribute('target', '_blank');
                    el.setAttribute('rel', 'noopener noreferrer');
                }
                parent.appendChild(el);
                target = el;
            } else if (BLOCKISH.test(tag) || tag === 'TD' || tag === 'TH') {
                const el = document.createElement('p');
                parent.appendChild(el);
                target = el;
            } else if (tag === 'SPAN' || tag === 'FONT') {
                // Google Docs and Word mark emphasis with inline styles.
                const st = child.getAttribute('style') || '';
                let wrap = parent;
                if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(st)) { const b = document.createElement('strong'); wrap.appendChild(b); wrap = b; }
                if (/font-style\s*:\s*italic/i.test(st)) { const i = document.createElement('em'); wrap.appendChild(i); wrap = i; }
                if (/text-decoration[^;]*underline/i.test(st)) { const u = document.createElement('u'); wrap.appendChild(u); wrap = u; }
                if (/text-decoration[^;]*line-through/i.test(st)) { const s = document.createElement('s'); wrap.appendChild(s); wrap = s; }
                target = wrap;
            }
            walk(child, target);
        });
    };
    walk(doc.body, out);

    // Google Docs wraps everything in <b style="font-weight:normal">: unwrap bold that holds blocks.
    out.querySelectorAll('strong').forEach((b) => {
        if (b.querySelector('p,h1,h2,h3,ul,ol,li,blockquote')) b.replaceWith(...b.childNodes);
    });
    // Drop paragraphs left empty by layout wrappers; unwrap paragraphs nested in paragraphs.
    out.querySelectorAll('p p, li p, h1 p, h2 p, h3 p').forEach((p) => p.replaceWith(...p.childNodes));
    out.querySelectorAll('p').forEach((p) => { if (!p.textContent.trim() && !p.querySelector('br')) p.remove(); });

    const box = document.createElement('div');
    box.appendChild(out);
    return box.innerHTML.trim();
};

// ---------------------------------------------------------------------------
// Selection helpers
// ---------------------------------------------------------------------------
const exec = (cmd, value = null) => { try { return document.execCommand(cmd, false, value); } catch (e) { return false; } };
const query = (cmd) => { try { return document.queryCommandState(cmd); } catch (e) { return false; } };
const canDo = (cmd) => { try { return document.queryCommandEnabled(cmd); } catch (e) { return false; } };

const selectionIn = (root) => {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !root) return null;
    const range = sel.getRangeAt(0);
    return root.contains(range.commonAncestorContainer) ? range : null;
};
const closestIn = (node, selector, root) => {
    let el = node && (node.nodeType === 1 ? node : node.parentElement);
    while (el && el !== root) {
        if (el.matches && el.matches(selector)) return el;
        el = el.parentElement;
    }
    return null;
};
const BLOCK_SEL = 'p,h1,h2,h3,h4,blockquote,li,div:not(.pn-rte-content)';

/** Chrome puts new lists inside the paragraph (<p><ul>); lift them out, keeping the caret. */
const liftLists = (root) => {
    const sel = window.getSelection();
    const r = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
    const caret = r ? [r.startContainer, r.startOffset, r.endContainer, r.endOffset] : null;
    let moved = false;
    root.querySelectorAll('p > ul, p > ol, h1 > ul, h1 > ol, h2 > ul, h2 > ol, h3 > ul, h3 > ol').forEach((list) => {
        const parent = list.parentElement;
        const others = Array.from(parent.childNodes).filter((n) => n !== list && !(n.nodeType === 3 && !n.nodeValue.trim()) && n.nodeName !== 'BR');
        if (!others.length) parent.replaceWith(list);
        else parent.after(list);
        moved = true;
    });
    if (moved && caret && root.contains(caret[0]) && root.contains(caret[2])) {
        const nr = document.createRange();
        nr.setStart(caret[0], caret[1]);
        nr.setEnd(caret[2], caret[3]);
        sel.removeAllRanges();
        sel.addRange(nr);
    }
};

/** WordPress drops rgb() colours from saved styles, so store them as hex. */
const rgbToHex = (html) => html.replace(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/g, (m, r, g, b, a) => (
    a !== undefined && Number(a) === 0 ? 'transparent' : '#' + [r, g, b].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
));

// ---------------------------------------------------------------------------
// Toolbar pieces
// ---------------------------------------------------------------------------
const keep = (e) => e.preventDefault(); // toolbar taps must not take focus from the text

const Btn = ({ icon, label, keys, active, disabled, onClick, children, wide, className = '' }) => (
    <button
        type="button"
        className={`pn-rte-btn${active ? ' is-active' : ''}${wide ? ' is-wide' : ''} ${className}`}
        onPointerDown={keep}
        onMouseDown={keep}
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active === undefined ? undefined : !!active}
        title={keys ? `${label} (${keys})` : label}
    >
        {icon}{children}
    </button>
);

const Sep = () => <span className="pn-rte-sep" aria-hidden="true" />;

// ---------------------------------------------------------------------------
// The block
// ---------------------------------------------------------------------------
export const RichTextBlock = ({ block, updateBlock, isEditMode, canEdit = true, workspaceId, workspaceName = '', noteTitle = '' }) => {
    const editable = !!canEdit;
    const isMobile = useIsMobile();
    const wrapRef = useRef(null);
    const editorRef = useRef(null);
    const barRef = useRef(null);
    const linkInputRef = useRef(null);
    const savedRange = useRef(null);
    const linkRange = useRef(null);
    const lastEmitted = useRef(block.content || '');
    const timer = useRef(null);
    const updateRef = useRef(updateBlock);
    updateRef.current = updateBlock;
    const token = useRef({});

    const [focused, setFocused] = useState(false);
    const snippets = useSnippets(workspaceId, editable && focused && !!workspaceId);
    const menuItems = () => [
        ...slashItems(),
        { id: 'snippets', icon: '📋', label: __('Text template…', 'professional-notebook'), keywords: 'snippet template saved boilerplate' },
        ...(snippets || []).map((sn) => ({ id: `snip:${sn.id}`, icon: '📋', label: sn.title, keywords: 'template snippet', snippet: sn })),
    ];
    const [state, setState] = useState({});
    const [menu, setMenu] = useState(null);       // 'style' | 'highlight' | 'color' | 'align' | 'link'
    const [linkUrl, setLinkUrl] = useState('');
    const [bubble, setBubble] = useState(null);   // link under the caret: { href, top, left }
    const [kbTop, setKbTop] = useState(null);     // phone: where the toolbar sits above the keyboard
    const [empty, setEmpty] = useState(!(block.content || '').replace(/<(?!hr|time)[^>]*>|&nbsp;|\s/g, ''));
    const [slash, setSlash] = useState(null);     // { query, index, top, left, typed } while the insert menu is open
    const [picker, setPicker] = useState(null);   // 'note' | 'date'
    const pickerRange = useRef(null);
    const [selectionHtml, setSelectionHtml] = useState('');

    // --- Keep the DOM in step with saved content, without moving the caret while typing.
    useLayoutEffect(() => {
        const el = editorRef.current;
        if (!el) return;
        const incoming = block.content || '';
        if (incoming === lastEmitted.current && el.innerHTML !== '') return; // our own save coming back
        if (el.innerHTML !== incoming) {
            // Someone else's change (or first load): show it and drop any unsent typing.
            clearTimeout(timer.current);
            timer.current = null;
            el.innerHTML = incoming;
            setEmpty(!el.textContent.trim() && !el.querySelector('li,img,hr,time'));
        }
        lastEmitted.current = incoming;
        decorateDates(el);
    }, [block.content]);

    const markBusy = (on) => { if (on) busyEditors.add(token.current); else busyEditors.delete(token.current); };

    const readHtml = () => {
        const el = editorRef.current;
        if (!el) return '';
        el.querySelectorAll('a[href]:not(.pn-note-link)').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
        liftLists(el);
        const hasText = el.textContent.replace(/\u200b/g, '').trim() || el.querySelector('li,hr,time,pre');
        return hasText ? stripDisplayAttrs(rgbToHex(el.innerHTML)) : '';
    };

    const flush = () => {
        clearTimeout(timer.current);
        timer.current = null;
        if (!editorRef.current) return;
        const html = readHtml();
        if (html !== lastEmitted.current) {
            lastEmitted.current = html;
            updateRef.current(block.id, { content: html });
        }
        if (!editorRef.current.contains(document.activeElement)) markBusy(false);
    };

    const scheduleSave = () => {
        markBusy(true);
        const el = editorRef.current;
        if (el) setEmpty(!el.textContent.trim() && !el.querySelector('li,hr,time,pre'));
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, SAVE_DELAY_MS);
    };

    // Save on unmount (tab switch, leaving the note) and when the page is hidden or closed.
    useEffect(() => {
        const onHide = () => { if (timer.current) flush(); };
        const onVis = () => { if (document.visibilityState === 'hidden') onHide(); };
        window.addEventListener('pagehide', onHide);
        window.addEventListener('beforeunload', onHide);
        document.addEventListener('visibilitychange', onVis);
        return () => {
            window.removeEventListener('pagehide', onHide);
            window.removeEventListener('beforeunload', onHide);
            document.removeEventListener('visibilitychange', onVis);
            if (timer.current) flush();
            markBusy(false);
            document.body.classList.remove('pn-text-editing');
        };
    }, []);

    // --- Toolbar state follows the caret.
    const refreshState = () => {
        const el = editorRef.current;
        const range = selectionIn(el);
        if (!range) return;
        savedRange.current = range.cloneRange();
        const node = range.startContainer;
        const blockEl = closestIn(node, 'h1,h2,h3,blockquote', el);
        const li = closestIn(node, 'li', el);
        const todo = li && li.parentElement && li.parentElement.classList.contains('pn-todo');
        const link = closestIn(node, 'a[href]', el);
        const alignEl = closestIn(node, BLOCK_SEL, el);
        const align = alignEl ? (alignEl.style.textAlign || alignEl.getAttribute('align') || 'left') : 'left';
        setState({
            bold: query('bold'), italic: query('italic'), underline: query('underline') && !(link && !closestIn(node, 'u', el)), strike: query('strikeThrough'),
            ul: !todo && query('insertUnorderedList'), ol: query('insertOrderedList'), todo: !!todo, inList: !!li,
            style: blockEl ? blockEl.tagName : 'P', align,
            undo: canDo('undo'), redo: canDo('redo'),
        });
        if (link && range.collapsed) {
            const r = link.getBoundingClientRect();
            const w = wrapRef.current.getBoundingClientRect();
            setBubble({ href: link.getAttribute('href'), top: r.bottom - w.top + 6, left: Math.max(0, Math.min(r.left - w.left, w.width - 260)) });
        } else {
            setBubble(null);
        }
    };

    useEffect(() => {
        if (!focused) return;
        const onSel = () => refreshState();
        document.addEventListener('selectionchange', onSel);
        return () => document.removeEventListener('selectionchange', onSel);
    }, [focused, isEditMode]);

    // --- Phones: keep the toolbar right above the on-screen keyboard.
    useEffect(() => {
        if (!focused || !isMobile) { setKbTop(null); return; }
        const vv = window.visualViewport;
        const place = () => {
            const h = barRef.current ? barRef.current.offsetHeight : 52;
            const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
            setKbTop(Math.round(bottom - h));
        };
        place();
        if (!vv) return;
        vv.addEventListener('resize', place);
        vv.addEventListener('scroll', place);
        return () => { vv.removeEventListener('resize', place); vv.removeEventListener('scroll', place); };
    }, [focused, isMobile, menu]);

    // Close menus when tapping elsewhere.
    useEffect(() => {
        if (!menu) return;
        const onDown = (e) => { if (barRef.current && !barRef.current.contains(e.target)) setMenu(null); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [menu]);

    // --- Focus handling
    const onFocus = () => {
        setFocused(true);
        markBusy(true);
        exec('defaultParagraphSeparator', 'p');
        exec('styleWithCSS', false);
        if (isMobile) document.body.classList.add('pn-text-editing');
        refreshState();
    };
    const onBlur = () => {
        // Give the toolbar's own inputs (link box) a moment to take focus.
        setTimeout(() => {
            if (wrapRef.current && wrapRef.current.contains(document.activeElement)) return;
            setFocused(false);
            setMenu(null);
            setBubble(null);
            setSlash(null);
            document.body.classList.remove('pn-text-editing');
            flush();
            markBusy(false);
        }, 120);
    };

    /** Put focus and the last caret position back before running a command. */
    const restore = () => {
        const el = editorRef.current;
        if (!el) return;
        const saved = savedRange.current; // focusing can move the caret and overwrite this
        const hadSelection = document.activeElement === el && selectionIn(el);
        if (document.activeElement !== el) el.focus({ preventScroll: true });
        if (!hadSelection && saved && el.contains(saved.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(saved);
        }
    };

    const run = (fn) => (e) => {
        if (e) e.preventDefault();
        restore();
        fn();
        liftLists(editorRef.current);
        scheduleSave();
        refreshState();
    };

    // --- Commands
    const setStyle = (tag) => {
        const range = selectionIn(editorRef.current);
        const current = range && closestIn(range.startContainer, 'h1,h2,h3,blockquote', editorRef.current);
        const target = current && current.tagName === tag ? 'P' : tag;
        exec('formatBlock', `<${target.toLowerCase()}>`);
        setMenu(null);
    };

    const toggleTodo = () => {
        const el = editorRef.current;
        const range = selectionIn(el);
        if (!range) return;
        const li = closestIn(range.startContainer, 'li', el);
        const list = li && li.parentElement;
        if (list && list.classList.contains('pn-todo')) {
            // Second press on a to-do ticks it, like OneNote's Ctrl+1.
            li.setAttribute('data-checked', li.getAttribute('data-checked') === 'true' ? 'false' : 'true');
            return;
        }
        if (!list || list.tagName !== 'UL') {
            if (list && list.tagName === 'OL') exec('insertOrderedList');
            exec('insertUnorderedList');
        }
        const r2 = selectionIn(el);
        const ul = r2 && closestIn(r2.startContainer, 'ul', el);
        if (ul) {
            ul.classList.add('pn-todo');
            ul.querySelectorAll(':scope > li').forEach((item) => { if (!item.hasAttribute('data-checked')) item.setAttribute('data-checked', 'false'); });
        }
    };

    const toggleBullets = () => {
        const el = editorRef.current;
        const range = selectionIn(el);
        const ul = range && closestIn(range.startContainer, 'ul', el);
        if (ul && ul.classList.contains('pn-todo')) {
            ul.classList.remove('pn-todo');
            ul.querySelectorAll('li[data-checked]').forEach((li) => li.removeAttribute('data-checked'));
            return;
        }
        exec('insertUnorderedList');
    };

    const highlight = (color) => {
        exec('styleWithCSS', true);
        exec('hiliteColor', color || 'transparent');
        exec('styleWithCSS', false);
        setMenu(null);
    };
    const textColor = (color) => {
        exec('styleWithCSS', true);
        exec('foreColor', color || '#334155');
        exec('styleWithCSS', false);
        setMenu(null);
    };
    const align = (how) => { exec(how === 'center' ? 'justifyCenter' : how === 'right' ? 'justifyRight' : 'justifyLeft'); setMenu(null); };
    const indent = (out) => {
        const range = selectionIn(editorRef.current);
        if (range && closestIn(range.startContainer, 'li', editorRef.current)) exec(out ? 'outdent' : 'indent');
        else if (!out) exec('insertText', '    ');
    };
    const clearFormatting = () => {
        exec('removeFormat');
        exec('unlink');
        exec('formatBlock', '<p>');
    };

    // Link box: remember the selection, ask for the address, then apply.
    const openLink = () => {
        restore();
        const range = selectionIn(editorRef.current);
        linkRange.current = range ? range.cloneRange() : savedRange.current;
        const a = range && closestIn(range.startContainer, 'a[href]', editorRef.current);
        setLinkUrl(a ? a.getAttribute('href') : (range && looksLikeUrl(range.toString()) ? range.toString().trim() : ''));
        setMenu('link');
        setTimeout(() => linkInputRef.current && linkInputRef.current.focus(), 30);
    };
    const applyLink = (e) => {
        if (e) e.preventDefault();
        const href = normalizeUrl(linkUrl);
        const el = editorRef.current;
        const saved = linkRange.current;
        el.focus({ preventScroll: true });
        const sel = window.getSelection();
        if (saved) { sel.removeAllRanges(); sel.addRange(saved); }
        const range = selectionIn(el);
        const a = range && closestIn(range.startContainer, 'a[href]', el);
        if (!href) {
            if (a) { sel.selectAllChildren(a); exec('unlink'); }
        } else if (a && range.collapsed) {
            a.setAttribute('href', href);
        } else if (range && !range.collapsed) {
            exec('createLink', href);
        } else {
            exec('insertHTML', `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(linkUrl.trim())}</a>&nbsp;`);
        }
        setMenu(null);
        scheduleSave();
        refreshState();
    };
    const removeLink = () => {
        const el = editorRef.current;
        restore();
        const range = selectionIn(el);
        const a = range && closestIn(range.startContainer, 'a[href]', el);
        if (a) { window.getSelection().selectAllChildren(a); exec('unlink'); }
        setBubble(null);
        scheduleSave();
    };

    // --- Insert menu (type "/" at the start of a line, or the + button)
    const caretBox = () => {
        const range = selectionIn(editorRef.current);
        const wrap = wrapRef.current;
        if (!range || !wrap) return { top: 40, left: 12 };
        let rect = range.getBoundingClientRect();
        if (!rect || (!rect.top && !rect.left)) {
            const line = lineOf(range.startContainer, editorRef.current) || editorRef.current;
            rect = line.getBoundingClientRect();
        }
        const w = wrap.getBoundingClientRect();
        return { top: rect.bottom - w.top + 6, left: Math.max(4, Math.min(rect.left - w.left, w.width - 280)) };
    };

    /** Text typed on the caret's line before the caret. */
    const textBeforeCaret = () => {
        const el = editorRef.current;
        const range = selectionIn(el);
        if (!range || !range.collapsed) return null;
        const line = lineOf(range.startContainer, el) || el;
        const pre = document.createRange();
        pre.setStart(line, 0);
        pre.setEnd(range.startContainer, range.startOffset);
        return { line, text: pre.toString() };
    };

    const updateSlash = () => {
        const t = textBeforeCaret();
        const m = t && t.line.tagName !== 'PRE' && /^\/([^\s/]{0,24})$/.exec(t.text.replace(/\u00a0/g, ' '));
        if (!m) { if (slash && slash.typed) setSlash(null); return; }
        const box = caretBox();
        setSlash((cur) => ({ query: m[1], index: cur && cur.query === m[1] ? cur.index : 0, typed: true, ...box }));
    };

    const openInsertMenu = () => {
        restore();
        setMenu(null);
        setSlash({ query: '', index: 0, typed: false, ...caretBox() });
    };

    /** Remove the "/query" the person typed to open the menu. */
    const removeSlashText = () => {
        const el = editorRef.current;
        const t = textBeforeCaret();
        if (!t || !t.text.startsWith('/')) return;
        const range = selectionIn(el);
        const walker = document.createTreeWalker(t.line, NodeFilter.SHOW_TEXT);
        let left = t.text.length;
        const cut = document.createRange();
        let started = false;
        let node;
        while (left > 0 && (node = walker.nextNode())) {
            const take = Math.min(left, node.nodeValue.length);
            if (!started) { cut.setStart(node, 0); started = true; }
            cut.setEnd(node, take);
            left -= take;
        }
        if (started) {
            cut.deleteContents();
            if (!t.line.textContent && t.line !== el && !t.line.querySelector('br')) t.line.appendChild(document.createElement('br'));
            const sel = window.getSelection();
            const r = document.createRange();
            r.setStart(t.line, 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        } else if (range) {
            // nothing to cut
        }
    };

    const insertNode = (node, caretTarget, selectAll = false) => {
        const el = editorRef.current;
        insertBlockAt(el, selectionIn(el) || savedRange.current, node);
        if (selectAll) {
            const r = document.createRange();
            r.selectNodeContents(caretTarget);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
        } else {
            placeCaret(caretTarget, true);
        }
    };

    const applyInsert = (item) => {
        const fromSlash = slash && slash.typed;
        setSlash(null);
        restore();
        if (fromSlash) removeSlashText();
        const el = editorRef.current;
        switch (item.id) {
            case 'h1': case 'h2': case 'h3': exec('formatBlock', `<${item.id}>`); break;
            case 'quote': exec('formatBlock', '<blockquote>'); break;
            case 'bullets': toggleBullets(); break;
            case 'numbers': exec('insertOrderedList'); break;
            case 'todo': toggleTodo(); break;
            case 'divider': {
                const hr = document.createElement('hr');
                const after = document.createElement('p');
                after.innerHTML = '<br>';
                insertNode(hr, hr);
                hr.after(after);
                placeCaret(after);
                break;
            }
            case 'callout-info': case 'callout-warn': case 'callout-tip': {
                const box = makeCallout(item.id.replace('callout-', ''));
                insertNode(box, box.firstChild);
                break;
            }
            case 'collapse': {
                const d = makeCollapse();
                insertNode(d, d.querySelector('summary'), true);
                break;
            }
            case 'code': {
                const pre = makeCode();
                insertNode(pre, pre.firstChild);
                break;
            }
            case 'snippets': {
                const r = selectionIn(el);
                pickerRange.current = r ? r.cloneRange() : savedRange.current;
                let html = '';
                if (r && !r.collapsed) { const box = document.createElement('div'); box.appendChild(r.cloneContents()); html = stripDisplayAttrs(box.innerHTML); }
                setSelectionHtml(html);
                setPicker('snippet');
                return;
            }
            case 'note-link': case 'date': {
                const r = selectionIn(el);
                pickerRange.current = r ? r.cloneRange() : savedRange.current;
                setPicker(item.id === 'date' ? 'date' : 'note');
                return;
            }
            default:
                if (item.snippet) {
                    insertHtml(fillPlaceholders(item.snippet.content && item.snippet.content.html, { note: noteTitle, workspace: workspaceName }));
                    return;
                }
                break;
        }
        liftLists(el);
        scheduleSave();
        refreshState();
    };

    /** Insert HTML at the caret: inline pieces go into the line, blocks go after it. */
    const insertHtml = (html) => {
        const el = editorRef.current;
        const range = selectionIn(el);
        const tpl = document.createElement('template');
        tpl.innerHTML = html;
        const nodes = Array.from(tpl.content.childNodes).filter((n) => n.nodeType !== 3 || n.nodeValue.trim());
        const isBlock = (n) => n.nodeType === 1 && /^(P|H1|H2|H3|UL|OL|DIV|DETAILS|PRE|BLOCKQUOTE|HR)$/.test(n.tagName);
        if (!nodes.length) return;
        if (nodes.some(isBlock)) {
            let prev = null;
            nodes.forEach((n) => {
                const node = isBlock(n) ? n : Object.assign(document.createElement('p'), {}).appendChild(n).parentNode;
                if (!prev) insertBlockAt(el, range, node);
                else prev.after(node);
                prev = node;
            });
            const after = document.createElement('p');
            after.innerHTML = '<br>';
            prev.after(after);
            placeCaret(after);
        } else if (range) {
            range.deleteContents();
            const frag = document.createDocumentFragment();
            nodes.forEach((n) => frag.appendChild(n));
            range.insertNode(frag);
            const r = document.createRange();
            r.setStartAfter(nodes[nodes.length - 1]);
            r.collapse(true);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
        }
        liftLists(el);
        decorateDates(el);
        scheduleSave();
        refreshState();
    };

    /** After a picker: put the caret back where it was and insert the HTML there. */
    const insertFromPicker = (html) => {
        const el = editorRef.current;
        setPicker(null);
        el.focus({ preventScroll: true });
        const saved = pickerRange.current;
        if (saved && el.contains(saved.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(saved);
        } else {
            placeCaret(el, true);
        }
        // Insert the nodes ourselves: insertHTML copies the page's computed styles onto them.
        const sel = window.getSelection();
        const range = selectionIn(el);
        if (range) {
            const tpl = document.createElement('template');
            tpl.innerHTML = html;
            const nodes = Array.from(tpl.content.childNodes);
            range.deleteContents();
            const frag = document.createDocumentFragment();
            nodes.forEach((n) => frag.appendChild(n));
            range.insertNode(frag);
            const last = nodes[nodes.length - 1];
            if (last) {
                const r = document.createRange();
                r.setStartAfter(last);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
            }
        }
        decorateDates(el);
        scheduleSave();
    };

    /** Enter inside code, callouts and collapsible sections. Returns true if handled. */
    const specialEnter = () => {
        const el = editorRef.current;
        const range = selectionIn(el);
        if (!range || !range.collapsed) return false;
        const pre = closestIn(range.startContainer, 'pre', el);
        if (pre) {
            // Browsers split <pre> on Enter; put a real newline in the code instead.
            const code = pre.querySelector('code') || pre;
            const before = document.createRange();
            before.setStart(code, 0);
            before.setEnd(range.startContainer, range.startOffset);
            const full = code.textContent.replace(/\u200b/g, '');
            const pos = before.toString().replace(/\u200b/g, '').length;
            const rest = full.slice(pos);
            if ((rest === '' || rest === '\n') && full.slice(0, pos).endsWith('\n')) {
                // Enter on an empty last line leaves the code block.
                code.textContent = full.slice(0, pos).replace(/\n+$/, '');
                const after = document.createElement('p');
                after.innerHTML = '<br>';
                pre.after(after);
                placeCaret(after);
            } else {
                // A newline at the very end only shows if another follows it.
                const next = full.slice(0, pos) + '\n' + (rest === '' ? '\n' : rest);
                code.textContent = next;
                const r = document.createRange();
                r.setStart(code.firstChild, pos + 1);
                r.collapse(true);
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(r);
            }
            return true;
        }
        const summary = closestIn(range.startContainer, 'summary', el);
        if (summary) {
            const details = summary.parentElement;
            details.setAttribute('open', '');
            let first = summary.nextElementSibling;
            if (!first) { first = document.createElement('p'); first.innerHTML = '<br>'; details.appendChild(first); }
            placeCaret(first);
            return true;
        }
        const line = lineOf(range.startContainer, el);
        const box = line && line.tagName === 'P' && line.parentElement && line.parentElement.matches('div.pn-callout, details') ? line.parentElement : null;
        if (box && !line.textContent.trim() && line === box.lastElementChild && box.children.length > (box.tagName === 'DETAILS' ? 2 : 1)) {
            // Enter on an empty last line leaves the callout or section.
            line.remove();
            const after = document.createElement('p');
            after.innerHTML = '<br>';
            box.after(after);
            placeCaret(after);
            return true;
        }
        return false;
    };

    // --- Typing
    const autoFormat = () => {
        // Markdown-style starts: "- " "* " "1. " "[] " "# " "## " "### " "> "
        const el = editorRef.current;
        const range = selectionIn(el);
        if (!range || !range.collapsed) return false;
        const blockEl = closestIn(range.startContainer, 'p,div:not(.pn-rte-content),h1,h2,h3', el) || el;
        if (closestIn(range.startContainer, 'li', el)) return false;
        const pre = document.createRange();
        pre.setStart(blockEl, 0);
        pre.setEnd(range.startContainer, range.startOffset);
        const typed = pre.toString();
        const actions = {
            '-': () => exec('insertUnorderedList'), '*': () => exec('insertUnorderedList'),
            '1.': () => exec('insertOrderedList'), '1)': () => exec('insertOrderedList'),
            '[]': toggleTodo, '[ ]': toggleTodo,
            '#': () => exec('formatBlock', '<h1>'), '##': () => exec('formatBlock', '<h2>'), '###': () => exec('formatBlock', '<h3>'),
            '>': () => exec('formatBlock', '<blockquote>'),
        };
        if (typed === '```' || typed === '---') {
            const line = closestIn(range.startContainer, 'p', el);
            if (line) { line.textContent = ''; line.appendChild(document.createElement('br')); placeCaret(line); }
            applyInsert({ id: typed === '```' ? 'code' : 'divider' });
            return true;
        }
        const act = actions[typed];
        if (!act) return false;
        // Apply the format first (so the line keeps its place), then remove the marker.
        act();
        const after = selectionIn(el);
        const line = after && (closestIn(after.startContainer, 'li,h1,h2,h3,blockquote,p', el) || el);
        if (line) {
            const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
            let left = typed.length;
            const cut = document.createRange();
            let started = false;
            let node;
            while (left > 0 && (node = walker.nextNode())) {
                const take = Math.min(left, node.nodeValue.length);
                if (!started) { cut.setStart(node, 0); started = true; }
                cut.setEnd(node, take);
                left -= take;
            }
            if (started) {
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(cut);
                exec('delete');
            }
        }
        return true;
    };

    const onKeyDown = (e) => {
        const mod = isMac ? e.metaKey : e.ctrlKey;
        const k = e.key.toLowerCase();
        if (slash) {
            const list = filterSlashItems(menuItems(), slash.query);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const n = list.length || 1;
                setSlash({ ...slash, index: (slash.index + (e.key === 'ArrowDown' ? 1 : n - 1)) % n });
                return;
            }
            if ((e.key === 'Enter' || e.key === 'Tab') && list.length) {
                e.preventDefault();
                applyInsert(list[Math.min(slash.index, list.length - 1)]);
                return;
            }
            if (e.key === 'Escape') { e.preventDefault(); setSlash(null); return; }
        }
        let handled = true;
        if (e.key === 'Escape' && menu) { setMenu(null); }
        else if (e.key === ' ' && !mod && !e.altKey && autoFormat()) { /* turned into a list or heading */ }
        else if (e.key === 'Tab' && !mod && !e.altKey) { indent(e.shiftKey); }
        else if (mod && e.altKey && ['1', '2', '3'].includes(e.code.replace('Digit', ''))) { setStyle(`H${e.code.replace('Digit', '')}`); }
        else if (mod && e.altKey && e.code === 'KeyH') { highlight(HIGHLIGHTS[0].color); }
        else if (mod && e.shiftKey && e.code === 'KeyN') { clearFormatting(); }
        else if (mod && !e.altKey && !e.shiftKey && k === 'b') { exec('bold'); }
        else if (mod && !e.altKey && !e.shiftKey && k === 'i') { exec('italic'); }
        else if (mod && !e.altKey && !e.shiftKey && k === 'u') { exec('underline'); }
        else if (mod && !e.altKey && !e.shiftKey && k === 'k') { openLink(); }
        else if (mod && !e.altKey && e.code === 'Digit1') { toggleTodo(); }
        else if (mod && !e.altKey && e.key === '.') { toggleBullets(); }
        else if (mod && !e.altKey && e.key === '/') { exec('insertOrderedList'); }
        else if (mod && !e.altKey && (e.key === '-' || e.code === 'Minus')) { exec('strikeThrough'); }
        else handled = false;

        if (handled) {
            e.preventDefault();
            liftLists(editorRef.current);
            scheduleSave();
            refreshState();
            return;
        }
        if (e.key === 'Enter' && !e.shiftKey && !mod && specialEnter()) {
            e.preventDefault();
            scheduleSave();
            return;
        }
        if (e.key === 'Enter' && !e.shiftKey) {
            // A new to-do line starts unticked.
            setTimeout(() => {
                const range = selectionIn(editorRef.current);
                const li = range && closestIn(range.startContainer, 'li', editorRef.current);
                if (li && li.parentElement.classList.contains('pn-todo') && !li.textContent.trim()) li.setAttribute('data-checked', 'false');
            }, 0);
        }
    };

    const onPaste = (e) => {
        const cd = e.clipboardData;
        if (!cd) return;
        e.preventDefault();
        const html = cd.getData('text/html');
        const text = cd.getData('text/plain');
        const range = selectionIn(editorRef.current);
        if (!html && looksLikeUrl(text)) {
            const href = normalizeUrl(text);
            if (range && !range.collapsed) exec('createLink', href);
            else exec('insertHTML', `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text.trim())}</a>&nbsp;`);
        } else if (html) {
            const clean = cleanPastedHtml(html);
            if (clean) exec('insertHTML', clean);
            else if (text) exec('insertText', text);
        } else if (text) {
            exec('insertText', text);
        }
        scheduleSave();
    };

    // Ticking a to-do works while just reading the note, as long as you can edit it.
    const onPointerDownContent = (e) => {
        // A link to another note opens on click; don't let the press focus the text first
        // (the toolbar appearing would move the link away from under the pointer).
        if (e.target.closest && e.target.closest('a.pn-note-link') && document.activeElement !== editorRef.current) { e.preventDefault(); return; }
        const li = e.target.closest && e.target.closest('ul.pn-todo > li');
        if (!li || !editorRef.current.contains(li)) return;
        const r = li.getBoundingClientRect();
        if (e.clientX > r.left + 2) return; // only the box, which sits left of the text
        e.preventDefault();
        if (!editable) return;
        li.setAttribute('data-checked', li.getAttribute('data-checked') === 'true' ? 'false' : 'true');
        scheduleSave();
        if (!editorRef.current.contains(document.activeElement)) flush();
    };

    const onClickContent = (e) => {
        const noteLink = e.target.closest && e.target.closest('a.pn-note-link');
        if (noteLink) {
            e.preventDefault();
            if (timer.current) flush();
            navigate({ ws: noteLink.getAttribute('data-ws'), folder: Number(noteLink.getAttribute('data-folder')), note: Number(noteLink.getAttribute('data-note')) });
            return;
        }
        const summary = e.target.closest && e.target.closest('summary');
        if (summary && editable && editorRef.current.contains(summary)) {
            // Clicking the title edits it; the arrow at its left opens and closes the section.
            const r = summary.getBoundingClientRect();
            if (e.clientX > r.left + 22) e.preventDefault();
            else setTimeout(scheduleSave, 0);
            return;
        }
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a) return;
        // Read-only text or Ctrl/Cmd+click: open the link. Otherwise the caret goes there
        // and the link bubble offers Open / Edit / Remove.
        if (!editable || e.ctrlKey || e.metaKey) {
            e.preventDefault();
            window.open(a.href, '_blank', 'noopener');
        }
    };

    // --- Toolbar
    const currentStyle = STYLES.find((s) => s.tag === state.style) || STYLES[0];
    const showBar = editable && (focused || (isEditMode && !isMobile));
    const phoneBar = isMobile && focused;

    const styleGroup = (
                <div className="pn-rte-group">
                    <Btn wide label={__('Text style', 'professional-notebook')} active={menu === 'style'} onClick={() => setMenu(menu === 'style' ? null : 'style')} className="pn-rte-style">
                        <span>{currentStyle.label}</span>{I.chevron}
                    </Btn>
                    {menu === 'style' && (
                        <div className="pn-rte-pop" role="menu">
                            {STYLES.map((s) => (
                                <button key={s.tag} type="button" role="menuitem" onPointerDown={keep} onMouseDown={keep} onClick={run(() => setStyle(s.tag))}
                                    className={`pn-rte-menuitem pn-rte-style-${s.tag.toLowerCase()}${state.style === s.tag ? ' is-active' : ''}`}>
                                    <span>{s.label}</span>{s.keys && <kbd>{s.keys}</kbd>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
    );

    const toolbar = showBar && (
        <div
            ref={barRef}
            className={`pn-rte-toolbar pn-hide-print${phoneBar ? ' is-phone' : ''}`}
            role="toolbar"
            aria-label={__('Text formatting', 'professional-notebook')}
            style={phoneBar && kbTop !== null ? { top: `${kbTop}px` } : undefined}
        >
            <div className="pn-rte-row">
                <Btn icon={I.undo} label={__('Undo', 'professional-notebook')} keys={`${MOD}Z`} disabled={focused && !state.undo} onClick={run(() => exec('undo'))} />
                <Btn icon={I.redo} label={__('Redo', 'professional-notebook')} keys={isMac ? `${MOD}${SHIFT}Z` : `${MOD}Y`} disabled={focused && !state.redo} onClick={run(() => exec('redo'))} />
                <Sep />
                <Btn icon={I.plus} label={__('Insert', 'professional-notebook')} keys="/" active={!!slash} onClick={(e) => { e.preventDefault(); if (slash) setSlash(null); else openInsertMenu(); }} />
                {!phoneBar && <>{styleGroup}<Sep /></>}
                <Btn icon={I.bold} label={__('Bold', 'professional-notebook')} keys={`${MOD}B`} active={state.bold} onClick={run(() => exec('bold'))} />
                <Btn icon={I.italic} label={__('Italic', 'professional-notebook')} keys={`${MOD}I`} active={state.italic} onClick={run(() => exec('italic'))} />
                <Btn icon={I.underline} label={__('Underline', 'professional-notebook')} keys={`${MOD}U`} active={state.underline} onClick={run(() => exec('underline'))} />
                <Btn icon={I.strike} label={__('Strikethrough', 'professional-notebook')} keys={`${MOD}-`} active={state.strike} onClick={run(() => exec('strikeThrough'))} />
                <div className="pn-rte-group pn-rte-split">
                    <Btn icon={<span className="pn-rte-swatch-icon">{I.highlight}<i style={{ background: HIGHLIGHTS[0].color }} /></span>} label={__('Highlight', 'professional-notebook')} keys={`${MOD}${ALT}H`} onClick={run(() => highlight(HIGHLIGHTS[0].color))} />
                    <Btn icon={I.chevron} label={__('Highlight colours', 'professional-notebook')} className="pn-rte-caret" active={menu === 'highlight'} onClick={() => setMenu(menu === 'highlight' ? null : 'highlight')} />
                    {menu === 'highlight' && (
                        <div className="pn-rte-pop pn-rte-swatches" role="menu">
                            {HIGHLIGHTS.map((h) => (
                                <button key={h.color} type="button" role="menuitem" title={h.label} aria-label={h.label} onPointerDown={keep} onMouseDown={keep} onClick={run(() => highlight(h.color))} className="pn-rte-swatch" style={{ background: h.color }} />
                            ))}
                            <button type="button" role="menuitem" onPointerDown={keep} onMouseDown={keep} onClick={run(() => highlight(null))} className="pn-rte-swatch is-none" title={__('No highlight', 'professional-notebook')} aria-label={__('No highlight', 'professional-notebook')} />
                        </div>
                    )}
                </div>
                <div className="pn-rte-group">
                    <Btn icon={I.color} label={__('Text colour', 'professional-notebook')} active={menu === 'color'} onClick={() => setMenu(menu === 'color' ? null : 'color')} />
                    {menu === 'color' && (
                        <div className="pn-rte-pop pn-rte-swatches" role="menu">
                            {TEXT_COLORS.map((c) => (
                                <button key={c.color} type="button" role="menuitem" title={c.label} aria-label={c.label} onPointerDown={keep} onMouseDown={keep} onClick={run(() => textColor(c.color))} className="pn-rte-swatch is-text" style={{ color: c.color }}>A</button>
                            ))}
                            <button type="button" role="menuitem" onPointerDown={keep} onMouseDown={keep} onClick={run(() => textColor(null))} className="pn-rte-swatch is-text" title={__('Automatic', 'professional-notebook')} aria-label={__('Automatic', 'professional-notebook')}>A</button>
                        </div>
                    )}
                </div>
                <Sep />
                <Btn icon={I.bullets} label={__('Bullets', 'professional-notebook')} keys={`${MOD}.`} active={state.ul} onClick={run(toggleBullets)} />
                <Btn icon={I.numbers} label={__('Numbering', 'professional-notebook')} keys={`${MOD}/`} active={state.ol} onClick={run(() => exec('insertOrderedList'))} />
                <Btn icon={I.todo} label={__('To-do checkbox', 'professional-notebook')} keys={`${MOD}1`} active={state.todo} onClick={run(toggleTodo)} />
                {phoneBar && <><Sep />{styleGroup}</>}
                <Btn icon={I.outdent} label={__('Decrease indent', 'professional-notebook')} keys={`${SHIFT}Tab`} disabled={focused && !state.inList} onClick={run(() => indent(true))} />
                <Btn icon={I.indent} label={__('Increase indent', 'professional-notebook')} keys="Tab" onClick={run(() => indent(false))} />
                <Sep />
                <div className="pn-rte-group">
                    <Btn icon={I.link} label={__('Link', 'professional-notebook')} keys={`${MOD}K`} active={menu === 'link'} onClick={(e) => { e.preventDefault(); openLink(); }} />
                    {menu === 'link' && (
                        <form className="pn-rte-pop pn-rte-linkbox" onSubmit={applyLink}>
                            <input ref={linkInputRef} type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                                value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setMenu(null); savedRange.current = linkRange.current; restore(); } }}
                                onBlur={onBlur}
                                placeholder={__('Paste or type a link', 'professional-notebook')} aria-label={__('Link address', 'professional-notebook')} />
                            <button type="submit" className="pn-rte-btn is-primary" aria-label={__('Apply link', 'professional-notebook')} title={__('Apply link', 'professional-notebook')}>{I.done}</button>
                        </form>
                    )}
                </div>
                <div className="pn-rte-group">
                    <Btn icon={state.align === 'center' ? I.alignCenter : state.align === 'right' ? I.alignRight : I.alignLeft} label={__('Alignment', 'professional-notebook')} active={menu === 'align'} onClick={() => setMenu(menu === 'align' ? null : 'align')} />
                    {menu === 'align' && (
                        <div className="pn-rte-pop pn-rte-inline" role="menu">
                            <Btn icon={I.alignLeft} label={__('Align left', 'professional-notebook')} active={state.align === 'left' || state.align === 'start'} onClick={run(() => align('left'))} />
                            <Btn icon={I.alignCenter} label={__('Center', 'professional-notebook')} active={state.align === 'center'} onClick={run(() => align('center'))} />
                            <Btn icon={I.alignRight} label={__('Align right', 'professional-notebook')} active={state.align === 'right'} onClick={run(() => align('right'))} />
                        </div>
                    )}
                </div>
                <Btn icon={I.clear} label={__('Clear formatting', 'professional-notebook')} keys={`${MOD}${SHIFT}N`} onClick={run(clearFormatting)} />
                {phoneBar && (
                    <>
                        <Sep />
                        <Btn icon={I.done} label={__('Done', 'professional-notebook')} className="is-primary pn-rte-done" onClick={() => { flush(); editorRef.current.blur(); }} />
                    </>
                )}
            </div>
        </div>
    );

    return (
        <div ref={wrapRef} className={`pn-rte${focused ? ' is-focused' : ''}${editable ? ' is-editable' : ''}`}>
            <style>{rteStyles + textInsertStyles + snippetStyles}</style>
            {toolbar}
            <div
                ref={editorRef}
                className={`pn-rte-content${empty ? ' is-empty' : ''}`}
                contentEditable={editable}
                suppressContentEditableWarning={true}
                role={editable ? 'textbox' : undefined}
                aria-multiline={editable ? 'true' : undefined}
                aria-label={__('Text', 'professional-notebook')}
                data-placeholder={__('Click here and start typing…', 'professional-notebook')}
                spellCheck={editable}
                onFocus={editable ? onFocus : undefined}
                onBlur={editable ? onBlur : undefined}
                onInput={editable ? () => { scheduleSave(); updateSlash(); } : undefined}
                onKeyDown={editable ? onKeyDown : undefined}
                onPaste={editable ? onPaste : undefined}
                onKeyUp={editable ? refreshState : undefined}
                onMouseUp={editable ? refreshState : undefined}
                onPointerDown={onPointerDownContent}
                onClick={onClickContent}
            />
            {focused && bubble && menu !== 'link' && (
                <div className="pn-rte-bubble pn-hide-print" style={{ top: bubble.top, left: bubble.left }} onPointerDown={keep} onMouseDown={keep}>
                    <a href={bubble.href} target="_blank" rel="noopener noreferrer" className="pn-rte-bubble-url">{I.open}<span>{bubble.href.replace(/^https?:\/\/(www\.)?/, '')}</span></a>
                    <button type="button" onClick={openLink}>{__('Edit', 'professional-notebook')}</button>
                    <button type="button" onClick={removeLink}>{__('Remove', 'professional-notebook')}</button>
                </div>
            )}
            {focused && slash && (() => {
                const list = filterSlashItems(menuItems(), slash.query);
                const style = phoneBar && kbTop !== null ? { top: Math.max(8, kbTop - 312) } : { top: slash.top, left: slash.left };
                return (
                    <div className={`pn-slash pn-hide-print${phoneBar ? ' is-phone' : ''}`} style={style} role="listbox" aria-label={__('Insert', 'professional-notebook')} onPointerDown={keep} onMouseDown={keep}>
                        {list.length === 0 && <div className="pn-slash-empty">{__('Nothing matches. Keep typing, or press Esc.', 'professional-notebook')}</div>}
                        {list.map((it, i) => (
                            <button key={it.id} type="button" role="option" aria-selected={i === slash.index}
                                className={`pn-slash-item${i === slash.index ? ' is-active' : ''}`}
                                ref={(b) => { if (b && i === slash.index && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }}
                                onClick={() => applyInsert(it)}>
                                <span className="pn-slash-icon" aria-hidden="true">{it.icon}</span>{it.label}
                            </button>
                        ))}
                    </div>
                );
            })()}
            {picker === 'note' && (
                <NotePicker workspaceId={workspaceId} onClose={() => setPicker(null)} onPick={(n) => insertFromPicker(noteLinkHtml(String(workspaceId), n))} />
            )}
            {picker === 'snippet' && (
                <SnippetPicker workspaceId={workspaceId} selectionHtml={selectionHtml} onClose={() => setPicker(null)}
                    onPick={(sn) => {
                        setPicker(null);
                        const el = editorRef.current;
                        el.focus({ preventScroll: true });
                        const saved = pickerRange.current;
                        const sel = window.getSelection();
                        if (saved && el.contains(saved.commonAncestorContainer)) { sel.removeAllRanges(); sel.addRange(saved); if (!saved.collapsed) { const r = saved.cloneRange(); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); } } else placeCaret(el, true);
                        insertHtml(fillPlaceholders(sn.content && sn.content.html, { note: noteTitle, workspace: workspaceName }));
                    }} />
            )}
            {picker === 'date' && <DatePicker onClose={() => setPicker(null)} onPick={(iso) => insertFromPicker(dateChipHtml(iso))} />}
            {phoneBar && <div className="pn-rte-phone-spacer" aria-hidden="true" />}
        </div>
    );
};

export const rteStyles = `
.pn-rte { position: relative; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; margin-bottom: 10px; transition: border-color .15s, box-shadow .15s; }
.pn-rte.is-editable:hover { border-color: #cbd5e1; }
.pn-rte.is-focused { border-color: color-mix(in srgb, var(--pn-accent, #0369a1) 55%, #e2e8f0); box-shadow: 0 0 0 3px color-mix(in srgb, var(--pn-accent, #0369a1) 14%, transparent); }
.pn-rte-content { padding: 18px 22px; min-height: 120px; outline: none; color: #334155; line-height: 1.6; font-size: 16px; overflow-wrap: anywhere; cursor: default; }
.pn-rte.is-editable .pn-rte-content { cursor: text; }
.pn-rte-content.is-empty::before { content: attr(data-placeholder); color: #94a3b8; pointer-events: none; position: absolute; }
.pn-rte-content > :first-child { margin-top: 0; }
.pn-rte-content > :last-child { margin-bottom: 0; }
.pn-rte-content p { margin: 0 0 .6em; }
.pn-rte-content h1 { font-size: 1.75em; line-height: 1.25; margin: .6em 0 .35em; color: #0f172a; }
.pn-rte-content h2 { font-size: 1.4em; line-height: 1.3; margin: .6em 0 .35em; color: #0f172a; }
.pn-rte-content h3 { font-size: 1.15em; line-height: 1.35; margin: .6em 0 .3em; color: #0f172a; }
.pn-rte-content blockquote { margin: .6em 0; padding: 2px 0 2px 14px; border-left: 3px solid color-mix(in srgb, var(--pn-accent, #0369a1) 55%, #cbd5e1); color: #475569; font-style: italic; }
/* Lists: set every property themes like to change, so bullets line up the same in any theme. */
.pn-rte-content ul, .pn-rte-content ol { margin: 0 0 .6em !important; padding: 0 0 0 1.4em !important; line-height: inherit !important; list-style-position: outside !important; }
.pn-rte-content ul { list-style-type: disc !important; }
.pn-rte-content ol { list-style-type: decimal !important; }
.pn-rte-content li > ul { list-style-type: circle !important; }
.pn-rte-content li { margin: .15em 0 !important; padding: 0 !important; list-style: inherit !important; line-height: inherit !important; }
.pn-rte-content ul:not(.pn-todo) > li::before, .pn-rte-content ol > li::before { content: none !important; }
.pn-rte-content li > ul, .pn-rte-content li > ol { margin: .15em 0 !important; }
/* Empty bullets are places to fill in: editors see them, readers don't. */
.pn-rte:not(.is-editable) .pn-rte-content li:is(:empty, :has(> br:only-child)) { display: none; }
.pn-rte-content a { color: var(--pn-accent-ink, #0369a1); text-decoration: underline; text-underline-offset: 2px; }
.pn-rte-content ul.pn-todo { list-style: none !important; padding-left: 1.9em !important; }
.pn-rte-content ul.pn-todo > li { list-style: none !important; }
.pn-rte-content ul.pn-todo > li { position: relative; }
.pn-rte-content ul.pn-todo > li::before { content: ''; position: absolute; left: -1.75em; top: .22em; width: 1.1em; height: 1.1em; border: 2px solid #94a3b8; border-radius: 4px; background: #fff; box-sizing: border-box; cursor: pointer; }
.pn-rte-content ul.pn-todo > li[data-checked="true"]::before { background: var(--pn-accent, #0369a1) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='20 6 9 17 4 12'/%3E%3C/svg%3E") center / 80% no-repeat; border-color: var(--pn-accent, #0369a1); }
.pn-rte-content ul.pn-todo > li[data-checked="true"] { color: #94a3b8; text-decoration: line-through; }
.pn-rte:not(.is-editable) ul.pn-todo > li::before { cursor: default; }

.pn-rte-toolbar { position: sticky; top: calc(var(--pn-sticky-top, 0px) + 74px); z-index: 30; background: #f8fafc; border-bottom: 1px solid #e2e8f0; border-radius: 10px 10px 0 0; padding: 6px 8px; }
.pn-rte-row { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; }
.pn-rte-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-width: 34px; height: 34px; padding: 0 7px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: #334155; font: inherit; font-size: 14px; cursor: pointer; flex-shrink: 0; }
.pn-rte-btn:hover:not(:disabled) { background: #e2e8f0; }
.pn-rte-btn.is-active { background: color-mix(in srgb, var(--pn-accent, #0369a1) 16%, white); color: color-mix(in srgb, var(--pn-accent, #0369a1) 80%, black); border-color: color-mix(in srgb, var(--pn-accent, #0369a1) 30%, white); }
.pn-rte-btn:disabled { opacity: .35; cursor: default; }
.pn-rte-btn.is-primary { background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff); }
.pn-rte-btn.is-wide { min-width: 128px; justify-content: space-between; font-weight: 600; background: #fff; border-color: #e2e8f0; }
.pn-rte-sep { width: 1px; height: 22px; background: #e2e8f0; margin: 0 4px; flex-shrink: 0; }
.pn-rte-group { position: relative; display: inline-flex; flex-shrink: 0; }
.pn-rte-split .pn-rte-btn:first-child { border-radius: 7px 0 0 7px; padding-right: 3px; }
.pn-rte-split .pn-rte-caret { min-width: 18px; padding: 0 3px; border-radius: 0 7px 7px 0; }
.pn-rte-swatch-icon { position: relative; display: inline-flex; flex-direction: column; align-items: center; }
.pn-rte-swatch-icon i { display: block; width: 16px; height: 4px; border-radius: 2px; margin-top: 1px; }
.pn-rte-pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 40; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; box-shadow: 0 12px 28px -10px rgba(15,23,42,.35); padding: 6px; min-width: 240px; }
.pn-rte-menuitem { display: flex; width: 100%; white-space: nowrap; align-items: center; justify-content: space-between; gap: 16px; padding: 8px 10px; border: none; background: none; border-radius: 7px; cursor: pointer; color: #334155; text-align: left; font: inherit; font-size: 15px; }
.pn-rte-menuitem:hover, .pn-rte-menuitem.is-active { background: #f1f5f9; }
.pn-rte-menuitem kbd { font: 12px/1 ui-monospace, monospace; color: #64748b; background: none; }
.pn-rte-style-h1 span { font-size: 22px; font-weight: 700; }
.pn-rte-style-h2 span { font-size: 19px; font-weight: 700; }
.pn-rte-style-h3 span { font-size: 16px; font-weight: 700; }
.pn-rte-style-blockquote span { font-style: italic; border-left: 3px solid #cbd5e1; padding-left: 8px; }
.pn-rte-swatches, .pn-rte-inline { display: flex; gap: 6px; min-width: 0; }
.pn-rte-swatch { width: 30px; height: 30px; border-radius: 50%; border: 1px solid rgba(15,23,42,.12); cursor: pointer; padding: 0; flex-shrink: 0; }
.pn-rte-swatch.is-text { background: #fff; font-weight: 800; font-size: 16px; border-radius: 8px; }
.pn-rte-swatch.is-none { background: linear-gradient(135deg, #fff 45%, #ef4444 45%, #ef4444 55%, #fff 55%); }
.pn-rte-linkbox { display: flex; gap: 6px; min-width: 300px; align-items: center; }
.pn-rte-linkbox input { flex: 1; min-width: 0; height: 36px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px; font-size: 16px; }
.pn-rte-linkbox input:focus { outline: none; border-color: var(--pn-accent, #0369a1); }
.pn-rte-bubble { position: absolute; z-index: 35; display: flex; align-items: center; gap: 2px; background: #0f172a; color: #fff; border-radius: 10px; padding: 4px; box-shadow: 0 10px 24px -8px rgba(15,23,42,.5); max-width: 320px; font-size: 14px; }
.pn-rte-bubble a { display: inline-flex; align-items: center; gap: 6px; color: #bae6fd; padding: 6px 8px; min-width: 0; text-decoration: none; }
.pn-rte-bubble a span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 150px; }
.pn-rte-bubble button { background: none; border: none; color: #fff; padding: 6px 8px; border-radius: 6px; cursor: pointer; font: inherit; font-size: 14px; }
.pn-rte-bubble button:hover { background: rgba(255,255,255,.12); }

/* Phones: one scrolling row pinned right above the on-screen keyboard. */
.pn-rte-toolbar.is-phone { position: fixed; left: 0; right: 0; top: auto; bottom: 0; z-index: 100000; border-radius: 0; border-top: 1px solid #e2e8f0; border-bottom: none; padding: 6px 6px calc(6px + env(safe-area-inset-bottom)); background: rgba(248,250,252,.97); backdrop-filter: blur(8px); box-shadow: 0 -6px 18px -10px rgba(15,23,42,.3); }
.pn-rte-toolbar.is-phone[style*="top"] { bottom: auto; padding-bottom: 6px; }
.pn-rte-toolbar.is-phone .pn-rte-row { flex-wrap: nowrap; overflow-x: auto; overflow-y: visible; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
.pn-rte-toolbar.is-phone .pn-rte-row::-webkit-scrollbar { display: none; }
.pn-rte-toolbar.is-phone .pn-rte-btn { min-width: 42px; height: 42px; }
.pn-rte-toolbar.is-phone .pn-rte-btn.is-wide { min-width: 120px; }
.pn-rte-toolbar.is-phone .pn-rte-group { position: static; }
.pn-rte-toolbar.is-phone .pn-rte-pop { position: absolute; top: auto; bottom: calc(100% + 6px); left: 8px; right: 8px; }
.pn-rte-toolbar.is-phone .pn-rte-swatches, .pn-rte-toolbar.is-phone .pn-rte-inline { justify-content: center; }
.pn-rte-toolbar.is-phone .pn-rte-linkbox { min-width: 0; }
.pn-rte-toolbar.is-phone .pn-rte-done { position: sticky; right: 0; margin-left: auto; box-shadow: -10px 0 10px -4px rgba(248,250,252,.95); }
.pn-rte-phone-spacer { height: 64px; }
body.pn-text-editing .pn-fab { display: none !important; }

@media print { .pn-rte { border: none; } .pn-rte-content { padding: 0; } }
`;

export default RichTextBlock;
