/**
 * The page tabs of a note.
 * Tap a tab to open it. Long-press a tab (or right-click / double-click it, or use the
 * ⋯ on the open tab) for its actions: rename, move, duplicate, delete.
 * The "Pages" button lists every page, for jumping and reordering on narrow screens.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import { Sheet, Icon, useIsMobile } from './ui';

const LONG_PRESS_MS = 450;

const useLongPress = (onLongPress) => {
    const timer = useRef(null);
    const start = useRef(null);
    const fired = useRef(false);
    const clear = () => { clearTimeout(timer.current); timer.current = null; };
    return {
        fired,
        handlers: {
            onPointerDown: (e) => {
                if (e.button && e.button !== 0) return;
                fired.current = false;
                start.current = { x: e.clientX, y: e.clientY };
                clear();
                timer.current = setTimeout(() => {
                    fired.current = true;
                    if (navigator.vibrate) navigator.vibrate(10);
                    onLongPress();
                }, LONG_PRESS_MS);
            },
            onPointerMove: (e) => {
                if (start.current && (Math.abs(e.clientX - start.current.x) > 8 || Math.abs(e.clientY - start.current.y) > 8)) clear();
            },
            onPointerUp: clear,
            onPointerLeave: clear,
            onPointerCancel: clear,
        },
    };
};

const Tab = ({ tab, active, canEdit, onSelect, onActions }) => {
    const ref = useRef(null);
    const { fired, handlers } = useLongPress(() => canEdit && onActions());
    useEffect(() => {
        if (active && ref.current && ref.current.scrollIntoView) {
            ref.current.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        }
    }, [active]);
    return (
        <div ref={ref} className={`pn-ptab ${active ? 'is-active' : ''}`} role="presentation">
            <button
                type="button"
                role="tab"
                aria-selected={active}
                className="pn-ptab-btn"
                {...(canEdit ? handlers : {})}
                onClick={() => { if (fired.current) { fired.current = false; return; } onSelect(); }}
                onDoubleClick={() => canEdit && onActions()}
                onContextMenu={(e) => { if (canEdit) { e.preventDefault(); onActions(); } }}
                title={canEdit ? __('Press and hold for page options', 'professional-notebook') : undefined}
            >
                {tab.title || __('Untitled', 'professional-notebook')}
            </button>
            {active && canEdit && (
                <button type="button" className="pn-ptab-more" onClick={onActions} aria-label={sprintf(__('Options for %s', 'professional-notebook'), tab.title)}>
                    {Icon.more(16)}
                </button>
            )}
        </div>
    );
};

const PageTabs = ({ tabs, activeTabId, onSelect, canEdit, onRename, onMove, onDuplicate, onDelete, onAdd, onAddFromTemplate, onSaveAsTemplate }) => {
    const isMobile = useIsMobile();
    const [actionsFor, setActionsFor] = useState(null); // tab id
    const [renaming, setRenaming] = useState(null); // { id, value }
    const [showAll, setShowAll] = useState(false);
    const [reorder, setReorder] = useState(false);
    const openList = (withReorder) => { setReorder(!!withReorder); setShowAll(true); };

    const actionTab = tabs.find((t) => t.id === actionsFor);
    const actionIndex = tabs.findIndex((t) => t.id === actionsFor);

    const closeActions = () => setActionsFor(null);
    const doAndClose = (fn) => () => { closeActions(); fn(); };

    const submitRename = (e) => {
        e.preventDefault();
        const value = (renaming.value || '').trim();
        if (value) onRename(renaming.id, value);
        setRenaming(null);
    };

    return (
        <>
            <div className={`pn-hide-print pn-tab-bar pn-ptabs ${isMobile ? 'is-chips' : ''}`}>
                <div className="pn-ptabs-scroll" role="tablist" aria-label={__('Pages', 'professional-notebook')}>
                    {tabs.map((tab) => (
                        <Tab key={tab.id} tab={tab} active={tab.id === activeTabId} canEdit={canEdit}
                            onSelect={() => onSelect(tab.id)} onActions={() => setActionsFor(tab.id)} />
                    ))}
                </div>
                <div className="pn-ptabs-end">
                    {canEdit && (
                        <button type="button" className="pn-ptabs-tool" onClick={onAdd} title={__('Add Page', 'professional-notebook')} aria-label={__('Add Page', 'professional-notebook')}>
                            {Icon.plus(18)}{!isMobile && <span>{__('Add Page', 'professional-notebook')}</span>}
                        </button>
                    )}
                    {tabs.length > 1 && (
                        <button type="button" className="pn-ptabs-tool" onClick={() => openList(false)} title={__('All pages', 'professional-notebook')} aria-label={__('All pages', 'professional-notebook')}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><circle cx="3.5" cy="6" r="1" fill="currentColor" /><circle cx="3.5" cy="12" r="1" fill="currentColor" /><circle cx="3.5" cy="18" r="1" fill="currentColor" /></svg>
                            <span className="pn-ptabs-count">{tabs.length}</span>
                        </button>
                    )}
                </div>
            </div>

            {actionTab && (
                <Sheet title={actionTab.title} onClose={closeActions}>
                    <div className="pn-action-list" role="menu">
                        <button type="button" role="menuitem" className="pn-action-row" onClick={doAndClose(() => setRenaming({ id: actionTab.id, value: actionTab.title }))}>
                            <span className="pn-menu-icon" aria-hidden="true">✎</span>{__('Rename Page', 'professional-notebook')}
                        </button>
                        {actionIndex > 0 && (
                            <button type="button" role="menuitem" className="pn-action-row" onClick={() => onMove(actionTab.id, 'left')}>
                                <span className="pn-menu-icon" aria-hidden="true">←</span>{__('Move Left', 'professional-notebook')}
                            </button>
                        )}
                        {actionIndex < tabs.length - 1 && (
                            <button type="button" role="menuitem" className="pn-action-row" onClick={() => onMove(actionTab.id, 'right')}>
                                <span className="pn-menu-icon" aria-hidden="true">→</span>{__('Move Right', 'professional-notebook')}
                            </button>
                        )}
                        {tabs.length > 2 && (
                            <button type="button" role="menuitem" className="pn-action-row" onClick={doAndClose(() => openList(true))}>
                                <span className="pn-menu-icon" aria-hidden="true">↕</span>{__('Reorder Pages', 'professional-notebook')}
                            </button>
                        )}
                        <button type="button" role="menuitem" className="pn-action-row" onClick={doAndClose(() => onDuplicate(actionTab.id))}>
                            <span className="pn-menu-icon" aria-hidden="true">⎘</span>{__('Duplicate Page', 'professional-notebook')}
                        </button>
                        {onSaveAsTemplate && (
                            <button type="button" role="menuitem" className="pn-action-row" onClick={doAndClose(() => onSaveAsTemplate(actionTab.id))}>
                                <span className="pn-menu-icon" aria-hidden="true">💾</span>{__('Save Page as Template', 'professional-notebook')}
                            </button>
                        )}
                        {onAddFromTemplate && (
                            <button type="button" role="menuitem" className="pn-action-row" onClick={doAndClose(onAddFromTemplate)}>
                                <span className="pn-menu-icon" aria-hidden="true">📄</span>{__('Add Page from Template', 'professional-notebook')}
                            </button>
                        )}
                        {tabs.length > 1 && (
                            <button type="button" role="menuitem" className="pn-action-row is-danger" onClick={doAndClose(() => onDelete(actionTab.id))}>
                                <span className="pn-menu-icon" aria-hidden="true">🗑️</span>{__('Delete Page', 'professional-notebook')}
                            </button>
                        )}
                    </div>
                </Sheet>
            )}

            {renaming && (
                <Sheet title={__('Rename Page', 'professional-notebook')} onClose={() => setRenaming(null)}>
                    <form onSubmit={submitRename} className="pn-form">
                        <input className="pn-input" type="text" value={renaming.value} autoFocus required
                            onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
                            onFocus={(e) => e.target.select()} />
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => setRenaming(null)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="pn-btn pn-btn-primary">{__('Save', 'professional-notebook')}</button>
                        </div>
                    </form>
                </Sheet>
            )}

            {showAll && (
                <Sheet title={__('Pages', 'professional-notebook')} onClose={() => setShowAll(false)}>
                    <ol className="pn-pages-list">
                        {tabs.map((tab, i) => (
                            <li key={tab.id} className={tab.id === activeTabId ? 'is-active' : ''}>
                                <button type="button" className="pn-pages-name" onClick={() => { onSelect(tab.id); setShowAll(false); }}>
                                    <span className="pn-pages-num">{i + 1}</span>{tab.title || __('Untitled', 'professional-notebook')}
                                </button>
                                {canEdit && !reorder && (
                                    <button type="button" className="pn-icon-btn" style={{ color: '#64748b' }} onClick={() => setActionsFor(tab.id)} aria-label={sprintf(__('Options for %s', 'professional-notebook'), tab.title)}>{Icon.more(18)}</button>
                                )}
                                {canEdit && reorder && (
                                    <span className="pn-pages-move">
                                        <button type="button" className="pn-icon-btn" disabled={i === 0} onClick={() => onMove(tab.id, 'left')} aria-label={sprintf(__('Move %s up', 'professional-notebook'), tab.title)}>
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15" /></svg>
                                        </button>
                                        <button type="button" className="pn-icon-btn" disabled={i === tabs.length - 1} onClick={() => onMove(tab.id, 'right')} aria-label={sprintf(__('Move %s down', 'professional-notebook'), tab.title)}>
                                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
                                        </button>
                                    </span>
                                )}
                            </li>
                        ))}
                    </ol>
                    {canEdit && (
                        <div className="pn-form-actions" style={{ marginTop: '12px' }}>
                            {tabs.length > 1 && (
                                <button type="button" className={`pn-btn ${reorder ? 'pn-btn-primary' : ''}`} onClick={() => setReorder(!reorder)}>
                                    {reorder ? __('Done', 'professional-notebook') : <>↕ {__('Reorder', 'professional-notebook')}</>}
                                </button>
                            )}
                            {!reorder && (
                                <button type="button" className="pn-btn" onClick={() => { onAdd(); setShowAll(false); }}>
                                    {Icon.plus(18)} {__('Add Page', 'professional-notebook')}
                                </button>
                            )}
                            {!reorder && onAddFromTemplate && (
                                <button type="button" className="pn-btn" onClick={() => { onAddFromTemplate(); setShowAll(false); }}>
                                    📄 {__('From Template', 'professional-notebook')}
                                </button>
                            )}
                        </div>
                    )}
                </Sheet>
            )}
        </>
    );
};

export const pageTabStyles = `
.pn-ptabs { display: flex; align-items: stretch; gap: 6px; margin-bottom: 20px; border-bottom: 1px solid var(--pn-line, #e2e8f0); }
.pn-ptabs-scroll { flex: 1; min-width: 0; display: flex; gap: 4px; overflow-x: auto; scroll-snap-type: x proximity; scrollbar-width: none; -webkit-overflow-scrolling: touch;
    -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent); mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent); padding-right: 20px; }
.pn-ptabs-scroll::-webkit-scrollbar { display: none; }
.pn-ptab { flex-shrink: 0; display: flex; align-items: center; scroll-snap-align: start; border-bottom: 3px solid transparent; margin-bottom: -1px; }
.pn-ptab.is-active { border-bottom-color: var(--pn-accent, #0284c7); }
.pn-ptab-btn { min-height: 44px; padding: 8px 14px; border: none; background: none; color: var(--pn-muted, #64748b); font-size: 15px; font-weight: 600; cursor: pointer; white-space: nowrap; max-width: 200px; overflow: hidden; text-overflow: ellipsis;
    -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; border-radius: 8px 8px 0 0; transition: color .15s, background .15s; }
.pn-ptab.is-active .pn-ptab-btn { color: var(--pn-ink, #0f172a); padding-right: 4px; }
.pn-ptab-more { width: 30px; height: 30px; margin-right: 4px; border: none; border-radius: 8px; background: none; color: var(--pn-muted, #64748b); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.pn-ptab-more:hover, .pn-ptab-more:active { background: rgba(100,116,139,.12); }
.pn-ptabs-end { display: flex; align-items: center; gap: 4px; flex-shrink: 0; padding-bottom: 4px; }
.pn-ptabs-tool { display: inline-flex; align-items: center; gap: 4px; min-width: 40px; height: 38px; padding: 0 10px; border: 1px solid var(--pn-line, #e2e8f0); border-radius: 10px; background: #fff; color: var(--pn-accent, #0284c7); font-weight: 600; font-size: 14px; cursor: pointer; justify-content: center; }
.pn-ptabs-count { font-size: 13px; color: var(--pn-muted, #64748b); }
@media (hover: hover) { .pn-ptab-btn:hover { color: var(--pn-ink, #0f172a); background: rgba(100,116,139,.08); } .pn-ptabs-tool:hover { background: #f8fafc; } }
.pn-pages-list { list-style: none; margin: 0; padding: 0; }
.pn-pages-list li { display: flex; align-items: center; gap: 4px; border-bottom: 1px solid #f1f5f9; }
.pn-pages-list li:last-child { border-bottom: none; }
.pn-pages-name { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; min-height: 52px; border: none; background: none; text-align: left; font-size: 16px; color: #0f172a; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 4px; }
.pn-pages-list li.is-active .pn-pages-name { font-weight: 700; }
.pn-pages-num { width: 26px; height: 26px; flex-shrink: 0; border-radius: 50%; background: #f1f5f9; color: #64748b; font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
.pn-pages-list li.is-active .pn-pages-num { background: var(--pn-accent, #0284c7); color: var(--pn-accent-text, #fff); }
.pn-pages-move { display: flex; align-items: center; color: #64748b; }
.pn-pages-move .pn-icon-btn:disabled { opacity: .3; cursor: default; }
`;

/* Phones: one row of large pill tabs that slides sideways; the open tab scrolls into view. */
export const pageChipStyles = `
.pn-ptabs.is-chips { border-bottom: none; gap: 6px; align-items: center; }
.pn-ptabs.is-chips .pn-ptabs-scroll { gap: 8px; padding: 2px 24px 2px 0; scroll-snap-type: x proximity; }
.pn-ptabs.is-chips .pn-ptab { border: none; margin: 0; border-radius: 999px; background: #eef2f7; }
.pn-ptabs.is-chips .pn-ptab.is-active { background: var(--pn-accent, #0284c7); }
.pn-ptabs.is-chips .pn-ptab-btn { min-height: 40px; padding: 6px 14px; border-radius: 999px; font-size: 15px; color: #334155; max-width: 180px; }
.pn-ptabs.is-chips .pn-ptab.is-active .pn-ptab-btn { color: var(--pn-accent-text, #fff); padding-right: 2px; }
.pn-ptabs.is-chips .pn-ptab-more { color: var(--pn-accent-text, #fff); width: 32px; height: 32px; margin-right: 4px; border-radius: 999px; }
.pn-ptabs.is-chips .pn-ptab-more:active { background: rgba(255,255,255,.2); }
.pn-ptabs.is-chips .pn-ptabs-end { padding: 0; gap: 6px; }
.pn-ptabs.is-chips .pn-ptabs-tool { height: 40px; min-width: 40px; padding: 0 8px; border-radius: 999px; }
`;

export default PageTabs;
