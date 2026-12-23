import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, TextField } from './common';
import { Sheet } from '../ui';
import { navigate } from '../../nav';

/** Shared workspaces: create, rename, colour, archive, and invite clients to one. */
const WorkspacesPage = ({ me, reloadMe }) => {
    const [list, setList] = useState(null);
    const [showArchived, setShowArchived] = useState(false);
    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState(null);
    const [inviting, setInviting] = useState(null);
    const [templates, setTemplates] = useState([]);
    const [msg, setMsg] = useState('');
    const [handing, setHanding] = useState(null);
    const [staff, setStaff] = useState([]);
    const [retention, setRetention] = useState(null);
    const loadRetention = () => api('/portal/retention').then(setRetention).catch(() => {});
    const load = () => { loadRetention(); return api('/portal/workspaces').then(setList).catch(() => setList([])); };
    useEffect(() => {
        load();
        api('/template-packs').then(t => setTemplates(Array.isArray(t) ? t : [])).catch(() => {});
        api('/portal/staff').then(s => setStaff(Array.isArray(s) ? s : [])).catch(() => {});
    }, []);
    if (!list) return <div className="pn-skeleton" style={{ height: '200px' }} />;
    const shown = list.filter(w => showArchived || !w.archived);

    const create = (e) => {
        e.preventDefault();
        const [pack, template] = creating.tpl ? creating.tpl.split('/') : ['', ''];
        api('/portal/workspaces', 'POST', { name: creating.name, color: creating.color, pack, template })
            .then(() => { setCreating(false); load(); reloadMe && reloadMe(); }).catch(err => setMsg(err.message));
    };
    const saveEdit = (e) => {
        e.preventDefault();
        api(`/portal/workspaces/${editing.id}`, 'PATCH', { name: editing.name, color: editing.color })
            .then(() => { setEditing(null); load(); reloadMe && reloadMe(); }).catch(err => setMsg(err.message));
    };
    const archive = (w) => {
        if (!w.archived && !window.confirm(__('Archive this workspace? Clients will no longer see it. You can unarchive it later.', 'professional-notebook'))) return;
        api(`/portal/workspaces/${w.id}`, 'PATCH', { archived: !w.archived }).then(() => { load(); reloadMe && reloadMe(); }).catch(err => setMsg(err.message));
    };
    const handOver = (e) => {
        e.preventDefault();
        api(`/portal/workspaces/${handing.id}/handover`, 'POST', { to: Number(handing.to) })
            .then(res => {
                /* translators: 1: workspace name, 2: staff member's name */
                setMsg(sprintf(__('%1$s is now managed by %2$s.', 'professional-notebook'), handing.name, res.to.name));
                setHanding(null); load(); reloadMe && reloadMe();
            }).catch(err => setMsg(err.message));
    };
    const saveRetention = (months) => {
        api('/portal/retention', 'POST', { months: Number(months) }).then(r => { setRetention(r); setMsg(__('Saved.', 'professional-notebook')); }).catch(err => setMsg(err.message));
    };
    const dueText = (w) => {
        const due = retention && retention.due && retention.due[String(w.id)];
        /* translators: %s: date */
        return due ? ' · ' + sprintf(__('moves to the trash on %s', 'professional-notebook'), new Date(due).toLocaleDateString()) : '';
    };
    const sendInvites = (e) => {
        e.preventDefault();
        api('/portal/invites', 'POST', { emails: inviting.emails, workspace_ids: [inviting.id], role: inviting.role })
            .then(res => {
                const rs = res.results || [];
                const ok = rs.filter(r => r.status === 'invited' && r.sent !== false).length, added = rs.filter(r => r.status === 'added').length;
                const unsent = rs.filter(r => r.sent === false);
                setMsg((added
                    /* translators: 1: invitations sent, 2: people added at once */
                    ? sprintf(__('%1$d invitation(s) sent, %2$d added at once.', 'professional-notebook'), ok, added)
                    : sprintf(__('%d invitation(s) sent.', 'professional-notebook'), ok))
                    + (unsent.length ? ' ' + __('This site could not send these emails; send each person their link yourself:', 'professional-notebook') + ' ' + unsent.map(r => r.email + ': ' + r.link).join('  ') : ''));
                setInviting(null); load();
            }).catch(err => setMsg(err.message));
    };

    return (
        <div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' }}>
                <button type="button" className="pn-btn pn-btn-primary" onClick={() => setCreating({ name: '', color: (me && me.brand && me.brand.accent) || '#0284c7', tpl: '' })}>+ {__('New shared workspace', 'professional-notebook')}</button>
                <label style={{ fontSize: '14px' }}><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> {__('Show archived', 'professional-notebook')}</label>
                {retention && retention.can_change && (
                    <label htmlFor="pn-retention" style={{ fontSize: '14px', display: 'flex', gap: '6px', alignItems: 'center' }}>{__('Keep archived workspaces', 'professional-notebook')}
                        <select id="pn-retention" className="pn-input" style={{ width: 'auto' }} value={retention.months} onChange={e => saveRetention(e.target.value)}>
                            <option value="0">{__('Until I delete them', 'professional-notebook')}</option>
                            {[6, 12, 24, 36].map(m => <option key={m} value={m}>{sprintf(__('%d months', 'professional-notebook'), m)}</option>)}
                        </select>
                    </label>
                )}
            </div>
            {msg && <p role="status" onClick={() => setMsg('')}>{msg}</p>}
            {shown.length === 0 && <p>{__('No shared workspaces yet.', 'professional-notebook')}</p>}
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {shown.map(w => (
                    <li key={w.id} style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', padding: '12px', border: '1px solid #e2e8f0', borderRadius: '12px', marginBottom: '10px', background: '#fff', opacity: w.archived ? 0.6 : 1 }}>
                        <span aria-hidden="true" style={{ width: '14px', height: '40px', borderRadius: '6px', background: w.color }} />
                        <div style={{ flex: 1, minWidth: '160px' }}>
                            <strong>{w.name}</strong>{w.archived ? ` (${__('archived', 'professional-notebook')})` : ''}
                            <div style={{ fontSize: '13px', color: '#64748b' }}>{sprintf(__('%1$d people · %2$d pending invitations', 'professional-notebook'), w.members, w.pending_invites)}{w.archived ? dueText(w) : ''}</div>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {!w.archived && <button type="button" className="pn-btn" onClick={() => navigate({ ws: String(w.id) })}>{__('Open', 'professional-notebook')}</button>}
                            {!w.archived && <button type="button" className="pn-btn" onClick={() => setInviting({ id: w.id, name: w.name, emails: '', role: 'contributor' })}>{__('Invite', 'professional-notebook')}</button>}
                            <button type="button" className="pn-btn" onClick={() => setEditing({ id: w.id, name: w.name, color: w.color })}>{__('Edit', 'professional-notebook')}</button>
                            {staff.length > 0 && <button type="button" className="pn-btn pn-handover" onClick={() => setHanding({ id: w.id, name: w.name, to: '' })}>{__('Hand over', 'professional-notebook')}</button>}
                            <button type="button" className="pn-btn" onClick={() => archive(w)}>{w.archived ? __('Unarchive', 'professional-notebook') : __('Archive', 'professional-notebook')}</button>
                        </div>
                    </li>
                ))}
            </ul>

            {creating && (
                <Sheet title={__('New shared workspace', 'professional-notebook')} onClose={() => setCreating(false)}>
                    <form onSubmit={create} className="pn-form">
                        <TextField id="pn-pw-name" label={__('Name', 'professional-notebook')} required value={creating.name} onChange={v => setCreating({ ...creating, name: v })} autoFocus />
                        <div className="pn-field"><label className="pn-label" htmlFor="pn-pw-color">{__('Colour', 'professional-notebook')}</label>
                            <input id="pn-pw-color" type="color" value={creating.color} onChange={e => setCreating({ ...creating, color: e.target.value })} style={{ width: '100%', height: '44px' }} /></div>
                        {templates.length > 0 && (
                            <div className="pn-field"><label className="pn-label" htmlFor="pn-pw-tpl">{__('Start from', 'professional-notebook')}</label>
                                <select id="pn-pw-tpl" className="pn-input" value={creating.tpl} onChange={e => setCreating({ ...creating, tpl: e.target.value })}>
                                    <option value="">{__('Blank', 'professional-notebook')}</option>
                                    {templates.map(t => <option key={t.pack + '/' + t.template} value={t.pack + '/' + t.template}>{t.title}</option>)}
                                </select></div>
                        )}
                        <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={() => setCreating(false)}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Create', 'professional-notebook')}</button></div>
                    </form>
                </Sheet>
            )}
            {editing && (
                <Sheet title={__('Edit workspace', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <form onSubmit={saveEdit} className="pn-form">
                        <TextField id="pn-pe-name" label={__('Name', 'professional-notebook')} required value={editing.name} onChange={v => setEditing({ ...editing, name: v })} />
                        <div className="pn-field"><label className="pn-label" htmlFor="pn-pe-color">{__('Colour', 'professional-notebook')}</label>
                            <input id="pn-pe-color" type="color" value={editing.color} onChange={e => setEditing({ ...editing, color: e.target.value })} style={{ width: '100%', height: '44px' }} /></div>
                        <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={() => setEditing(null)}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Save', 'professional-notebook')}</button></div>
                    </form>
                </Sheet>
            )}
            {handing && (
                <Sheet title={sprintf(__('Hand over %s', 'professional-notebook'), handing.name)} onClose={() => setHanding(null)}>
                    <form onSubmit={handOver} className="pn-form">
                        <p style={{ marginTop: 0 }}>{__('The staff member you choose becomes its Manager and other staff Managers leave it. Clients keep their access and see the new Manager\'s contact card.', 'professional-notebook')}</p>
                        <div className="pn-field"><label className="pn-label" htmlFor="pn-ho-to">{__('Hand over to', 'professional-notebook')}</label>
                            <select id="pn-ho-to" className="pn-input" required value={handing.to} onChange={e => setHanding({ ...handing, to: e.target.value })}>
                                <option value="">{__('Choose a staff member', 'professional-notebook')}</option>
                                {staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select></div>
                        <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={() => setHanding(null)}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Hand over', 'professional-notebook')}</button></div>
                    </form>
                </Sheet>
            )}
            {inviting && (
                <Sheet title={sprintf(__('Invite clients to %s', 'professional-notebook'), inviting.name)} onClose={() => setInviting(null)}>
                    <form onSubmit={sendInvites} className="pn-form">
                        <TextField id="pn-pi-emails" type="textarea" label={__('Emails, one per line', 'professional-notebook')} value={inviting.emails} onChange={v => setInviting({ ...inviting, emails: v })} required />
                        <div className="pn-field"><label className="pn-label" htmlFor="pn-pi-role">{__('They can', 'professional-notebook')}</label>
                            <select id="pn-pi-role" className="pn-input" value={inviting.role} onChange={e => setInviting({ ...inviting, role: e.target.value })}>
                                <option value="viewer">{__('View only (Viewer)', 'professional-notebook')}</option>
                                <option value="contributor">{__('View and tick checklists (Contributor)', 'professional-notebook')}</option>
                            </select></div>
                        <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={() => setInviting(null)}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Send invitations', 'professional-notebook')}</button></div>
                    </form>
                </Sheet>
            )}
        </div>
    );
};

export default WorkspacesPage;
