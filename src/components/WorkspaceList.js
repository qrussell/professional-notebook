import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, Icon } from './ui';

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

const WorkspaceList = ({ workspaces, onSelect, onCreateWorkspace }) => {
    const [isCreating, setIsCreating] = useState(false);
    const [newName, setNewName] = useState('');
    const [newColor, setNewColor] = useState('#0284c7');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!newName.trim()) return;
        
        setIsSubmitting(true);
        onCreateWorkspace(newName, newColor).then(() => {
            setIsSubmitting(false);
            setIsCreating(false);
            setNewName('');
            setNewColor('#0284c7');
        });
    };

    const roleLabel = {
        owner: __('Owner', 'professional-notebook'),
        organizer: __('Organizer', 'professional-notebook'),
        user: __('User', 'professional-notebook'),
        viewer: __('Viewer', 'professional-notebook'),
    };

    return (
        <div>
            <p className="fn-dash-sub">{__('Your Workspaces', 'professional-notebook')}</p>

            <div className="fn-ws-grid">
                {workspaces && workspaces.map((workspace) => {
                    const bg = formatColorForPicker(workspace.color);
                    return (
                        <button type="button" key={workspace.id} className="fn-ws-tile"
                            style={{ backgroundColor: bg, color: getContrastTextColor(bg) }}
                            onClick={() => onSelect(workspace)}>
                            <span className="fn-ws-role">{roleLabel[workspace.role] || ''}</span>
                            <span className="fn-ws-name">{workspace.name}</span>
                        </button>
                    );
                })}

                <button type="button" className="fn-ws-tile fn-ws-new" onClick={() => setIsCreating(true)}>
                    {Icon.plus(20)} {__('New Workspace', 'professional-notebook')}
                </button>
            </div>

            {isCreating && (
                <Sheet title={__('Create New Workspace', 'professional-notebook')} onClose={() => setIsCreating(false)}>
                    <form onSubmit={handleSubmit} className="fn-form">
                        <div className="fn-field">
                            <label className="fn-label" htmlFor="fn-new-ws-name">{__('Workspace Name', 'professional-notebook')}</label>
                            <input id="fn-new-ws-name" className="fn-input" type="text" value={newName} onChange={(e) => setNewName(e.target.value)}
                                placeholder={__("e.g. The Smith Family", 'professional-notebook')} required autoFocus />
                        </div>
                        <div className="fn-field">
                            <label className="fn-label" htmlFor="fn-new-ws-color">{__('Theme Color', 'professional-notebook')}</label>
                            <input id="fn-new-ws-color" type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)}
                                style={{ width: '100%', height: '44px', padding: '2px', cursor: 'pointer', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff' }} />
                        </div>
                        <div className="fn-form-actions">
                            <button type="button" className="fn-btn" onClick={() => setIsCreating(false)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="fn-btn" disabled={isSubmitting}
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
