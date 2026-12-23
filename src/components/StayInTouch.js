/**
 * Stay in touch (1.1.0), the member's side: announcement cards on the home screen,
 * the "Provided by" footer, the account sheet (news by email, footer choice) and the
 * template picker for new workspaces. Professional Notebook only.
 */
import { isAndroid, isStandalone } from '../install';
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, createInterpolateElement } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet, Icon } from './ui';

const NS = '/professional-notebook/v1';

// GET /home is shared by the list, the footer in personal workspaces and the account sheet.
// The page carries the first answer (window.pronbPreload), so the list draws without waiting.
let homeCache = (typeof window !== 'undefined' && window.pronbPreload && window.pronbPreload.home) || null;
let homePromise = null;
const listeners = new Set();
const publish = (data) => { homeCache = data; listeners.forEach(fn => fn(data)); };

export const loadHome = (force = false) => {
    if (homeCache && !force) return Promise.resolve(homeCache);
    if (!homePromise || force) {
        homePromise = apiFetch({ path: `${NS}/home` })
            .then(data => { publish(data); return data; })
            .catch(() => homeCache || { announcements: [], provided_by: null })
            .finally(() => { homePromise = null; });
    }
    return homePromise;
};

export const useHome = () => {
    const [data, setData] = useState(homeCache);
    useEffect(() => {
        listeners.add(setData);
        loadHome();
        return () => listeners.delete(setData);
    }, []);
    return data;
};

/** Announcement cards, newest first; each can be dismissed. */
export const AnnouncementCards = () => {
    const home = useHome();
    const list = (home && home.announcements) || [];
    if (!list.length) return null;

    const dismiss = (id) => {
        publish({ ...home, announcements: list.filter(a => a.id !== id) });
        apiFetch({ path: `${NS}/announcements/${id}/dismiss`, method: 'POST' }).catch(() => {});
    };

    return (
        <section className="pn-announcements" aria-label={__('Announcements', 'professional-notebook')}>
            {list.map(a => (
                <article key={a.id} className="pn-announcement">
                    <button type="button" className="pn-icon-btn pn-announcement-close" onClick={() => dismiss(a.id)}
                        aria-label={__('Dismiss', 'professional-notebook')} title={__('Dismiss', 'professional-notebook')}>{Icon.close(16)}</button>
                    <h3 className="pn-announcement-title">{a.title}</h3>
                    {/* Cleaned on the server with wp_kses_post. */}
                    {a.body && <div className="pn-announcement-body" dangerouslySetInnerHTML={{ __html: a.body }} />}
                    {a.link && (
                        <a className="pn-btn pn-btn-primary" href={a.link} target="_blank" rel="noopener noreferrer">
                            {__('Find out more', 'professional-notebook')}
                        </a>
                    )}
                </article>
            ))}
        </section>
    );
};

/** One line with the business name, linking to its site. */
export const ProvidedBy = () => {
    const home = useHome();
    const p = home && home.provided_by;
    if (!p || !p.name || p.hidden) return null;
    return (
        <p className="pn-provided-by pn-hide-print">
            {createInterpolateElement(
                /* translators: %s: the business's name, as a link to its website */
                sprintf(__('Provided by %s', 'professional-notebook'), '<link />'),
                { link: <a href={p.url}>{p.name}</a> }
            )}
        </p>
    );
};

/**
 * Account sheet: "Your data". Download my data (GET /me/export: a zip, or JSON without
 * ZipArchive) and Delete my account (POST /me/delete emails a confirmation link; the team's
 * accounts are told who can delete them instead).
 */
