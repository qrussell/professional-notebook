import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, SaveBar } from './common';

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
            <span style={{ fontSize: '13px', color: '#475569' }}>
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
            <span style={{ fontSize: '13px', color: '#475569' }}>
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
            <p style={{ fontSize: '13px', color: '#475569', margin: '0 0 8px' }}>{__('Clients can run workspaces of their own and invite family or colleagues. These limits keep that from filling your server or sending mail in your name. Use 0 for no limit. You and your staff are never limited.', 'professional-notebook')}</p>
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

/** Rules for clients everywhere on the site: comments, invitations, limits (owner only). */
const ClientSettingsPage = () => <div><CommentSetting /><InviteExistingSetting /><ClientLimits /></div>;

export default ClientSettingsPage;
