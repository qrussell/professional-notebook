import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import { Sheet, Icon } from './ui';
import { WorkspaceLogo } from './WorkspaceCard';
import { navigate } from '../nav';

/**
 * The workspace's logo and name in the app bar, with a menu of every workspace
 * (shared first, then the person's own) and "All workspaces". It replaces the
 * separate Back-to-Workspaces and Switch Workspace buttons.
 */
const WorkspaceSwitcher = ({ workspace, workspaces = [], isMobile, appName = '' }) => {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);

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

    const go = (w) => { setOpen(false); navigate(w ? { ws: String(w.id) } : {}); };
    const shared = workspaces.filter(w => w.kind === 'shared');
    const own = workspaces.filter(w => w.kind !== 'shared');
    const group = (title, list) => list.length > 0 && (
        <div className="pn-switch-group" role="group" aria-label={title}>
            <div className="pn-switch-head">{title}</div>
            {list.map(w => (
                <button type="button" role="menuitem" key={w.id} className={`pn-switch-item ${String(w.id) === String(workspace.id) ? 'is-current' : ''}`}
                    aria-current={String(w.id) === String(workspace.id) ? 'page' : undefined} onClick={() => go(w)}>
                    <WorkspaceLogo logo={w.logo} name={w.name} size={26} />
                    <span className="pn-switch-name">{w.name}</span>
                    {String(w.id) === String(workspace.id) && <span className="pn-switch-tick" aria-hidden="true">✓</span>}
                </button>
            ))}
        </div>
    );
    const list = (
        <div className="pn-switch-list" role="menu">
            {group(appName ? sprintf(__('From %s', 'professional-notebook'), appName) : __('Shared with you', 'professional-notebook'), shared)}
            {group(__('Your workspaces', 'professional-notebook'), own)}
            <button type="button" role="menuitem" className="pn-switch-item pn-switch-all" onClick={() => go(null)}>
                <span className="pn-switch-all-icon" aria-hidden="true">{Icon.grid(18)}</span>
                <span className="pn-switch-name">{__('All workspaces', 'professional-notebook')}</span>
            </button>
        </div>
    );
    return (
        <div className="pn-switch" ref={wrapRef}>
            <button type="button" className="pn-switch-btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
                title={__('Switch workspace', 'professional-notebook')}>
                <WorkspaceLogo logo={workspace.logo} name={workspace.name} size={28} className="pn-switch-logo" />
                <span className="pn-switch-label">{workspace.name}</span>
                <span className="pn-switch-caret" aria-hidden="true">▾</span>
                <span className="pn-sr">{__('Switch workspace', 'professional-notebook')}</span>
            </button>
            {open && !isMobile && <div className="pn-menu pn-menu-left pn-switch-menu">{list}</div>}
            {open && isMobile && <Sheet title={__('Switch workspace', 'professional-notebook')} onClose={() => setOpen(false)}>{list}</Sheet>}
        </div>
    );
};

export const switcherStyles = `
.pn-home-section { margin-bottom: 22px; }
.pn-home-section .pn-section-head { padding-bottom: 8px; margin-bottom: 10px; }
.pn-home-section .pn-section-head h3 { font-size: 18px !important; }
.pn-home-hint { color: #475569; margin: 8px 0 20px; }
.pn-account-portal { width: 100%; justify-content: center; margin-bottom: 12px; }
.pn-switch { position: relative; flex-shrink: 1; min-width: 0; }
.pn-switch-btn { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; max-width: 300px; padding: 6px 16px 6px 8px; border: none; border-radius: 999px; background: rgba(0,0,0,.16); color: inherit; font-weight: 700; font-size: 16px; cursor: pointer; min-width: 0; }
.pn-appbar.is-light .pn-switch-btn { background: rgba(0,0,0,.07); }
@media (hover: hover) { .pn-switch-btn:hover { background: rgba(0,0,0,.24); } .pn-appbar.is-light .pn-switch-btn:hover { background: rgba(0,0,0,.12); } }
.pn-switch-btn:focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }
.pn-switch-logo { flex: none; border-radius: 8px; background: #fff; color: var(--pn-accent-ink, var(--pn-accent)); }
.pn-switch-label { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-switch-caret { font-size: 12px; opacity: .85; flex: none; }
.pn-switch-menu { min-width: 260px; max-width: 340px; max-height: 70vh; overflow-y: auto; padding: 6px; }
.pn-switch-group + .pn-switch-group { border-top: 1px solid #eef2f7; margin-top: 4px; padding-top: 4px; }
.pn-switch-head { font-size: 12px; font-weight: 700; color: #475569; padding: 8px 10px 4px; }
.pn-switch-item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 6px 10px; border: none; border-radius: 8px; background: none; color: #0f172a; font-size: 15px; text-align: left; cursor: pointer; }
.pn-switch-item:hover, .pn-switch-item:focus-visible { background: #f1f5f9; }
.pn-switch-item.is-current { font-weight: 700; }
.pn-switch-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pn-switch-tick { color: var(--pn-accent-ink, var(--pn-accent)); font-weight: 700; }
.pn-switch-all { border-top: 1px solid #eef2f7; margin-top: 4px; border-radius: 0 0 8px 8px; color: var(--pn-accent-ink, var(--pn-accent)); font-weight: 600; }
.pn-switch-all-icon { width: 26px; display: inline-flex; justify-content: center; }
.pn-menu-left { left: 0; right: auto; }
.pn-crumbs-inline { align-items: center; overflow: hidden; margin-left: 0; font-size: 15px; opacity: 1; }
.pn-crumbs-inline h2 { min-width: 0; }
.pn-crumbs-inline .pn-crumb { font-size: 15px; font-weight: 600; opacity: .9; }
.pn-back-icon { flex: none; width: 42px; height: 42px; }
@media (max-width: 767px) { .pn-switch-btn { max-width: 60vw; font-size: 15px; } }
`;

export default WorkspaceSwitcher;
