import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, ImageField, TextField, SaveBar, ContactCard } from './common';
import { InviteSheet, InvitationList } from './invites';
import { Sheet, Icon, roleLabel } from '../ui';
import { navigate } from '../../nav';

const FIRST = 25; // people shown before "Show all"
const EMPTY_CONTACT = { person_name: '', title: '', business_name: '', phone: '', email: '', photo_id: 0, photo: '' };

/** Name, colour, pictures and contact card of one workspace. */
const Profile = ({ ws, onSaved }) => {
    const [v, setV] = useState({ name: ws.name, color: ws.color, logo: ws.logo, cover: ws.cover, contact: ws.contact });
    const [state, setState] = useState('');
    const setContact = (k) => (x) => setV({ ...v, contact: { ...v.contact, [k]: x } });
    const submit = (e) => {
        e.preventDefault(); setState('saving');
        const data = { name: v.name, color: v.color, contact: null };
        // Only a picture that changed is sent: someone else's upload can stay but not be chosen anew.
        if (v.logo.id !== ws.logo.id) data.logo_id = v.logo.id;
        if (v.cover.id !== ws.cover.id) data.cover_id = v.cover.id;
        if (v.contact) { const { photo, ...rest } = v.contact; data.contact = rest; }
        api(`/portal/workspaces/${ws.id}`, 'PATCH', data).then(() => { setState('saved'); onSaved(); }).catch(err => setState(err.message));
    };
    return (
        <form onSubmit={submit} className="pn-form pn-ws-profile">
            <TextField id="pn-wp-name" label={__('Name', 'professional-notebook')} required value={v.name} onChange={x => setV({ ...v, name: x })} />
            <div className="pn-field"><label className="pn-label" htmlFor="pn-wp-color">{__('Colour', 'professional-notebook')}</label>
                <input id="pn-wp-color" type="color" value={v.color} onChange={e => setV({ ...v, color: e.target.value })} style={{ width: '100%', height: '44px' }} /></div>
            <ImageField label={__('Logo', 'professional-notebook')} value={v.logo} onChange={x => setV({ ...v, logo: x })} />
            <ImageField label={__('Cover picture', 'professional-notebook')} value={v.cover} onChange={x => setV({ ...v, cover: x })} />
            <div className="pn-field">
                <label><input type="checkbox" checked={!!v.contact} onChange={e => setV({ ...v, contact: e.target.checked ? { ...EMPTY_CONTACT } : null })} /> {__('Show a different contact card in this workspace', 'professional-notebook')}</label>
                {!v.contact && <div style={{ fontSize: '13px', color: '#475569', marginTop: '6px' }}>{__('Clients see your business profile, or the card of the staff member who manages the workspace.', 'professional-notebook')}</div>}
            </div>
            {v.contact && <>
                <TextField id="pn-wp-cname" label={__('Contact name', 'professional-notebook')} value={v.contact.person_name} onChange={setContact('person_name')} />
                <TextField id="pn-wp-ctitle" label={__('Title', 'professional-notebook')} value={v.contact.title} onChange={setContact('title')} />
                <TextField id="pn-wp-cbiz" label={__('Business name', 'professional-notebook')} value={v.contact.business_name} onChange={setContact('business_name')} />
                <TextField id="pn-wp-cphone" type="tel" label={__('Phone', 'professional-notebook')} value={v.contact.phone} onChange={setContact('phone')} />
                <TextField id="pn-wp-cemail" type="email" label={__('Email', 'professional-notebook')} value={v.contact.email} onChange={setContact('email')} />
                <ImageField label={__('Photo', 'professional-notebook')} round value={{ id: v.contact.photo_id, url: v.contact.photo }} onChange={x => setV({ ...v, contact: { ...v.contact, photo_id: x.id, photo: x.url } })} />
                <ContactCard card={v.contact} accent={v.color} />
            </>}
            <SaveBar state={state} />
        </form>
    );
};

