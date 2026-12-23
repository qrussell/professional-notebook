import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { api, ImageField, TextField, PhonePreview } from './common';
import { navigate } from '../../nav';

const STEPS = ['password', 'business', 'contact', 'workspace', 'invite', 'done'];
const stepTitle = (s) => ({
    password: __('Your password', 'professional-notebook'),
    business: __('Your business', 'professional-notebook'),
    contact: __('Your contact card', 'professional-notebook'),
    workspace: __('First shared workspace', 'professional-notebook'),
    invite: __('Invite clients', 'professional-notebook'),
    done: __('All set', 'professional-notebook'),
})[s];

/**
 * The owner's first-run setup (roadmap 1.0.0-c): six steps with a live phone preview.
 * Every step can be skipped except the business name; progress is saved as you go,
 * so leaving and coming back resumes at the first unfinished step.
 */
const SetupWizard = ({ me, onChanged }) => {
    const setup = (me && me.setup) || { steps: {} };
    const first = STEPS.findIndex(s => s !== 'done' && !setup.steps[s]);
    const [step, setStep] = useState(first === -1 ? STEPS.length - 1 : first);
    const [states, setStates] = useState(setup.steps || {});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    // Form values
    const [password, setPassword] = useState('');
    const [brand, setBrand] = useState({ app_name: '', accent: '#0f766e', logo: { id: 0, url: '' } });
    const [business, setBusiness] = useState({ business_name: '', person_name: (me && me.name) || '', title: '', phone: '', email: (me && me.email) || '', website: '', photo: { id: 0, url: '' } });
    const [appNameTouched, setAppNameTouched] = useState(false);
    const [templates, setTemplates] = useState([]);
    const [tpl, setTpl] = useState('');
    const [wsName, setWsName] = useState('');
    const [workspaces, setWorkspaces] = useState([]);
    const [inviteWs, setInviteWs] = useState('');
    const [emails, setEmails] = useState('');
    const [inviteRole, setInviteRole] = useState('contributor');
    const [inviteResult, setInviteResult] = useState(null);

    useEffect(() => {
        api('/portal/brand').then(b => {
            setBrand({ app_name: b.app_name || '', accent: b.accent || '#0f766e', logo: { id: b.logo_id, url: b.logo } });
            if (b.app_name) setAppNameTouched(true);
        }).catch(() => {});
        api('/portal/business').then(b => setBusiness(prev => ({
            ...prev, ...Object.fromEntries(Object.entries(b).filter(([k, v]) => v && k !== 'photo' && k !== 'photo_id' && k !== 'social')),
            photo: { id: b.photo_id, url: b.photo },
        }))).catch(() => {});
        // Template packs ship with 1.1.0; until then only Blank is offered.
        api('/template-packs').then(list => setTemplates(Array.isArray(list) ? list : [])).catch(() => setTemplates([]));
        loadWorkspaces();
    }, []);

    const loadWorkspaces = () => api('/portal/workspaces').then(list => {
        const open = (list || []).filter(w => !w.archived);
        setWorkspaces(open);
        if (open.length) setInviteWs(prev => prev || String(open[open.length - 1].id));
    }).catch(() => {});

    const appName = appNameTouched ? brand.app_name : (business.business_name ? sprintf(__('%s Notebook', 'professional-notebook'), business.business_name) : '');

    const mark = (name, state) => api('/portal/setup', 'POST', { step: name, state }).then(s => { setStates(s.steps); return s; });
    const next = () => { setError(''); setStep(i => Math.min(i + 1, STEPS.length - 1)); };
    const fail = (err) => { setBusy(false); setError(err.message || __('Something went wrong. Please try again.', 'professional-notebook')); };
    const run = (promise, name, advance = true) => { setBusy(true); setError(''); return promise.then(() => mark(name, 'done')).then(() => { setBusy(false); onChanged && onChanged(); if (advance) next(); }).catch(fail); };
    const skip = (name) => { setBusy(true); mark(name, 'skipped').then(() => { setBusy(false); next(); }).catch(fail); };

    const current = STEPS[step];

    const savePassword = (e) => {
        e.preventDefault();
        if (password.length < 8) { setError(__('Please choose a password of at least 8 characters.', 'professional-notebook')); return; }
        run(apiFetch({ path: '/wp/v2/users/me', method: 'POST', data: { password } }), 'password');
    };
    const saveBusiness = (e) => {
        e.preventDefault();
        if (!business.business_name.trim()) { setError(__('Please enter your business name.', 'professional-notebook')); return; }
        run(Promise.all([
            api('/portal/business', 'POST', { business_name: business.business_name }),
            api('/portal/brand', 'POST', { app_name: appName, accent: brand.accent, logo_id: brand.logo.id || 0, icon_from_logo: true }),
        ]), 'business');
    };
    const saveContact = (e) => {
        e.preventDefault();
        if (!business.person_name.trim()) { setError(__('Please enter your name.', 'professional-notebook')); return; }
        const { photo, ...rest } = business;
        run(api('/portal/business', 'POST', { ...rest, photo_id: photo.id || 0 }), 'contact');
    };
    const saveWorkspace = (e) => {
        e.preventDefault();
        if (!wsName.trim()) { setError(__('Please name the workspace.', 'professional-notebook')); return; }
        const [pack, template] = tpl ? tpl.split('/') : ['', ''];
        run(api('/portal/workspaces', 'POST', { name: wsName, color: brand.accent, pack, template }).then(ws => { setInviteWs(String(ws.id)); return loadWorkspaces(); }), 'workspace');
    };
    const sendInvites = (e) => {
        e.preventDefault();
        if (!inviteWs) { setError(__('Create a shared workspace first, or skip this step.', 'professional-notebook')); return; }
        run(api('/portal/invites', 'POST', { emails, workspace_ids: [Number(inviteWs)], role: inviteRole }).then(res => {
            const r = res.results || [];
            if (!r.length) throw new Error(__('Please enter at least one valid email address.', 'professional-notebook'));
            setInviteResult(r);
        }), 'invite', false);
    };
    const finish = () => {
        setBusy(true);
        api('/portal/setup', 'POST', { finished: true }).then(() => { onChanged && onChanged(); navigate({ portal: 'home' }); }).catch(fail);
    };

    const actions = (name, { canSkip = true, submitLabel = __('Save and continue', 'professional-notebook') } = {}) => (
        <div className="pn-form-actions" style={{ justifyContent: 'space-between' }}>
            <div>{step > 0 && <button type="button" className="pn-btn" onClick={() => { setError(''); setStep(step - 1); }}>{__('Back', 'professional-notebook')}</button>}</div>
            <div style={{ display: 'flex', gap: '8px' }}>
                {canSkip && <button type="button" className="pn-btn" disabled={busy} onClick={() => skip(name)}>{__('Skip for now', 'professional-notebook')}</button>}
                <button type="submit" className="pn-btn pn-btn-primary" disabled={busy}>{busy ? __('Saving...', 'professional-notebook') : submitLabel}</button>
            </div>
        </div>
    );

    let body;
    if (current === 'password') {
        body = me && me.setup_password ? (
            <form onSubmit={(e) => { e.preventDefault(); run(Promise.resolve(), 'password'); }} className="pn-form">
                <p>{__('Your password is set. You can change it here any time later.', 'professional-notebook')}</p>
                {actions('password', { canSkip: false, submitLabel: __('Continue', 'professional-notebook') })}
            </form>
        ) : (
            <form onSubmit={savePassword} className="pn-form">
                <p>{__('Choose a password you will use to sign in to your notebook.', 'professional-notebook')}</p>
                <TextField id="pn-wiz-pass" type="password" label={__('New password', 'professional-notebook')} value={password} onChange={setPassword} autoFocus />
                {actions('password')}
            </form>
        );
    } else if (current === 'business') {
        body = (
            <form onSubmit={saveBusiness} className="pn-form">
                <TextField id="pn-wiz-bname" label={__('Business name', 'professional-notebook')} required value={business.business_name} onChange={v => setBusiness({ ...business, business_name: v })} placeholder={__('e.g. Smith Realty', 'professional-notebook')} autoFocus />
                <TextField id="pn-wiz-app" label={__('App name', 'professional-notebook')} value={appName} onChange={v => { setAppNameTouched(true); setBrand({ ...brand, app_name: v }); }}
                    help={__('Shown on your clients\' phones under the app icon and at the top of the notebook.', 'professional-notebook')} />
                <ImageField label={__('Logo', 'professional-notebook')} value={brand.logo} onChange={logo => setBrand({ ...brand, logo })}
                    help={__('Also used, cropped square, as the app icon until you choose one in Branding.', 'professional-notebook')} />
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-wiz-accent">{__('Accent colour', 'professional-notebook')}</label>
                    <input id="pn-wiz-accent" type="color" value={brand.accent} onChange={e => setBrand({ ...brand, accent: e.target.value })} style={{ width: '100%', height: '44px', padding: '2px', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff' }} />
                </div>
                {actions('business', { canSkip: false })}
            </form>
        );
    } else if (current === 'contact') {
        const set = (k) => (v) => setBusiness({ ...business, [k]: v });
        body = (
            <form onSubmit={saveContact} className="pn-form">
                <p style={{ marginTop: 0 }}>{__('Clients see this card at the top of every workspace you share with them.', 'professional-notebook')}</p>
                <TextField id="pn-wiz-name" label={__('Your name', 'professional-notebook')} required value={business.person_name} onChange={set('person_name')} />
                <TextField id="pn-wiz-title" label={__('Title', 'professional-notebook')} value={business.title} onChange={set('title')} placeholder={__('e.g. Real estate agent', 'professional-notebook')} />
                <ImageField label={__('Photo', 'professional-notebook')} round value={business.photo} onChange={set('photo')} />
                <TextField id="pn-wiz-phone" type="tel" label={__('Phone', 'professional-notebook')} value={business.phone} onChange={set('phone')} />
                <TextField id="pn-wiz-email" type="email" label={__('Email', 'professional-notebook')} value={business.email} onChange={set('email')} />
                <TextField id="pn-wiz-web" label={__('Website', 'professional-notebook')} value={business.website} onChange={set('website')} placeholder="https://" />
                {actions('contact')}
            </form>
        );
    } else if (current === 'workspace') {
        body = (
            <form onSubmit={saveWorkspace} className="pn-form">
                <p style={{ marginTop: 0 }}>{__('A shared workspace holds what you share with a client: lists, key dates, documents and recommendations. Clients can view it; only you and your staff change it.', 'professional-notebook')}</p>
                <div className="pn-field">
                    <span className="pn-label">{__('Start from', 'professional-notebook')}</span>
                    {[{ key: '', title: __('Blank', 'professional-notebook'), description: __('An empty workspace you fill in yourself.', 'professional-notebook') },
                        ...templates.map(t => ({ key: `${t.pack}/${t.template}`, title: t.title, description: t.description }))].map(t => (
                        <label key={t.key || 'blank'} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '10px', border: '1px solid ' + (tpl === t.key ? brand.accent : '#e2e8f0'), borderRadius: '10px', marginBottom: '8px', cursor: 'pointer' }}>
                            <input type="radio" name="pn-wiz-tpl" checked={tpl === t.key} onChange={() => setTpl(t.key)} style={{ marginTop: '3px' }} />
                            <span><strong>{t.title}</strong>{t.description ? <><br /><span style={{ fontSize: '13px', color: '#475569' }}>{t.description}</span></> : null}</span>
                        </label>
                    ))}
                </div>
                <TextField id="pn-wiz-ws" label={__('Workspace name', 'professional-notebook')} value={wsName} onChange={setWsName} placeholder={__('e.g. Smith home search', 'professional-notebook')} />
                {actions('workspace', { submitLabel: __('Create workspace', 'professional-notebook') })}
            </form>
        );
    } else if (current === 'invite') {
        body = inviteResult ? (
            <div>
                <p>{__('Invitations sent:', 'professional-notebook')}</p>
                <ul>{inviteResult.map((r, i) => <li key={i}>{r.email}: {r.status === 'invited' && r.sent === false ? <>{__('email not sent; send them this link yourself:', 'professional-notebook')} <input readOnly className="pn-input" value={r.link} onFocus={(e) => e.target.select()} /></> : r.status === 'invited' ? __('invited', 'professional-notebook') : r.status === 'added' ? __('added', 'professional-notebook') : r.status === 'already_member' ? __('already a member', 'professional-notebook') : (r.message || r.status)}</li>)}</ul>
                <div className="pn-form-actions"><button type="button" className="pn-btn pn-btn-primary" onClick={next}>{__('Continue', 'professional-notebook')}</button></div>
            </div>
        ) : (
            <form onSubmit={sendInvites} className="pn-form">
                {workspaces.length ? (
                    <div className="pn-field">
                        <label className="pn-label" htmlFor="pn-wiz-inv-ws">{__('Workspace', 'professional-notebook')}</label>
                        <select id="pn-wiz-inv-ws" className="pn-input" value={inviteWs} onChange={e => setInviteWs(e.target.value)}>
                            {workspaces.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                        </select>
                    </div>
                ) : <p>{__('You have no shared workspace yet. Go back to create one, or skip this step.', 'professional-notebook')}</p>}
                <TextField id="pn-wiz-emails" type="textarea" label={__('Client emails, one per line', 'professional-notebook')} value={emails} onChange={setEmails} placeholder={'jane@example.com\njohn@example.com'} />
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-wiz-role">{__('They can', 'professional-notebook')}</label>
                    <select id="pn-wiz-role" className="pn-input" value={inviteRole} onChange={e => setInviteRole(e.target.value)}>
                        <option value="viewer">{__('View only (Viewer)', 'professional-notebook')}</option>
                        <option value="contributor">{__('Tick checklists and comment (Contributor)', 'professional-notebook')}</option>
                    </select>
                </div>
                <p style={{ fontSize: '13px', color: '#475569' }}>{__('Each person gets an email with a link that works once and expires in 14 days.', 'professional-notebook')}</p>
                {actions('invite', { submitLabel: __('Send invitations', 'professional-notebook') })}
            </form>
        );
    } else {
        const skipped = STEPS.filter(s => states[s] === 'skipped');
        body = (
            <div>
                <p style={{ fontSize: '16px' }}>{__('Your notebook is ready.', 'professional-notebook')}</p>
                {skipped.length > 0 && <>
                    <p>{__('You skipped these steps. They stay on your portal home until you finish them:', 'professional-notebook')}</p>
                    <ul>{skipped.map(s => <li key={s}><button type="button" className="pn-link-btn" style={{ background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }} onClick={() => setStep(STEPS.indexOf(s))}>{stepTitle(s)}</button></li>)}</ul>
                </>}
                <div className="pn-form-actions"><button type="button" className="pn-btn pn-btn-primary" onClick={finish} disabled={busy}>{__('Go to portal home', 'professional-notebook')}</button></div>
            </div>
        );
    }

    const shownWs = (workspaces.find(w => String(w.id) === inviteWs) || {}).name || wsName;
    return (
        <div className="pn-wizard">
            <style>{`.pn-wizard { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 28px; align-items: start; }
                @media (max-width: 760px) { .pn-wizard { grid-template-columns: 1fr; } .pn-wizard-preview { order: -1; } }
                .pn-wizard-steps { display: flex; gap: 6px; list-style: none; padding: 0; margin: 0 0 16px; flex-wrap: wrap; }
                .pn-wizard-steps li { font-size: 12px; padding: 4px 10px; border-radius: 999px; background: #f1f5f9; color: #475569; }
                .pn-wizard-steps li.is-on { background: var(--pn-accent); color: var(--pn-accent-text); font-weight: 700; }`}</style>
            <div>
                <ol className="pn-wizard-steps" aria-label={__('Setup steps', 'professional-notebook')}>
                    {STEPS.map((s, i) => <li key={s} className={i === step ? 'is-on' : ''} aria-current={i === step ? 'step' : undefined}>{i + 1}. {stepTitle(s)}{states[s] === 'done' ? ' ✓' : ''}</li>)}
                </ol>
                <h2 style={{ marginTop: 0 }}>{stepTitle(current)}</h2>
                {error && <p role="alert" style={{ padding: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', borderRadius: '8px' }}>{error}</p>}
                {body}
            </div>
            <div className="pn-wizard-preview">
                <PhonePreview appName={appName} logo={brand.logo.url} accent={brand.accent}
                    card={{ ...business, photo: business.photo.url }} workspaceName={shownWs} />
            </div>
        </div>
    );
};

export default SetupWizard;
