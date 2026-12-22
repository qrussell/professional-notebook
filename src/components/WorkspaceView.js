import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { useNav, navigate, goBack, getDirection, level as navLevel, setPendingPage } from '../nav';
import SearchSheet, { SearchButton } from './SearchSheet';
import UpcomingSheet, { UpcomingButton, useSoonCount, fetchUpcoming } from './UpcomingSheet';
import { relativeDay } from './TextInserts';
import { Sheet, ActionMenu, Icon, useIsMobile, roleLabel } from './ui';
import { ProvidedBy } from './StayInTouch';
import { TemplateField } from './templateUtils';
import { lazyComponent } from '../lazy';

// The note editor (text editor, blocks, page tabs) loads when the first note opens.
const loadNoteEditor = () => import(/* webpackChunkName: "note-editor" */ './NoteEditor');
const NoteEditor = lazyComponent(loadNoteEditor, <div className="pn-skeleton" style={{ height: '240px' }} aria-busy="true" />);

// The template gallery loads on demand.
const TemplateGallery = lazyComponent(() => import(/* webpackChunkName: "note-editor" */ './TemplateGallery'), null);
import EmailPrefs from './EmailPrefs';
import { TrashSheet, HistorySheet } from './Trash';
import { InviteLink } from './Invite';
import { WorkspaceCard } from './WorkspaceCard';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import PhoneTabs, { TAB_BREAKPOINT } from './PhoneTabs';
import { StorageUsage } from '../blocks/media';

// Helper function to safely format ANY database color string into a valid HTML5 picker color
const formatColorForPicker = (hexColor) => {
    if (!hexColor || typeof hexColor !== 'string') return '#1e293b'; 
    let cleanHex = hexColor.replace(/[^0-9a-fA-F]/g, '');
    if (cleanHex.length === 3) cleanHex = cleanHex.split('').map(char => char + char).join('');
    if (cleanHex.length !== 6) return '#1e293b';
    return '#' + cleanHex;
};

