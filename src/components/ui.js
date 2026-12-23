/**
 * Shared UI pieces: the app's stylesheet, sheets/dialogs, action menus and icons.
 * Colors come from CSS variables so each workspace's theme color flows through:
 * --pn-accent (workspace color) and --pn-accent-text (readable text on it).
 */
import { __ } from '@wordpress/i18n';
import { useState, useEffect, useRef, createPortal } from '@wordpress/element';

// ---------- Icons (inline SVG, inherit currentColor) ----------
const svg = (d, size = 20, extra = {}) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...extra}>{d}</svg>
);
/** Workspace roles as the app names them (stored values stay Professional Notebook's). */
/* ---------- Colours that stay readable (WCAG 2.1 AA, #52) ---------- */
const hexRgb = (hex) => {
    let h = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (h.length !== 6) return null;
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
};
const lum = (rgb) => {
    const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** White or dark text on a colour: white while it reads at 4.5:1, else whichever reads better. */
export const contrastText = (hex) => {
    const rgb = hexRgb(hex);
    if (!rgb) return '#ffffff';
    const white = ratio(rgb, [255, 255, 255]);
    return white >= 4.5 || white >= ratio(rgb, [15, 23, 42]) ? '#ffffff' : '#0f172a';
};
/** The colour darkened just enough to be read as text on the app's light greys (4.5:1 on #f1f5f9). */
export const inkOf = (hex) => {
    let rgb = hexRgb(hex);
    if (!rgb) return '#0369a1';
    for (let i = 0; i < 40 && ratio(rgb, [241, 245, 249]) < 4.5; i++) rgb = rgb.map(v => Math.round(v * 0.92));
    return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
};
/** CSS variables for an accent colour: the colour, text on it, and text in it. */
export const accentVars = (hex) => ({ '--pn-accent': hex, '--pn-accent-text': contrastText(hex), '--pn-accent-ink': inkOf(hex) });

export const roleLabel = (role) => ({
    owner: __('Workspace owner', 'professional-notebook'),
    organizer: __('Manager', 'professional-notebook'),
    user: __('Editor', 'professional-notebook'),
    contributor: __('Contributor', 'professional-notebook'),
    viewer: __('Viewer', 'professional-notebook'),
})[role] || '';

export const Icon = {
    back: (s) => svg(<polyline points="15 18 9 12 15 6" />, s),
    chevron: (s) => svg(<polyline points="9 18 15 12 9 6" />, s),
    more: (s) => svg(<><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></>, s),
    close: (s) => svg(<><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>, s),
    plus: (s) => svg(<><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>, s),
    users: (s) => svg(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>, s),
    user: (s) => svg(<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></>, s),
    search: (s) => svg(<><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></>, s),
    home: (s) => svg(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" /></>, s),
    grid: (s) => svg(<><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>, s),
};

// ---------- Hooks ----------
export const useIsMobile = (breakpoint = 768) => {
    const [w, setW] = useState(window.innerWidth);
    useEffect(() => {
        const on = () => setW(window.innerWidth);
        window.addEventListener('resize', on);
        return () => window.removeEventListener('resize', on);
    }, []);
    return w < breakpoint;
};

let openSheets = 0;
/** Locks page scroll while any sheet is open and closes the top one on Escape. */
const useSheetBehaviour = (onClose) => {
    const closeRef = useRef(onClose);
    closeRef.current = onClose;
    useEffect(() => {
        openSheets += 1;
        const prev = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        const myLevel = openSheets;
        const onKey = (e) => { if (e.key === 'Escape' && myLevel === openSheets) closeRef.current && closeRef.current(); };
        document.addEventListener('keydown', onKey);
        return () => {
            openSheets -= 1;
            if (openSheets === 0) document.documentElement.style.overflow = prev;
            document.removeEventListener('keydown', onKey);
        };
    }, []);
};

/**
 * A dialog: slides up from the bottom on phones, centered on larger screens.
 * Closes on Escape and on a tap outside.
 */
const themeVars = () => {
    const root = document.querySelector('.pn-ws') || document.querySelector('.pn-app-container');
    if (!root) return {};
    const cs = window.getComputedStyle(root);
    return { '--pn-accent': cs.getPropertyValue('--pn-accent').trim() || '#0369a1', '--pn-accent-text': cs.getPropertyValue('--pn-accent-text').trim() || '#fff', '--pn-accent-ink': cs.getPropertyValue('--pn-accent-ink').trim() || '#0369a1' };
};

export const Sheet = ({ title, onClose, children, wide = false, className = '' }) => {
    useSheetBehaviour(onClose);
    const [vars] = useState(themeVars);
    // Rendered at the end of <body> so no transformed parent can trap the fixed overlay.
    return createPortal(
        <div className="pn-app-container pn-portal" style={vars}>
        <div className="pn-sheet-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`pn-sheet ${wide ? 'pn-sheet-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
                <div className="pn-sheet-grip" aria-hidden="true" />
                {title && (
                    <div className="pn-sheet-head">
                        <h3>{title}</h3>
                        <button type="button" className="pn-icon-btn" onClick={onClose} aria-label={__('Close', 'professional-notebook')}>{Icon.close(20)}</button>
                    </div>
                )}
                <div className="pn-sheet-body">{children}</div>
            </div>
        </div>
        </div>,
        document.body
    );
};

/**
 * "More" button that opens a list of actions: a dropdown on desktop,
 * a bottom sheet with large rows on phones.
 * items: [{ label, icon, onClick, danger, hidden }]
 */
export const ActionMenu = ({ items, label, isMobile, buttonClass = 'pn-icon-btn', align = 'right', title }) => {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);
    const visible = items.filter((i) => i && !i.hidden);

    useEffect(() => {
        if (!open || isMobile) return;
        const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('touchstart', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('touchstart', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [open, isMobile]);

    if (!visible.length) return null;
    const run = (item) => (e) => { e.stopPropagation(); setOpen(false); item.onClick(); };

    return (
        <div className="pn-menu-wrap" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
            <button type="button" className={buttonClass} aria-haspopup="menu" aria-expanded={open} aria-label={label || __('More actions', 'professional-notebook')} title={label || __('More actions', 'professional-notebook')} onClick={() => setOpen(!open)}>
                {Icon.more(20)}
            </button>
            {open && !isMobile && (
                <div className={`pn-menu pn-menu-${align}`} role="menu">
                    {visible.map((item, i) => (
                        <button type="button" role="menuitem" key={i} className={`pn-menu-item ${item.danger ? 'is-danger' : ''}`} onClick={run(item)}>
                            {item.icon && <span className="pn-menu-icon" aria-hidden="true">{item.icon}</span>}{item.label}
                        </button>
                    ))}
                </div>
            )}
            {open && isMobile && (
                <Sheet title={title} onClose={() => setOpen(false)}>
                    <div className="pn-action-list" role="menu">
                        {visible.map((item, i) => (
                            <button type="button" role="menuitem" key={i} className={`pn-action-row ${item.danger ? 'is-danger' : ''}`} onClick={run(item)}>
                                {item.icon && <span className="pn-menu-icon" aria-hidden="true">{item.icon}</span>}{item.label}
                            </button>
                        ))}
                    </div>
                </Sheet>
            )}
        </div>
    );
};

// ---------- Stylesheet ----------
export const uiStyles = `
/* Organize blocks (Links, Contacts), Add block sheet, search, unknown blocks */
.pn-org-block { border: 1px solid var(--pn-line, #e2e8f0); border-radius: 8px; padding: 14px 16px; background: #fff; text-align: left; }
.pn-org-title { margin: 0 0 10px !important; color: #475569 !important; font-size: 12px !important; text-transform: uppercase; letter-spacing: .05em; }
.pn-org-title-input { width: 100%; margin: 0 0 10px; padding: 4px 0; border: none; border-bottom: 1px dashed #cbd5e1; background: transparent; outline: none; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #475569; }
.pn-org-empty { margin: 4px 0 8px; color: #475569; font-size: 14px; }
.pn-org-group + .pn-org-group { margin-top: 10px; }
.pn-org-group-head { font-size: 12px; font-weight: 700; color: #334155; background: #f1f5f9; padding: 5px 8px; border-radius: 4px; margin-bottom: 4px; }
.pn-org-list { list-style: none; margin: 0 !important; padding: 0 !important; }
/* Theme guard: themes style every ul/ol/li in page content (Divi adds bullets and
   "padding: 0 0 23px 1em"). The app's own lists are bare, whatever the theme says. */
:is(.pn-org-list, .pn-board-cards, .pn-album-list, .pn-file-list, .pn-doc-list, .pn-comment-list, .pn-pref-list, .pn-wiz-steps, .pn-pages-list, .pn-search-results, .pn-tpl-grid, .pn-upcoming-list, .pn-folder-nav, .pn-portal-nav, .pn-mention-menu, .pn-trash-list) { list-style: none !important; }
:is(.pn-board-cards, .pn-album-list, .pn-file-list, .pn-wiz-steps, .pn-pages-list, .pn-tpl-grid, .pn-upcoming-list, .pn-folder-nav, .pn-portal-nav) { padding: 0 !important; }
:is(.pn-org-list, .pn-board-cards, .pn-album-list, .pn-file-list, .pn-doc-list, .pn-comment-list, .pn-pref-list, .pn-wiz-steps, .pn-pages-list, .pn-search-results, .pn-tpl-grid, .pn-upcoming-list, .pn-folder-nav, .pn-portal-nav, .pn-mention-menu, .pn-trash-list) > li { list-style: none !important; margin-left: 0 !important; padding-left: 0 !important; }
:is(.pn-org-list, .pn-board-cards, .pn-album-list, .pn-file-list, .pn-doc-list, .pn-comment-list, .pn-pref-list, .pn-search-results, .pn-tpl-grid, .pn-upcoming-list, .pn-folder-nav, .pn-portal-nav, .pn-mention-menu, .pn-trash-list) > li::before { content: none !important; }
.pn-org-row { display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid #f1f5f9; margin: 0 !important; }
.pn-org-row:last-child { border-bottom: none; }
.pn-link-tile { flex: 0 0 36px; width: 36px; height: 36px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; color: #fff; font-weight: 700; font-size: 17px; }
.pn-org-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pn-org-name { font-size: 16px; font-weight: 600; color: #0f172a; text-decoration: none; overflow-wrap: anywhere; }
a.pn-org-name { color: var(--pn-accent-ink, #0369a1); }
a.pn-org-name:hover { text-decoration: underline; }
.pn-org-meta { font-size: 13px; color: #475569; overflow-wrap: anywhere; }
.pn-org-add { margin-top: 10px; width: 100%; background: transparent; border: 1px dashed #cbd5e1; color: #475569; padding: 9px 10px; border-radius: 6px; cursor: pointer; font-weight: 700; font-size: 14px; }
.pn-org-add:hover { background: #f8fafc; }
.pn-meal-toggles { display: flex; flex-wrap: wrap; gap: 4px 14px; margin-bottom: 8px; }
.pn-meal-week { display: flex; flex-direction: column; gap: 4px; }
.pn-meal-day { display: grid; grid-template-columns: 110px 1fr; gap: 8px; align-items: start; padding: 6px 4px; border-bottom: 1px solid #f1f5f9; }
.pn-meal-day.is-today { background: #f0f9ff; border-radius: 8px; }
.pn-meal-dayname { font-weight: 700; font-size: 14px; color: #334155; padding-top: 6px; display: flex; flex-direction: column; }
.pn-meal-today { font-size: 11px; font-weight: 700; color: var(--pn-accent-ink, #0369a1); text-transform: uppercase; letter-spacing: .04em; }
.pn-meal-slots { display: flex; flex-wrap: wrap; gap: 6px; }
.pn-meal-slot { flex: 1 1 140px; display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 6px 8px; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; min-height: 38px; font-size: 14px; text-align: left; }
.pn-meal-slot.is-empty { border-style: dashed; color: #64748b; background: transparent; cursor: pointer; }
div.pn-meal-slot.is-empty { cursor: default; }
.pn-meal-kind { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #475569; font-weight: 700; }
.pn-meal-text { background: none; border: 0; padding: 0; font: inherit; color: var(--pn-ink, #0f172a); font-weight: 600; text-align: left; cursor: pointer; }
span.pn-meal-text { cursor: default; }
.pn-meal-recipe { background: none; border: 0; padding: 0; font-size: 12px; font-weight: 700; color: var(--pn-accent-ink, #0369a1); cursor: pointer; }
@media (max-width: 600px) { .pn-meal-day { grid-template-columns: 1fr; gap: 4px; } .pn-meal-dayname { padding-top: 0; flex-direction: row; gap: 8px; align-items: baseline; } }
.pn-board { display: flex; gap: 10px; overflow-x: auto; -webkit-overflow-scrolling: touch; padding-bottom: 4px; scroll-snap-type: x proximity; }
.pn-board-col { flex: 1 0 180px; max-width: 320px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px; display: flex; flex-direction: column; scroll-snap-align: start; }
.pn-board-col.is-last { background: #f0fdf4; }
.pn-board-col-head { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin-bottom: 6px; }
.pn-board-col-head h5 { margin: 0; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #334155; display: flex; align-items: center; gap: 6px; }
.pn-board-rename { min-height: 32px !important; font-size: 14px !important; padding: 4px 8px !important; }
.pn-board-cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; min-height: 8px; }
.pn-board-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 10px; box-shadow: 0 1px 2px rgba(15,23,42,.05); }
.pn-board-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; }
.pn-board-card-text { font-size: 14px; font-weight: 600; color: var(--pn-ink, #0f172a); word-break: break-word; }
.pn-board-col.is-last .pn-board-card-text { color: #475569; text-decoration: line-through; }
.pn-board-card-note { margin: 4px 0 0; font-size: 13px; color: #475569; }
.pn-board-card-meta { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; align-items: center; }
.pn-board-due { font-size: 12px; color: #475569; }
.pn-board-due.is-late { color: #b91c1c; font-weight: 700; }
.pn-board-next { margin-top: 6px; background: none; border: 0; padding: 2px 0; font-size: 12px; font-weight: 700; color: var(--pn-accent-ink, #0369a1); cursor: pointer; }
.pn-board-addcol { flex: 0 0 auto; align-self: flex-start; border: 1px dashed #cbd5e1; background: transparent; color: #475569; border-radius: 10px; padding: 10px 14px; font-weight: 700; cursor: pointer; }
@media print { .pn-board { flex-wrap: wrap; overflow: visible; } }
.pn-table-filter { margin: 0 0 8px; min-height: 36px !important; font-size: 14px !important; }
.pn-table-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; margin: 0 -4px; padding: 0 4px; }
.pn-table { width: 100%; border-collapse: collapse; font-size: 14px; }
.pn-table th, .pn-table td { border-bottom: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; vertical-align: middle; }
.pn-table th { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: #475569; white-space: nowrap; background: #f8fafc; }
.pn-table td.is-number, .pn-table th.is-number { text-align: right; }
.pn-table td.is-checkbox, .pn-table th.is-checkbox { text-align: center; width: 1%; }
.pn-th { display: inline-flex; align-items: center; gap: 2px; }
.pn-th-sort { background: none; border: 0; padding: 4px 2px; font: inherit; color: inherit; text-transform: inherit; letter-spacing: inherit; cursor: pointer; font-weight: 700; }
.pn-th-menu { width: 26px !important; height: 26px !important; min-height: 0 !important; }
.pn-th-add, .pn-td-del { width: 1%; text-align: center; }
.pn-cell-input { width: 100%; min-width: 80px; border: 1px solid transparent; border-radius: 6px; padding: 6px; font: inherit; background: transparent; color: inherit; }
.pn-cell-input:hover { border-color: #e2e8f0; }
.pn-cell-input:focus { border-color: var(--pn-accent, #0369a1); outline: none; background: #fff; }
td.is-number .pn-cell-input { text-align: right; min-width: 70px; }
.pn-cell-check { width: 18px; height: 18px; }
.pn-cell-text { display: block; padding: 6px 0; }
.pn-table tfoot td { border-bottom: 0; color: #334155; padding-top: 8px; }
.pn-field-error { color: #b91c1c; font-size: 13px; }
.pn-contact { padding: 10px 0; border-bottom: 1px solid #f1f5f9; margin: 0 !important; }
.pn-contact:last-child { border-bottom: none; }
.pn-contact-head { display: flex; align-items: center; gap: 10px; }
.pn-contact-details { display: flex; flex-direction: column; gap: 2px; margin-top: 4px; font-size: 14px; color: #334155; overflow-wrap: anywhere; }
.pn-contact-note { color: #475569; font-style: italic; }
.pn-contact-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.pn-chip-btn { display: inline-flex; align-items: center; gap: 4px; min-height: 34px; padding: 4px 12px; border: 1px solid #cbd5e1; border-radius: 999px; background: #fff; color: #334155 !important; font-size: 14px; font-weight: 600; text-decoration: none !important; }
.pn-chip-btn:hover { background: #f8fafc; border-color: #94a3b8; }
.pn-unknown-block { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; border: 1px dashed #f59e0b; border-radius: 8px; background: #fffbeb; color: #92400e; font-size: 14px; }
.pn-unknown-block code { font-size: 12px; color: #b45309; background: none; }
.pn-add-block-open { width: 100%; min-height: 48px; border: 1px dashed #94a3b8; border-radius: 10px; background: #f8fafc; color: #334155; font-size: 15px; font-weight: 700; cursor: pointer; }
.pn-add-block-open:hover { background: #f1f5f9; }
.pn-add-group + .pn-add-group { margin-top: 16px; }
.pn-add-group h4 { margin: 0 0 8px !important; font-size: 12px !important; text-transform: uppercase; letter-spacing: .05em; color: #475569 !important; }
.pn-tpl-gallery { display: flex; flex-direction: column; gap: 12px; }
.pn-tpl-filters { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
.pn-tpl-filters .pn-chip-btn { flex-shrink: 0; cursor: pointer; }
.pn-tpl-filters .pn-chip-btn.is-on { background: var(--pn-accent, #2563eb); border-color: var(--pn-accent, #2563eb); color: var(--pn-accent-text, #fff) !important; }
.pn-tpl-head { margin: 6px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #475569; }
.pn-tpl-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
.pn-tpl-card { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; width: 100%; height: 100%; padding: 14px; border: 1px solid #e2e8f0; border-radius: 12px; background: #fff; text-align: left; cursor: pointer; color: #0f172a; font-size: 15px; }
.pn-tpl-card:hover, .pn-tpl-card:focus-visible { border-color: #94a3b8; box-shadow: 0 2px 8px rgba(15,23,42,.08); }
.pn-tpl-card.is-blank { border-style: dashed; }
.pn-tpl-icon { font-size: 26px; line-height: 1.2; }
.pn-tpl-title { font-weight: 700; }
.pn-tpl-desc { color: #475569; font-size: 14px; line-height: 1.4; margin: 0; }
.pn-tpl-meta { color: #475569; font-size: 13px; margin: 0; }
.pn-tpl-note { color: #475569; font-size: 13px; margin: 4px 0; }
.pn-tpl-error { color: #b91c1c; font-size: 14px; margin: 4px 0; }
.pn-tpl-preview { display: flex; flex-direction: column; gap: 12px; }
.pn-tpl-back { align-self: flex-start; }
.pn-tpl-preview-head { display: flex; gap: 14px; align-items: flex-start; }
.pn-tpl-preview-head .pn-tpl-icon { font-size: 40px; }
.pn-tpl-preview-head h4 { margin: 0 0 4px; font-size: 20px; }
.pn-tpl-pages { margin: 0; padding-left: 22px; display: flex; flex-direction: column; gap: 8px; }
.pn-tpl-pages ul { list-style: none; margin: 4px 0 0; padding: 0; color: #475569; font-size: 14px; }
.pn-tpl-icons { display: flex; flex-wrap: wrap; gap: 6px; }
.pn-tpl-icons button { width: 40px; height: 40px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; font-size: 20px; cursor: pointer; }
.pn-tpl-icons button.is-on { border-color: var(--pn-accent, #2563eb); box-shadow: 0 0 0 2px var(--pn-accent, #2563eb); }
.pn-tpl-field { display: flex; gap: 6px; align-items: center; }
.pn-tpl-field-btn { display: flex; align-items: center; gap: 8px; text-align: left; cursor: pointer; }
.pn-tpl-field-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
.pn-tpl-field-more { color: var(--pn-accent, #2563eb); font-size: 13px; font-weight: 600; flex-shrink: 0; }
.pn-date-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid #f1f5f9; }
.pn-date-row.is-past { opacity: .65; }
.pn-date-badge { flex-shrink: 0; width: 46px; border: 1px solid #e2e8f0; border-radius: 9px; overflow: hidden; text-align: center; background: #fff; line-height: 1.1; }
.pn-date-badge-m { display: block; background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff); font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 2px 0; }
.pn-date-badge-d { display: block; font-size: 19px; font-weight: 800; color: #0f172a; padding: 3px 0 4px; }
.pn-soon-pill { flex-shrink: 0; background: #fef3c7; color: #92400e; border-radius: 999px; padding: 2px 9px; font-size: 12px; font-weight: 700; }
.pn-dates-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pn-dates-past-toggle { margin-top: 8px; background: none; border: none; color: #475569; font-weight: 600; font-size: 14px; cursor: pointer; padding: 4px 0; }
.pn-upcoming-head { margin: 10px 0 4px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #475569; }
.pn-upcoming-list { list-style: none; margin: 0; padding: 0; }
.pn-upcoming-row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 4px; border: none; border-bottom: 1px solid #f1f5f9; background: none; text-align: left; cursor: pointer; color: #0f172a; font-size: 15px; }
.pn-upcoming-row:hover { background: #f8fafc; }
.pn-has-badge { position: relative; }
.pn-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: #dc2626; color: #fff; font-size: 11px; font-weight: 800; margin-left: 4px; }
.pn-icon-btn .pn-badge { position: absolute; top: 2px; right: 0; margin: 0; }
.pn-comments { margin-top: 28px; padding-top: 18px; border-top: 1px solid var(--pn-line, #e2e8f0); }
.pn-comments-title { margin: 0 0 12px; font-size: 17px; color: #0f172a; }
.pn-comment-list { list-style: none; margin: 0 0 12px !important; padding: 0 !important; display: flex; flex-direction: column; gap: 14px; }
.pn-comment { display: flex; gap: 10px; align-items: flex-start; }
.pn-comment.is-for-me .pn-comment-body { background: #fffbeb; border-color: #fcd34d; }
.pn-avatar { flex-shrink: 0; width: 32px; height: 32px; border-radius: 50%; background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff); display: inline-flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; }
.pn-comment-body { flex: 1; min-width: 0; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 12px; padding: 8px 12px; }
.pn-comment-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; font-size: 14px; }
.pn-comment-meta { color: #475569; font-size: 13px; }
.pn-comment-page { border: none; background: #e2e8f0; color: #334155; border-radius: 999px; padding: 1px 9px; font-size: 12px; font-weight: 600; cursor: pointer; }
.pn-comment-text { margin: 4px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 15px; color: #0f172a; }
.pn-comment-actions { display: flex; gap: 12px; margin-top: 4px; }
.pn-comment-actions button { border: none; background: none; padding: 0; color: #475569; font-size: 13px; font-weight: 600; cursor: pointer; }
.pn-comment-actions button:hover { color: #0f172a; text-decoration: underline; }
.pn-mention { color: var(--pn-accent-ink, #0369a1); font-weight: 700; }
.pn-comment-form { display: flex; gap: 8px; align-items: flex-end; }
.pn-comment-form .pn-mention-wrap { flex: 1; }
.pn-mention-wrap { position: relative; }
.pn-comment-input { resize: vertical; min-height: 44px; font-family: inherit; }
.pn-mention-menu { position: absolute; left: 0; bottom: 100%; margin: 0 0 4px !important; padding: 4px !important; list-style: none; background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; box-shadow: 0 8px 24px rgba(15,23,42,.14); min-width: 220px; z-index: 30; }
.pn-mention-menu button { display: flex; align-items: center; gap: 8px; width: 100%; border: none; background: none; padding: 6px 8px; border-radius: 8px; text-align: left; cursor: pointer; font-size: 14px; color: #0f172a; }
.pn-mention-menu button.is-active, .pn-mention-menu button:hover { background: #f1f5f9; }
.pn-mention-menu .pn-avatar { width: 24px; height: 24px; font-size: 10px; }
.pn-comment-edit { margin-top: 6px; display: flex; flex-direction: column; gap: 6px; }
.pn-pref-list { list-style: none; margin: 0 0 8px !important; padding: 0 !important; }
.pn-pref { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-bottom: 1px solid #f1f5f9; cursor: pointer; }
.pn-pref input { width: 20px; height: 20px; margin-top: 2px; flex-shrink: 0; accent-color: var(--pn-accent, #0369a1); }
.pn-pref-help { display: block; color: #475569; font-size: 14px; margin-top: 2px; }
.pn-invite { background: var(--pn-soft, #f8fafc); border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; margin-bottom: 22px; }
.pn-invite-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
.pn-invite-url { flex: 1 1 220px; min-width: 0; font-size: 14px; }
.pn-invite-meta { justify-content: space-between; font-size: 14px; color: #334155; }
.pn-invite-role { width: auto !important; min-height: 36px !important; padding: 4px 8px !important; font-size: 14px !important; display: inline-block; }
.pn-invite-code { font-family: ui-monospace, Menlo, Consolas, monospace; letter-spacing: .08em; }
.pn-invite-qr { display: flex; flex-direction: column; align-items: center; margin: 12px 0 4px; }
.pn-qr { border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; }
.pn-link-btn { border: none; background: none; padding: 0; color: var(--pn-accent-ink, #0369a1); font-weight: 600; font-size: 14px; cursor: pointer; text-decoration: underline; }
.pn-join-hint { margin: 14px 0 0; text-align: center; }
.pn-logo { display: inline-flex; align-items: center; justify-content: center; flex: none; border-radius: 14px; overflow: hidden; line-height: 1; }
.pn-logo-img { object-fit: cover; background: #fff; }
.pn-logo-emoji { background: var(--pn-soft, #f8fafc); border: 1px solid var(--pn-line, #e2e8f0); }
.pn-logo-letter { background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff); font-weight: 700; }
.pn-ws-tile-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; position: relative; z-index: 1; }
.pn-ws-tile-logo { box-shadow: 0 2px 6px rgba(15,23,42,.2); }
.pn-ws-card { background: #fff; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 16px; padding: 16px; margin-bottom: 18px; box-shadow: 0 4px 14px -10px rgba(15,23,42,.35); }
.pn-ws-card-top { display: flex; gap: 14px; align-items: flex-start; }
.pn-ws-card-text { flex: 1; min-width: 0; }
.pn-ws-card-name { margin: 2px 0 2px; font-size: 19px; line-height: 1.25; color: var(--pn-ink, #0f172a); word-break: break-word; }
.pn-ws-card-about { margin: 0 0 6px; color: #334155; font-size: 14px; white-space: pre-line; }
.pn-ws-card-members { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.pn-member-chip { font-size: 12px; padding: 3px 9px; border-radius: 999px; background: var(--pn-soft, #f1f5f9); border: 1px solid var(--pn-line, #e2e8f0); color: #475569; max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pn-member-more { font-style: italic; }
.pn-ws-card-edit { flex: none; min-height: 34px !important; font-size: 13px !important; }
.pn-ws-card-pins { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--pn-line, #e2e8f0); }
.pn-pin { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--pn-line, #e2e8f0); background: var(--pn-soft, #f8fafc); color: var(--pn-ink, #0f172a); font-size: 14px; font-weight: 600; cursor: pointer; max-width: 100%; }
.pn-pin:hover { border-color: #94a3b8; }
.pn-logo-edit { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; }
.pn-logo-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.pn-emoji-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.pn-emoji-btn { width: 40px; height: 40px; border-radius: 10px; border: 1px solid var(--pn-line, #e2e8f0); background: #fff; font-size: 20px; cursor: pointer; }
.pn-emoji-btn.is-on { border-color: var(--pn-accent, #0369a1); box-shadow: 0 0 0 2px var(--pn-accent, #0369a1); }
.pn-pin-pick { max-height: 260px; overflow-y: auto; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 10px; padding: 8px 10px; }
.pn-pin-pick fieldset { border: 0; margin: 0 0 8px; padding: 0; }
.pn-pin-pick legend { font-size: 13px; font-weight: 600; color: #475569; padding: 0; margin-bottom: 4px; }
.pn-pin-opt { display: flex; gap: 8px; align-items: center; padding: 5px 2px; font-size: 14px; cursor: pointer; }
@media (max-width: 600px) { .pn-ws-card { padding: 14px; } .pn-ws-card-name { font-size: 17px; } }
.pn-ws-card-contact { margin-top: 12px; }
.pn-ws-card.is-shared { padding-top: 0; overflow: hidden; }
.pn-ws-card-cover { height: 64px; margin: 0 -16px 0; background: linear-gradient(135deg, var(--pn-accent, #0369a1), color-mix(in srgb, var(--pn-accent, #0369a1) 55%, #fff)); background-size: cover; background-position: center; }
.pn-ws-card-cover.has-image { height: 110px; }
.pn-ws-card.is-shared .pn-ws-card-top { margin-top: -26px; }
.pn-ws-card.is-shared .pn-ws-card-top > .pn-logo { box-shadow: 0 0 0 3px #fff, 0 4px 10px -4px rgba(15,23,42,.4); }
.pn-ws-card.is-shared .pn-ws-card-top > .pn-logo-img, .pn-ws-card.is-shared .pn-ws-card-top > .pn-logo-emoji { background-color: #fff; }
.pn-ws-card.is-shared .pn-ws-card-text { padding-top: 30px; }
.pn-ws-card.is-shared .pn-ws-card-edit { margin-top: 32px; }
.pn-contact { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px; padding: 10px 12px; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 14px; background: var(--pn-soft, #f8fafc); }
.pn-contact-who { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1 1 180px; }
.pn-contact-photo { width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex: none; }
.pn-contact-initial { display: flex; align-items: center; justify-content: center; background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff); font-weight: 700; font-size: 18px; }
.pn-contact-text { min-width: 0; line-height: 1.35; }
.pn-contact-name { font-weight: 700; color: var(--pn-ink, #0f172a); font-size: 15px; }
.pn-contact-sub { color: var(--pn-muted, #475569); font-size: 13px; }
.pn-contact-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.pn-contact-btn, .pn-app-container a.pn-contact-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border-radius: 999px; background: var(--pn-accent, #0369a1); color: var(--pn-accent-text, #fff) !important; font-weight: 600; font-size: 15px; text-decoration: none !important; box-shadow: none; }
.pn-contact-btn:hover { filter: brightness(1.08); }
@media (max-width: 600px) { .pn-contact-actions { width: 100%; } .pn-contact-btn, .pn-app-container a.pn-contact-btn { flex: 1 1 0; justify-content: center; padding: 0 10px; } .pn-ws-card-cover { margin: 0 -14px; } }
.pn-wiz { max-width: 640px; margin: 8px auto 24px; background: #fff; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 18px; padding: 24px; box-shadow: 0 10px 30px -18px rgba(15,23,42,.4); }
.pn-wiz h2 { margin: 0 0 8px; font-size: 22px; color: var(--pn-ink, #0f172a); }
.pn-wiz-hero { font-size: 44px; line-height: 1; margin-bottom: 10px; }
.pn-wiz-lead { color: #475569; font-size: 15px; margin: 0 0 16px; }
.pn-wiz-choices { display: flex; flex-wrap: wrap; gap: 10px; margin: 18px 0 8px; }
.pn-wiz-choices .pn-btn { flex: 1 1 200px; }
.pn-wiz-skip { display: inline-block; margin-top: 10px; font-size: 14px; }
.pn-wiz-steps { display: flex; gap: 6px; list-style: none; padding: 0; margin: 0 0 18px; font-size: 13px; color: #475569; }
.pn-wiz-steps li { display: flex; align-items: center; gap: 6px; flex: 1; }
.pn-wiz-steps li.is-now { color: var(--pn-ink, #0f172a); font-weight: 700; }
.pn-wiz-dot { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: 50%; background: #e2e8f0; font-size: 12px; flex: none; }
.pn-wiz-steps li.is-now .pn-wiz-dot { background: var(--pn-accent, #0369a1); color: #fff; }
.pn-wiz-steps li.is-done .pn-wiz-dot { background: #16a34a; color: #fff; }
.pn-wiz-preview { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: 14px; color: #fff; font-size: 18px; font-weight: 700; margin-bottom: 14px; text-shadow: 0 1px 2px rgba(0,0,0,.25); }
.pn-wiz-swatches { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.pn-swatch { width: 36px; height: 36px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #cbd5e1; cursor: pointer; }
.pn-swatch.is-on { box-shadow: 0 0 0 3px var(--pn-ink, #0f172a); }
.pn-swatch-picker { width: 40px; height: 36px; padding: 0; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; cursor: pointer; }
.pn-wiz-tpls { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; margin-bottom: 8px; }
.pn-wiz-tpl { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 12px; cursor: pointer; background: #fff; }
.pn-wiz-tpl.is-on { border-color: var(--pn-accent, #0369a1); background: #f0f9ff; }
.pn-wiz-tpl input { margin-top: 4px; }
.pn-wiz-tpl-icon { font-size: 22px; line-height: 1.2; }
.pn-wiz-tpl-text { display: flex; flex-direction: column; gap: 2px; font-size: 13px; color: #475569; }
.pn-wiz-tpl-text strong { font-size: 15px; color: var(--pn-ink, #0f172a); }
@media (max-width: 600px) { .pn-wiz { padding: 18px 16px; border-radius: 14px; } .pn-wiz-steps { font-size: 12px; } }
.pn-org-add-row { display: flex; gap: 8px; }
.pn-org-add-row .pn-org-add { flex: 1; }
.pn-bm-folders { max-height: 220px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 6px; padding: 4px 8px; margin-bottom: 8px; }
.pn-org-add:disabled { opacity: .6; cursor: progress; }
.pn-upload-progress { margin: 8px 0 0; font-size: 13px; color: #475569; }
.pn-photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; margin-top: 6px; }
.pn-photo { position: relative; aspect-ratio: 1 / 1; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: #e2e8f0; cursor: zoom-in; }
.pn-photo img { width: 100%; height: 100%; object-fit: cover; display: block; }
.pn-photo.is-missing img { display: none; }
.pn-photo.is-missing::before { content: '🖼️'; position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 28px; opacity: .5; }
.pn-storage { margin-top: 18px; font-size: 13px; color: #475569; }
.pn-storage-bar { height: 8px; border-radius: 999px; background: #e2e8f0; overflow: hidden; margin-top: 6px; }
.pn-storage-bar span { display: block; height: 100%; background: var(--pn-accent, #0369a1); }
.pn-photo-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 8px 6px; font-size: 12px; color: #fff; text-align: left; background: linear-gradient(transparent, rgba(0,0,0,.6)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-album-list, .pn-file-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.pn-album, .pn-file { display: flex; align-items: center; gap: 8px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 8px; background: #fff; }
.pn-album a, .pn-file-link { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; color: inherit; text-decoration: none; padding: 4px 2px; }
.pn-todo-meta { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 13px; color: #475569; }
.pn-todo-meta .is-late { color: #b91c1c; font-weight: 700; }
.pn-todo-fields { display: flex; flex-wrap: wrap; gap: 8px; }
.pn-todo-fields label { display: flex; align-items: center; gap: 6px; font-size: 13px; color: #475569; }
.pn-todo-fields select, .pn-todo-fields input { max-width: 170px; padding: 4px 8px; border: 1px solid #e2e8f0; border-radius: 4px; background: #fff; color: #334155; font-size: 14px; }
.pn-doc { padding: 12px 0; border-bottom: 1px solid #f1f5f9; }
.pn-doc:last-child { border-bottom: none; }
.pn-doc .pn-file-list { margin-top: 8px !important; }
.pn-doc-head { display: flex; align-items: center; gap: 10px; }
.pn-doc-status { flex: none; padding: 3px 10px; border-radius: 999px; background: #f1f5f9; color: #475569; font-size: 13px; font-weight: 700; }
.pn-doc-status.is-in { background: #dcfce7; color: #166534; }
.pn-doc-send { margin-top: 8px; }
.pn-doc-sent { margin: 8px 0 0 !important; color: #166534; font-size: 14px; font-weight: 600; }
.pn-album-icon, .pn-file-icon { font-size: 24px; line-height: 1; flex: none; }
.pn-lightbox .pn-lightbox-stage { position: relative; display: flex; align-items: center; justify-content: center; background: #0f172a; border-radius: 10px; min-height: 200px; }
.pn-lightbox-stage img { max-width: 100%; max-height: 70vh; display: block; }
.pn-lightbox-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; border-radius: 50%; border: 0; background: rgba(255,255,255,.85); font-size: 28px; line-height: 1; cursor: pointer; }
.pn-lightbox-nav.is-prev { left: 10px; } .pn-lightbox-nav.is-next { right: 10px; }
.pn-lightbox-edit { margin-top: 10px; }
.pn-lightbox-caption { margin: 10px 0 0; color: #334155; }
.pn-lightbox-actions { flex-wrap: wrap; }
@media print { .pn-photo-grid { grid-template-columns: repeat(4, 1fr); } }
.pn-row-comments { flex-shrink: 0; color: #475569; font-size: 13px; font-weight: 600; margin-right: 4px; }
.pn-sr { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(1px,1px,1px,1px); white-space: nowrap; }
.pn-add-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
.pn-add-tile { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 76px; padding: 10px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; color: #0f172a; font-size: 14px; font-weight: 600; cursor: pointer; }
.pn-add-tile:hover { border-color: var(--pn-accent, #0369a1); background: #f8fafc; }
.pn-add-tile span:first-child { font-size: 22px; }
.pn-search-form { display: flex; gap: 8px; margin-bottom: 12px; }
.pn-search-results { list-style: none; margin: 0 !important; padding: 0 !important; display: flex; flex-direction: column; }
.pn-search-hit { display: flex; flex-direction: column; gap: 3px; width: 100%; padding: 10px 6px; border: none; border-bottom: 1px solid #f1f5f9; background: none; text-align: left; cursor: pointer; color: #0f172a; font-size: 15px; }
.pn-search-hit:hover { background: #f8fafc; }
.pn-search-title { font-weight: 700; }
.pn-search-where { font-size: 12px; color: #475569; }
.pn-search-snippet { font-size: 13px; color: #334155; overflow-wrap: anywhere; }
.pn-search-snippet mark { background: #fef08a; color: inherit; padding: 0 1px; border-radius: 2px; }
.pn-search-note { color: #475569; font-size: 14px; margin: 6px 0; }
.pn-portal { max-width: none !important; margin: 0 !important; }
.pn-app-container { --pn-accent: #0369a1; --pn-accent-text: #fff; --pn-accent-ink: #0369a1; --pn-radius: 12px; --pn-ink: #0f172a; --pn-muted: #475569; --pn-line: #e2e8f0; --pn-soft: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--pn-ink); -webkit-font-smoothing: antialiased; }
.pn-app-container *, .pn-app-container *::before, .pn-app-container *::after { box-sizing: border-box; }
.pn-app-container button { font-family: inherit; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.pn-app-container button:focus-visible, .pn-app-container a:focus-visible, .pn-app-container [tabindex]:focus-visible { outline: 3px solid color-mix(in srgb, var(--pn-accent) 55%, white); outline-offset: 2px; }
.pn-app-container input, .pn-app-container select, .pn-app-container textarea { font-family: inherit; }

/* Buttons */
.pn-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 16px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-weight: 600; font-size: 14px; line-height: 1.2; cursor: pointer; transition: background .15s, border-color .15s, box-shadow .15s, transform .1s; white-space: nowrap; text-decoration: none; }
.pn-btn:active { transform: scale(.97); }
.pn-btn:disabled { opacity: .55; cursor: default; }
.pn-btn-primary { background: var(--pn-accent); color: var(--pn-accent-text); border-color: transparent; box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.pn-btn.pn-btn-primary:hover { background: var(--pn-accent); filter: brightness(1.07); border-color: transparent; }
.pn-btn-danger { color: #dc2626; border-color: #fecaca; }
.pn-btn.pn-btn-danger:hover { background: #fef2f2; border-color: #fca5a5; }
.pn-btn-block { width: 100%; }
.pn-btn-lg { min-height: 48px; font-size: 16px; }
.pn-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 10px; border: none; background: transparent; color: inherit; cursor: pointer; transition: background .15s, transform .1s; flex-shrink: 0; padding: 0; }
.pn-icon-btn:hover { background: rgba(100,116,139,.12); }
.pn-icon-btn:active { transform: scale(.92); }

/* App bar (sticky, workspace colored) */
.pn-appbar { position: sticky; top: var(--pn-sticky-top, 0px); z-index: 50; display: flex; align-items: center; gap: 8px; min-height: 60px; padding: 10px 14px; background: var(--pn-accent); color: var(--pn-accent-text); border-radius: var(--pn-radius); box-shadow: 0 4px 14px -6px rgba(15,23,42,.35); transition: background-color .3s, color .3s; }
.pn-appbar .pn-icon-btn:hover { background: rgba(255,255,255,.18); }
.pn-appbar.is-light .pn-icon-btn:hover { background: rgba(0,0,0,.08); }
.pn-appbar-title { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
.pn-appbar-title h2 { margin: 0 !important; padding: 0 !important; font-size: 20px !important; line-height: 1.25 !important; font-weight: 700 !important; color: inherit !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: -.01em; }
.pn-appbar-sub { font-size: 12px; opacity: .8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-appbar-actions { display: flex; align-items: center; gap: 6px; }
.pn-appbar-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 6px 12px; border-radius: 10px; border: none; background: rgba(255,255,255,.18); color: inherit; font-weight: 600; font-size: 14px; cursor: pointer; transition: background .15s; white-space: nowrap; }
.pn-appbar-btn:hover { background: rgba(255,255,255,.28); }
.pn-appbar.is-light .pn-appbar-btn { background: rgba(0,0,0,.07); }
.pn-appbar.is-light .pn-appbar-btn:hover { background: rgba(0,0,0,.12); }
.pn-appbar-title { container-type: inline-size; }
.pn-crumbs { display: flex; align-items: center; flex-wrap: nowrap; gap: 2px; min-width: 0; overflow: hidden; font-size: 13px; opacity: .95; margin-left: -4px; }
.pn-crumbs .pn-crumb { min-width: 0; flex-shrink: 1; }
.pn-crumbs .pn-crumb-sep { flex-shrink: 0; }
/* In a narrow theme column the trail has no room: show only the title. */
@container (max-width: 240px) { .pn-crumbs:not(.pn-crumbs-inline) { display: none; } .pn-crumbs-inline .pn-crumb, .pn-crumbs-inline .pn-crumb-sep { display: none; } }
.pn-crumb { background: none; border: none; color: inherit; padding: 2px 6px; font-weight: 600; text-decoration: underline; text-decoration-color: rgba(255,255,255,.35); text-underline-offset: 3px; border-radius: 6px; cursor: pointer; font-size: 13px; white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.pn-crumb:hover { background: rgba(255,255,255,.18); text-decoration: underline; }
.pn-crumb-sep { opacity: .6; display: inline-flex; }

/* Labeled back button in the app bar */
.pn-back-pill { display: inline-flex; align-items: center; gap: 2px; min-height: 40px; max-width: 220px; padding: 6px 12px 6px 6px; border: none; border-radius: 999px; background: rgba(255,255,255,.2); color: inherit; font-weight: 600; font-size: 15px; cursor: pointer; flex-shrink: 0; transition: background .15s, transform .1s; }
.pn-back-pill:active { transform: scale(.96); }
.pn-appbar.is-light .pn-back-pill { background: rgba(0,0,0,.08); }
.pn-back-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (hover: hover) { .pn-back-pill:hover { background: rgba(255,255,255,.32); } .pn-appbar.is-light .pn-back-pill:hover { background: rgba(0,0,0,.14); } }

/* Phone breadcrumb trail under the app bar */
.pn-trail { display: flex; align-items: center; gap: 2px; overflow-x: auto; scrollbar-width: none; margin: -4px 0 14px; white-space: nowrap; }
.pn-trail::-webkit-scrollbar { display: none; }
.pn-trail button { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; min-width: 36px; justify-content: center; padding: 4px 10px; max-width: 160px; overflow: hidden; text-overflow: ellipsis; border: none; border-radius: 999px; background: #eef2f7; color: #334155; font-size: 14px; font-weight: 600; cursor: pointer; flex-shrink: 0; }
.pn-trail button:active { background: #e2e8f0; }
.pn-trail-here { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; font-size: 14px; font-weight: 700; color: var(--pn-ink); flex-shrink: 0; }
.pn-trail-sep { color: #94a3b8; display: inline-flex; flex-shrink: 0; }

/* Layout */
.pn-layout { display: flex; gap: 20px; margin-top: 16px; align-items: flex-start; }
.pn-sidebar { width: 260px; flex-shrink: 0; position: sticky; top: calc(var(--pn-sticky-top, 0px) + 76px); max-height: calc(100vh - var(--pn-sticky-top, 0px) - 92px); overflow-y: auto; background: #f1f5f9; border-radius: var(--pn-radius); padding: 14px; }
.pn-sidebar-head { display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px 4px; }
.pn-sidebar-head h3 { margin: 0 !important; font-size: 12px !important; letter-spacing: .08em; text-transform: uppercase; color: var(--pn-muted) !important; font-weight: 700 !important; }
.pn-folder-nav { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 2px; }
.pn-folder-link { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: none; background: transparent; color: #334155; font-size: 15px; text-align: left; cursor: pointer; transition: background .15s, color .15s; position: relative; }
.pn-folder-link.is-active { background: #fff; color: var(--pn-ink); font-weight: 700; box-shadow: 0 1px 3px rgba(15,23,42,.08); }
.pn-folder-link.is-active::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 4px; border-radius: 4px; background: var(--pn-accent); }
.pn-folder-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-count { font-size: 12px; font-weight: 600; color: var(--pn-muted); background: rgba(100,116,139,.12); border-radius: 999px; padding: 1px 8px; min-width: 24px; text-align: center; }
.pn-main { flex: 1; min-width: 0; background: #fff; border: 1px solid var(--pn-line); border-radius: var(--pn-radius); padding: 28px; min-height: 480px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }

/* Section header inside main */
.pn-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 16px; margin-bottom: 18px; border-bottom: 1px solid var(--pn-line); }
.pn-section-head h3 { margin: 0 !important; font-size: 24px !important; line-height: 1.2 !important; color: var(--pn-ink) !important; font-weight: 700 !important; letter-spacing: -.01em; }
.pn-section-head .pn-sub { color: var(--pn-muted); font-size: 13px; margin-top: 2px; }
.pn-section-actions { display: flex; gap: 8px; align-items: center; }

/* Rows (folders on phones, notes everywhere) */
.pn-list { display: flex; flex-direction: column; gap: 10px; }
.pn-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 12px 8px 12px 16px; border-radius: var(--pn-radius); border: 1px solid var(--pn-line); background: #fff; color: var(--pn-ink); text-align: left; cursor: pointer; transition: border-color .15s, box-shadow .15s, transform .12s, background .15s; -webkit-tap-highlight-color: transparent; }
.pn-row:active { transform: scale(.99); background: var(--pn-soft); }
.pn-row-icon { font-size: 26px; line-height: 1; width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--pn-accent) 12%, white); flex-shrink: 0; }
.pn-row-text { flex: 1; min-width: 0; }
.pn-row-title { font-size: 17px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-row-meta { font-size: 13px; color: var(--pn-muted); margin-top: 2px; }
.pn-row-chev { color: #94a3b8; display: flex; flex-shrink: 0; }
.pn-row .pn-icon-btn { color: var(--pn-muted); }

/* Folder cards (desktop overview) */
.pn-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
.pn-card { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 18px; border-radius: var(--pn-radius); border: 1px solid var(--pn-line); background: #fff; cursor: pointer; text-align: left; color: var(--pn-ink); transition: border-color .15s, box-shadow .15s, transform .12s; }
.pn-card-title { font-weight: 700; font-size: 16px; word-break: break-word; }

/* Empty states */
.pn-empty { text-align: center; color: var(--pn-muted); padding: 36px 16px; }
.pn-empty-icon { font-size: 44px; display: block; margin-bottom: 8px; }
.pn-empty h3 { margin: 0 0 6px !important; color: var(--pn-ink) !important; font-size: 19px !important; }
.pn-empty p { margin: 0 0 16px; }

/* Forms */
.pn-field { display: flex; flex-direction: column; gap: 6px; }
.pn-label { font-size: 12px; font-weight: 700; color: var(--pn-muted); text-transform: uppercase; letter-spacing: .05em; }
.pn-input { width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 16px; background: #fff; color: var(--pn-ink); transition: border-color .15s, box-shadow .15s; }
.pn-input:focus { outline: none; border-color: var(--pn-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--pn-accent) 22%, transparent); }
.pn-form { display: flex; flex-direction: column; gap: 14px; }
.pn-form-actions { display: flex; gap: 10px; margin-top: 4px; }
.pn-form-actions .pn-btn { flex: 1; min-height: 46px; }
.pn-app-container ul.pn-people, .pn-app-container ul.pn-invite-results { list-style: none !important; margin: 0 0 12px !important; padding: 0 !important; }
.pn-app-container ul.pn-people > li.pn-person { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 0 !important; padding: 8px 10px !important; background: #fff; border: 1px solid #e2e8f0; border-top-width: 0; list-style: none !important; }
.pn-app-container ul.pn-people > li.pn-person:first-child { border-top-width: 1px; border-radius: 12px 12px 0 0; }
.pn-app-container ul.pn-people > li.pn-person:last-child { border-radius: 0 0 12px 12px; }
.pn-app-container ul.pn-people > li.pn-person:only-child { border-radius: 12px; }
.pn-person.is-archived { background: #f8fafc !important; }
.pn-person-main { flex: 1; font-size: 15px; line-height: 1.4; min-width: 150px; text-align: left; overflow-wrap: anywhere; }
.pn-person-main strong { display: block; font-weight: 600; }
.pn-person-sub { font-size: 13px; color: var(--pn-muted, #475569); font-weight: 400; }
.pn-person-side { text-align: right; }
.pn-person-open { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 2px; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
.pn-person-open:hover strong { text-decoration: underline; }
.pn-person-leave { margin-top: 24px; padding-top: 16px; border-top: 1px solid #e2e8f0; }
.pn-kind { display: inline-block; font-size: 12px; font-weight: 600; background: #f1f5f9; color: #334155; border-radius: 999px; padding: 2px 8px; }
.pn-role-pick.pn-input { width: auto; min-height: 36px; padding: 4px 8px; }
.pn-btn.pn-btn-small { min-height: 36px; padding: 4px 10px; }
.pn-ws-swatch { display: inline-block; width: 14px; height: 28px; border-radius: 6px; flex-shrink: 0; vertical-align: middle; }
.pn-app-container ul.pn-invite-results li { margin: 0 !important; padding: 6px 0 !important; border-bottom: 1px solid #f1f5f9; overflow-wrap: anywhere; list-style: none !important; }
.pn-invite-results li.is-problem { color: #b91c1c; }
@media (max-width: 599px) { .pn-person-side { display: none; } }
@media (min-width: 768px) { .pn-sheet-overlay:has(> .pn-person-sheet) { padding: 0; justify-content: flex-end; align-items: stretch; } .pn-sheet.pn-person-sheet { width: 440px; max-width: 90vw; height: 100%; max-height: none; border-radius: 16px 0 0 16px; } }
.pn-seg { display: flex; gap: 6px; padding: 4px; background: #f1f5f9; border-radius: 12px; }
.pn-seg button { flex: 1; min-height: 40px; border: none; border-radius: 9px; background: transparent; font-weight: 600; color: var(--pn-muted); cursor: pointer; font-size: 14px; }
.pn-seg button.is-on { background: #fff; color: var(--pn-ink); box-shadow: 0 1px 3px rgba(15,23,42,.12); }

/* Sheets */
.pn-sheet-overlay { position: fixed; inset: 0; z-index: 1000000; background: rgba(15,23,42,.5); display: flex; align-items: center; justify-content: center; padding: 20px; animation: pnFade .18s ease-out; -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); }
.pn-sheet { width: 100%; max-width: 440px; max-height: calc(100vh - 40px); overflow-y: auto; background: #fff; border-radius: 16px; box-shadow: 0 24px 48px -12px rgba(15,23,42,.35); animation: pnPop .2s cubic-bezier(.2,.9,.3,1.2); color: var(--pn-ink, #0f172a); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
.pn-sheet-wide { max-width: 560px; }
.pn-sheet-grip { display: none; }
.pn-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 18px 16px 4px 22px; }
.pn-sheet-head h3 { margin: 0 !important; font-size: 19px !important; color: #0f172a !important; font-weight: 700 !important; }
.pn-sheet-head .pn-icon-btn { color: #475569; }
.pn-sheet-body { padding: 12px 22px 22px; }
.pn-action-list { display: flex; flex-direction: column; }
.pn-action-row { display: flex; align-items: center; gap: 14px; min-height: 54px; padding: 0 6px; border: none; border-bottom: 1px solid #f1f5f9; background: none; font-size: 17px; color: #0f172a; text-align: left; cursor: pointer; }
.pn-action-row:last-child { border-bottom: none; }
.pn-action-row:active { background: #f8fafc; }
.pn-action-row.is-danger, .pn-menu-item.is-danger { color: #dc2626; }
.pn-menu-wrap { position: relative; display: inline-flex; }
.pn-menu { position: absolute; top: calc(100% + 6px); z-index: 1000; min-width: 210px; padding: 6px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 16px 36px -12px rgba(15,23,42,.35); animation: pnPop .14s ease-out; color: #0f172a; }
.pn-menu-right { right: 0; } .pn-menu-left { left: 0; }
.pn-menu-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 12px; border: none; background: none; border-radius: 8px; font-size: 14px; color: #0f172a; text-align: left; cursor: pointer; white-space: nowrap; }
.pn-menu-item:hover { background: #f1f5f9; }
.pn-menu-icon { width: 20px; text-align: center; display: inline-flex; justify-content: center; }

/* Floating add button */
.pn-fab { position: fixed; right: max(22px, env(safe-area-inset-right)); bottom: calc(22px + env(safe-area-inset-bottom)); z-index: 9999; width: 60px; height: 60px; border-radius: 50%; border: none; background: var(--pn-accent); color: var(--pn-accent-text); display: flex; align-items: center; justify-content: center; box-shadow: 0 10px 24px -6px rgba(15,23,42,.45); cursor: pointer; transition: transform .15s, box-shadow .15s; }
.pn-fab:active { transform: scale(.94); }

/* Workspace tiles (dashboard) */
.pn-dash-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 6px 0 18px; margin-bottom: 18px; border-bottom: 1px solid var(--pn-line); }
.pn-dash-head h1 { margin: 0 !important; font-size: 26px !important; line-height: 1.2 !important; color: var(--pn-ink) !important; font-weight: 800 !important; letter-spacing: -.02em; }
.pn-dash-head .pn-app-title { display: flex; align-items: center; gap: 12px; min-width: 0; }
.pn-app-icon { width: 40px; height: 40px; border-radius: 10px; object-fit: cover; flex: none; }
.pn-dash-sub { color: var(--pn-muted); font-size: 14px; margin: 0 0 14px; font-weight: 600; }
.pn-ws-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.pn-ws-tile { position: relative; display: flex; flex-direction: column; justify-content: space-between; min-height: 128px; padding: 18px; border-radius: 16px; border: none; text-align: left; cursor: pointer; font-size: 19px; font-weight: 700; overflow: hidden; transition: transform .15s, box-shadow .15s; box-shadow: 0 6px 18px -10px rgba(15,23,42,.45); }
.pn-ws-tile::after { content: ''; position: absolute; right: -30px; top: -30px; width: 120px; height: 120px; border-radius: 50%; background: rgba(255,255,255,.12); pointer-events: none; }
.pn-ws-tile:active { transform: scale(.98); }
.pn-ws-role { font-size: 12px; font-weight: 600; opacity: .85; text-transform: capitalize; }
.pn-ws-from { font-size: 12px; font-weight: 600; opacity: .9; line-height: 1.3; }
.pn-ws-tile-bottom { display: flex; flex-direction: column; gap: 3px; position: relative; z-index: 1; }
.pn-ws-meta { font-size: 12px; font-weight: 500; opacity: .8; line-height: 1.3; }
.pn-ws-name { word-break: break-word; line-height: 1.25; }
.pn-ws-new { background: #f8fafc; color: var(--pn-muted); border: 2px dashed #cbd5e1; box-shadow: none; align-items: center; justify-content: center; font-size: 16px; gap: 6px; text-align: center; }
.pn-ws-new::after { display: none; }
.pn-ws-new:hover { border-color: #94a3b8; color: #334155; box-shadow: none; }

/* Hover effects only where there is a real pointer (no sticky hover after a tap) */
@media (hover: hover) {
.pn-row:hover { border-color: color-mix(in srgb, var(--pn-accent) 45%, #e2e8f0); box-shadow: 0 6px 16px -8px rgba(15,23,42,.25); transform: translateY(-1px); }
.pn-card:hover { border-color: color-mix(in srgb, var(--pn-accent) 45%, #e2e8f0); box-shadow: 0 10px 24px -12px rgba(15,23,42,.3); transform: translateY(-2px); }
.pn-ws-tile:hover { transform: translateY(-3px); box-shadow: 0 16px 30px -12px rgba(15,23,42,.5); }
.pn-fab:hover { transform: translateY(-2px) scale(1.04); box-shadow: 0 14px 28px -8px rgba(15,23,42,.5); }
.pn-folder-link:hover { background: rgba(255,255,255,.75); }
.pn-btn:hover { background: var(--pn-soft); border-color: #94a3b8; }
}

/* View transitions */
@keyframes pnFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes pnPop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes pnSheetUp { from { transform: translateY(100%); } to { transform: none; } }
@keyframes pnInRight { from { opacity: .4; transform: translateX(28px); } to { opacity: 1; transform: none; } }
@keyframes pnInLeft { from { opacity: .4; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
.pn-view-forward { animation: pnInRight .22s ease-out; }
.pn-view-back { animation: pnInLeft .22s ease-out; }
.pn-view-none, .pn-view-fade { animation: pnFade .2s ease-out; }

.pn-skeleton { border-radius: 12px; background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 37%, #f1f5f9 63%); background-size: 400% 100%; animation: pnShimmer 1.4s ease infinite; }
@keyframes pnShimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }

/* Phones */
@media (max-width: 767px) {
    .pn-back-pill { max-width: 42%; font-size: 14px; }
    .pn-appbar-title h2 { font-size: 18px !important; }
    .pn-appbar { min-height: 56px; padding: 6px 6px 6px 4px; padding-top: max(6px, env(safe-area-inset-top)); }
    .pn-body-mobile { padding: 16px 14px calc(110px + env(safe-area-inset-bottom)); }
    .pn-section-head h3 { font-size: 22px !important; }
    .pn-section-head { padding-bottom: 12px; margin-bottom: 14px; }
    .pn-sheet-overlay { align-items: flex-end; padding: 0; }
    .pn-sheet { max-width: none; border-radius: 20px 20px 0 0; max-height: 88vh; animation: pnSheetUp .26s cubic-bezier(.2,.9,.3,1); padding-bottom: env(safe-area-inset-bottom); }
    .pn-sheet-grip { display: block; width: 40px; height: 5px; border-radius: 3px; background: #cbd5e1; margin: 8px auto 0; }
    .pn-sheet-head { padding-top: 10px; }
    .pn-ws-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .pn-ws-tile { min-height: 112px; font-size: 17px; padding: 16px; }
    .pn-row { min-height: 68px; }
    .pn-dash-head h1 { font-size: 24px !important; }
}
.pn-edge .pn-appbar { border-radius: 0; }
@media (prefers-reduced-motion: reduce) {
    .pn-app-container *, .pn-sheet-overlay, .pn-sheet, .pn-menu { animation: none !important; transition: none !important; }
}
@media print {
    .pn-appbar, .pn-sidebar, .pn-fab { display: none !important; }
    .pn-main { border: none !important; padding: 0 !important; box-shadow: none !important; }
}
`;

export const noteToolbarStyles = `
.pn-note-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
.pn-note-mode { font-weight: 600; color: #475569; font-size: 14px; }
.pn-note-tools { display: flex; gap: 8px; flex-wrap: wrap; }
@media (max-width: 767px) { .pn-hide-narrow { display: none !important; } .pn-note-toolbar { margin-bottom: 12px; } }
`;
