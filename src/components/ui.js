/**
 * Shared UI pieces: the app's stylesheet, sheets/dialogs, action menus and icons.
 * Colors come from CSS variables so each workspace's theme color flows through:
 * --fn-accent (workspace color) and --fn-accent-text (readable text on it).
 */
import { __ } from '@wordpress/i18n';
import { useState, useEffect, useRef, createPortal } from '@wordpress/element';

// ---------- Icons (inline SVG, inherit currentColor) ----------
const svg = (d, size = 20, extra = {}) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...extra}>{d}</svg>
);
export const Icon = {
    back: (s) => svg(<polyline points="15 18 9 12 15 6" />, s),
    chevron: (s) => svg(<polyline points="9 18 15 12 9 6" />, s),
    more: (s) => svg(<><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></>, s),
    close: (s) => svg(<><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></>, s),
    plus: (s) => svg(<><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></>, s),
    users: (s) => svg(<><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>, s),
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
    const root = document.querySelector('.fn-ws') || document.querySelector('.fn-app-container');
    if (!root) return {};
    const cs = window.getComputedStyle(root);
    return { '--fn-accent': cs.getPropertyValue('--fn-accent').trim() || '#0284c7', '--fn-accent-text': cs.getPropertyValue('--fn-accent-text').trim() || '#fff' };
};

