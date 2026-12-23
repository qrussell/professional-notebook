import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import { api } from './common';
import { InvitationList } from './invites';
import { Sheet, Icon, roleLabel } from '../ui';

const INVITES_SHOWN = 25;
const kindLabel = (k) => ({ owner: __('Owner', 'professional-notebook'), staff: __('Staff', 'professional-notebook'), admin: __('Administrator', 'professional-notebook'), client: __('Client', 'professional-notebook') })[k] || k;
const seenText = (p) => (p.last_seen
    /* translators: %s: date */
    ? sprintf(__('last seen %s', 'professional-notebook'), p.last_seen)
    /* translators: %s: date */
    : sprintf(__('joined %s', 'professional-notebook'), p.registered ? new Date(p.registered).toLocaleDateString() : ''));

/** One person: workspaces and roles, add to another, and leaving the notebook at the bottom. */
const PersonSheet = ({ id, isOwner, workspaces, onClose, onChanged }) => {
    const [p, setP] = useState(null);
    const [staff, setStaff] = useState([]);
    const [msg, setMsg] = useState('');
    const [addTo, setAddTo] = useState('');
    const [heir, setHeir] = useState('');
    const load = () => api(`/portal/members/${id}`).then(setP);
    useEffect(() => {
        load().catch(err => setMsg(err.message));
        if (isOwner) api('/portal/staff').then(s => setStaff(Array.isArray(s) ? s : [])).catch(() => {});
    }, []);
    const setAccess = (ws, role) => api(`/portal/members/${id}`, 'PATCH', { workspaces: [{ id: ws, role }] })
        // Someone taken out of the last workspace a staff member shares with them is no longer theirs to see.
        .then(() => { setAddTo(''); onChanged(); return load().catch(onClose); }).catch(err => setMsg(err.message));
    const leave = (path, data) => api(path, 'DELETE', data).then(() => { onChanged(); onClose(); }).catch(err => setMsg(err.message));
    const remove = () => {
        if (window.confirm(sprintf(__('Remove %s from the notebook? They leave every shared workspace. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name))) leave(`/portal/members/${id}`);
    };
    const others = staff.filter(x => x.id !== id);
    const removeStaff = () => {
        const other = others.find(x => x.id === Number(heir));
        const text = other
            /* translators: 1: staff member leaving, 2: staff member taking over */
            ? sprintf(__('Remove %1$s from the staff? They leave every shared workspace, and %2$s manages the ones they managed. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name, other.name)
            /* translators: %s: staff member leaving */
            : sprintf(__('Remove %s from the staff? They leave every shared workspace; you keep owning them all. Their account and their own workspaces stay theirs.', 'professional-notebook'), p.name);
        if (window.confirm(text)) leave(`/portal/staff/${id}`, other ? { handover_to: other.id } : {});
    };
    const notIn = p ? workspaces.filter(w => !w.archived && !p.workspaces.some(x => x.id === w.id)) : [];
    return (
        <Sheet title={p ? p.name : __('Person', 'professional-notebook')} onClose={onClose} className="pn-person-sheet">
            {msg && <p role="alert">{msg}</p>}
            {!p ? (!msg && <div className="pn-skeleton" style={{ height: '160px' }} />) : <>
                <p style={{ marginTop: 0 }}><span className="pn-kind">{kindLabel(p.kind)}</span> <a href={'mailto:' + p.email}>{p.email}</a><br /><span className="pn-person-sub">{seenText(p)}</span></p>
                <h4>{__('Workspaces', 'professional-notebook')}</h4>
                {p.workspaces.length === 0 && <p>{__('Not in any shared workspace.', 'professional-notebook')}</p>}
                <ul className="pn-people">
                    {p.workspaces.map(w => (
                        <li key={w.id} className="pn-person">
                            <div className="pn-person-main">{w.name}</div>
                            {['viewer', 'contributor'].includes(w.role) ? <>
                                <select className="pn-input pn-role-pick" value={w.role} onChange={e => setAccess(w.id, e.target.value)} aria-label={sprintf(__('Role in %s', 'professional-notebook'), w.name)}>
                                    <option value="viewer">{roleLabel('viewer')}</option><option value="contributor">{roleLabel('contributor')}</option>
                                </select>
                                <button type="button" className="pn-btn pn-btn-small" onClick={() => setAccess(w.id, null)} aria-label={sprintf(__('Remove from %s', 'professional-notebook'), w.name)}>{__('Remove', 'professional-notebook')}</button>
                            </> : <span className="pn-person-sub">{roleLabel(w.role)}</span>}
                        </li>
                    ))}
                </ul>
                {p.kind === 'client' && notIn.length > 0 && (
                    <div className="pn-portal-tools">
                        <select className="pn-input" style={{ flex: 1, minWidth: '160px' }} value={addTo} onChange={e => setAddTo(e.target.value)} aria-label={__('Add to workspace', 'professional-notebook')}>
                            <option value="">{__('Add to a workspace…', 'professional-notebook')}</option>
                            {notIn.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                        <button type="button" className="pn-btn" disabled={!addTo} onClick={() => setAccess(Number(addTo), 'contributor')}>{__('Add', 'professional-notebook')}</button>
                    </div>
                )}
                {isOwner && p.kind === 'client' && (
                    <div className="pn-person-leave"><button type="button" className="pn-btn pn-btn-danger" onClick={remove}>{__('Remove from notebook', 'professional-notebook')}</button></div>
                )}
                {isOwner && p.kind === 'staff' && (
                    <div className="pn-person-leave">
                        {others.length > 0 && (
                            <select className="pn-input" style={{ marginBottom: '8px' }} value={heir} onChange={e => setHeir(e.target.value)} aria-label={__('Who takes over their workspaces', 'professional-notebook')}>
                                <option value="">{__('Their workspaces stay with you', 'professional-notebook')}</option>
                                {others.map(x => <option key={x.id} value={x.id}>{sprintf(__('Hand them to %s', 'professional-notebook'), x.name)}</option>)}
                            </select>
                        )}
                        <button type="button" className="pn-btn pn-btn-danger" onClick={removeStaff}>{__('Remove staff member', 'professional-notebook')}</button>
                    </div>
                )}
            </>}
        </Sheet>
    );
};

/** Everyone in the shared workspaces: search, filter, one line each, a page at a time. */
const ClientsPage = ({ me }) => {
    const isOwner = !!(me && me.can && me.can.manage_notebook);
    const [view, setView] = useState({ search: '', filter: '', ws: '', page: 1 });
    const [typed, setTyped] = useState('');
    const [people, setPeople] = useState(null);
    const [invites, setInvites] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);
    const [allInvites, setAllInvites] = useState(false);
    const [person, setPerson] = useState(null);
    const [msg, setMsg] = useState('');
    const latest = useRef(0);
    const invited = view.filter === 'invited';

    const loadPeople = () => {
        if (invited) return;
        const call = ++latest.current; // a slow answer to an older search is dropped
        api('/portal/members?' + new URLSearchParams({ page: view.page, search: view.search, filter: view.filter, workspace_id: view.ws }))
            .then((r) => {
                if (call !== latest.current) return;
                if (!r.items.length && r.pages && view.page > r.pages) { setView(v => ({ ...v, page: r.pages })); return; }
                setPeople(r);
            })
            .catch((err) => { if (call === latest.current) { setMsg(err.message); setPeople(p => p || { items: [], total: 0, pages: 0 }); } });
    };
    const loadInvites = () => api('/portal/invites').then(l => setInvites(l.filter(i => i.status !== 'accepted'))).catch(err => setMsg(err.message));
    useEffect(() => { loadPeople(); }, [view]);
    useEffect(() => { loadInvites(); api('/portal/workspaces').then(setWorkspaces).catch(() => {}); }, []);
    useEffect(() => {
        if (typed === view.search) return undefined;
        const t = setTimeout(() => setView(v => ({ ...v, search: typed, page: 1 })), 300);
        return () => clearTimeout(t);
    }, [typed]);

    const term = view.search.trim().toLowerCase();
    const open = invites.filter(i => (!view.ws || String(i.workspace_id) === view.ws) && (!term || i.email.toLowerCase().includes(term)));
    const filters = [
        ['', __('Everyone', 'professional-notebook')],
        /* translators: %d: number of invitations waiting */
        ['invited', invites.length ? sprintf(__('Invited (%d)', 'professional-notebook'), invites.length) : __('Invited', 'professional-notebook')],
        ['active', __('Active', 'professional-notebook')],
        ['away', __('Not seen in 30 days', 'professional-notebook')],
        ...(isOwner ? [['staff', __('Staff', 'professional-notebook')]] : []),
    ];
    const summary = (p) => (p.workspaces.length === 1 ? p.workspaces[0].name
        /* translators: %d: number of shared workspaces */
        : sprintf(_n('%d workspace', '%d workspaces', p.workspaces.length, 'professional-notebook'), p.workspaces.length));

    return (
        <div>
            <div className="pn-portal-tools">
                <input type="search" className="pn-input pn-portal-search" value={typed} onChange={e => setTyped(e.target.value)} placeholder={__('Search by name or email', 'professional-notebook')} aria-label={__('Search by name or email', 'professional-notebook')} />
                <select id="pn-cl-ws" className="pn-input" style={{ width: 'auto', maxWidth: '100%' }} value={view.ws} onChange={e => setView({ ...view, ws: e.target.value, page: 1 })} aria-label={__('Workspace', 'professional-notebook')}>
                    <option value="">{__('All workspaces', 'professional-notebook')}</option>
                    {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}{w.archived ? ` (${__('archived', 'professional-notebook')})` : ''}</option>)}
                </select>
            </div>
            <div className="pn-tpl-filters pn-client-filters" role="group" aria-label={__('Show', 'professional-notebook')}>
                {filters.map(([k, label]) => <button key={k || 'all'} type="button" className={'pn-chip-btn' + (view.filter === k ? ' is-on' : '')} aria-pressed={view.filter === k} onClick={() => setView({ ...view, filter: k, page: 1 })}>{label}</button>)}
            </div>
            {msg && <p role="status">{msg}</p>}
            {invited ? <>
                {open.length === 0 && <p>{__('No invitations are waiting.', 'professional-notebook')}</p>}
                <InvitationList invites={allInvites ? open : open.slice(0, INVITES_SHOWN)} onChanged={loadInvites} onMessage={setMsg} showWorkspace />
                {!allInvites && open.length > INVITES_SHOWN && <button type="button" className="pn-btn" onClick={() => setAllInvites(true)}>{sprintf(__('Show all %d', 'professional-notebook'), open.length)}</button>}
            </> : !people ? <div className="pn-skeleton" style={{ height: '200px' }} /> : <>
                <p className="pn-person-sub" role="status">{sprintf(_n('%d person', '%d people', people.total, 'professional-notebook'), people.total)}</p>
                {people.total === 0 && <p>{term || view.filter || view.ws ? __('Nobody matches.', 'professional-notebook') : __('Nobody yet. Invite clients from Shared workspaces.', 'professional-notebook')}</p>}
                <ul className="pn-people">
                    {people.items.map(p => (
                        <li key={p.id} className="pn-person">
                            <button type="button" className="pn-person-open" onClick={() => setPerson(p.id)}>
                                <span className="pn-person-main"><strong>{p.name}{p.kind !== 'client' && <> <span className="pn-kind">{kindLabel(p.kind)}</span></>}</strong>
                                    <span className="pn-person-sub">{p.email}</span></span>
                                <span className="pn-person-sub pn-person-side">{summary(p)}<br />{seenText(p)}</span>
                                {Icon.chevron(18)}
                            </button>
                        </li>
                    ))}
                </ul>
                {people.pages > 1 && (
                    <nav className="pn-portal-tools" aria-label={__('Pages', 'professional-notebook')}>
                        <button type="button" className="pn-btn" disabled={view.page <= 1} onClick={() => setView({ ...view, page: view.page - 1 })}>{__('Previous', 'professional-notebook')}</button>
                        <span>{
                            /* translators: 1: page number, 2: number of pages */
                            sprintf(__('Page %1$d of %2$d', 'professional-notebook'), view.page, people.pages)}</span>
                        <button type="button" className="pn-btn" disabled={view.page >= people.pages} onClick={() => setView({ ...view, page: view.page + 1 })}>{__('Next', 'professional-notebook')}</button>
                    </nav>
                )}
            </>}
            {person && <PersonSheet id={person} isOwner={isOwner} workspaces={workspaces} onClose={() => setPerson(null)} onChanged={loadPeople} />}
        </div>
    );
};

export default ClientsPage;
