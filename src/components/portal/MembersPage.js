import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, SaveBar } from './common';
import { roleLabel } from '../ui';

const kindLabel = (k) => ({ owner: __('Owner', 'professional-notebook'), staff: __('Staff', 'professional-notebook'), admin: __('Administrator', 'professional-notebook'), client: __('Client', 'professional-notebook') })[k] || k;
const date = (iso) => iso ? new Date(iso).toLocaleDateString() : '';

/** Clients and staff in the shared workspaces, their access, and pending invitations. */
/** Who may comment in shared workspaces (owner only). */
const CommentSetting = () => {
    const [who, setWho] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/comments').then(r => setWho(r.who)).catch(() => setWho('contributors')); }, []);
    if (who === null) return null;
    const save = (value) => {
        setWho(value); setState('saving');
        api('/portal/comments', 'POST', { who: value }).then(() => setState('saved')).catch(err => setState(err.message));
    };
    return (
        <div className="pn-field" style={{ marginBottom: '18px' }}>
            <label className="pn-label" htmlFor="pn-comments-who">{__('Who can comment in shared workspaces', 'professional-notebook')}</label>
            <select id="pn-comments-who" className="pn-input" value={who} onChange={(e) => save(e.target.value)} disabled={state === 'saving'}>
                <option value="contributors">{__('Contributors and up (Viewers only read)', 'professional-notebook')}</option>
                <option value="everyone">{__('Everyone, Viewers too', 'professional-notebook')}</option>
            </select>
            <span style={{ fontSize: '13px', color: '#64748b' }}>
                {state === 'saved' ? __('Saved.', 'professional-notebook') : (state && state !== 'saving' ? state : __('In people\'s own workspaces, every member can comment.', 'professional-notebook'))}
            </span>
        </div>
    );
};

/** What inviting an email that already has an account does (owner only). */
const InviteExistingSetting = () => {
    const [mode, setMode] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/invite-existing').then(r => setMode(r.mode)).catch(() => setMode('link')); }, []);
    if (mode === null) return null;
    const save = (value) => {
        setMode(value); setState('saving');
        api('/portal/invite-existing', 'POST', { mode: value }).then(() => setState('saved')).catch(err => setState(err.message));
    };
    return (
        <div className="pn-field" style={{ marginBottom: '18px' }}>
            <label className="pn-label" htmlFor="pn-invite-existing">{__('Inviting someone who already has an account', 'professional-notebook')}</label>
            <select id="pn-invite-existing" className="pn-input" value={mode} onChange={(e) => save(e.target.value)} disabled={state === 'saving'}>
                <option value="link">{__('Email them a link to accept (recommended)', 'professional-notebook')}</option>
                <option value="add">{__('Add them at once', 'professional-notebook')}</option>
            </select>
            <span style={{ fontSize: '13px', color: '#64748b' }}>
                {state === 'saved' ? __('Saved.', 'professional-notebook') : (state && state !== 'saving' ? state : __('With a link, people agree before they join, and whoever invites can\'t tell if an email has an account here. Applies to every workspace on the site.', 'professional-notebook'))}
            </span>
        </div>
    );
};

/** Limits for clients' own workspaces (owner only): invitations, counts, storage. */
const ClientLimits = () => {
    const [v, setV] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/client-limits').then(setV).catch(() => setV(false)); }, []);
    if (!v) return null;
    const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : Math.max(0, parseInt(e.target.value, 10) || 0) });
    const submit = (e) => {
        e.preventDefault(); setState('saving');
        api('/portal/client-limits', 'POST', v).then(r => { setV(r); setState('saved'); }).catch(err => setState(err.message));
    };
    const num = (k, label) => (
        <label style={{ display: 'block', margin: '6px 0' }}>{label}{' '}
            <input type="number" min="0" className="pn-input" style={{ width: '110px', display: 'inline-block' }} value={v[k]} onChange={set(k)} />
        </label>
    );
    return (
        <form className="pn-field" style={{ marginBottom: '18px' }} onSubmit={submit} aria-labelledby="pn-client-limits">
            <h3 id="pn-client-limits" style={{ marginBottom: '4px' }}>{__('Clients\' own workspaces', 'professional-notebook')}</h3>
            <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 8px' }}>{__('Clients can run workspaces of their own and invite family or colleagues. These limits keep that from filling your server or sending mail in your name. Use 0 for no limit. You and your staff are never limited.', 'professional-notebook')}</p>
            <label style={{ display: 'block', margin: '6px 0' }}>
                <input type="checkbox" checked={!!v.invite} onChange={set('invite')} /> {__('Clients may invite people to their own workspaces', 'professional-notebook')}
            </label>
            {num('workspaces', __('Own workspaces per client:', 'professional-notebook'))}
            {num('invites_day', __('Invitations per client a day:', 'professional-notebook'))}
            {num('storage_mb', __('Storage per client (MB, all own workspaces):', 'professional-notebook'))}
            {num('site_storage_mb', __('Storage for the whole site (MB):', 'professional-notebook'))}
            <SaveBar state={state} />
        </form>
    );
};