/** Account sheet: end the sessions of this account on other phones and computers (#53). */
const OtherDevices = () => {
    const [others, setOthers] = useState(null);
    const [note, setNote] = useState('');
    useEffect(() => { apiFetch({ path: `${NS}/me/sessions` }).then(r => setOthers(r.others)).catch(() => {}); }, []);
    if (others === null) return null;
    const end = () => {
        setNote('');
        apiFetch({ path: `${NS}/me/sessions/end`, method: 'POST' })
            .then(r => { setOthers(r.others); setNote(__('Signed out on your other devices.', 'professional-notebook')); })
            .catch(() => setNote(__('That did not work. Please try again.', 'professional-notebook')));
    };
    return (
        <div className="pn-other-devices" style={{ marginTop: '12px' }}>
            <p className="pn-label" style={{ margin: '0 0 6px' }}><strong>{__('Signed in elsewhere', 'professional-notebook')}</strong></p>
            <p style={{ margin: '0 0 8px', fontSize: '14px', color: '#475569' }}>
                {others > 0
                    /* translators: %d: number of other browsers or devices */
                    ? sprintf(_n('Also signed in on %d other device or browser.', 'Also signed in on %d other devices or browsers.', others, 'professional-notebook'), others)
                    : __('Not signed in anywhere else.', 'professional-notebook')}
            </p>
            {others > 0 && <button type="button" className="pn-btn pn-end-sessions" onClick={end}>{__('Sign out on other devices', 'professional-notebook')}</button>}
            {note && <p role="status" style={{ fontSize: '14px', margin: '8px 0 0' }}>{note}</p>}
        </div>
    );
};

const YourData = () => {
    const [info, setInfo] = useState(null);
    const [busy, setBusy] = useState('');
    const [note, setNote] = useState('');
    const [confirm, setConfirm] = useState(false);
    const [sent, setSent] = useState('');

    useEffect(() => { apiFetch({ path: `${NS}/me/privacy` }).then(setInfo).catch(() => {}); }, []);

    const download = () => {
        setBusy('export'); setNote('');
        apiFetch({ path: `${NS}/me/export`, parse: false })
            .then(r => Promise.all([r.blob(), r.headers.get('Content-Disposition') || '']))
            .then(([blob, cd]) => {
                const m = /filename="([^"]+)"/.exec(cd);
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = m ? m[1] : 'my-notebook-data.zip';
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            })
            .catch(err => {
                const p = err && typeof err.json === 'function' ? err.json() : Promise.resolve(err || {});
                p.then(e => setNote((e && e.message) || __('Could not make the download. Please try again.', 'professional-notebook')));
            })
            .finally(() => setBusy(''));
    };

    const askDelete = () => {
        setBusy('delete'); setNote('');
        apiFetch({ path: `${NS}/me/delete`, method: 'POST' })
            .then(r => { setSent(r.email); setConfirm(false); })
            .catch(err => setNote((err && err.message) || __('Could not send the email. Please try again.', 'professional-notebook')))
            .finally(() => setBusy(''));
    };

    if (!info) return null;
    return (
        <section className="pn-your-data" aria-labelledby="pn-your-data-title">
            <p id="pn-your-data-title" className="pn-label" style={{ marginTop: '12px' }}><strong>{__('Your data', 'professional-notebook')}</strong></p>
            <p className="pn-check-help">{__('Download everything the notebook keeps about you: your notes, comments, workspaces and settings, with the photos and files you uploaded to your own workspaces.', 'professional-notebook')}</p>
            <button type="button" className="pn-btn pn-download-data" disabled={busy === 'export'} onClick={download}>
                {busy === 'export' ? __('Preparing…', 'professional-notebook') : __('Download my data', 'professional-notebook')}
            </button>
            {!info.can_delete ? (
                <p className="pn-check-help" style={{ marginTop: '10px' }}>{info.refusal}</p>
            ) : sent ? (
                /* translators: 1: email address, 2: number of hours */
                <p role="status" className="pn-check-help pn-delete-sent" style={{ marginTop: '10px' }}>{sprintf(__('We sent a link to %1$s. Open it within %2$d hours to confirm deleting your account.', 'professional-notebook'), sent, info.link_hours)}</p>
            ) : confirm ? (
                <div className="pn-delete-confirm" style={{ marginTop: '10px' }}>
                    <p className="pn-check-help">{__('We\'ll email you a link. Your account is deleted only after you open it and confirm.', 'professional-notebook')}</p>
                    {info.workspaces.deleted.length > 0 && (
                        /* translators: %s: list of workspace names */
                        <p className="pn-check-help">{sprintf(__('These workspaces of yours would be deleted: %s', 'professional-notebook'), info.workspaces.deleted.join(', '))}</p>
                    )}
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn pn-btn-danger" disabled={busy === 'delete'} onClick={askDelete}>{__('Email me the link', 'professional-notebook')}</button>
                        <button type="button" className="pn-btn" onClick={() => setConfirm(false)}>{__('Cancel', 'professional-notebook')}</button>
                    </div>
                </div>
            ) : (
                <button type="button" className="pn-btn pn-btn-danger pn-delete-account" style={{ marginTop: '10px' }} onClick={() => setConfirm(true)}>{__('Delete my account', 'professional-notebook')}</button>
            )}
            {note && <p role="alert" className="pn-alert">{note}</p>}
        </section>
    );
};