/** A copy of the workspace for the next client. */
const DuplicateSheet = ({ ws, onClose, onDone }) => {
    /* translators: %s: workspace name */
    const [v, setV] = useState({ name: sprintf(__('%s (copy)', 'professional-notebook'), ws.name), members: false, fresh: true });
    const [state, setState] = useState('');
    const submit = (e) => {
        e.preventDefault(); setState('saving');
        api(`/portal/workspaces/${ws.id}/duplicate`, 'POST', v).then(onDone).catch(err => setState(err.message));
    };
    const box = (k, label, help) => (
        <div className="pn-field"><label><input type="checkbox" checked={v[k]} onChange={e => setV({ ...v, [k]: e.target.checked })} /> {label}</label>
            <div style={{ fontSize: '13px', color: '#475569' }}>{help}</div></div>
    );
    return (
        <Sheet title={sprintf(__('Duplicate %s', 'professional-notebook'), ws.name)} onClose={onClose}>
            <form onSubmit={submit} className="pn-form">
                <TextField id="pn-dup-name" label={__('Name of the new workspace', 'professional-notebook')} required value={v.name} onChange={x => setV({ ...v, name: x })} autoFocus />
                {box('fresh', __('Start fresh', 'professional-notebook'), __('Unticks every box and clears the due dates of to-dos and cards.', 'professional-notebook'))}
                {box('members', __('Copy the people too', 'professional-notebook'), __('Everyone keeps the role they have here. Leave it off for a new client.', 'professional-notebook'))}
                <p style={{ fontSize: '13px', color: '#475569', margin: 0 }}>{__('Folders, notes, photos, templates, the card and the look are copied. Comments, invitations and documents clients sent are not.', 'professional-notebook')}</p>
                {state && state !== 'saving' && <p role="alert" style={{ color: '#b91c1c' }}>{state}</p>}
                <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button className="pn-btn pn-btn-primary" disabled={state === 'saving'}>{state === 'saving' ? __('Copying…', 'professional-notebook') : __('Duplicate', 'professional-notebook')}</button></div>
            </form>
        </Sheet>
    );
};

