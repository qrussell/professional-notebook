import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, Icon } from './ui';
import { relativeDay } from './TextInserts';
import { AnnouncementCards, ProvidedBy, TemplatePicker, templateParams } from './StayInTouch';
import { JoinWithCode } from './Invite';
import { WorkspaceLogo } from './WorkspaceCard';

// Helper function to safely format ANY database color string
import { RecentlyDeleted } from './Trash';
const formatColorForPicker = (hexColor) => {
    if (!hexColor || typeof hexColor !== 'string') return '#1e293b';
    let cleanHex = hexColor.replace(/[^0-9a-fA-F]/g, '');
    if (cleanHex.length === 3) cleanHex = cleanHex.split('').map(char => char + char).join('');
    if (cleanHex.length !== 6) return '#1e293b';
    return '#' + cleanHex;
};

// "today", "3 days ago" from an ISO time, in the visitor's time zone.
const agoText = (iso) => {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return relativeDay(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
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

const WorkspaceList = ({ workspaces, onSelect, onCreateWorkspace, onJoined, onStartWizard, me }) => {
    const [isCreating, setIsCreating] = useState(false);
    const [isJoining, setIsJoining] = useState(false);
    const [newName, setNewName] = useState('');
    const [newColor, setNewColor] = useState('#0284c7');
    const [isSubmitting, setIsSubmitting] = useState(false);
    // The notebook owner and staff can create workspaces shared with clients.
    const canShare = !!(me && me.can && me.can.manage_workspaces);
    const [newShared, setNewShared] = useState(false);
    const [newTemplate, setNewTemplate] = useState('');

    const openCreate = (asShared) => {
        setNewShared(!!asShared);
        setNewTemplate('');
        setIsCreating(true);
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!newName.trim()) return;
        
        setIsSubmitting(true);
        const shared = canShare && newShared;
        onCreateWorkspace(newName, newColor, shared ? 'shared' : 'personal', templateParams(shared && !newTemplate ? 'blank' : newTemplate)).then(() => {
            setIsSubmitting(false);
            setIsCreating(false);
            setNewName('');
            setNewColor('#0284c7');
            setNewShared(false);
            setNewTemplate('');
        });
    };

    const list = (workspaces || []).filter(w => !w.archived);
    // Archived shared workspaces stay readable for clients; the business manages them in the portal.
    const archived = (workspaces || []).filter(w => w.archived && !['owner', 'organizer'].includes(w.role));
    const shared = list.filter(w => w.kind === 'shared');
    const own = list.filter(w => w.kind !== 'shared');
    const appName = (me && me.brand && me.brand.app_name) || '';
    const business = (me && me.owner_card && me.owner_card.business_name) || appName;

    // Who the workspace is from, and how many people it reaches (owner side), on the tile.
    const tileLines = (w) => {
        const lines = [];
        const isShared = w.kind === 'shared';
        const manages = ['owner', 'organizer'].includes(w.role);
        if (isShared && !manages) {
            /* translators: %s: the business's name */
            lines.push(business ? sprintf(__('From %s', 'professional-notebook'), business) : __('Shared with you', 'professional-notebook'));
        } else if (isShared) {
            const parts = [];
            if (typeof w.clients === 'number') {
                /* translators: %d: number of clients in a shared workspace */
                parts.push(w.clients === 0 ? __('No clients yet', 'professional-notebook') : sprintf(_n('%d client', '%d clients', w.clients, 'professional-notebook'), w.clients));
            }
            if (w.invites > 0) {
                /* translators: %d: invitations not accepted yet */
                parts.push(sprintf(_n('%d invitation waiting', '%d invitations waiting', w.invites, 'professional-notebook'), w.invites));
            }
            lines.push(parts.join(' · ') || __('Shared with clients', 'professional-notebook'));
        } else if (w.role === 'owner') {
            const n = typeof w.people === 'number' ? w.people : 1;
            lines.push(n <= 1 ? __('Yours · just you', 'professional-notebook')
                /* translators: %d: number of people in a workspace */
                : sprintf(_n('Yours · %d person', 'Yours · %d people', n, 'professional-notebook'), n));
        } else {
            /* translators: %s: the name of the person whose workspace it is */
            lines.push(w.owner_name ? sprintf(__('From %s', 'professional-notebook'), w.owner_name) : __('Shared with you', 'professional-notebook'));
        }
        /* translators: shown on a workspace the business has archived: it can be opened but not changed */
        if (w.archived) lines.push(__('Archived · read only', 'professional-notebook'));
        const ago = agoText(w.changed);
        /* translators: %s: when the workspace last changed, e.g. "today" or "3 days ago" */
        if (ago) lines.push(sprintf(__('Updated %s', 'professional-notebook'), ago));
        return lines;
    };

    const tile = (workspace) => {
        const bg = formatColorForPicker(workspace.color);
        const [from, ...rest] = tileLines(workspace);
        return (
            <button type="button" key={workspace.id} className="pn-ws-tile"
                style={{ backgroundColor: bg, color: getContrastTextColor(bg) }}
                onClick={() => onSelect(workspace)}>
                <span className="pn-ws-tile-top">
                    <span className="pn-ws-from">{from}</span>
                    {workspace.logo && <WorkspaceLogo logo={workspace.logo} name={workspace.name} size={40} className="pn-ws-tile-logo" />}
                </span>
                <span className="pn-ws-tile-bottom">
                    <span className="pn-ws-name">{workspace.name}</span>
                    {rest.map((line) => <span key={line} className="pn-ws-meta">{line}</span>)}
                </span>
            </button>
        );
    };

    return (
        <div>
            <AnnouncementCards />

            {(shared.length > 0 || canShare) && (
                <>
                    <p className="pn-dash-sub">{canShare
                        ? __('Shared with clients', 'professional-notebook')
                        /* translators: %s: the app's name */
                        : (appName ? sprintf(__('From %s', 'professional-notebook'), appName) : __('Shared with you', 'professional-notebook'))}</p>
                    <div className="pn-ws-grid" style={{ marginBottom: '20px' }}>
                        {shared.map(tile)}
                        {canShare && (
                            <button type="button" className="pn-ws-tile pn-ws-new" onClick={() => openCreate(true)}>
                                {Icon.plus(20)} {__('New shared workspace', 'professional-notebook')}
                            </button>
                        )}
                    </div>
                </>
            )}

            <p className="pn-dash-sub">{__('Your Workspaces', 'professional-notebook')}</p>

            <div className="pn-ws-grid">
                {own.map(tile)}

                <button type="button" className="pn-ws-tile pn-ws-new" onClick={() => openCreate(false)}>
                    {Icon.plus(20)} {__('New Workspace', 'professional-notebook')}
                </button>
            </div>

            {archived.length > 0 && (
                <>
                    <p className="pn-dash-sub" style={{ marginTop: '20px' }}>{__('Archived', 'professional-notebook')}</p>
                    <div className="pn-ws-grid pn-ws-archived">{archived.map(tile)}</div>
                </>
            )}

            <RecentlyDeleted />

            <p className="pn-join-hint"><button type="button" className="pn-link-btn" onClick={() => setIsJoining(true)}>{__('Have a code? Join a workspace', 'professional-notebook')}</button></p>
            {onStartWizard && workspaces && workspaces.length === 0 && (
                <p className="pn-join-hint"><button type="button" className="pn-link-btn" onClick={onStartWizard}>{__('Use guided setup', 'professional-notebook')}</button></p>
            )}
            {isJoining && <JoinWithCode onClose={() => setIsJoining(false)} onJoined={(r) => { setIsJoining(false); onJoined(r); }} />}

            <ProvidedBy />

            {isCreating && (
                <Sheet title={__('Create New Workspace', 'professional-notebook')} onClose={() => setIsCreating(false)}>
                    <form onSubmit={handleSubmit} className="pn-form">
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-new-ws-name">{__('Workspace Name', 'professional-notebook')}</label>
                            <input id="pn-new-ws-name" className="pn-input" type="text" value={newName} onChange={(e) => setNewName(e.target.value)}
                                placeholder={__("e.g. The Smith Family", 'professional-notebook')} required autoFocus />
                        </div>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-new-ws-color">{__('Theme Color', 'professional-notebook')}</label>
                            <input id="pn-new-ws-color" type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)}
                                style={{ width: '100%', height: '44px', padding: '2px', cursor: 'pointer', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff' }} />
                        </div>
                        {canShare && (
                            <label className="pn-field" style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', cursor: 'pointer' }}>
                                <input type="checkbox" checked={newShared} onChange={(e) => { setNewShared(e.target.checked); setNewTemplate(''); }} style={{ marginTop: '4px' }} />
                                <span>
                                    <strong>{__('Share with clients', 'professional-notebook')}</strong><br />
                                    <span style={{ fontSize: '13px', color: '#64748b' }}>{__('A shared workspace belongs to the business. Clients you invite can view it; they cannot change it.', 'professional-notebook')}</span>
                                </span>
                            </label>
                        )}
                        <TemplatePicker value={newTemplate} onChange={setNewTemplate} shared={canShare && newShared} />
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => setIsCreating(false)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="pn-btn" disabled={isSubmitting}
                                style={{ backgroundColor: newColor, color: getContrastTextColor(newColor), borderColor: 'transparent' }}>
                                {isSubmitting ? __('Saving...', 'professional-notebook') : __('Create Workspace', 'professional-notebook')}
                            </button>
                        </div>
                    </form>
                </Sheet>
            )}
        </div>
    );
};

export default WorkspaceList;
