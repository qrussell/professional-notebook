import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, TextField, SaveBar } from './common';

/** Sender name, reply-to and the wording of invitation and welcome emails. */
const EmailPage = () => {
    const [e, setE] = useState(null);
    const [state, setState] = useState('');
    const [test, setTest] = useState('');
    useEffect(() => { api('/portal/email').then(setE).catch(() => {}); }, []);
    if (!e) return <div className="pn-skeleton" style={{ height: '300px' }} />;
    const set = (k) => (v) => setE({ ...e, [k]: v });
    const save = (ev) => {
        ev.preventDefault(); setState('saving');
        const { placeholders, ...rest } = e;
        return api('/portal/email', 'POST', rest).then(ne => { setE(ne); setState('saved'); }).catch(err => setState(err.message || 'error'));
    };
    const sendTest = () => { setTest('…'); api('/portal/email/test', 'POST').then(r => setTest(r.sent ? sprintf(__('Test invitation sent to %s.', 'professional-notebook'), r.to) : __('The site could not send the email. Ask the person who set up your site to check its email settings.', 'professional-notebook'))).catch(err => setTest(err.message)); };
    return (
        <form onSubmit={save} className="pn-form" style={{ maxWidth: '640px' }}>
            <TextField id="pn-em-from" label={__('Sender name', 'professional-notebook')} value={e.sender_name} onChange={set('sender_name')} placeholder={__('e.g. Sam at Smith Realty', 'professional-notebook')} />
            <TextField id="pn-em-reply" type="email" label={__('Replies go to', 'professional-notebook')} value={e.reply_to} onChange={set('reply_to')} />
            <TextField id="pn-em-subj" label={__('Invitation subject', 'professional-notebook')} value={e.invite_subject} onChange={set('invite_subject')} placeholder={__('Leave empty for the standard subject', 'professional-notebook')} />
            <TextField id="pn-em-body" type="textarea" label={__('Invitation message', 'professional-notebook')} value={e.invite_body} onChange={set('invite_body')} placeholder={__('Leave empty for the standard message. The Accept button is added below your text.', 'professional-notebook')} />
            <TextField id="pn-em-welcome" type="textarea" label={__('Welcome email after someone creates their account', 'professional-notebook')} value={e.welcome_body} onChange={set('welcome_body')} placeholder={__('Leave empty to send none.', 'professional-notebook')} />
            <label className="pn-pref" htmlFor="pn-em-alerts">
                <input id="pn-em-alerts" type="checkbox" checked={!!e.alerts} onChange={(ev) => set('alerts')(ev.target.checked)} />
                <span><strong>{__('Email alerts', 'professional-notebook')}</strong>
                    <span className="pn-pref-help">{__('Mentions, comments, date reminders and an optional weekly summary. Each person picks which ones they get in the app (workspace menu, Email Alerts).', 'professional-notebook')}</span></span>
            </label>
            <p style={{ fontSize: '13px', color: '#64748b' }}>{sprintf(__('You can use %s.', 'professional-notebook'), (e.placeholders || []).join(', '))}</p>
            <SaveBar state={state} extra={<button type="button" className="pn-btn" onClick={() => save({ preventDefault() {} }).then(sendTest)}>{__('Save and send me a test', 'professional-notebook')}</button>} />
            {test && <p role="status">{test}</p>}
        </form>
    );
};

export default EmailPage;