/** Account settings: news by email (marketing consent) and, if allowed, hiding the footer. */
export const AccountSheet = ({ onClose, onPortal = null, onInstall = null }) => {
    const home = useHome();
    const [consent, setConsent] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        apiFetch({ path: `${NS}/me/consent` }).then(setConsent).catch(() => setError(__('Could not load your settings.', 'professional-notebook')));
    }, []);

    const setNews = (granted) => {
        setSaving(true); setError('');
        apiFetch({ path: `${NS}/me/consent`, method: 'POST', data: { granted } })
            .then(setConsent)
            .catch(() => setError(__('Could not save. Please try again.', 'professional-notebook')))
            .finally(() => setSaving(false));
    };

    const p = home && home.provided_by;
    const setFooterHidden = (hidden) => {
        apiFetch({ path: `${NS}/me/footer`, method: 'POST', data: { hidden } })
            .then(pb => publish({ ...home, provided_by: pb }))
            .catch(() => setError(__('Could not save. Please try again.', 'professional-notebook')));
    };

    return (
        <Sheet title={__('Account', 'professional-notebook')} onClose={onClose}>
            <div className="pn-form">
                {error && <p role="alert" className="pn-alert">{error}</p>}
                {onPortal && (
                    <button type="button" className="pn-btn pn-account-portal" onClick={onPortal}>⚙️ {__('Open the portal', 'professional-notebook')}</button>
                )}
                {onInstall && (
                    <button type="button" className="pn-btn pn-account-portal pn-account-install" onClick={onInstall}>📱 {__('Install the app', 'professional-notebook')}</button>
                )}
                {isStandalone() && <p className="pn-check-help pn-account-installed" style={{ margin: 0 }}>✓ {__('You are using the installed app.', 'professional-notebook')}{isAndroid() && <> {__('No icon on your home screen? Find the app in your phone\'s list of apps, then press and hold it and drag it to the home screen.', 'professional-notebook')}</>}</p>}
                {!consent ? (
                    <div className="pn-skeleton" style={{ height: '60px' }} />
                ) : (
                    <label className="pn-check-row">
                        <input type="checkbox" checked={!!consent.granted} disabled={saving} onChange={(e) => setNews(e.target.checked)} />
                        <span>
                            <strong>{__('News by email', 'professional-notebook')}</strong><br />
                            <span className="pn-check-help">{consent.text}</span>
                        </span>
                    </label>
                )}
                {p && p.hideable && (
                    <label className="pn-check-row">
                        <input type="checkbox" checked={!p.hidden} onChange={(e) => setFooterHidden(!e.target.checked)} />
                        <span>
                            <strong>{__('Show "Provided by" line', 'professional-notebook')}</strong><br />
                            {/* translators: %s: the business's name */}
                            <span className="pn-check-help">{sprintf(__('A small line naming %s at the bottom of your workspaces.', 'professional-notebook'), p.name)}</span>
                        </span>
                    </label>
                )}
                <OtherDevices />
                <YourData />
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onClose}>{__('Done', 'professional-notebook')}</button>
                </div>
            </div>
        </Sheet>
    );
};

