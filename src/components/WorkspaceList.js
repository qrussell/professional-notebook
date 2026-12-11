import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, Icon, roleLabel } from './ui';
import { AnnouncementCards, ProvidedBy, TemplatePicker, templateParams } from './StayInTouch';
import { JoinWithCode } from './Invite';
import { WorkspaceLogo } from './WorkspaceCard';

// Helper function to safely format ANY database color string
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
    const shared = list.filter(w => w.kind === 'shared');
    const own = list.filter(w => w.kind !== 'shared');
    const appName = (me && me.brand && me.brand.app_name) || '';

    const tile = (workspace) => {
        const bg = formatColorForPicker(workspace.color);
        return (
            <button type="button" key={workspace.id} className="pn-ws-tile"
                style={{ backgroundColor: bg, color: getContrastTextColor(bg) }}
                onClick={() => onSelect(workspace)}>
                <span className="pn-ws-tile-top">
                    <span className="pn-ws-role">{roleLabel(workspace.role)}</span>
                    {workspace.logo && <WorkspaceLogo logo={workspace.logo} name={workspace.name} size={40} className="pn-ws-tile-logo" />}
                </span>
                <span className="pn-ws-name">{workspace.name}</span>
            </button>
        );
    };

    return (
        <div>
            <AnnouncementCards />

            {shared.length > 0 && (
                <>
                    <p className="pn-dash-sub">{canShare
                        ? __('Shared with clients', 'professional-notebook')
                        /* translators: %s: the app's name */
                        : (appName ? sprintf(__('From %s', 'professional-notebook'), appName) : __('Shared with you', 'professional-notebook'))}</p>
                    <div className="pn-ws-grid" style={{ marginBottom: '20px' }}>{shared.map(tile)}</div>
                </>
            )}

            <p className="pn-dash-sub">{__('Your Workspaces', 'professional-notebook')}</p>

            <div className="pn-ws-grid">
                {own.map(tile)}

                <button type="button" className="pn-ws-tile pn-ws-new" onClick={() => setIsCreating(true)}>
                    {Icon.plus(20)} {__('New Workspace', 'professional-notebook')}
                </button>
            </div>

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