// Helper function to calculate accessibility contrast dynamically
const getContrastTextColor = (hexColor) => {
    const safeHex = formatColorForPicker(hexColor);
    const r = parseInt(safeHex.slice(1, 3), 16);
    const g = parseInt(safeHex.slice(3, 5), 16);
    const b = parseInt(safeHex.slice(5, 7), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.5 ? '#0f172a' : '#ffffff';
};

// "changed today", "changed 3 days ago" from an ISO time.
const changedAgo = (iso) => {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    /* translators: %s: when a note was last changed, e.g. "today" or "3 days ago" */
    return sprintf(__('changed %s', 'professional-notebook'), relativeDay(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`));
};

const WorkspaceView = ({ workspace, workspaces = [], appName = '', onBack, onWorkspaceChange, onAccount, extraActions = [] }) => {
    const [items, setItems] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    
    // UI States
    const [isCreatingFolder, setIsCreatingFolder] = useState(false);
    const [newFolderName, setNewFolderName] = useState('');
    const [isCreatingNote, setIsCreatingNote] = useState(false);
    const [newNoteTitle, setNewNoteTitle] = useState('');
    
    // Template chosen for the next new note (null = blank) and the gallery sheet.
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [isTemplateGalleryOpen, setIsTemplateGalleryOpen] = useState(false);
    const selectedTemplateId = selectedTemplate ? selectedTemplate.id : '';
    const setSelectedTemplateId = () => setSelectedTemplate(null);
    
    // Editor State
    const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
    const [quickAddType, setQuickAddType] = useState('note');
    const [quickAddTargetFolder, setQuickAddTargetFolder] = useState('');
    const [actionNote, setActionNote] = useState(null);
    const [isSearching, setIsSearching] = useState(false);
    
    const isMobile = useIsMobile();
    const [renameFolderValue, setRenameFolderValue] = useState(null);
    // Bottom tab bar on phones (Home, Search, Upcoming, Account).
    const hasTabs = useIsMobile(TAB_BREAKPOINT) && !!onAccount;
    
    // Import
    const fileInputRef = useRef(null);
    const [isImporting, setIsImporting] = useState(false);
    
    // User Management State
    const [isManagingUsers, setIsManagingUsers] = useState(false);
    const [workspaceUsers, setWorkspaceUsers] = useState([]);
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState(workspace.kind === 'shared' ? 'contributor' : 'viewer');
    const [isInviting, setIsInviting] = useState(false);
    const [pendingInvites, setPendingInvites] = useState([]);
    
    // ROLE & PERMISSIONS LOGIC
    const role = workspace.role || 'viewer';
    const isOwner = role === 'owner';
    const canManageUsers = ['owner', 'organizer'].includes(role);
    const canEdit = ['owner', 'organizer', 'user'].includes(role);
    // Contributors can tick checklists, chore charts and recipe ingredients, nothing else.
    const canTick = canEdit || role === 'contributor';
    
    // EDIT WORKSPACE STATE
    const [isEditingWorkspace, setIsEditingWorkspace] = useState(false);
    const [editWorkspaceName, setEditWorkspaceName] = useState(workspace.name);
    const [editWorkspaceColor, setEditWorkspaceColor] = useState(formatColorForPicker(workspace.color));
    
    // LIVE PREVIEW LOGIC
    const displayColor = isEditingWorkspace ? editWorkspaceColor : formatColorForPicker(workspace.color);
    const headerTextColor = getContrastTextColor(displayColor);

    // --- NAVIGATION (lives in the URL so Back / swipe-back work) ---
    const nav = useNav();
    const folders = items.filter(item => item.parent_id === 0);
    const selectedFolder = nav.folder ? (folders.find(f => Number(f.id) === nav.folder) || null) : null;
    const activeNoteId = selectedFolder && nav.note ? nav.note : null;
    // Fetch the note editor while the browser is idle, so the first note opens at once.
    useEffect(() => {
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
        idle(() => { loadNoteEditor().catch(() => {}); });
    }, []);
    // Upcoming dates; the badge counts dates inside their reminder window and refreshes on navigation.
    const [isUpcomingOpen, setIsUpcomingOpen] = useState(false);
    const [isEmailPrefsOpen, setIsEmailPrefsOpen] = useState(false);
    const [isTrashOpen, setIsTrashOpen] = useState(false);
    const [historyNote, setHistoryNote] = useState(null);
    const [noteReload, setNoteReload] = useState(0);
    const [cardEditRequest, setCardEditRequest] = useState(0);
    const soonCount = useSoonCount(workspace.id, `${activeNoteId}-${isUpcomingOpen}`);
    // The next dates for the workspace home (refreshed when you come back to it).
    const [upcoming, setUpcoming] = useState(null);
    useEffect(() => {
        if (activeNoteId || nav.folder) return undefined;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;
        let live = true;
        fetchUpcoming(workspace.id).then(list => { if (live) setUpcoming(Array.isArray(list) ? list : []); }).catch(() => {});
        return () => { live = false; };
    }, [workspace.id, activeNoteId, nav.folder]);
    const activeNotes = selectedFolder ? items.filter(item => item.parent_id === selectedFolder.id) : [];
    const wsId = String(workspace.id);
    const openFolder = (folder, opts) => navigate({ ws: wsId, folder: Number(folder.id) }, opts);
    const openNote = (noteId, folderId = selectedFolder && selectedFolder.id) => navigate({ ws: wsId, folder: Number(folderId), note: Number(noteId) });
    const toWorkspace = (opts) => navigate({ ws: wsId }, opts);

    // A link to a folder or note that no longer exists falls back one level.
    useEffect(() => {
        if (isLoading) return;
        if (nav.folder && !selectedFolder) toWorkspace({ replace: true });
        else if (nav.note && !items.some(i => Number(i.id) === nav.note && Number(i.parent_id) === nav.folder)) openFolder(selectedFolder, { replace: true });
    }, [isLoading, nav.folder, nav.note, items]);

    // Scroll to the top of the app when moving between levels.
    const rootRef = useRef(null);
    const depth = navLevel(nav);
    useEffect(() => {
        const el = rootRef.current;
        if (!el) return;
        const top = el.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(el).getPropertyValue('--pn-sticky-top')) || 0);
        if (window.scrollY > top) window.scrollTo({ top, behavior: 'auto' });
    }, [depth, nav.folder, nav.note]);

    // Installed iPhone app has no browser Back: swipe in from the left edge to go back.
    useEffect(() => {
        if (!document.body.classList.contains('pn-is-standalone')) return;
        let start = null;
        const onStart = (e) => { const t = e.touches[0]; start = t.clientX < 24 ? { x: t.clientX, y: t.clientY } : null; };
        const onEnd = (e) => {
            if (!start) return;
            const t = e.changedTouches[0];
            if (t.clientX - start.x > 70 && Math.abs(t.clientY - start.y) < 50) goBack();
            start = null;
        };
        window.addEventListener('touchstart', onStart, { passive: true });
        window.addEventListener('touchend', onEnd, { passive: true });
        return () => { window.removeEventListener('touchstart', onStart); window.removeEventListener('touchend', onEnd); };
    }, []);
    
    useEffect(() => {
        setIsLoading(true);
        apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspace.id}` })
            .then((data) => {
                setItems(data);
                setIsLoading(false);
            })
            .catch(console.error);
    }, [workspace.id]);

    useEffect(() => {
        if (isManagingUsers) {
            apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/users` })
                .then(setWorkspaceUsers)
                .catch(err => console.error("Failed to load users", err));
            if (canManageUsers) loadInvites();
        }
    }, [isManagingUsers, workspace.id]);
    
    useEffect(() => {
        if (!document.querySelector('link[rel="manifest"]')) {
            const manifestLink = document.createElement('link');
            manifestLink.rel = 'manifest';
            manifestLink.href = '/pronb-manifest.json';
            document.head.appendChild(manifestLink);
        }

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/pronb-sw.js', { scope: window.location.pathname }).catch(err => console.log('SW Reg Failed:', err));
        }
    }, []);
    
    const loadInvites = () => apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/invites` })
        .then(setPendingInvites)
        .catch(err => console.error("Failed to load invitations", err));

    const handleRevokeInvite = (invite) => {
        if (!window.confirm(__('Cancel this invitation? The link in the email will stop working.', 'professional-notebook'))) return;
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/invites/${invite.id}`, method: 'DELETE' })
            .then(loadInvites)
            .catch(err => alert(err.message || __('Failed to cancel the invitation.', 'professional-notebook')));
    };

    const handleInviteUser = (e) => {
        e.preventDefault();
        if (!inviteEmail.trim()) return;
        setIsInviting(true);

        let invited = false, already = false, unsentLink = '';
        apiFetch({
            path: `/professional-notebook/v1/workspaces/${workspace.id}/users`,
            method: 'POST',
            data: { email: inviteEmail, role: inviteRole }
        }).then((res) => {
            invited = res && res.status === 'invite_sent_to_new_user';
            already = res && res.status === 'already_member';
            unsentLink = res && res.status === 'invite_not_sent' ? res.link : '';
            loadInvites();
            return apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/users` });
        }).then((updatedUsers) => {
            setWorkspaceUsers(updatedUsers);
            setInviteEmail('');
            setIsInviting(false);
            if (unsentLink) {
                /* translators: %s: invitation link */
                window.prompt(__('The invitation was saved, but this site could not send the email. Copy this link and send it to them yourself (it works once, for 14 days):', 'professional-notebook'), unsentLink);
                return;
            }
            alert(invited
                ? __('Invitation sent. The link in the email works once and expires in 14 days.', 'professional-notebook')
                : already ? __('That person is already a member.', 'professional-notebook')
                : __("User added successfully!", 'professional-notebook'));
        }).catch((err) => {
            setIsInviting(false);
            alert(err.message || __("Failed to add user.", 'professional-notebook'));
        });
    };
    
    const handleSaveWorkspaceEdit = (e) => {
        e.preventDefault();
        if (!editWorkspaceName.trim()) return;

        apiFetch({
            path: `/professional-notebook/v1/workspaces/${workspace.id}`,
            method: 'PUT',
            data: { name: editWorkspaceName, color: editWorkspaceColor }
        }).then(() => {
            window.location.reload(); 
        }).catch(err => {
            console.error(err);
            alert(__('Failed to update workspace.', 'professional-notebook'));
        });
    };

    const handleUpdateUserRole = (userId, newRole) => {
        setWorkspaceUsers(workspaceUsers.map(user => 
            user.id === userId ? { ...user, role: newRole, is_owner: newRole === 'owner' } : user
        ));

        apiFetch({
            path: `/professional-notebook/v1/workspaces/${workspace.id}/users/${userId}`,
            method: 'PUT',
            data: { role: newRole }
        }).catch((err) => {
            alert(err.message || __('Failed to update role.', 'professional-notebook'));
            apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/users` }).then(setWorkspaceUsers);
        });
    };

    const handleRemoveUser = (userId, userName) => {
        if (!window.confirm(sprintf(__('Remove %s from this workspace?', 'professional-notebook'), userName))) return;

        apiFetch({
            path: `/professional-notebook/v1/workspaces/${workspace.id}/users/${userId}`,
            method: 'DELETE'
        }).then(() => {
            setWorkspaceUsers(workspaceUsers.filter(u => u.id !== userId));
        }).catch((err) => {
            alert(err.message || __('Failed to remove user.', 'professional-notebook'));
        });
    };
    
    const handleCreateItem = (e, isFolder) => {
        e.preventDefault();
        const title = isFolder ? newFolderName : newNoteTitle;
        if (!title.trim()) return;

        apiFetch({
            path: '/professional-notebook/v1/notes/create',
            method: 'POST',
            data: { 
                title: title, 
                workspace_id: workspace.id,
                parent_id: isFolder ? 0 : selectedFolder.id,
                template_id: !isFolder ? selectedTemplateId : ''
            }
        }).then((newItem) => {
            setItems([...items, newItem]);
            if (isFolder) {
                setNewFolderName('');
                setIsCreatingFolder(false);
            } else {
                setNewNoteTitle('');
                setSelectedTemplateId(''); 
                setIsCreatingNote(false);
                openNote(newItem.id);
            }
        }).catch(console.error);
    };

    const handleQuickAddSubmit = (e) => {
        e.preventDefault();
        
        if (quickAddType === 'folder') {
            if (!newFolderName.trim()) return;
            apiFetch({
                path: '/professional-notebook/v1/notes/create',
                method: 'POST',
                data: { title: newFolderName, workspace_id: workspace.id, parent_id: 0, template_id: '' }
            }).then((newItem) => {
                setItems([...items, newItem]);
                setNewFolderName('');
                setIsQuickAddOpen(false);
                openFolder(newItem);
            }).catch(console.error);
        } else {
            if (!newNoteTitle.trim() || !quickAddTargetFolder) return alert(__("Please provide a title and select a folder.", 'professional-notebook'));
            apiFetch({
                path: '/professional-notebook/v1/notes/create',
                method: 'POST',
                data: { title: newNoteTitle, workspace_id: workspace.id, parent_id: quickAddTargetFolder, template_id: selectedTemplateId }
            }).then((newItem) => {
                setItems([...items, newItem]);
                setNewNoteTitle('');
                setSelectedTemplateId('');
                setIsQuickAddOpen(false);
                openNote(newItem.id, parseInt(quickAddTargetFolder));
            }).catch(console.error);
        }
    };

    const submitNoteAction = (newFolderId) => {
        if (!newFolderId || !actionNote) return;
        
        if (actionNote.type === 'move') {
            apiFetch({
                path: `/professional-notebook/v1/notes/${actionNote.id}`,
                method: 'PUT',
                data: { parent_id: newFolderId } 
            }).then(() => {
                setItems(items.map(item => item.id === actionNote.id ? { ...item, parent_id: newFolderId } : item));
                setActionNote(null);
            }).catch(err => { console.error(err); alert(__("Failed to move note.", 'professional-notebook')); });
        } 
        else if (actionNote.type === 'copy') {
            apiFetch({
                path: `/professional-notebook/v1/notes/${actionNote.id}/copy`,
                method: 'POST',
                data: { parent_id: newFolderId } 
            }).then((newNote) => {
                setItems([...items, newNote]);
                setActionNote(null);
            }).catch(err => { console.error(err); alert(__("Failed to copy note.", 'professional-notebook')); });
        }
    };
    
    const handleDeleteFolder = () => {
        if (!selectedFolder) return;
        if (!window.confirm(sprintf(__('Move the folder "%s" and all notes inside it to the trash? You can restore them from Trash in the workspace menu.', 'professional-notebook'), selectedFolder.title))) return;

        apiFetch({ path: `/professional-notebook/v1/notes/${selectedFolder.id}`, method: 'DELETE' })
            .then(() => {
                setItems(items.filter(item => Number(item.id) !== Number(selectedFolder.id) && Number(item.parent_id) !== Number(selectedFolder.id)));
                toWorkspace({ replace: true });
            })
            .catch((err) => alert(__("Server rejected deletion.", 'professional-notebook')));
    };

    const handleRenameFolder = (e) => {
        e.preventDefault();
        const newTitle = (renameFolderValue || '').trim();
        if (!selectedFolder || !newTitle || newTitle === selectedFolder.title) { setRenameFolderValue(null); return; }
        const folderId = selectedFolder.id;
        apiFetch({
            path: `/professional-notebook/v1/notes/${folderId}`,
            method: 'PUT',
            data: { title: newTitle, content: [] }
        }).then(() => {
            setItems(items.map(item => item.id === folderId ? { ...item, title: newTitle } : item));
            setRenameFolderValue(null);
        }).catch((err) => { console.error(err); alert(__('Failed to rename folder.', 'professional-notebook')); });
    };

    const handleDeleteNote = (e, noteId, noteTitle) => {
        if (e) e.stopPropagation();
        if (!window.confirm(sprintf(__('Move the note "%s" to the trash? You can restore it from Trash in the workspace menu.', 'professional-notebook'), noteTitle))) return;

        apiFetch({ path: `/professional-notebook/v1/notes/${noteId}`, method: 'DELETE' })
            .then(() => setItems(items.filter(item => Number(item.id) !== Number(noteId))))
            .catch((err) => alert(__("Server rejected deletion.", 'professional-notebook')));
    };
    
    const handleExportFolder = () => {
        if (!selectedFolder) return;
        
        apiFetch({ path: `/professional-notebook/v1/export/${selectedFolder.id}` })
            .then((exportData) => {
                const jsonString = JSON.stringify(exportData, null, 2);
                const blob = new Blob([jsonString], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                
                const link = document.createElement('a');
                link.href = url;
                const safeName = selectedFolder.title.replace(/[^a-z0-9]/gi, '_').toLowerCase();
                link.download = `${safeName}_template.json`;
                
                document.body.appendChild(link);
                link.click();
                
                document.body.removeChild(link);
                URL.revokeObjectURL(url);
            })
            .catch((error) => alert(__("Failed to export template.", 'professional-notebook')));
    };
    
    const handleFileChange = (event) => {
        const file = event.target.files[0];
        if (!file) return;

        setIsImporting(true);
        const reader = new FileReader();
        
        reader.onload = (e) => {
            try {
                const parsedJSON = JSON.parse(e.target.result);
                apiFetch({
                    path: '/professional-notebook/v1/import',
                    method: 'POST',
                    data: { workspace_id: workspace.id, template_data: parsedJSON }
                }).then((response) => {
                    setItems([...items, ...response.new_items]);
                    setIsImporting(false);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                    alert(__("Template imported successfully!", 'professional-notebook'));
                }).catch((error) => {
                    alert(__("Failed to import template to the database.", 'professional-notebook'));
                    setIsImporting(false);
                });

            } catch (error) {
                alert(__("This file is not a valid Professional Notebook template.", 'professional-notebook'));
                setIsImporting(false);
            }
        };
        
        reader.readAsText(file);
    };
    
    // --- DERIVED UI BITS ---
    const isLightHeader = headerTextColor !== '#ffffff';
    const themeVars = { '--pn-accent': displayColor, '--pn-accent-text': headerTextColor };
    const noteCount = (folderId) => items.filter(i => i.parent_id === folderId).length;
    const countLabel = (n) => sprintf(_n('%d note', '%d notes', n, 'professional-notebook'), n);
    const activeNote = activeNoteId ? items.find(i => Number(i.id) === activeNoteId) : null;
    const viewKey = `${nav.folder || 0}-${nav.note || 0}`;
    const viewAnim = `pn-view-${isMobile ? getDirection() : 'fade'}`;

    const deleteWorkspace = () => {
        if (window.confirm(__("Delete this workspace and all its notes? Everyone loses access at once. You can restore it from Recently deleted under your workspaces until it is deleted for good.", 'professional-notebook'))) {
            apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}`, method: 'DELETE' })
                .then(() => { navigate({}, { replace: true }); window.location.reload(); })
                .catch(() => alert(__('Failed to delete workspace.', 'professional-notebook')));
        }
    };

    const workspaceActions = [
        { label: __('Manage Access', 'professional-notebook'), icon: '👥', onClick: () => setIsManagingUsers(true), hidden: !canManageUsers || !isMobile },
        { label: __('New Folder', 'professional-notebook'), icon: '📁', onClick: () => { setQuickAddType('folder'); setIsQuickAddOpen(true); }, hidden: !canEdit || !isMobile },
        { label: isImporting ? __('Importing...', 'professional-notebook') : __('Upload Template', 'professional-notebook'), icon: '⬆️', onClick: () => fileInputRef.current && fileInputRef.current.click(), hidden: !canEdit },
        { label: __('Note history', 'professional-notebook'), icon: '🕘', onClick: () => activeNote && setHistoryNote({ id: activeNote.id, title: activeNote.title }), hidden: !canEdit || !activeNote },
        { label: __('Trash', 'professional-notebook'), icon: '♻️', onClick: () => setIsTrashOpen(true), hidden: !canEdit },
        { label: __('Email Alerts', 'professional-notebook'), icon: '✉️', onClick: () => setIsEmailPrefsOpen(true), hidden: !(window.pronbAppConfig && window.pronbAppConfig.emailAlerts) },
        { label: __('Workspace Card', 'professional-notebook'), icon: '🪪', onClick: () => { if (nav.folder) toWorkspace(); setCardEditRequest(n => n + 1); }, hidden: !canManageUsers },
        { label: __('Edit Workspace', 'professional-notebook'), icon: '✏️', onClick: () => setIsEditingWorkspace(true), hidden: !isOwner },
        { label: __('Delete Workspace', 'professional-notebook'), icon: '🗑️', onClick: deleteWorkspace, danger: true, hidden: !isOwner },
        ...extraActions.filter(a => !(hasTabs && a.tab)),
    ];

    const folderActions = selectedFolder ? [
        { label: __('Rename Folder', 'professional-notebook'), icon: '✎', onClick: () => setRenameFolderValue(selectedFolder.title), hidden: !canEdit },
        { label: __('Export Template', 'professional-notebook'), icon: '⬇️', onClick: handleExportFolder },
        { label: __('Delete Folder', 'professional-notebook'), icon: '🗑️', onClick: handleDeleteFolder, danger: true, hidden: !canEdit },
    ] : [];

    const noteActions = (note) => [
        { label: __('Copy Note', 'professional-notebook'), icon: '⎘', onClick: () => setActionNote({ id: note.id, type: 'copy' }) },
        { label: __('Move Note', 'professional-notebook'), icon: '➡️', onClick: () => setActionNote({ id: note.id, type: 'move' }) },
        { label: __('History', 'professional-notebook'), icon: '🕘', onClick: () => setHistoryNote({ id: note.id, title: note.title }) },
        { label: __('Delete Note', 'professional-notebook'), icon: '🗑️', onClick: () => handleDeleteNote(null, note.id, note.title), danger: true },
    ];

    // Title and "up one level" label for the app bar.
    const barTitle = activeNote ? activeNote.title : selectedFolder ? selectedFolder.title : workspace.name;
    const backLabel = activeNote && selectedFolder ? selectedFolder.title : selectedFolder ? workspace.name : __('Workspaces', 'professional-notebook');

    // New-note template: a field that opens the template gallery.
    const templateField = (id) => (
        <TemplateField id={id} value={selectedTemplate} onOpen={() => setIsTemplateGalleryOpen(true)} onClear={() => setSelectedTemplate(null)} />
    );

    // --- PIECES ---
    const folderRows = (
        <div className="pn-list">
            {folders.map(folder => {
                const n = noteCount(folder.id);
                return (
                    <button type="button" key={folder.id} className="pn-row" onClick={() => openFolder(folder)}>
                        <span className="pn-row-icon" aria-hidden="true">📁</span>
                        <span className="pn-row-text">
                            <span className="pn-row-title" style={{ display: 'block' }}>{folder.title}</span>
                            <span className="pn-row-meta" style={{ display: 'block' }}>{countLabel(n)}</span>
                        </span>
                        <span className="pn-row-chev">{Icon.chevron(22)}</span>
                    </button>
                );
            })}
        </div>
    );

    const emptyWorkspace = (
        <div className="pn-empty">
            <span className="pn-empty-icon" aria-hidden="true">📂</span>
            <h3>{__('No folders yet', 'professional-notebook')}</h3>
            <p>{__('Folders keep related notes together, like Meals or Chores.', 'professional-notebook')}</p>
            {canEdit && (
                <button className="pn-btn pn-btn-primary pn-btn-lg" onClick={() => { setQuickAddType('folder'); setIsQuickAddOpen(true); }}>
                    {Icon.plus(18)} {__('Create Your First Folder', 'professional-notebook')}
                </button>
            )}
        </div>
    );

    // Workspace home: what changed lately and what's coming, then (on phones) the folders.
    // On wider screens the folders are only in the side column.
    const folderTitle = (id) => { const f = folders.find(x => Number(x.id) === Number(id)); return f ? f.title : ''; };
    const recentNotes = items.filter(i => Number(i.parent_id) !== 0 && i.modified)
        .sort((a, b) => (a.modified < b.modified ? 1 : -1)).slice(0, 5);
    const comingUp = (upcoming || []).slice(0, 3);
    const homeSections = (
        <>
            {comingUp.length > 0 && (
                <section className="pn-home-section" aria-labelledby="pn-home-coming">
                    <div className="pn-section-head"><h3 id="pn-home-coming">{__('Coming up', 'professional-notebook')}</h3>
                        <button type="button" className="pn-link-btn" onClick={() => setIsUpcomingOpen(true)}>{__('See all', 'professional-notebook')}</button></div>
                    <div className="pn-list">
                        {comingUp.map((d, i) => (
                            <button type="button" key={`${d.note_id}-${d.date}-${i}`} className="pn-row pn-home-date" onClick={() => { setPendingPage(d.note_id, d.page_id); openNote(d.note_id, d.parent_id); }}>
                                <span className="pn-row-icon" aria-hidden="true">📅</span>
                                <span className="pn-row-text">
                                    <span className="pn-row-title" style={{ display: 'block' }}>{d.title || d.note_title}</span>
                                    <span className="pn-row-meta" style={{ display: 'block' }}>{[relativeDay(d.date), d.note_title].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="pn-row-chev">{Icon.chevron(22)}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}
            {recentNotes.length > 0 && (
                <section className="pn-home-section" aria-labelledby="pn-home-recent">
                    <div className="pn-section-head"><h3 id="pn-home-recent">{__('Recently changed', 'professional-notebook')}</h3></div>
                    <div className="pn-list">
                        {recentNotes.map(note => (
                            <button type="button" key={note.id} className="pn-row pn-home-recent" onClick={() => openNote(note.id, note.parent_id)}>
                                <span className="pn-row-icon" aria-hidden="true">📝</span>
                                <span className="pn-row-text">
                                    <span className="pn-row-title" style={{ display: 'block' }}>{note.title}</span>
                                    <span className="pn-row-meta" style={{ display: 'block' }}>{[folderTitle(note.parent_id), changedAgo(note.modified)].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="pn-row-chev">{Icon.chevron(22)}</span>
                            </button>
                        ))}
                    </div>
                </section>
            )}
        </>
    );

    const workspaceHome = isLoading ? (
        <div className="pn-list">{[0, 1, 2].map(i => <div key={i} className="pn-skeleton" style={{ height: '68px' }} />)}</div>
    ) : folders.length === 0 ? emptyWorkspace : (
        <>
            {homeSections}
            {isMobile && (
                <section className="pn-home-section" aria-labelledby="pn-home-folders">
                    <div className="pn-section-head"><h3 id="pn-home-folders">{__('Folders', 'professional-notebook')}</h3></div>
                    {folderRows}
                </section>
            )}
            {!isMobile && recentNotes.length === 0 && comingUp.length === 0 && (
                <p className="pn-home-hint">{__('Pick a folder on the left to see its notes.', 'professional-notebook')}</p>
            )}
        </>
    );

    const folderView = selectedFolder && (
        <div>
            <div className="pn-section-head">
                <div style={{ minWidth: 0 }}>
                    {!isMobile && <h3>{selectedFolder.title}</h3>}
                    <div className="pn-sub">{countLabel(activeNotes.length)}</div>
                </div>
                <div className="pn-section-actions">
                    {canEdit && (
                        <button className="pn-btn pn-btn-primary" onClick={() => setIsCreatingNote(!isCreatingNote)}>
                            {Icon.plus(18)} {__('New Note', 'professional-notebook')}
                        </button>
                    )}
                    {!isMobile && <ActionMenu items={folderActions} isMobile={isMobile} buttonClass="pn-icon-btn pn-icon-btn-outline" label={__('Folder actions', 'professional-notebook')} title={selectedFolder.title} />}
                </div>
            </div>

            {isCreatingNote && (
                <form onSubmit={(e) => handleCreateItem(e, false)} className="pn-form pn-inline-form">
                    <div className="pn-field">
                        <label className="pn-label" htmlFor="pn-new-note-title">{__('Create a New Note', 'professional-notebook')}</label>
                        <input id="pn-new-note-title" className="pn-input" type="text" value={newNoteTitle} onChange={(e) => setNewNoteTitle(e.target.value)} placeholder={__("Note Title (e.g. Costco Trip)", 'professional-notebook')} autoFocus />
                    </div>
                    <div className="pn-field">
                        <label className="pn-label" htmlFor="pn-new-note-tpl">{__('Start From Template', 'professional-notebook')}</label>
                        {templateField('pn-new-note-tpl')}
                    </div>
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn" onClick={() => setIsCreatingNote(false)}>{__('Cancel', 'professional-notebook')}</button>
                        <button type="submit" className="pn-btn pn-btn-primary">{__('Create Note', 'professional-notebook')}</button>
                    </div>
                </form>
            )}

            {activeNotes.length === 0 && !isCreatingNote ? (
                <div className="pn-empty">
                    <span className="pn-empty-icon" aria-hidden="true">📝</span>
                    <h3>{__('This folder is empty.', 'professional-notebook')}</h3>
                    {canEdit && <p>{__('Add a note for a list, a recipe or a chore chart.', 'professional-notebook')}</p>}
                </div>
            ) : (
                <div className="pn-list">
                    {activeNotes.map(note => (
                        <div key={note.id} className="pn-row" role="button" tabIndex={0}
                            onClick={() => openNote(note.id)}
                            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNote(note.id); } }}>
                            <span className="pn-row-icon" aria-hidden="true">📝</span>
                            <span className="pn-row-text"><span className="pn-row-title" style={{ display: 'block' }}>{note.title}</span></span>
                            {note.comments > 0 && <span className="pn-row-comments" title={sprintf(_n('%d comment', '%d comments', note.comments, 'professional-notebook'), note.comments)}>💬 {note.comments}</span>}
                            {canEdit && <ActionMenu items={noteActions(note)} isMobile={isMobile} label={__('Note actions', 'professional-notebook')} title={note.title} />}
                            <span className="pn-row-chev">{Icon.chevron(22)}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );

    const noteView = activeNoteId && (
        <NoteEditor
            key={`${activeNoteId}-${noteReload}`}
            noteId={activeNoteId}
            workspaceId={workspace.id}
            workspaceName={workspace.name}
            folderId={selectedFolder.id}
            workspaceColor={displayColor}
            onClose={() => goBack()}
            canEdit={canEdit}
            canTick={canTick}
            canManage={canManageUsers}
            onNoteCreated={(newNote) => {
                setItems([...items, newNote]);
                openNote(newNote.id);
            }}
            onNoteUpdated={(id, newTitle) => {
                setItems(items.map(item => item.id === id ? { ...item, title: newTitle } : item));
            }}
        />
    );

    const workspaceCard = !isLoading && (
        <WorkspaceCard workspace={workspace} canManage={canManageUsers} items={items} editRequest={cardEditRequest}
            onOpenNote={(id, folderId) => openNote(id, folderId)}
            onLogoChange={(logo) => onWorkspaceChange && onWorkspaceChange({ id: workspace.id, logo })} />
    );
    const content = activeNoteId ? noteView : selectedFolder ? folderView : <>{workspaceCard}{workspaceHome}</>;

    return (
        <div ref={rootRef} className={`pn-ws ${isMobile ? 'is-mobile' : ''} ${hasTabs ? 'has-tabs' : ''}`} style={{ ...themeVars, position: 'relative', overflowX: 'clip', width: '100%' }}>
            <style>{`
                @media (max-width: 767px) {
                    html, body, #page-container, #et-main-area, #main-content,
                    .et_pb_section, .et_pb_row, .et_pb_column, .et_pb_module,
                    #professional-notebook-root {
                        width: 100% !important; max-width: 100% !important;
                        padding-left: 0 !important; padding-right: 0 !important;
                        margin-left: 0 !important; margin-right: 0 !important;
                    }
                }
                .pn-icon-btn-outline { border: 1px solid #cbd5e1; color: #475569; }
                .pn-inline-form { background: var(--pn-soft); border: 1px solid var(--pn-line); border-radius: var(--pn-radius); padding: 18px; margin-bottom: 18px; }
                .pn-ws .pn-main .pn-print-zone h2 { letter-spacing: -.01em; }
            `}</style>

            {isEmailPrefsOpen && <EmailPrefs onClose={() => setIsEmailPrefsOpen(false)} />}

            {isTrashOpen && (
                <TrashSheet workspaceId={workspace.id} onClose={() => setIsTrashOpen(false)}
                    onRestored={() => apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspace.id}` }).then(setItems).catch(console.error)} />
            )}

            {historyNote && (
                <HistorySheet noteId={historyNote.id} title={historyNote.title} onClose={() => setHistoryNote(null)}
                    onRestored={(r) => {
                        setItems(list => list.map(item => Number(item.id) === Number(historyNote.id) ? { ...item, title: r.title } : item));
                        if (Number(historyNote.id) === activeNoteId) setNoteReload(n => n + 1);
                    }} />
            )}

            {isUpcomingOpen && (
                <UpcomingSheet workspaceId={workspace.id} folders={folders} onClose={() => setIsUpcomingOpen(false)}
                    onOpen={(d) => {
                        setIsUpcomingOpen(false);
                        setPendingPage(d.note_id, Number(d.note_id) === activeNoteId ? null : d.page_id);
                        openNote(d.note_id, d.parent_id);
                    }} />
            )}

            {isSearching && (
                <SearchSheet workspaceId={workspace.id} folders={folders} onClose={() => setIsSearching(false)}
                    onOpen={(hit) => {
                        setIsSearching(false);
                        setPendingPage(hit.id, hit.page_id);
                        openNote(hit.id, hit.parent_id);
                    }} />
            )}

            <input type="file" accept=".json" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} />

            {/* APP BAR: the workspace menu (or Back on phones inside a folder), where you are, actions */}
            <header className={`pn-appbar pn-hide-print ${isLightHeader ? 'is-light' : ''}`}>
                {isMobile && selectedFolder ? (
                    <button type="button" className="pn-icon-btn pn-back-icon" onClick={goBack} aria-label={sprintf(__('Back to %s', 'professional-notebook'), backLabel)} title={sprintf(__('Back to %s', 'professional-notebook'), backLabel)}>
                        {Icon.back(24)}
                    </button>
                ) : (
                    <WorkspaceSwitcher workspace={workspace} workspaces={workspaces} isMobile={isMobile} appName={appName} />
                )}
                <div className="pn-appbar-title">
                    {!selectedFolder ? (
                        <h2 className="pn-sr">{workspace.name}</h2>
                    ) : isMobile ? (
                        <h2>{barTitle}</h2>
                    ) : (
                        <nav className="pn-crumbs pn-crumbs-inline" aria-label={__('Breadcrumb', 'professional-notebook')}>
                            {activeNote ? (
                                <>
                                    <button type="button" className="pn-crumb" onClick={() => openFolder(selectedFolder)}>{selectedFolder.title}</button>
                                    <span className="pn-crumb-sep" aria-hidden="true">{Icon.chevron(16)}</span>
                                    <h2 aria-current="page">{activeNote.title}</h2>
                                </>
                            ) : (
                                <h2 aria-current="page">{selectedFolder.title}</h2>
                            )}
                        </nav>
                    )}
                </div>
                <div className="pn-appbar-actions">
                    {!hasTabs && <UpcomingButton isMobile={isMobile} count={soonCount} onClick={() => setIsUpcomingOpen(true)} />}
                    {!hasTabs && <SearchButton isMobile onClick={() => setIsSearching(true)} />}
                    {!isMobile && canManageUsers && (
                        <button type="button" className="pn-icon-btn" onClick={() => setIsManagingUsers(true)} aria-label={__('Manage Access', 'professional-notebook')} title={__('Manage Access', 'professional-notebook')}>{Icon.users(20)}</button>
                    )}
                    {isMobile && selectedFolder && !activeNote && <ActionMenu items={folderActions} isMobile label={__('Folder actions', 'professional-notebook')} title={selectedFolder.title} />}
                    {!(isMobile && selectedFolder) && <ActionMenu items={workspaceActions} isMobile={isMobile} label={__('Workspace actions', 'professional-notebook')} title={workspace.name} />}
                </div>
            </header>

            {isMobile ? (
                <div key={viewKey} className={`pn-body-mobile ${viewAnim}`}>
                    {content}
                </div>
            ) : (
                <div className="pn-layout">
                    <aside className="pn-sidebar pn-hide-print" aria-label={__('Folders', 'professional-notebook')}>
                        <div className="pn-sidebar-head">
                            <h3>{__('Folders', 'professional-notebook')}</h3>
                            {canEdit && (
                                <button type="button" className="pn-icon-btn" style={{ color: 'var(--pn-muted)', width: '32px', height: '32px' }} onClick={() => setIsCreatingFolder(!isCreatingFolder)} title={__('New Folder', 'professional-notebook')} aria-label={__('New Folder', 'professional-notebook')}>{Icon.plus(18)}</button>
                            )}
                        </div>
                        {isCreatingFolder && (
                            <form onSubmit={(e) => handleCreateItem(e, true)} className="pn-form" style={{ marginBottom: '12px', gap: '8px' }}>
                                <input className="pn-input" type="text" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder={__("Folder name...", 'professional-notebook')} autoFocus
                                    onKeyDown={(e) => { if (e.key === 'Escape') setIsCreatingFolder(false); }} />
                                <div style={{ display: 'flex', gap: '6px' }}>
                                    <button type="button" className="pn-btn" style={{ flex: 1 }} onClick={() => setIsCreatingFolder(false)}>{__('Cancel', 'professional-notebook')}</button>
                                    <button type="submit" className="pn-btn pn-btn-primary" style={{ flex: 1 }}>{__('Save', 'professional-notebook')}</button>
                                </div>
                            </form>
                        )}
                        {isLoading ? (
                            [0, 1, 2].map(i => <div key={i} className="pn-skeleton" style={{ height: '40px', marginBottom: '6px' }} />)
                        ) : (
                            <ul className="pn-folder-nav">
                                {folders.map(folder => (
                                    <li key={folder.id}>
                                        <button type="button" className={`pn-folder-link ${selectedFolder && selectedFolder.id === folder.id ? 'is-active' : ''}`}
                                            aria-current={selectedFolder && selectedFolder.id === folder.id ? 'page' : undefined}
                                            onClick={() => openFolder(folder)}>
                                            <span aria-hidden="true">📁</span>
                                            <span className="pn-folder-name">{folder.title}</span>
                                            <span className="pn-count">{noteCount(folder.id)}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {folders.length === 0 && !isLoading && <p style={{ color: 'var(--pn-muted)', fontSize: '14px', margin: '8px 4px' }}>{__('No folders yet.', 'professional-notebook')}</p>}
                        {canEdit && (
                            <button type="button" className="pn-btn pn-btn-block" style={{ marginTop: '12px', fontSize: '13px', minHeight: '36px', color: 'var(--pn-muted)' }} onClick={() => fileInputRef.current && fileInputRef.current.click()} disabled={isImporting}>
                                {isImporting ? __('Importing...', 'professional-notebook') : __('↑ Upload Template', 'professional-notebook')}
                            </button>
                        )}
                    </aside>
                    <main className="pn-main">
                        <div key={viewKey} className={viewAnim}>{content}</div>
                    </main>
                </div>
            )}

            {/* "Provided by" line in members' own workspaces (shared ones carry the business card) */}
            {workspace.kind !== 'shared' && !activeNoteId && <ProvidedBy />}

            {hasTabs && (
                <PhoneTabs
                    active={isSearching ? 'search' : isUpcomingOpen ? 'upcoming' : (!nav.folder ? 'home' : '')}
                    soonCount={soonCount}
                    onHome={() => { setIsSearching(false); setIsUpcomingOpen(false); if (nav.folder) toWorkspace(); }}
                    onSearch={() => { setIsUpcomingOpen(false); setIsSearching(true); }}
                    onUpcoming={() => { setIsSearching(false); setIsUpcomingOpen(true); }}
                    onAccount={() => { setIsSearching(false); setIsUpcomingOpen(false); onAccount(); }}
                />
            )}

            {/* QUICK ADD */}
            {canEdit && !activeNoteId && (
                <button type="button" className="pn-fab pn-hide-print" onClick={() => {
                    if (selectedFolder) setQuickAddTargetFolder(String(selectedFolder.id));
                    setQuickAddType(folders.length === 0 ? 'folder' : 'note');
                    setIsQuickAddOpen(true);
                }} aria-label={__('Quick Add', 'professional-notebook')} title={__('Quick Add', 'professional-notebook')}>
                    {Icon.plus(28)}
                </button>
            )}

            {isQuickAddOpen && (
                <Sheet title={__('Quick Add', 'professional-notebook')} onClose={() => setIsQuickAddOpen(false)}>
                    <div className="pn-seg" role="tablist" style={{ marginBottom: '16px' }}>
                        <button type="button" role="tab" aria-selected={quickAddType === 'note'} className={quickAddType === 'note' ? 'is-on' : ''} onClick={() => setQuickAddType('note')}>📝 {__('New Note', 'professional-notebook')}</button>
                        <button type="button" role="tab" aria-selected={quickAddType === 'folder'} className={quickAddType === 'folder' ? 'is-on' : ''} onClick={() => setQuickAddType('folder')}>📁 {__('New Folder', 'professional-notebook')}</button>
                    </div>
                    <form onSubmit={handleQuickAddSubmit} className="pn-form">
                        {quickAddType === 'folder' ? (
                            <input className="pn-input" type="text" value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} placeholder={__("Folder Name...", 'professional-notebook')} required autoFocus />
                        ) : (
                            <>
                                <input className="pn-input" type="text" value={newNoteTitle} onChange={(e) => setNewNoteTitle(e.target.value)} placeholder={__("Note Title...", 'professional-notebook')} required autoFocus />
                                <select className="pn-input" value={quickAddTargetFolder} onChange={(e) => setQuickAddTargetFolder(e.target.value)} required>
                                    <option value="" disabled>{__('-- Select Destination Folder --', 'professional-notebook')}</option>
                                    {folders.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
                                </select>
                                {templateField('pn-quick-note-tpl')}
                            </>
                        )}
                        <button type="submit" className="pn-btn pn-btn-primary pn-btn-lg">
                            {quickAddType === 'note' ? __('Create Note', 'professional-notebook') : __('Create Folder', 'professional-notebook')}
                        </button>
                    </form>
                </Sheet>
            )}

            {isTemplateGalleryOpen && (
                <TemplateGallery workspaceId={workspace.id} kind="note" canEdit={canEdit} allowBlank
                    onClose={() => setIsTemplateGalleryOpen(false)}
                    onPick={(tpl) => {
                        setSelectedTemplate(tpl);
                        if (tpl && !newNoteTitle.trim()) setNewNoteTitle(tpl.title);
                        setIsTemplateGalleryOpen(false);
                    }} />
            )}

            {renameFolderValue !== null && selectedFolder && (
                <Sheet title={__('Rename Folder', 'professional-notebook')} onClose={() => setRenameFolderValue(null)}>
                    <form onSubmit={handleRenameFolder} className="pn-form">
                        <input className="pn-input" type="text" value={renameFolderValue} onChange={(e) => setRenameFolderValue(e.target.value)} placeholder={__("Enter new folder name:", 'professional-notebook')} autoFocus required />
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => setRenameFolderValue(null)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="pn-btn pn-btn-primary">{__('Save', 'professional-notebook')}</button>
                        </div>
                    </form>
                </Sheet>
            )}

            {/* MANAGE ACCESS */}
            {isManagingUsers && (
                <Sheet title={__('Workspace Access', 'professional-notebook')} onClose={() => setIsManagingUsers(false)} wide>
                    {canManageUsers && <InviteLink workspaceId={workspace.id} workspaceName={workspace.name} />}
                    {canManageUsers && <div className="pn-label" style={{ marginBottom: '6px' }}>{__('Invite by email', 'professional-notebook')}</div>}
                    {canManageUsers && (
                    <form onSubmit={handleInviteUser} style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: '10px', marginBottom: '24px' }}>
                        <input className="pn-input" type="email" placeholder={__("Email address", 'professional-notebook')} value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required style={{ flex: 1 }} />
                        <select className="pn-input" aria-label={__('Role', 'professional-notebook')} value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} style={{ width: isMobile ? '100%' : 'auto', minHeight: '44px' }}>
                            {['viewer', 'contributor', 'user', 'organizer'].map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                        </select>
                        <button disabled={isInviting} className="pn-btn pn-btn-primary" style={{ minHeight: '44px' }}>
                            {isInviting ? __('Sending...', 'professional-notebook') : __('Invite', 'professional-notebook')}
                        </button>
                    </form>
                    )}

                    {canManageUsers && pendingInvites.length > 0 && (
                        <>
                            <div className="pn-label" style={{ marginBottom: '6px' }}>{__('Invitations', 'professional-notebook')}</div>
                            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 20px' }}>
                                {pendingInvites.map(inv => (
                                    <li key={inv.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '10px 0', borderBottom: '1px solid #f1f5f9' }}>
                                        <div style={{ minWidth: 0 }}>
                                            <div style={{ fontWeight: 600, color: '#334155', wordBreak: 'break-all' }}>{inv.email}</div>
                                            <div style={{ fontSize: '13px', color: '#64748b' }}>
                                                {roleLabel(inv.role)} · {inv.status === 'expired' ? __('Expired', 'professional-notebook') : __('Waiting for a reply', 'professional-notebook')}
                                            </div>
                                        </div>
                                        <button type="button" onClick={() => handleRevokeInvite(inv)} className="pn-btn" style={{ minHeight: '38px', padding: '6px 12px' }}>{__('Cancel invitation', 'professional-notebook')}</button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}

                    <div className="pn-label" style={{ marginBottom: '6px' }}>{__('Current Members', 'professional-notebook')}</div>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: '50vh', overflowY: 'auto' }}>
                        {workspaceUsers.map(user => (
                            <li key={user.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '12px 0', borderBottom: '1px solid #f1f5f9' }}>
                                <div style={{ minWidth: 0 }}>
                                    <div style={{ fontWeight: 600, color: '#334155' }}>
                                        {user.name}
                                        {user.is_owner && <span style={{ fontSize: '11px', backgroundColor: '#e2e8f0', padding: '2px 8px', borderRadius: '10px', marginLeft: '8px' }}>{roleLabel('owner')}</span>}
                                    </div>
                                    {user.email && <div style={{ fontSize: '13px', color: '#64748b', wordBreak: 'break-all' }}>{user.email}</div>}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {canManageUsers ? (
                                        <select className="pn-input" style={{ minHeight: '38px', width: 'auto', fontSize: '14px', padding: '6px 10px' }}
                                            value={user.role || (user.is_owner ? 'owner' : 'viewer')}
                                            onChange={(e) => handleUpdateUserRole(user.id, e.target.value)}
                                            disabled={!isOwner && user.is_owner}>
                                            {(isOwner || user.is_owner) && <option value="owner">{roleLabel('owner')}</option>}
                                            {['organizer', 'user', 'contributor', 'viewer'].map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                                        </select>
                                    ) : (
                                        <span style={{ fontSize: '12px', backgroundColor: '#e2e8f0', padding: '4px 10px', borderRadius: '999px', color: '#64748b' }}>{roleLabel(user.role)}</span>
                                    )}
                                    {canManageUsers && !user.is_owner && (
                                        <button onClick={() => handleRemoveUser(user.id, user.name)} className="pn-btn pn-btn-danger" style={{ minHeight: '38px', padding: '6px 12px' }}>{__('Remove', 'professional-notebook')}</button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                    <StorageUsage workspaceId={workspace.id} />
                </Sheet>
            )}

            {/* MOVE / COPY NOTE */}
            {actionNote && (
                <Sheet title={actionNote.type === 'copy' ? __('Copy Note', 'professional-notebook') : __('Move Note', 'professional-notebook')} onClose={() => setActionNote(null)}>
                    <p style={{ margin: '0 0 12px', color: '#64748b', fontSize: '14px' }}>{__('Select destination folder:', 'professional-notebook')}</p>
                    <div className="pn-list" style={{ maxHeight: '50vh', overflowY: 'auto', gap: '8px' }}>
                        {folders.filter(f => actionNote.type === 'copy' || f.id !== selectedFolder?.id).map(f => (
                            <button type="button" key={f.id} className="pn-row" style={{ minHeight: '54px' }} onClick={() => submitNoteAction(f.id)}>
                                <span aria-hidden="true">📁</span>
                                <span className="pn-row-text"><span className="pn-row-title" style={{ display: 'block', fontSize: '16px' }}>{f.title}</span></span>
                            </button>
                        ))}
                        {folders.filter(f => actionNote.type === 'copy' || f.id !== selectedFolder?.id).length === 0 && (
                            <p style={{ color: '#ef4444', fontSize: '14px', textAlign: 'center', padding: '10px 0' }}>{__('No other folders available.', 'professional-notebook')}</p>
                        )}
                    </div>
                </Sheet>
            )}

            {/* EDIT WORKSPACE */}
            {isEditingWorkspace && (
                <Sheet title={__('Edit Workspace', 'professional-notebook')} onClose={() => { setIsEditingWorkspace(false); setEditWorkspaceColor(formatColorForPicker(workspace.color)); setEditWorkspaceName(workspace.name); }}>
                    <form onSubmit={handleSaveWorkspaceEdit} className="pn-form">
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-ws-name">{__('Workspace Name', 'professional-notebook')}</label>
                            <input id="pn-ws-name" className="pn-input" type="text" value={editWorkspaceName} onChange={(e) => setEditWorkspaceName(e.target.value)} required />
                        </div>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-ws-color">{__('Theme Color', 'professional-notebook')}</label>
                            <input id="pn-ws-color" type="color" value={editWorkspaceColor} onChange={(e) => setEditWorkspaceColor(e.target.value)} style={{ width: '100%', height: '44px', padding: '2px', border: '1px solid #cbd5e1', borderRadius: '10px', cursor: 'pointer', background: '#fff' }} />
                        </div>
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => { setIsEditingWorkspace(false); setEditWorkspaceColor(formatColorForPicker(workspace.color)); setEditWorkspaceName(workspace.name); }}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="pn-btn" style={{ backgroundColor: editWorkspaceColor, color: getContrastTextColor(editWorkspaceColor), borderColor: 'transparent' }}>{__('Save Changes', 'professional-notebook')}</button>
                        </div>
                    </form>
                </Sheet>
            )}
        </div>
    );
};

export default WorkspaceView;