const MembersPage = ({ me }) => {
    const [people, setPeople] = useState(null);
    const [invites, setInvites] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);
    const [msg, setMsg] = useState('');
    const [adding, setAdding] = useState({});
    const isOwner = !!(me && me.can && me.can.manage_notebook);
    const load = () => Promise.all([
        api('/portal/members').then(setPeople),
        api('/portal/invites').then(setInvites),
        api('/portal/workspaces').then(l => setWorkspaces(l.filter(w => !w.archived))),
    ]).catch(err => { setMsg(err.message); setPeople(p => p || []); });
    useEffect(() => { load(); }, []);
    if (!people) return <div className="pn-skeleton" style={{ height: '200px' }} />;

    const setAccess = (uid, ws, role) => api(`/portal/members/${uid}`, 'PATCH', { workspaces: [{ id: ws, role }] }).then(load).catch(err => setMsg(err.message));
    const remove = (p) => {
        if (!window.confirm(sprintf(__('Remove %s from the notebook? They leave every shared workspace. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name))) return;
        api(`/portal/members/${p.id}`, 'DELETE').then(load).catch(err => setMsg(err.message));
    };
    const staff = people.filter(p => p.kind === 'staff');
    const removeStaff = (p) => {
        const to = Number(adding['staff-' + p.id] || 0);
        const other = staff.find(x => x.id === to);
        const text = other
            /* translators: 1: staff member leaving, 2: staff member taking over */
            ? sprintf(__('Remove %1$s from the staff? They leave every shared workspace, and %2$s manages the ones they managed. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name, other.name)
            /* translators: %s: staff member leaving */
            : sprintf(__('Remove %s from the staff? They leave every shared workspace; you keep owning them all. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name);
        if (!window.confirm(text)) return;
        api(`/portal/staff/${p.id}`, 'DELETE', to ? { handover_to: to } : {}).then(load).catch(err => setMsg(err.message));
    };
    const resend = (i) => api(`/portal/invites/${i.id}/resend`, 'POST').then((r) => {
        setMsg(r && r.link
            /* translators: 1: email, 2: invitation link */
            ? sprintf(__('This site could not send the email to %1$s. Send them this link yourself: %2$s', 'professional-notebook'), i.email, r.link)
            /* translators: %s: email */
            : sprintf(__('Invitation sent again to %s.', 'professional-notebook'), i.email));
        load();
    }).catch(err => setMsg(err.message));
    const revoke = (i) => { if (window.confirm(__('Cancel this invitation? The link in the email will stop working.', 'professional-notebook'))) api(`/portal/invites/${i.id}`, 'DELETE').then(load).catch(err => setMsg(err.message)); };
    const open = invites.filter(i => i.status !== 'accepted');

    return (
        <div>
            {msg && <p role="status" onClick={() => setMsg('')}>{msg}</p>}
            {me && me.can && me.can.manage_notebook && <><CommentSetting /><InviteExistingSetting /><ClientLimits /></>}
            {open.length > 0 && <>
                <h3>{__('Invitations', 'professional-notebook')}</h3>
                <ul style={{ listStyle: 'none', padding: 0 }}>
                    {open.map(i => (
                        <li key={i.id} style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                            <div style={{ flex: 1, minWidth: '180px' }}><strong style={{ wordBreak: 'break-all' }}>{i.email}</strong>
                                <div style={{ fontSize: '13px', color: '#64748b' }}>{i.workspace_name} · {roleLabel(i.role)} · {i.status === 'expired' ? __('expired', 'professional-notebook') : i.sent === false ? <strong style={{ color: '#b91c1c' }}>{__('email not sent: Resend', 'professional-notebook')}</strong> : sprintf(__('sent %s', 'professional-notebook'), date(i.created_at))}</div></div>
                            <button type="button" className="pn-btn" onClick={() => resend(i)}>{__('Resend', 'professional-notebook')}</button>
                            <button type="button" className="pn-btn" onClick={() => revoke(i)}>{__('Cancel', 'professional-notebook')}</button>
                        </li>
                    ))}
                </ul>
            </>}
            <h3>{__('People', 'professional-notebook')}</h3>
            {people.length === 0 && <p>{__('Nobody yet. Invite clients from Shared workspaces.', 'professional-notebook')}</p>}
            <ul style={{ listStyle: 'none', padding: 0 }}>
                {people.map(p => {
                    const notIn = workspaces.filter(w => !p.workspaces.some(x => x.id === w.id));
                    return (
                        <li key={p.id} style={{ padding: '12px', border: '1px solid #e2e8f0', borderRadius: '12px', marginBottom: '10px', background: '#fff' }}>
                            <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                                <strong>{p.name}</strong>
                                <span style={{ fontSize: '12px', background: '#f1f5f9', borderRadius: '999px', padding: '2px 8px' }}>{kindLabel(p.kind)}</span>
                                <span style={{ fontSize: '13px', color: '#64748b', wordBreak: 'break-all' }}>{p.email}</span>
                                <span style={{ fontSize: '12px', color: '#94a3b8' }}>{p.last_seen ? sprintf(__('last seen %s', 'professional-notebook'), p.last_seen) : sprintf(__('joined %s', 'professional-notebook'), date(p.registered))}</span>
                            </div>
                            <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
                                {p.workspaces.map(w => (
                                    <li key={w.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', fontSize: '14px', padding: '3px 0' }}>
                                        <span style={{ minWidth: '140px' }}>{w.name}</span>
                                        {['viewer', 'contributor'].includes(w.role) ? <>
                                            <select className="pn-input" style={{ width: 'auto', minHeight: '34px', padding: '4px 8px' }} value={w.role} onChange={e => setAccess(p.id, w.id, e.target.value)} aria-label={sprintf(__('Role in %s', 'professional-notebook'), w.name)}>
                                                <option value="viewer">{roleLabel('viewer')}</option><option value="contributor">{roleLabel('contributor')}</option>
                                            </select>
                                            <button type="button" className="pn-btn" style={{ minHeight: '34px', padding: '4px 10px' }} onClick={() => setAccess(p.id, w.id, null)}>{__('Remove', 'professional-notebook')}</button>
                                        </> : <span style={{ color: '#64748b' }}>{roleLabel(w.role)}</span>}
                                    </li>
                                ))}
                            </ul>
                            {p.kind === 'staff' && isOwner && (
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                                    {staff.length > 1 && (
                                        <select className="pn-input" style={{ width: 'auto', minHeight: '34px', padding: '4px 8px' }} value={adding['staff-' + p.id] || ''} onChange={e => setAdding({ ...adding, ['staff-' + p.id]: e.target.value })} aria-label={__('Who takes over their workspaces', 'professional-notebook')}>
                                            <option value="">{__('Their workspaces stay with you', 'professional-notebook')}</option>
                                            {staff.filter(x => x.id !== p.id).map(x => <option key={x.id} value={x.id}>{sprintf(__('Hand them to %s', 'professional-notebook'), x.name)}</option>)}
                                        </select>
                                    )}
                                    <button type="button" className="pn-btn pn-btn-danger" style={{ minHeight: '34px', padding: '4px 10px' }} onClick={() => removeStaff(p)}>{__('Remove staff member', 'professional-notebook')}</button>
                                </div>
                            )}
                            {p.kind === 'client' && (
                                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                                    {notIn.length > 0 && <>
                                        <select className="pn-input" style={{ width: 'auto', minHeight: '34px', padding: '4px 8px' }} value={adding[p.id] || ''} onChange={e => setAdding({ ...adding, [p.id]: e.target.value })} aria-label={__('Add to workspace', 'professional-notebook')}>
                                            <option value="">{__('Add to a workspace…', 'professional-notebook')}</option>
                                            {notIn.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                                        </select>
                                        <button type="button" className="pn-btn" style={{ minHeight: '34px', padding: '4px 10px' }} disabled={!adding[p.id]} onClick={() => setAccess(p.id, Number(adding[p.id]), 'contributor')}>{__('Add', 'professional-notebook')}</button>
                                    </>}
                                    {isOwner && <button type="button" className="pn-btn pn-btn-danger" style={{ minHeight: '34px', padding: '4px 10px' }} onClick={() => remove(p)}>{__('Remove from notebook', 'professional-notebook')}</button>}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
};

export default MembersPage;
