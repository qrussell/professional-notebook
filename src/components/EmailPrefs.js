/**
 * Email alerts: each person picks which emails they get. Saved per person,
 * for all their workspaces.
 */
import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

const OPTIONS = () => [
    { key: 'mentions', label: __('When someone mentions me', 'professional-notebook'), help: __('Someone types @ and your name in a comment.', 'professional-notebook') },
    { key: 'comments', label: __('Comments on my notes', 'professional-notebook'), help: __('New comments on notes you created or commented on.', 'professional-notebook') },
    { key: 'reminders', label: __('Date reminders', 'professional-notebook'), help: __('An email when a date in your workspaces is coming up, and the day before a to-do of yours is due.', 'professional-notebook') },
    { key: 'documents', label: __('Documents people send me', 'professional-notebook'), help: __('When someone sends a file for a Requested Documents block in a workspace you own or manage.', 'professional-notebook') },
    { key: 'digest', label: __('Weekly summary', 'professional-notebook'), help: __('Once a week: notes that changed, new comments and the week\'s dates.', 'professional-notebook') },
];

const EmailPrefs = ({ onClose }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState('');

    useEffect(() => {
        apiFetch({ path: '/professional-notebook/v1/me/email-prefs' }).then(setData)
            .catch(err => setError((err && err.message) || __('Could not load your email settings.', 'professional-notebook')));
    }, []);

    const toggle = (key) => {
        const value = !data.prefs[key];
        setData({ ...data, prefs: { ...data.prefs, [key]: value } });
        setSaving(key);
        apiFetch({ path: '/professional-notebook/v1/me/email-prefs', method: 'PUT', data: { [key]: value } })
            .then(setData)
            .catch(err => { setError((err && err.message) || __('Could not save.', 'professional-notebook')); setData(d => ({ ...d, prefs: { ...d.prefs, [key]: !value } })); })
            .then(() => setSaving(''));
    };

    return (
        <Sheet title={__('Email Alerts', 'professional-notebook')} onClose={onClose}>
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            {!data && !error && <p className="pn-search-note">{__('Loading...', 'professional-notebook')}</p>}
            {data && !data.enabled && <p className="pn-search-note">{__('The notebook owner has turned email alerts off for this site.', 'professional-notebook')}</p>}
            {data && (
                <ul className="pn-pref-list">
                    {OPTIONS().map(o => (
                        <li key={o.key}>
                            <label className="pn-pref">
                                <input type="checkbox" checked={!!data.prefs[o.key]} disabled={!data.enabled || saving === o.key} onChange={() => toggle(o.key)} />
                                <span><strong>{o.label}</strong><span className="pn-pref-help">{o.help}</span></span>
                            </label>
                        </li>
                    ))}
                </ul>
            )}
            <p className="pn-search-note">{__('These settings apply to all your workspaces. Emails go to the address on your account.', 'professional-notebook')}</p>
        </Sheet>
    );
};

export default EmailPrefs;
