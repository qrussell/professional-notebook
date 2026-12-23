/**
 * Stay in touch (1.1.0), the member's side: announcement cards on the home screen,
 * the "Provided by" footer, the account sheet (news by email, footer choice) and the
 * template picker for new workspaces. Professional Notebook only.
 */
import { isAndroid, isStandalone } from '../install';
import { __, sprintf } from '@wordpress/i18n';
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
.pn-check-help { font-size: 13px; color: #64748b; }
.pn-alert { padding: 10px; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; border-radius: 8px; margin: 0; }
`;

export const portalStyles = `
.pn-portal-page h2 { margin: 0 0 6px; }
.pn-portal-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; flex-wrap: wrap; }
.pn-portal-head h3, .pn-portal-section h3 { margin: 0; font-size: 16px; }
.pn-portal-section { margin-top: 24px; display: flex; flex-direction: column; gap: 10px; }
`;