let packsPromise = null;
const loadPacks = () => {
    if (!packsPromise) packsPromise = apiFetch({ path: `${NS}/template-packs` }).catch(() => { packsPromise = null; return []; });
    return packsPromise;
};

/**
 * Template choice for a new workspace. value is "" (default: starter kit for personal
 * workspaces), "blank", or "<pack>/<template>". Members see household templates;
 * shared workspaces offer every pack.
 */
export const TemplatePicker = ({ value, onChange, shared }) => {
    const [packs, setPacks] = useState([]);
    useEffect(() => { loadPacks().then(p => setPacks(Array.isArray(p) ? p : [])); }, []);
    const list = packs.filter(t => shared || t.pack === 'household');
    if (!list.length) return null;
    const groups = list.reduce((acc, t) => { (acc[t.pack_title] = acc[t.pack_title] || []).push(t); return acc; }, {});
    return (
        <div className="pn-field">
            <label className="pn-label" htmlFor="pn-new-ws-template">{__('Start from', 'professional-notebook')}</label>
            <select id="pn-new-ws-template" className="pn-input" value={value} onChange={(e) => onChange(e.target.value)}>
                <option value={shared ? 'blank' : ''}>{shared ? __('Blank', 'professional-notebook') : __('Starter notes', 'professional-notebook')}</option>
                {!shared && <option value="blank">{__('Blank', 'professional-notebook')}</option>}
                {Object.keys(groups).map(g => (
                    <optgroup key={g} label={g}>
                        {groups[g].map(t => <option key={`${t.pack}/${t.template}`} value={`${t.pack}/${t.template}`}>{t.title}</option>)}
                    </optgroup>
                ))}
            </select>
            {(() => {
                const t = list.find(x => `${x.pack}/${x.template}` === value);
                return t && t.description ? <span className="pn-check-help">{t.description}</span> : null;
            })()}
        </div>
    );
};

/** "<pack>/<template>" → { pack, template } for POST /workspaces/create. */
export const templateParams = (value) => {
    if (!value) return {};
    if (value === 'blank') return { template: 'blank' };
    const [pack, template] = value.split('/');
    return { pack, template };
};

export const stayInTouchStyles = `
.pn-announcements { display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
.pn-announcement { position: relative; padding: 16px 44px 16px 16px; border-radius: 14px; background: #fff; border: 1px solid #e2e8f0; border-left: 4px solid var(--pn-accent); box-shadow: 0 1px 2px rgba(15,23,42,.06); }
.pn-announcement-title { margin: 0 0 6px; font-size: 16px; color: var(--pn-ink); }
.pn-announcement-body { font-size: 14px; color: #475569; line-height: 1.5; margin-bottom: 10px; }
.pn-announcement-body > :first-child { margin-top: 0; }
.pn-announcement-body > :last-child { margin-bottom: 0; }
.pn-announcement-close { position: absolute; top: 8px; right: 8px; width: 32px; height: 32px; color: var(--pn-muted); }
.pn-provided-by { margin: 28px 0 8px; text-align: center; font-size: 13px; color: var(--pn-muted); }
.pn-provided-by a { color: inherit; font-weight: 600; }
.pn-check-row { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
.pn-check-row input { margin-top: 4px; transform: scale(1.15); }
.pn-check-help { font-size: 13px; color: #475569; }
.pn-alert { padding: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 8px; margin: 0; }
`;

export const portalStyles = `
.pn-portal-page h2 { margin: 0 0 6px; }
.pn-portal-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
.pn-portal-head h3, .pn-portal-section h3 { margin: 0; font-size: 16px; }
.pn-portal-section { margin-top: 24px; display: flex; flex-direction: column; gap: 10px; }
`;
