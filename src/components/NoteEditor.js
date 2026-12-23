import { __ } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { getBlockType, createBlock, cloneBlock, categoriesIn, BLOCK_GROUPS, blocksInGroup, UnknownBlock } from '../blocks';
import { Sheet } from './ui';
import { mergeNoteTabs, toTabs } from '../offline/merge';
import * as offline from '../offline';
import { setLeaveGuard, takePendingPage } from '../nav';
import { isTextEditing } from './RichTextEditor';
import PageTabs, { pageTabStyles, pageChipStyles } from './PageTabs';
import { pageFromTemplate } from './templateUtils';
import { lazyComponent } from '../lazy';

// The template gallery and Save as template sheet load on demand.
const TemplateGallery = lazyComponent(() => import(/* webpackChunkName: "note-editor" */ './TemplateGallery'), null);
const SaveTemplateSheet = lazyComponent(() => import(/* webpackChunkName: "note-editor" */ './TemplateGallery').then(m => ({ default: m.SaveTemplateSheet })), null);
import Comments from './Comments';

// What the server stored after cleaning the HTML; the base for later merges.
const storedTabs = (res, sent) => {
    const stored = res && res.content ? toTabs(res.content) : [];
    return stored.length ? stored : sent;
};

const NoteEditor = ({ noteId, workspaceId, workspaceName = '', folderId, workspaceColor, onClose, onNoteCreated, onNoteUpdated, onTemplateSaved, canEdit = true, canTick = canEdit, canManage = false }) => {
    const [title, setTitle] = useState('');
    const [tabs, setTabs] = useState([]);
    
    // NEW STATES FOR VERSION CONTROL
    const [baseTabs, setBaseTabs] = useState([]);
    const [lastModified, setLastModified] = useState(null);
    const [isMergeMode, setIsMergeMode] = useState(false);
    const [serverTabsState, setServerTabsState] = useState(null);

    const [activeTabId, setActiveTabId] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false); 
    const [syncNotice, setSyncNotice] = useState('');
    const [isAddingBlock, setIsAddingBlock] = useState(false);

    // Refs so queued saves and the poller always see the latest server version.
    const lastModRef = useRef(null);
    const baseRef = useRef([]);
    const saveChain = useRef(Promise.resolve());
    const pendingSaves = useRef(0);
    const setLM = (v) => { lastModRef.current = v; setLastModified(v); };
    const setBase = (t) => { baseRef.current = t; setBaseTabs(t); };
    const savedTitleRef = useRef('');
    // Latest tabs, so quick edits from different blocks (or a text block saving as it
    // unmounts) never build on a stale copy.
    const tabsRef = useRef(tabs);
    tabsRef.current = tabs;

    useEffect(() => {
        if (!syncNotice) return;
        const t = setTimeout(() => setSyncNotice(''), 8000);
        return () => clearTimeout(t);
    }, [syncNotice]);

    useEffect(() => {
        setIsLoading(true);
        apiFetch({ path: `/professional-notebook/v1/notes/${noteId}` })
            .then((data) => {
                setTitle(data.title);
                savedTitleRef.current = data.title;
                let loadedContent = data.content;
                let initialTabs = [];
                
                if (Array.isArray(loadedContent) && loadedContent.length > 0) {
                    initialTabs = [{ id: `tab_${Date.now()}`, title: __('Page 1', 'professional-notebook'), blocks: loadedContent }];
                } else if (loadedContent && loadedContent.tabs) {
                    initialTabs = loadedContent.tabs;
                } else {
                    initialTabs = [{ id: `tab_${Date.now()}`, title: __('Page 1', 'professional-notebook'), blocks: [] }];
                }
                
                setTabs(initialTabs);
                setBase(initialTabs); // Save pristine state for merging
                setLM(data.last_modified); // Save database timestamp
                // Opened from a search result: start on the page that matched.
                const wantPage = takePendingPage(Number(noteId));
                setActiveTabId(initialTabs.some(t => t.id === wantPage) ? wantPage : initialTabs[0].id);

                if (canEdit && (!data.content || (Array.isArray(data.content) && data.content.length === 0) || (data.content.tabs && data.content.tabs.length === 0))) {
                    setIsEditMode(true);
                }
                setIsLoading(false);
                // Offline edits to this note that could not be merged automatically.
                return offline.getConflict(Number(noteId)).then(openOfflineConflict);
            })
            .catch(console.error);
    }, [noteId, canEdit]);

    // --- OFFLINE SYNC EVENTS ---
    useEffect(() => {
        const onSynced = (e) => {
            const d = e.detail;
            if (d.noteId !== Number(noteId) || d.stillPending) return;
            if (isTextEditing()) return; // don't swap the page under someone typing
            if (!d.merged) {
                setLM(d.lastModified);
            } else if (!isEditMode && !isMergeMode) {
                const merged = toTabs(d.content);
                setTabs(merged);
                setBase(merged);
                setLM(d.lastModified);
            }
        };
        const onConflict = (e) => {
            if (e.detail.noteId === Number(noteId)) offline.getConflict(Number(noteId)).then(openOfflineConflict);
        };
        window.addEventListener('pronb-offline-synced', onSynced);
        window.addEventListener('pronb-offline-conflict', onConflict);
        return () => {
            window.removeEventListener('pronb-offline-synced', onSynced);
            window.removeEventListener('pronb-offline-conflict', onConflict);
        };
    }, [noteId, isEditMode, isMergeMode]);

    // A search result for this note, while it is already open: switch to the page that matched.
    useEffect(() => {
        const onOpenPage = (e) => {
            if (!e.detail || e.detail.noteId !== Number(noteId)) return;
            const page = takePendingPage(Number(noteId));
            if (page && tabsRef.current.some(t => t.id === page)) setActiveTabId(page);
        };
        window.addEventListener('pronb-open-page', onOpenPage);
        return () => window.removeEventListener('pronb-open-page', onOpenPage);
    }, [noteId]);

    // --- SMART POLLING SYNC ---
    // Other people's changes are shown quietly while this note is being viewed.
    useEffect(() => {
        if (isEditMode || isMergeMode) return;

        const fetchUpdates = () => {
            if (document.visibilityState !== 'visible' || pendingSaves.current > 0 || isTextEditing()) return;

            apiFetch({ path: `/professional-notebook/v1/notes/${noteId}` })
                .then((data) => {
                    // Skip if nothing changed, or if a save of ours started meanwhile.
                    if (!data || data.last_modified === lastModRef.current || pendingSaves.current > 0 || isTextEditing()) return;
                    const serverTabs = toTabs(data.content);
                    if (serverTabs.length) {
                        setTabs(serverTabs);
                        setBase(serverTabs);
                        setActiveTabId(current => serverTabs.some(t => t.id === current) ? current : serverTabs[0].id);
                    }
                    if (typeof data.title === 'string') { setTitle(data.title); savedTitleRef.current = data.title; }
                    setLM(data.last_modified);
                })
                .catch(err => console.error("Sync failed:", err));
        };

        const syncInterval = setInterval(fetchUpdates, 15000); 
        document.addEventListener("visibilitychange", fetchUpdates);

        return () => {
            clearInterval(syncInterval);
            document.removeEventListener("visibilitychange", fetchUpdates);
        };
    }, [noteId, isEditMode, isMergeMode]);

    // Unsaved Edit Layout changes: ask before leaving the note (Back button, swipe, links).
    const hasUnsavedLayout = () => isEditMode && canEdit && (title !== savedTitleRef.current || JSON.stringify(tabs) !== JSON.stringify(baseRef.current));
    const guardRef = useRef(hasUnsavedLayout);
    guardRef.current = hasUnsavedLayout;
    useEffect(() => {
        setLeaveGuard(() => !guardRef.current() || window.confirm(__('You have unsaved layout changes. Leave without saving them?', 'professional-notebook')));
        const onUnload = (e) => { if (guardRef.current()) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', onUnload);
        return () => { setLeaveGuard(null); window.removeEventListener('beforeunload', onUnload); };
    }, []);

    const cancelLayoutEdit = () => {
        if (hasUnsavedLayout() && !window.confirm(__('Discard your layout changes?', 'professional-notebook'))) return;
        const base = baseRef.current;
        setTabs(base);
        setTitle(savedTitleRef.current);
        setActiveTabId(current => base.some(t => t.id === current) ? current : (base[0] && base[0].id));
        setIsEditMode(false);
    };

    const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];
    const activeBlocks = activeTab ? (activeTab.blocks || []) : [];

    // Show this device's unsynced version against the server's in the merge screen.
    const openOfflineConflict = (conflict) => {
        if (!conflict || !canEdit) return;
        const local = toTabs(conflict.content);
        const base = toTabs(conflict.baseContent);
        if (!local.length) return;
        setTabs(local);
        setBase(base);
        setLM(conflict.baseLastModified);
        setActiveTabId(local[0].id);
        setIsEditMode(true);
        handleConflictResponse({ server_blocks: { tabs: conflict.serverTabs || [] }, db_modified: conflict.dbModified }, { base, local, noteTitle: conflict.title || title, onSaved: () => setIsEditMode(false) });
    };

    // --- CONFLICT RESOLUTION BRAIN ---
    // Someone else saved this note since we last loaded it. Combine both sets of
    // changes and save quietly; only a real clash with the user's own edits made in
    // Edit Layout opens the conflict screen.
    const handleConflictResponse = (errData, opts = {}) => {
        const { base = baseRef.current, local = tabs, noteTitle = title, fromView = false, onSaved, attempt = 0 } = opts;
        const serverTabs = toTabs(errData && errData.server_blocks);
        const dbModified = errData && errData.db_modified;
        const { tabs: merged, conflicts } = mergeNoteTabs(base, local, serverTabs);

        if (conflicts.length === 0) {
            setTabs(merged);
            setBase(serverTabs);
            setLM(dbModified);
            return apiFetch({
                path: `/professional-notebook/v1/notes/${noteId}`,
                method: 'PUT',
                data: { title: noteTitle, content: { tabs: merged }, last_modified: dbModified }
            }).then(res => {
                setLM(res.last_modified);
                setBase(storedTabs(res, merged));
                if (onSaved) onSaved();
            }).catch(err => {
                if ((err.code === 'conflict' || err.status === 409) && attempt < 3) {
                    return handleConflictResponse(err.data, { ...opts, base: serverTabs, local: merged, attempt: attempt + 1 });
                }
                throw err;
            });
        }

        if (fromView) {
            // Both people changed the same item at the same moment while viewing:
            // show the other person's version and say so, without leaving view mode.
            setTabs(serverTabs);
            setBase(serverTabs);
            setLM(dbModified);
            setActiveTabId(current => serverTabs.some(t => t.id === current) ? current : (serverTabs[0] && serverTabs[0].id));
            setSyncNotice(__('Someone else changed this at the same time, so their version is shown. Check your last change.', 'professional-notebook'));
            return Promise.resolve();
        }

        // HARD CONFLICT while editing the layout - show the conflict screen
        setServerTabsState(serverTabs);
        setIsMergeMode(true);
        return Promise.resolve();
    };

    // Saves made while viewing (ticking items, renaming a page) run one at a time, so
    // quick taps never conflict with each other.
    const silentAutoSave = (currentTabs) => {
        // Contributors save too: the server keeps only their ticks.
        if (!canEdit && !canTick) return;
        const editBase = baseRef.current;
        const viewing = !isEditMode;
        pendingSaves.current += 1;
        saveChain.current = saveChain.current.then(() => {
            let toSend = currentTabs;
            if (baseRef.current !== editBase) {
                // The server version moved on since this change was made: re-apply it on top.
                const m = mergeNoteTabs(editBase, currentTabs, baseRef.current);
                if (!m.conflicts.length) toSend = m.tabs;
            }
            return apiFetch({
                path: `/professional-notebook/v1/notes/${noteId}`,
                method: 'PUT',
                data: { title: title, content: { tabs: toSend }, last_modified: lastModRef.current }
            })
            .then(res => {
                setLM(res.last_modified);
                setBase(storedTabs(res, toSend));
                if (toSend !== currentTabs && pendingSaves.current === 1) setTabs(toSend);
            })
            .catch(err => {
                if (err.code === 'conflict' || err.status === 409) {
                    return handleConflictResponse(err.data, { base: baseRef.current, local: toSend, fromView: viewing });
                }
                throw err;
            });
        }).catch(console.error).then(() => { pendingSaves.current -= 1; });
    };

    const handleSave = (forceOverwrite = false) => {
        if (!canEdit) return;
        setIsSaving(true);
        apiFetch({
            path: `/professional-notebook/v1/notes/${noteId}`,
            method: 'PUT',
            data: { 
                title: title, 
                content: { tabs: tabs },
                last_modified: forceOverwrite ? null : lastModified 
            } 
        }).then((response) => {
            setIsSaving(false);
            setIsEditMode(false); 
            setLM(response.last_modified);
            const stored = storedTabs(response, tabs);
            setBase(stored);
            setTabs(stored);
            savedTitleRef.current = title;
            if (onNoteUpdated) onNoteUpdated(noteId, title); 
        }).catch(err => {
            setIsSaving(false);
            if (err.code === 'conflict' || err.status === 409) {
                setIsSaving(true);
                handleConflictResponse(err.data, {
                    local: tabs,
                    onSaved: () => {
                        setIsEditMode(false);
                        if (onNoteUpdated) onNoteUpdated(noteId, title);
                    },
                }).catch(e => {
                    console.error(e);
                    alert(__('An error occurred while saving.', 'professional-notebook'));
                }).then(() => setIsSaving(false));
            } else {
                console.error(err);
                alert(__('An error occurred while saving.', 'professional-notebook'));
            }
        });
    };
    
    // Save the whole note, or one page, as a template (opens a sheet).
    const [saveTemplate, setSaveTemplate] = useState(null); // { kind, title, content }
    const [isPageGalleryOpen, setIsPageGalleryOpen] = useState(false);
    const handleSaveToLibrary = () => setSaveTemplate({ kind: 'note', title, content: { tabs } });
    const handleSavePageAsTemplate = (tabId) => {
        const tab = tabs.find(t => t.id === tabId);
        if (tab) setSaveTemplate({ kind: 'page', title: tab.title, content: { tabs: [tab] } });
    };
    const handleAddPageFromTemplate = (tpl) => {
        setIsPageGalleryOpen(false);
        if (!canEdit || !tpl) return;
        const newTab = pageFromTemplate(tpl);
        const updatedTabs = [...tabs, newTab];
        setTabs(updatedTabs);
        setActiveTabId(newTab.id);
        if (!isEditMode) silentAutoSave(updatedTabs);
    };

    // --- TAB MANAGEMENT FUNCTIONS ---
    const handleAddTab = () => {
        if (!canEdit) return;
        const newTab = { id: `tab_${Date.now()}`, title: `${__('Page', 'professional-notebook')} ${tabs.length + 1}`, blocks: [] };
        const updatedTabs = [...tabs, newTab];
        setTabs(updatedTabs);
        setActiveTabId(newTab.id);
        if (!isEditMode) silentAutoSave(updatedTabs);
    };

    const handleDuplicateTab = (tabId, e) => {
        if (e) e.stopPropagation();
        if (!canEdit) return; 
        const tabToCopy = tabs.find(t => t.id === tabId);
        if (!tabToCopy) return;

        const clonedBlocks = (tabToCopy.blocks || []).map(block => cloneBlock(block));
        
        const newTab = {
            id: `tab_${Date.now()}`,
            title: `${tabToCopy.title} ${__('(Copy)', 'professional-notebook')}`,
            blocks: clonedBlocks
        };

        const updatedTabs = [...tabs, newTab];
        setTabs(updatedTabs);
        setActiveTabId(newTab.id); 
        if (!isEditMode) silentAutoSave(updatedTabs);
    };

    const handleRenameTab = (tabId, newTitle) => {
        if (!canEdit) return;
        const updatedTabs = tabs.map(t => t.id === tabId ? { ...t, title: newTitle } : t);
        setTabs(updatedTabs);
        if (!isEditMode) silentAutoSave(updatedTabs);
    };
    
    const handleDeleteTab = (tabId, e) => {
        if (e) e.stopPropagation();
        if (!canEdit) return;
        if (tabs.length === 1) return alert(__('You must have at least one page.', 'professional-notebook'));
        if (!window.confirm(__('Delete this entire page and all its blocks?', 'professional-notebook'))) return;
        
        const remainingTabs = tabs.filter(t => t.id !== tabId);
        setTabs(remainingTabs);
        if (activeTabId === tabId) setActiveTabId(remainingTabs[0].id);
        if (!isEditMode) silentAutoSave(remainingTabs);
    };
    
    const handleMoveTab = (tabId, direction, e) => {
        if (e) e.stopPropagation();
        if (!canEdit) return;
        
        const currentIndex = tabs.findIndex(t => t.id === tabId);
        if (currentIndex === -1) return;

        const newTabs = [...tabs];

        if (direction === 'left' && currentIndex > 0) {
            [newTabs[currentIndex - 1], newTabs[currentIndex]] = [newTabs[currentIndex], newTabs[currentIndex - 1]];
        } else if (direction === 'right' && currentIndex < newTabs.length - 1) {
            [newTabs[currentIndex + 1], newTabs[currentIndex]] = [newTabs[currentIndex], newTabs[currentIndex + 1]];
        } else {
            return; 
        }

        setTabs(newTabs);
        if (!isEditMode) silentAutoSave(newTabs); 
    };
    
    // --- BLOCK MANAGEMENT ---
    const addBlock = (type) => {
        if (!canEdit) return;
        const newBlock = createBlock(type);
        setIsAddingBlock(false);
        const updatedTabs = tabs.map(t => t.id === activeTabId ? { ...t, blocks: [...(t.blocks || []), newBlock] } : t);
        setTabs(updatedTabs);
    };

    const moveBlock = (index, direction) => {
        if (!canEdit) return;
        const newActiveBlocks = [...activeBlocks];
        if (direction === 'up' && index > 0) {
            [newActiveBlocks[index - 1], newActiveBlocks[index]] = [newActiveBlocks[index], newActiveBlocks[index - 1]];
        } else if (direction === 'down' && index < newActiveBlocks.length - 1) {
            [newActiveBlocks[index + 1], newActiveBlocks[index]] = [newActiveBlocks[index], newActiveBlocks[index + 1]];
        }
        
        const updatedTabs = tabs.map(t => t.id === activeTabId ? { ...t, blocks: newActiveBlocks } : t);
        setTabs(updatedTabs);
        silentAutoSave(updatedTabs); 
    };

    const updateBlock = (blockId, updatedBlockData) => {
        // Look in every page: a text block can save just after its page was switched away.
        const updatedTabs = tabsRef.current.map(t => (
            (t.blocks || []).some(b => b.id === blockId)
                ? { ...t, blocks: t.blocks.map(b => b.id === blockId ? { ...b, ...updatedBlockData } : b) }
                : t
        ));
        tabsRef.current = updatedTabs;
        setTabs(updatedTabs);
        if (!isEditMode) silentAutoSave(updatedTabs);
    };

    const removeBlock = (blockId) => {
        if (!canEdit) return;
        const updatedTabs = tabs.map(t => {
            if (t.id === activeTabId) {
                return { ...t, blocks: t.blocks.filter(b => b.id !== blockId) };
            }
            return t;
        });
        setTabs(updatedTabs);
    };

    const allBlocks = tabs.reduce((acc, tab) => acc.concat(tab.blocks || []), []);
    const availableCategories = categoriesIn(allBlocks);

    if (isLoading) return <div style={{ padding: '40px', textAlign: 'center', color: '#475569' }}>{__('Loading note...', 'professional-notebook')}</div>;

    // --- HARD CONFLICT UI ---
    if (isMergeMode) {
        return (
            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '20px', backgroundColor: '#fff1f2', borderRadius: '8px' }}>
                <h2 style={{ color: '#e11d48', marginTop: 0 }}>{__('⚠️ Edit Conflict Detected!', 'professional-notebook')}</h2>
                <p style={{ color: '#881337', marginBottom: '20px' }}>
                    {__('Someone else made complex changes to this note while you were editing, and the app could not automatically combine them safely. Please review the server version below.', 'professional-notebook')}
                </p>

                <div style={{ display: 'flex', gap: '20px', flex: 1, minHeight: 0 }}>
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: 'white', border: '1px solid #fecdd3', borderRadius: '8px', overflow: 'hidden' }}>
                        <div style={{ backgroundColor: '#ffe4e6', padding: '10px 15px', fontWeight: 'bold', color: '#be123c', borderBottom: '1px solid #fecdd3' }}>
                            {__('Currently on Server (Other User)', 'professional-notebook')}
                        </div>
                        <div style={{ padding: '15px', overflowY: 'auto', flex: 1, fontSize: '12px', color: '#475569' }}>
                            <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(serverTabsState, null, 2)}</pre>
                        </div>
                    </div>

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: 'white', border: `1px solid ${workspaceColor}`, borderRadius: '8px', overflow: 'hidden' }}>
                        <div style={{ backgroundColor: `${workspaceColor}20`, padding: '10px 15px', fontWeight: 'bold', color: workspaceColor, borderBottom: `1px solid ${workspaceColor}` }}>
                            {__('Your Version', 'professional-notebook')}
                        </div>
                        <div style={{ padding: '15px', overflowY: 'auto', flex: 1, fontSize: '12px', color: '#475569' }}>
                            <pre style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(tabs, null, 2)}</pre>
                        </div>
                    </div>
                </div>

                <div style={{ marginTop: '20px', display: 'flex', gap: '15px', flexWrap: 'wrap' }}>
                    <button onClick={() => offline.discard(Number(noteId)).then(() => window.location.reload())} style={{ padding: '10px 20px', background: 'white', border: '1px solid #cbd5e1', color: '#475569', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}>
                        {__('Discard My Changes & Reload', 'professional-notebook')}
                    </button>
                    <button onClick={() => { setIsMergeMode(false); handleSave(true); }} style={{ padding: '10px 20px', background: '#e11d48', color: 'white', border: 'none', cursor: 'pointer', borderRadius: '4px', fontWeight: 'bold' }}>
                        {__('Force Save (Overwrite Server)', 'professional-notebook')}
                    </button>
                    <button onClick={() => setIsMergeMode(false)} style={{ padding: '10px 20px', background: 'white', border: '1px solid #cbd5e1', color: '#475569', cursor: 'pointer', borderRadius: '4px' }}>
                        {__('Cancel (Keep Editing)', 'professional-notebook')}
                    </button>
                </div>
            </div>
        );
    }

    // --- STANDARD EDITOR UI ---
    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            
            <style>{`
                ${pageTabStyles}
                ${pageChipStyles}
                /* GLOBAL BOX SIZING FIX FOR ALL BLOCKS */
                .pn-print-zone, .pn-print-zone * {
                    box-sizing: border-box !important;
                }

                /* THE SMART PRINT CSS ENGINE */
                @media print {
                    @page { margin: 0.5in; }
                    #wpadminbar, #main-header, #top-header, #main-footer, footer { display: none !important; }
                    .et_pb_section:not(:has(.pn-print-zone)), .et_pb_row:not(:has(.pn-print-zone)), .et_pb_column:not(:has(.pn-print-zone)), .et_pb_module:not(:has(.pn-print-zone)) { display: none !important; }
                    html, body, #page-container, #et-main-area, #main-content, .et_pb_section, .et_pb_row, .et_pb_column, .et_pb_module { padding: 0 !important; margin: 0 !important; min-height: auto !important; }
                    .pn-hide-print, button { display: none !important; }
                }

                /* NATIVE APP MOBILE EDGE-TO-EDGE OVERRIDE */
                @media (max-width: 768px) {
                    html, body, #page-container, #et-main-area, #main-content, 
                    .et_pb_section, .et_pb_row, .et_pb_column, .et_pb_module, 
                    #professional-notebook-root {
                        width: 100% !important;
                        max-width: 100% !important;
                        padding-left: 0 !important;
                        padding-right: 0 !important;
                        margin-left: 0 !important;
                        margin-right: 0 !important;
                    }
                    .pn-note-title-view { display: none; }
                    .pn-print-zone h2, .pn-print-zone input[placeholder="Untitled Note"] { 
                        font-size: 24px !important; 
                    }
                }
            `}</style>

            <div className="pn-hide-print pn-action-bar pn-note-toolbar">
                {isEditMode && canEdit ? (
                    <>
                        <span className="pn-note-mode">✏️ {__('Editing layout', 'professional-notebook')}</span>
                        <div className="pn-note-tools">
                            <button className="pn-btn" onClick={cancelLayoutEdit}>{__('Cancel', 'professional-notebook')}</button>
                            <button className="pn-btn" onClick={handleSaveToLibrary} title={__('Save as Template', 'professional-notebook')} aria-label={__('Save as Template', 'professional-notebook')}>💾 <span className="pn-hide-narrow">{__('Save as Template', 'professional-notebook')}</span></button>
                            <button className="pn-btn pn-btn-primary" onClick={() => handleSave(false)} disabled={isSaving}>{isSaving ? __('Saving...', 'professional-notebook') : __('Save Changes', 'professional-notebook')}</button>
                        </div>
                    </>
                ) : (
                    <div className="pn-note-tools" style={{ marginLeft: 'auto' }}>
                        <button className="pn-btn" onClick={() => window.print()} title={__('Print', 'professional-notebook')} aria-label={__('Print', 'professional-notebook')}>🖨️ <span className="pn-hide-narrow">{__('Print', 'professional-notebook')}</span></button>
                        {canEdit && <button className="pn-btn" onClick={() => setIsEditMode(true)}>✏️ {__('Edit Layout', 'professional-notebook')}</button>}
                    </div>
                )}
            </div>

            {syncNotice && (
                <div className="pn-hide-print" role="status" onClick={() => setSyncNotice('')} style={{ marginBottom: '15px', padding: '10px 14px', background: '#fffbeb', border: '1px solid #fcd34d', color: '#92400e', borderRadius: '6px', fontSize: '14px', cursor: 'pointer' }}>
                    {syncNotice}
                </div>
            )}

            <div className="pn-print-zone">
                {isEditMode ? (
                    <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={__("Untitled Note", 'professional-notebook')} style={{ fontSize: '28px', fontWeight: 'bold', border: 'none', paddingBottom: '10px', marginBottom: '20px', width: '100%', outline: 'none', color: '#0f172a', borderBottom: '1px dashed #cbd5e1' }} />
                ) : (
                    <h2 className="pn-note-title-view" style={{ fontSize: '28px', margin: '0 0 20px 0', color: '#0f172a' }}>{title}</h2>
                )}
                
                <PageTabs
                    tabs={tabs}
                    activeTabId={activeTab ? activeTab.id : null}
                    onSelect={setActiveTabId}
                    canEdit={canEdit}
                    onRename={handleRenameTab}
                    onMove={(id, dir) => handleMoveTab(id, dir)}
                    onDuplicate={(id) => handleDuplicateTab(id)}
                    onDelete={(id) => handleDeleteTab(id)}
                    onAdd={handleAddTab}
                    onAddFromTemplate={() => setIsPageGalleryOpen(true)}
                    onSaveAsTemplate={handleSavePageAsTemplate}
                />

                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', marginBottom: '40px' }}>
                    {activeBlocks.map((block, index) => (
                        <div key={block.id} style={{ position: 'relative' }}>
                            {(() => {
                                const def = getBlockType(block.type);
                                if (!def) return <UnknownBlock block={block} />;
                                const BlockComponent = def.Component;
                                return <BlockComponent block={block} updateBlock={updateBlock} isEditMode={isEditMode} canEdit={canEdit} canTick={canEdit || canTick} workspaceId={workspaceId} noteId={noteId} workspaceName={workspaceName} noteTitle={title} availableCategories={availableCategories} />;
                            })()}

                            {isEditMode && canEdit && (
                                <div 
                                    className="pn-hide-print" 
                                    style={{ 
                                        position: 'absolute', 
                                        top: '-10px', 
                                        right: '15px', 
                                        display: 'flex', 
                                        background: 'white', 
                                        border: '1px solid #cbd5e1', 
                                        borderRadius: '20px', 
                                        boxShadow: '0 2px 4px rgba(0,0,0,0.05)', 
                                        overflow: 'hidden', 
                                        zIndex: 10 
                                    }}
                                >
                                    <button onClick={() => moveBlock(index, 'up')} disabled={index === 0} style={{ background: 'transparent', border: 'none', borderRight: '1px solid #e2e8f0', padding: '4px 10px', cursor: index === 0 ? 'not-allowed' : 'pointer', opacity: index === 0 ? 0.3 : 1, color: '#475569' }} title={__("Move Up", 'professional-notebook')}>↑</button>
                                    <button onClick={() => moveBlock(index, 'down')} disabled={index === activeBlocks.length - 1} style={{ background: 'transparent', border: 'none', borderRight: '1px solid #e2e8f0', padding: '4px 10px', cursor: index === activeBlocks.length - 1 ? 'not-allowed' : 'pointer', opacity: index === activeBlocks.length - 1 ? 0.3 : 1, color: '#475569' }} title={__("Move Down", 'professional-notebook')}>↓</button>
                                    <button onClick={() => removeBlock(block.id)} style={{ background: 'transparent', border: 'none', padding: '4px 10px', cursor: 'pointer', color: '#ef4444', fontWeight: 'bold' }} title={__("Delete Block", 'professional-notebook')}>&times;</button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {!isEditMode && !isLoading && (
                <Comments noteId={noteId} workspaceId={workspaceId} tabs={tabs} activeTabId={activeTab ? activeTab.id : ''} onSelectTab={setActiveTabId} canManage={canManage} />
            )}

            {isEditMode && canEdit && (
                <div className="pn-hide-print" style={{ padding: '15px', backgroundColor: '#f1f5f9', borderRadius: '8px' }}>
                    <button type="button" className="pn-add-block-open" onClick={() => setIsAddingBlock(true)}>+ {__('Add Block', 'professional-notebook')}</button>
                </div>
            )}

            {saveTemplate && (
                <SaveTemplateSheet workspaceId={workspaceId} kind={saveTemplate.kind} defaultTitle={saveTemplate.title} content={saveTemplate.content}
                    onSaved={(tpl) => { if (onTemplateSaved) onTemplateSaved(tpl); }}
                    onClose={() => setSaveTemplate(null)} />
            )}

            {isPageGalleryOpen && (
                <TemplateGallery workspaceId={workspaceId} kind="page" canEdit={canEdit}
                    onPick={handleAddPageFromTemplate} onClose={() => setIsPageGalleryOpen(false)} />
            )}

            {isAddingBlock && (
                <Sheet title={__('Add Block', 'professional-notebook')} onClose={() => setIsAddingBlock(false)} wide>
                    {BLOCK_GROUPS.filter(group => blocksInGroup(group.id).length > 0).map(group => (
                        <div key={group.id} className="pn-add-group">
                            <h4>{group.label}</h4>
                            <div className="pn-add-grid">
                                {blocksInGroup(group.id).map(def => (
                                    <button type="button" key={def.type} className="pn-add-tile" onClick={() => addBlock(def.type)}>
                                        <span aria-hidden="true">{def.icon}</span><span>{def.label}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    ))}
                    <div className="pn-add-group">
                        <h4>{__('Templates', 'professional-notebook')}</h4>
                        <div className="pn-add-grid">
                            <button type="button" className="pn-add-tile" onClick={() => { setIsAddingBlock(false); setIsPageGalleryOpen(true); }}>
                                <span aria-hidden="true">📄</span><span>{__('Page from template', 'professional-notebook')}</span>
                            </button>
                        </div>
                    </div>
                </Sheet>
            )}
        </div>
    );
};

export default NoteEditor;