export const Sheet = ({ title, onClose, children, wide = false, className = '' }) => {
    useSheetBehaviour(onClose);
    const [vars] = useState(themeVars);
    // Rendered at the end of <body> so no transformed parent can trap the fixed overlay.
    return createPortal(
        <div className="fn-app-container fn-portal" style={vars}>
        <div className="fn-sheet-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <div className={`fn-sheet ${wide ? 'fn-sheet-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
                <div className="fn-sheet-grip" aria-hidden="true" />
                {title && (
                    <div className="fn-sheet-head">
                        <h3>{title}</h3>
                        <button type="button" className="fn-icon-btn" onClick={onClose} aria-label={__('Close', 'professional-notebook')}>{Icon.close(20)}</button>
                    </div>
                )}
                <div className="fn-sheet-body">{children}</div>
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
export const ActionMenu = ({ items, label, isMobile, buttonClass = 'fn-icon-btn', align = 'right', title }) => {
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
        <div className="fn-menu-wrap" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
            <button type="button" className={buttonClass} aria-haspopup="menu" aria-expanded={open} aria-label={label || __('More actions', 'professional-notebook')} title={label || __('More actions', 'professional-notebook')} onClick={() => setOpen(!open)}>
                {Icon.more(20)}
            </button>
            {open && !isMobile && (
                <div className={`fn-menu fn-menu-${align}`} role="menu">
                    {visible.map((item, i) => (
                        <button type="button" role="menuitem" key={i} className={`fn-menu-item ${item.danger ? 'is-danger' : ''}`} onClick={run(item)}>
                            {item.icon && <span className="fn-menu-icon" aria-hidden="true">{item.icon}</span>}{item.label}
                        </button>
                    ))}
                </div>
            )}
            {open && isMobile && (
                <Sheet title={title} onClose={() => setOpen(false)}>
                    <div className="fn-action-list" role="menu">
                        {visible.map((item, i) => (
                            <button type="button" role="menuitem" key={i} className={`fn-action-row ${item.danger ? 'is-danger' : ''}`} onClick={run(item)}>
                                {item.icon && <span className="fn-menu-icon" aria-hidden="true">{item.icon}</span>}{item.label}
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
.fn-portal { max-width: none !important; margin: 0 !important; }
.fn-app-container { --fn-accent: #0284c7; --fn-accent-text: #fff; --fn-radius: 12px; --fn-ink: #0f172a; --fn-muted: #64748b; --fn-line: #e2e8f0; --fn-soft: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--fn-ink); -webkit-font-smoothing: antialiased; }
.fn-app-container *, .fn-app-container *::before, .fn-app-container *::after { box-sizing: border-box; }
.fn-app-container button { font-family: inherit; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.fn-app-container button:focus-visible, .fn-app-container a:focus-visible, .fn-app-container [tabindex]:focus-visible { outline: 3px solid color-mix(in srgb, var(--fn-accent) 55%, white); outline-offset: 2px; }
.fn-app-container input, .fn-app-container select, .fn-app-container textarea { font-family: inherit; }

/* Buttons */
.fn-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 16px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-weight: 600; font-size: 14px; line-height: 1.2; cursor: pointer; transition: background .15s, border-color .15s, box-shadow .15s, transform .1s; white-space: nowrap; text-decoration: none; }
.fn-btn:active { transform: scale(.97); }
.fn-btn:disabled { opacity: .55; cursor: default; }
.fn-btn-primary { background: var(--fn-accent); color: var(--fn-accent-text); border-color: transparent; box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.fn-btn.fn-btn-primary:hover { background: var(--fn-accent); filter: brightness(1.07); border-color: transparent; }
.fn-btn-danger { color: #dc2626; border-color: #fecaca; }
.fn-btn.fn-btn-danger:hover { background: #fef2f2; border-color: #fca5a5; }
.fn-btn-block { width: 100%; }
.fn-btn-lg { min-height: 48px; font-size: 16px; }
.fn-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 10px; border: none; background: transparent; color: inherit; cursor: pointer; transition: background .15s, transform .1s; flex-shrink: 0; padding: 0; }
.fn-icon-btn:hover { background: rgba(100,116,139,.12); }
.fn-icon-btn:active { transform: scale(.92); }

/* App bar (sticky, workspace colored) */
.fn-appbar { position: sticky; top: var(--fn-sticky-top, 0px); z-index: 50; display: flex; align-items: center; gap: 8px; min-height: 60px; padding: 10px 14px; background: var(--fn-accent); color: var(--fn-accent-text); border-radius: var(--fn-radius); box-shadow: 0 4px 14px -6px rgba(15,23,42,.35); transition: background-color .3s, color .3s; }
.fn-appbar .fn-icon-btn:hover { background: rgba(255,255,255,.18); }
.fn-appbar.is-light .fn-icon-btn:hover { background: rgba(0,0,0,.08); }
.fn-appbar-title { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
.fn-appbar-title h2 { margin: 0 !important; padding: 0 !important; font-size: 20px !important; line-height: 1.25 !important; font-weight: 700 !important; color: inherit !important; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: -.01em; }
.fn-appbar-sub { font-size: 12px; opacity: .8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fn-appbar-actions { display: flex; align-items: center; gap: 6px; }
.fn-appbar-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; padding: 6px 12px; border-radius: 10px; border: none; background: rgba(255,255,255,.18); color: inherit; font-weight: 600; font-size: 14px; cursor: pointer; transition: background .15s; white-space: nowrap; }
.fn-appbar-btn:hover { background: rgba(255,255,255,.28); }
.fn-appbar.is-light .fn-appbar-btn { background: rgba(0,0,0,.07); }
.fn-appbar.is-light .fn-appbar-btn:hover { background: rgba(0,0,0,.12); }
.fn-crumbs { display: flex; align-items: center; flex-wrap: nowrap; gap: 2px; min-width: 0; font-size: 13px; opacity: .95; margin-left: -4px; }
.fn-crumb { background: none; border: none; color: inherit; padding: 2px 6px; font-weight: 600; text-decoration: underline; text-decoration-color: rgba(255,255,255,.35); text-underline-offset: 3px; border-radius: 6px; cursor: pointer; font-size: 13px; white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
.fn-crumb:hover { background: rgba(255,255,255,.18); text-decoration: underline; }
.fn-crumb-sep { opacity: .6; display: inline-flex; }

/* Labeled back button in the app bar */
.fn-back-pill { display: inline-flex; align-items: center; gap: 2px; min-height: 40px; max-width: 220px; padding: 6px 12px 6px 6px; border: none; border-radius: 999px; background: rgba(255,255,255,.2); color: inherit; font-weight: 600; font-size: 15px; cursor: pointer; flex-shrink: 0; transition: background .15s, transform .1s; }
.fn-back-pill:active { transform: scale(.96); }
.fn-appbar.is-light .fn-back-pill { background: rgba(0,0,0,.08); }
.fn-back-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media (hover: hover) { .fn-back-pill:hover { background: rgba(255,255,255,.32); } .fn-appbar.is-light .fn-back-pill:hover { background: rgba(0,0,0,.14); } }

/* Phone breadcrumb trail under the app bar */
.fn-trail { display: flex; align-items: center; gap: 2px; overflow-x: auto; scrollbar-width: none; margin: -4px 0 14px; white-space: nowrap; }
.fn-trail::-webkit-scrollbar { display: none; }
.fn-trail button { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; min-width: 36px; justify-content: center; padding: 4px 10px; max-width: 160px; overflow: hidden; text-overflow: ellipsis; border: none; border-radius: 999px; background: #eef2f7; color: #334155; font-size: 14px; font-weight: 600; cursor: pointer; flex-shrink: 0; }
.fn-trail button:active { background: #e2e8f0; }
.fn-trail-here { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; font-size: 14px; font-weight: 700; color: var(--fn-ink); flex-shrink: 0; }
.fn-trail-sep { color: #94a3b8; display: inline-flex; flex-shrink: 0; }

/* Layout */
.fn-layout { display: flex; gap: 20px; margin-top: 16px; align-items: flex-start; }
.fn-sidebar { width: 260px; flex-shrink: 0; position: sticky; top: calc(var(--fn-sticky-top, 0px) + 76px); max-height: calc(100vh - var(--fn-sticky-top, 0px) - 92px); overflow-y: auto; background: #f1f5f9; border-radius: var(--fn-radius); padding: 14px; }
.fn-sidebar-head { display: flex; align-items: center; justify-content: space-between; margin: 0 0 8px 4px; }
.fn-sidebar-head h3 { margin: 0 !important; font-size: 12px !important; letter-spacing: .08em; text-transform: uppercase; color: var(--fn-muted) !important; font-weight: 700 !important; }
.fn-folder-nav { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 2px; }
.fn-folder-link { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: none; background: transparent; color: #334155; font-size: 15px; text-align: left; cursor: pointer; transition: background .15s, color .15s; position: relative; }
.fn-folder-link.is-active { background: #fff; color: var(--fn-ink); font-weight: 700; box-shadow: 0 1px 3px rgba(15,23,42,.08); }
.fn-folder-link.is-active::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 4px; border-radius: 4px; background: var(--fn-accent); }
.fn-folder-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fn-count { font-size: 12px; font-weight: 600; color: var(--fn-muted); background: rgba(100,116,139,.12); border-radius: 999px; padding: 1px 8px; min-width: 24px; text-align: center; }
.fn-main { flex: 1; min-width: 0; background: #fff; border: 1px solid var(--fn-line); border-radius: var(--fn-radius); padding: 28px; min-height: 480px; box-shadow: 0 1px 2px rgba(15,23,42,.04); }

/* Section header inside main */
.fn-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 16px; margin-bottom: 18px; border-bottom: 1px solid var(--fn-line); }
.fn-section-head h3 { margin: 0 !important; font-size: 24px !important; line-height: 1.2 !important; color: var(--fn-ink) !important; font-weight: 700 !important; letter-spacing: -.01em; }
.fn-section-head .fn-sub { color: var(--fn-muted); font-size: 13px; margin-top: 2px; }
.fn-section-actions { display: flex; gap: 8px; align-items: center; }

/* Rows (folders on phones, notes everywhere) */
.fn-list { display: flex; flex-direction: column; gap: 10px; }
.fn-row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; padding: 12px 8px 12px 16px; border-radius: var(--fn-radius); border: 1px solid var(--fn-line); background: #fff; color: var(--fn-ink); text-align: left; cursor: pointer; transition: border-color .15s, box-shadow .15s, transform .12s, background .15s; -webkit-tap-highlight-color: transparent; }
.fn-row:active { transform: scale(.99); background: var(--fn-soft); }
.fn-row-icon { font-size: 26px; line-height: 1; width: 40px; height: 40px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--fn-accent) 12%, white); flex-shrink: 0; }
.fn-row-text { flex: 1; min-width: 0; }
.fn-row-title { font-size: 17px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fn-row-meta { font-size: 13px; color: var(--fn-muted); margin-top: 2px; }
.fn-row-chev { color: #94a3b8; display: flex; flex-shrink: 0; }
.fn-row .fn-icon-btn { color: var(--fn-muted); }

/* Folder cards (desktop overview) */
.fn-card-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px; }
.fn-card { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 18px; border-radius: var(--fn-radius); border: 1px solid var(--fn-line); background: #fff; cursor: pointer; text-align: left; color: var(--fn-ink); transition: border-color .15s, box-shadow .15s, transform .12s; }
.fn-card-title { font-weight: 700; font-size: 16px; word-break: break-word; }

/* Empty states */
.fn-empty { text-align: center; color: var(--fn-muted); padding: 36px 16px; }
.fn-empty-icon { font-size: 44px; display: block; margin-bottom: 8px; }
.fn-empty h3 { margin: 0 0 6px !important; color: var(--fn-ink) !important; font-size: 19px !important; }
.fn-empty p { margin: 0 0 16px; }

/* Forms */
.fn-field { display: flex; flex-direction: column; gap: 6px; }
.fn-label { font-size: 12px; font-weight: 700; color: var(--fn-muted); text-transform: uppercase; letter-spacing: .05em; }
.fn-input { width: 100%; min-height: 44px; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 16px; background: #fff; color: var(--fn-ink); transition: border-color .15s, box-shadow .15s; }
.fn-input:focus { outline: none; border-color: var(--fn-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--fn-accent) 22%, transparent); }
.fn-form { display: flex; flex-direction: column; gap: 14px; }
.fn-form-actions { display: flex; gap: 10px; margin-top: 4px; }
.fn-form-actions .fn-btn { flex: 1; min-height: 46px; }
.fn-seg { display: flex; gap: 6px; padding: 4px; background: #f1f5f9; border-radius: 12px; }
.fn-seg button { flex: 1; min-height: 40px; border: none; border-radius: 9px; background: transparent; font-weight: 600; color: var(--fn-muted); cursor: pointer; font-size: 14px; }
.fn-seg button.is-on { background: #fff; color: var(--fn-ink); box-shadow: 0 1px 3px rgba(15,23,42,.12); }

/* Sheets */
.fn-sheet-overlay { position: fixed; inset: 0; z-index: 1000000; background: rgba(15,23,42,.5); display: flex; align-items: center; justify-content: center; padding: 20px; animation: fnFade .18s ease-out; -webkit-backdrop-filter: blur(2px); backdrop-filter: blur(2px); }
.fn-sheet { width: 100%; max-width: 440px; max-height: calc(100vh - 40px); overflow-y: auto; background: #fff; border-radius: 16px; box-shadow: 0 24px 48px -12px rgba(15,23,42,.35); animation: fnPop .2s cubic-bezier(.2,.9,.3,1.2); color: var(--fn-ink, #0f172a); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
.fn-sheet-wide { max-width: 560px; }
.fn-sheet-grip { display: none; }
.fn-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 18px 16px 4px 22px; }
.fn-sheet-head h3 { margin: 0 !important; font-size: 19px !important; color: #0f172a !important; font-weight: 700 !important; }
.fn-sheet-head .fn-icon-btn { color: #64748b; }
.fn-sheet-body { padding: 12px 22px 22px; }
.fn-action-list { display: flex; flex-direction: column; }
.fn-action-row { display: flex; align-items: center; gap: 14px; min-height: 54px; padding: 0 6px; border: none; border-bottom: 1px solid #f1f5f9; background: none; font-size: 17px; color: #0f172a; text-align: left; cursor: pointer; }
.fn-action-row:last-child { border-bottom: none; }
.fn-action-row:active { background: #f8fafc; }
.fn-action-row.is-danger, .fn-menu-item.is-danger { color: #dc2626; }
.fn-menu-wrap { position: relative; display: inline-flex; }
.fn-menu { position: absolute; top: calc(100% + 6px); z-index: 1000; min-width: 210px; padding: 6px; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 16px 36px -12px rgba(15,23,42,.35); animation: fnPop .14s ease-out; color: #0f172a; }
.fn-menu-right { right: 0; } .fn-menu-left { left: 0; }
.fn-menu-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 12px; border: none; background: none; border-radius: 8px; font-size: 14px; color: #0f172a; text-align: left; cursor: pointer; white-space: nowrap; }
.fn-menu-item:hover { background: #f1f5f9; }
.fn-menu-icon { width: 20px; text-align: center; display: inline-flex; justify-content: center; }

/* Floating add button */
.fn-fab { position: fixed; right: max(22px, env(safe-area-inset-right)); bottom: calc(22px + env(safe-area-inset-bottom)); z-index: 9999; width: 60px; height: 60px; border-radius: 50%; border: none; background: var(--fn-accent); color: var(--fn-accent-text); display: flex; align-items: center; justify-content: center; box-shadow: 0 10px 24px -6px rgba(15,23,42,.45); cursor: pointer; transition: transform .15s, box-shadow .15s; }
.fn-fab:active { transform: scale(.94); }

/* Workspace tiles (dashboard) */
.fn-dash-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 6px 0 18px; margin-bottom: 18px; border-bottom: 1px solid var(--fn-line); }
.fn-dash-head h1 { margin: 0 !important; font-size: 26px !important; line-height: 1.2 !important; color: var(--fn-ink) !important; font-weight: 800 !important; letter-spacing: -.02em; }
.fn-dash-head .fn-app-title { display: flex; align-items: center; gap: 12px; min-width: 0; }
.fn-app-icon { width: 40px; height: 40px; border-radius: 10px; object-fit: cover; flex: none; }
.fn-dash-sub { color: var(--fn-muted); font-size: 14px; margin: 0 0 14px; font-weight: 600; }
.fn-ws-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 16px; }
.fn-ws-tile { position: relative; display: flex; flex-direction: column; justify-content: space-between; min-height: 128px; padding: 18px; border-radius: 16px; border: none; text-align: left; cursor: pointer; font-size: 19px; font-weight: 700; overflow: hidden; transition: transform .15s, box-shadow .15s; box-shadow: 0 6px 18px -10px rgba(15,23,42,.45); }
.fn-ws-tile::after { content: ''; position: absolute; right: -30px; top: -30px; width: 120px; height: 120px; border-radius: 50%; background: rgba(255,255,255,.12); pointer-events: none; }
.fn-ws-tile:active { transform: scale(.98); }
.fn-ws-role { font-size: 12px; font-weight: 600; opacity: .85; text-transform: capitalize; }
.fn-ws-name { word-break: break-word; line-height: 1.25; }
.fn-ws-new { background: #f8fafc; color: var(--fn-muted); border: 2px dashed #cbd5e1; box-shadow: none; align-items: center; justify-content: center; font-size: 16px; gap: 6px; text-align: center; }
.fn-ws-new::after { display: none; }
.fn-ws-new:hover { border-color: #94a3b8; color: #334155; box-shadow: none; }

/* Hover effects only where there is a real pointer (no sticky hover after a tap) */
@media (hover: hover) {
.fn-row:hover { border-color: color-mix(in srgb, var(--fn-accent) 45%, #e2e8f0); box-shadow: 0 6px 16px -8px rgba(15,23,42,.25); transform: translateY(-1px); }
.fn-card:hover { border-color: color-mix(in srgb, var(--fn-accent) 45%, #e2e8f0); box-shadow: 0 10px 24px -12px rgba(15,23,42,.3); transform: translateY(-2px); }
.fn-ws-tile:hover { transform: translateY(-3px); box-shadow: 0 16px 30px -12px rgba(15,23,42,.5); }
.fn-fab:hover { transform: translateY(-2px) scale(1.04); box-shadow: 0 14px 28px -8px rgba(15,23,42,.5); }
.fn-folder-link:hover { background: rgba(255,255,255,.75); }
.fn-btn:hover { background: var(--fn-soft); border-color: #94a3b8; }
}

/* View transitions */
@keyframes fnFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes fnPop { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
@keyframes fnSheetUp { from { transform: translateY(100%); } to { transform: none; } }
@keyframes fnInRight { from { opacity: .4; transform: translateX(28px); } to { opacity: 1; transform: none; } }
@keyframes fnInLeft { from { opacity: .4; transform: translateX(-28px); } to { opacity: 1; transform: none; } }
.fn-view-forward { animation: fnInRight .22s ease-out; }
.fn-view-back { animation: fnInLeft .22s ease-out; }
.fn-view-none, .fn-view-fade { animation: fnFade .2s ease-out; }

.fn-skeleton { border-radius: 12px; background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 37%, #f1f5f9 63%); background-size: 400% 100%; animation: fnShimmer 1.4s ease infinite; }
@keyframes fnShimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }

/* Phones */
@media (max-width: 767px) {
    .fn-back-pill { max-width: 42%; font-size: 14px; }
    .fn-appbar-title h2 { font-size: 18px !important; }
    .fn-appbar { min-height: 56px; padding: 6px 6px 6px 4px; padding-top: max(6px, env(safe-area-inset-top)); }
    .fn-body-mobile { padding: 16px 14px calc(110px + env(safe-area-inset-bottom)); }
    .fn-section-head h3 { font-size: 22px !important; }
    .fn-section-head { padding-bottom: 12px; margin-bottom: 14px; }
    .fn-sheet-overlay { align-items: flex-end; padding: 0; }
    .fn-sheet { max-width: none; border-radius: 20px 20px 0 0; max-height: 88vh; animation: fnSheetUp .26s cubic-bezier(.2,.9,.3,1); padding-bottom: env(safe-area-inset-bottom); }
    .fn-sheet-grip { display: block; width: 40px; height: 5px; border-radius: 3px; background: #cbd5e1; margin: 8px auto 0; }
    .fn-sheet-head { padding-top: 10px; }
    .fn-ws-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .fn-ws-tile { min-height: 112px; font-size: 17px; padding: 16px; }
    .fn-row { min-height: 68px; }
    .fn-dash-head h1 { font-size: 24px !important; }
}
.fn-edge .fn-appbar { border-radius: 0; }
@media (prefers-reduced-motion: reduce) {
    .fn-app-container *, .fn-sheet-overlay, .fn-sheet, .fn-menu { animation: none !important; transition: none !important; }
}
@media print {
    .fn-appbar, .fn-sidebar, .fn-fab { display: none !important; }
    .fn-main { border: none !important; padding: 0 !important; box-shadow: none !important; }
}
`;

export const noteToolbarStyles = `
.fn-note-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
.fn-note-mode { font-weight: 600; color: #64748b; font-size: 14px; }
.fn-note-tools { display: flex; gap: 8px; flex-wrap: wrap; }
@media (max-width: 767px) { .fn-hide-narrow { display: none !important; } .fn-note-toolbar { margin-bottom: 12px; } }
`;
