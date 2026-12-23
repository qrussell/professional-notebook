import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, TextField } from './common';
import { InviteSheet } from './invites';
import WorkspacePage from './WorkspacePage';
import { Sheet } from '../ui';
import { navigate } from '../../nav';

/** Shared workspaces: one row each. A row opens the workspace's own page (#/portal/workspaces/<id>). */
const WorkspaceRows = ({ me, reloadMe }) => {
    const [list, setList] = useState(null);
    const [showArchived, setShowArchived] = useState(false);
    const [search, setSearch] = useState('');
    const [creating, setCreating] = useState(null);
    const [inviting, setInviting] = useState(null);
    const [templates, setTemplates] = useState([]);
    const [msg, setMsg] = useState('');
    const [retention, setRetention] = useState(null);
    const load = () => api('/portal/workspaces').then(setList).catch((err) => { setMsg(err.message); setList([]); });
    useEffect(() => {
        load();
        api('/portal/retention').then(setRetention).catch(() => {});
        api('/template-packs').then(t => setTemplates(Array.isArray(t) ? t : [])).catch(() => {});
    }, []);
    if (!list) return <div className="pn-skeleton" style={{ height: '200px' }} />;
    const term = search.trim().toLowerCase();
    const shown = list.filter(w => (showArchived || !w.archived) && (!term || w.name.toLowerCase().includes(term)));

    const create = (e) => {
        e.preventDefault();
        const [pack, template] = creating.tpl ? creating.tpl.split('/') : ['', ''];
        api('/portal/workspaces', 'POST', { name: creating.name, color: creating.color, pack, template })
            .then(() => { setCreating(null); load(); reloadMe && reloadMe(); }).catch(err => setMsg(err.message));
    };
    const saveRetention = (months) => {
        api('/portal/retention', 'POST', { months: Number(months) }).then(r => { setRetention(r); setMsg(__('Saved.', 'professional-notebook')); }).catch(err => setMsg(err.message));
    };
    const dueText = (w) => {
        const due = retention && retention.due && retention.due[String(w.id)];
        /* translators: %s: date */
        return due ? ' · ' + sprintf(__('moves to the trash on %s', 'professional-notebook'), new Date(due).toLocaleDateString()) : '';
    };
    const counts = (w) => [
        /* translators: %d: number of clients */
        sprintf(_n('%d client', '%d clients', w.clients, 'professional-notebook'), w.clients),
        /* translators: %d: number of invitations waiting */
        w.pending_invites ? sprintf(_n('%d invitation waiting', '%d invitations waiting', w.pending_invites, 'professional-notebook'), w.pending_invites) : '',
    ].filter(Boolean).join(' · ');

    return (
        <div>
            <div className="pn-portal-tools">
                <button type="button" className="pn-btn pn-btn-primary" onClick={() => setCreating({ name: '', color: (me && me.brand && me.brand.accent) || '#0369a1', tpl: '' })}>+ {__('New shared workspace', 'professional-notebook')}</button>
                {list.length > 8 && <input type="search" className="pn-input pn-portal-search" value={search} onChange={e => setSearch(e.target.value)} placeholder={__('Find a workspace', 'professional-notebook')} aria-label={__('Find a workspace', 'professional-notebook')} />}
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
            {msg && <p role="status">{msg}</p>}
            {shown.length === 0 && <p>{term ? __('No workspace has that name.', 'professional-notebook') : __('No shared workspaces yet.', 'professional-notebook')}</p>}
            <ul className="pn-people">
                {shown.map(w => (
                    <li key={w.id} className={'pn-person pn-ws-row' + (w.archived ? ' is-archived' : '')}>
                        <button type="button" className="pn-person-open" onClick={() => navigate({ portal: 'workspaces', item: w.id })}>
                            <span aria-hidden="true" className="pn-ws-swatch" style={{ background: w.color }} />
                            <span className="pn-person-main"><strong>{w.name}{w.archived ? ` (${__('archived', 'professional-notebook')})` : ''}</strong>
                                <span className="pn-person-sub">{counts(w)}{w.archived ? dueText(w) : ''}</span></span>
                        </button>
                        {!w.archived && <button type="button" className="pn-btn pn-btn-primary" onClick={() => setInviting(w)} aria-label={sprintf(__('Invite to %s', 'professional-notebook'), w.name)}>{__('Invite', 'professional-notebook')}</button>}
                    </li>
                ))}
            </ul>

            {creating && (
                <Sheet title={__('New shared workspace', 'professional-notebook')} onClose={() => setCreating(null)}>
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
                        <p style={{ fontSize: '13px', color: '#475569', margin: 0 }}>{__('To start from a workspace you already have, open it here and choose Duplicate.', 'professional-notebook')}</p>
                        <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={() => setCreating(null)}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Create', 'professional-notebook')}</button></div>
                    </form>
                </Sheet>
            )}
            {inviting && <InviteSheet workspace={inviting} onClose={() => setInviting(null)} onSent={load} />}
        </div>
    );
};

const WorkspacesPage = (props) => (props.item ? <WorkspacePage id={props.item} {...props} /> : <WorkspaceRows {...props} />);

export default WorkspacesPage;