const HandOverSheet = ({ ws, staff, onClose, onDone }) => {
    const [to, setTo] = useState('');
    const [error, setError] = useState('');
    const submit = (e) => {
        e.preventDefault();
        api(`/portal/workspaces/${ws.id}/handover`, 'POST', { to: Number(to) }).then(onDone).catch(err => setError(err.message));
    };
    return (
        <Sheet title={sprintf(__('Hand over %s', 'professional-notebook'), ws.name)} onClose={onClose}>
            <form onSubmit={submit} className="pn-form">
                <p style={{ marginTop: 0 }}>{__('The staff member you choose becomes its Manager and other staff Managers leave it. Clients keep their access and see the new Manager\'s contact card.', 'professional-notebook')}</p>
                <div className="pn-field"><label className="pn-label" htmlFor="pn-ho-to">{__('Hand over to', 'professional-notebook')}</label>
                    <select id="pn-ho-to" className="pn-input" required value={to} onChange={e => setTo(e.target.value)}>
                        <option value="">{__('Choose a staff member', 'professional-notebook')}</option>
                        {staff.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select></div>
                {error && <p role="alert" style={{ color: '#b91c1c' }}>{error}</p>}
                <div className="pn-form-actions"><button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button><button className="pn-btn pn-btn-primary">{__('Hand over', 'professional-notebook')}</button></div>
            </form>
        </Sheet>
    );
};

/** One shared workspace in the portal: people, invitations, profile, archive. */
const WorkspacePage = ({ id, reloadMe }) => {
    const [ws, setWs] = useState(null);
    const [staff, setStaff] = useState([]);
    const [msg, setMsg] = useState('');
    const [open, setOpen] = useState('');
    const [all, setAll] = useState(false);
    const load = () => api(`/portal/workspaces/${id}`).then(setWs).catch((err) => { setMsg(err.message); setWs(w => w || false); });
    useEffect(() => {
        load();
        api('/portal/staff').then(s => setStaff(Array.isArray(s) ? s : [])).catch(() => {});
    }, []);
    const back = <button type="button" className="pn-btn pn-btn-small pn-ws-back" onClick={() => navigate({ portal: 'workspaces' })}>{Icon.back(16)} {__('Shared workspaces', 'professional-notebook')}</button>;
    if (ws === null) return <div className="pn-skeleton" style={{ height: '300px' }} />;
    if (!ws) return <div>{back}<p role="alert">{msg}</p></div>;
    const changed = () => { load(); reloadMe && reloadMe(); };
    const setAccess = (uid, role) => api(`/portal/members/${uid}`, 'PATCH', { workspaces: [{ id, role }] }).then(load).catch(err => setMsg(err.message));
    const removePerson = (p) => {
        /* translators: 1: person's name, 2: workspace name */
        if (window.confirm(sprintf(__('Remove %1$s from %2$s? They stay in the notebook and in their other workspaces.', 'professional-notebook'), p.name, ws.name))) setAccess(p.id, null);
    };
    const archive = () => {
        if (!ws.archived && !window.confirm(__('Archive this workspace? Clients will no longer see it. You can unarchive it later.', 'professional-notebook'))) return;
        api(`/portal/workspaces/${id}`, 'PATCH', { archived: !ws.archived }).then(changed).catch(err => setMsg(err.message));
    };
    const people = all ? ws.people : ws.people.slice(0, FIRST);
    return (
        <div className="pn-ws-page">
            {back}
            <div className="pn-portal-tools">
                <h3 style={{ margin: 0, flex: 1, minWidth: '180px' }}><span aria-hidden="true" className="pn-ws-swatch" style={{ background: ws.color }} /> {ws.name}{ws.archived ? ` (${__('archived', 'professional-notebook')})` : ''}</h3>
                {!ws.archived && <button type="button" className="pn-btn pn-btn-primary" onClick={() => setOpen('invite')}>{__('Invite', 'professional-notebook')}</button>}
                {ws.role && <button type="button" className="pn-btn" onClick={() => navigate({ ws: String(id) })}>{__('Open workspace', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={() => setOpen('duplicate')}>{__('Duplicate', 'professional-notebook')}</button>
                {staff.length > 0 && <button type="button" className="pn-btn pn-handover" onClick={() => setOpen('handover')}>{__('Hand over', 'professional-notebook')}</button>}
            </div>
            {msg && <p role="status">{msg}</p>}

            <section aria-labelledby="pn-wp-people">
                <h4 id="pn-wp-people">{__('People', 'professional-notebook')}</h4>
                <ul className="pn-people">
                    {people.map(p => (
                        <li key={p.id} className="pn-person">
                            <div className="pn-person-main"><strong>{p.name}</strong>
                                <span className="pn-person-sub">{p.email}{p.last_seen ? ' · ' + sprintf(__('last seen %s', 'professional-notebook'), p.last_seen) : ''}</span></div>
                            {['viewer', 'contributor'].includes(p.role) ? <>
                                <select className="pn-input pn-role-pick" value={p.role} onChange={e => setAccess(p.id, e.target.value)} aria-label={sprintf(__('Role of %s', 'professional-notebook'), p.name)}>
                                    <option value="viewer">{roleLabel('viewer')}</option><option value="contributor">{roleLabel('contributor')}</option>
                                </select>
                                <button type="button" className="pn-btn pn-btn-small" onClick={() => removePerson(p)} aria-label={sprintf(__('Remove %s', 'professional-notebook'), p.name)}>{__('Remove', 'professional-notebook')}</button>
                            </> : <span className="pn-person-sub">{roleLabel(p.role)}</span>}
                        </li>
                    ))}
                </ul>
                {!all && ws.people.length > FIRST && <button type="button" className="pn-btn" onClick={() => setAll(true)}>{sprintf(_n('Show all %d person', 'Show all %d people', ws.people.length, 'professional-notebook'), ws.people.length)}</button>}
            </section>

            <section aria-labelledby="pn-wp-invites">
                <h4 id="pn-wp-invites">{__('Invitations', 'professional-notebook')}</h4>
                {ws.invites.length ? <InvitationList invites={ws.invites} onChanged={load} onMessage={setMsg} /> : <p>{__('No invitations are waiting.', 'professional-notebook')}</p>}
            </section>

            <section aria-labelledby="pn-wp-profile">
                <h4 id="pn-wp-profile">{__('Profile', 'professional-notebook')}</h4>
                <Profile ws={ws} onSaved={changed} />
            </section>

            <section aria-labelledby="pn-wp-archive">
                <h4 id="pn-wp-archive">{__('Archive', 'professional-notebook')}</h4>
                <p>{ws.archived ? __('This workspace is archived: clients no longer see it in their list.', 'professional-notebook') : __('When the work is done, archive the workspace. Clients no longer see it, and you can bring it back.', 'professional-notebook')}</p>
                <button type="button" className={'pn-btn' + (ws.archived ? '' : ' pn-btn-danger')} onClick={archive}>{ws.archived ? __('Unarchive', 'professional-notebook') : __('Archive', 'professional-notebook')}</button>
            </section>

            {open === 'invite' && <InviteSheet workspace={ws} onClose={() => setOpen('')} onSent={load} />}
            {open === 'duplicate' && <DuplicateSheet ws={ws} onClose={() => setOpen('')} onDone={(copy) => { reloadMe && reloadMe(); navigate({ portal: 'workspaces', item: copy.id }); }} />}
            {open === 'handover' && <HandOverSheet ws={ws} staff={staff} onClose={() => setOpen('')} onDone={(res) => {
                setOpen('');
                /* translators: 1: workspace name, 2: staff member's name */
                setMsg(sprintf(__('%1$s is now managed by %2$s.', 'professional-notebook'), ws.name, res.to.name));
                changed();
            }} />}
        </div>
    );
};

export default WorkspacePage;
