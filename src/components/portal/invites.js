/** Inviting clients from the portal: one at a time or from a long list. */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { api, TextField } from './common';
import { Sheet, roleLabel } from '../ui';

const PART = 20; // emails per request, so a long list shows progress and never times out

/** Every "something@somewhere" in a text: pasted lists, address books, CSV files. */
export const emailsIn = (text) => {
    const seen = new Set();
    return String(text || '').split(/[\s,;]+/).map(t => t.replace(/^[<>"'()]+|[<>"'()]+$/g, '')).filter((t) => {
        const key = t.toLowerCase();
        if (!t.includes('@') || seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};

/** Sends invitations in parts. Resolves with one result per email, also when a part fails. */
export const sendInvitations = async ({ emails, workspaceId, role, onProgress = () => {} }) => {
    const results = [];
    for (let i = 0; i < emails.length; i += PART) {
        const part = emails.slice(i, i + PART);
        try {
            const res = await api('/portal/invites', 'POST', { emails: part, workspace_ids: [workspaceId], role });
            results.push(...(res.results || []));
        } catch (err) {
            results.push(...part.map(email => ({ email, status: err.code === 'rate_limited' ? 'rate_limited' : 'error', message: err.message })));
        }
        onProgress(Math.min(i + PART, emails.length));
    }
    return results;
};

export const isSent = (r) => ['invited', 'added'].includes(r.status) && r.sent !== false;

const resultText = (r) => {
    if (r.status === 'invited' && r.sent === false) return __('email not sent; send them this link yourself:', 'professional-notebook');
    return ({
        invited: __('invited', 'professional-notebook'),
        added: __('added', 'professional-notebook'),
        already_member: __('already a member', 'professional-notebook'),
    })[r.status] || r.message || r.status;
};

/** What happened to each email. Problems come first. */
export const InviteResults = ({ results }) => {
    const sorted = [...results].sort((a, b) => Number(isSent(a)) - Number(isSent(b)));
    return (
        <ul className="pn-invite-results">
            {sorted.map((r, i) => (
                <li key={i} className={isSent(r) || r.status === 'already_member' ? '' : 'is-problem'}>
                    <strong>{r.email}</strong>: {resultText(r)}
                    {r.link && <input readOnly className="pn-input" value={r.link} aria-label={sprintf(__('Invitation link for %s', 'professional-notebook'), r.email)} onFocus={(e) => e.target.select()} />}
                </li>
            ))}
        </ul>
    );
};

/** Invite clients to a workspace: paste emails or read them from a CSV or text file. */
export const InviteSheet = ({ workspace, onClose, onSent }) => {
    const [text, setText] = useState('');
    const [role, setRole] = useState('contributor');
    const [sent, setSent] = useState(null);
    const [results, setResults] = useState(null);
    const [fileNote, setFileNote] = useState('');
    const emails = emailsIn(text);

    const readFile = (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 1024 * 1024) { setFileNote(__('That file is too big for a list of emails.', 'professional-notebook')); return; }
        file.text().then((content) => {
            const found = emailsIn(content);
            /* translators: 1: number of emails, 2: file name */
            setFileNote(sprintf(_n('%1$d email found in %2$s.', '%1$d emails found in %2$s.', found.length, 'professional-notebook'), found.length, file.name));
            if (found.length) setText(old => emailsIn(old + '\n' + found.join('\n')).join('\n'));
        }).catch(() => setFileNote(__('That file could not be read.', 'professional-notebook')));
    };
    const submit = (e) => {
        e.preventDefault();
        setSent(0);
        sendInvitations({ emails, workspaceId: workspace.id, role, onProgress: setSent }).then((r) => { setSent(null); setResults(r); onSent && onSent(r); });
    };

    if (results) {
        const good = results.filter(isSent).length;
        return (
            <Sheet title={sprintf(__('Invite clients to %s', 'professional-notebook'), workspace.name)} onClose={onClose}>
                <p role="status" style={{ marginTop: 0 }}>{
                    /* translators: 1: invitations sent, 2: emails in the list */
                    sprintf(__('%1$d of %2$d invitations sent.', 'professional-notebook'), good, results.length)}</p>
                <InviteResults results={results} />
                <div className="pn-form-actions"><button type="button" className="pn-btn pn-btn-primary" onClick={onClose}>{__('Done', 'professional-notebook')}</button></div>
            </Sheet>
        );
    }
    const busy = sent !== null;
    return (
        <Sheet title={sprintf(__('Invite clients to %s', 'professional-notebook'), workspace.name)} onClose={busy ? () => {} : onClose}>
            <form onSubmit={submit} className="pn-form">
                <TextField id="pn-pi-emails" type="textarea" label={__('Emails', 'professional-notebook')} value={text} onChange={setText} required
                    help={__('Paste as many as you like: one per line, or a list copied from an email or a spreadsheet.', 'professional-notebook')} />
                <div className="pn-field">
                    <label className="pn-btn" style={{ cursor: 'pointer' }}>{__('Read a file', 'professional-notebook')}
                        <input type="file" id="pn-pi-file" accept=".csv,.txt,text/csv,text/plain" onChange={readFile} style={{ display: 'none' }} /></label>
                    {fileNote && <span role="status" style={{ marginLeft: '10px', fontSize: '14px' }}>{fileNote}</span>}
                </div>
                <div className="pn-field"><label className="pn-label" htmlFor="pn-pi-role">{__('They can', 'professional-notebook')}</label>
                    <select id="pn-pi-role" className="pn-input" value={role} onChange={e => setRole(e.target.value)}>
                        <option value="viewer">{__('View only (Viewer)', 'professional-notebook')}</option>
                        <option value="contributor">{__('View and tick checklists (Contributor)', 'professional-notebook')}</option>
                    </select></div>
                <div className="pn-form-actions">
                    {busy && <span role="status">{
                        /* translators: 1: emails handled so far, 2: emails in the list */
                        sprintf(__('%1$d of %2$d…', 'professional-notebook'), sent, emails.length)}</span>}
                    <button type="button" className="pn-btn" disabled={busy} onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button className="pn-btn pn-btn-primary" disabled={busy || !emails.length}>{emails.length > 1
                        ? sprintf(_n('Send %d invitation', 'Send %d invitations', emails.length, 'professional-notebook'), emails.length)
                        : __('Send invitations', 'professional-notebook')}</button>
                </div>
            </form>
        </Sheet>
    );
};

const day = (iso) => (iso ? new Date(iso).toLocaleDateString() : '');

/** Open invitations with Resend and Cancel. showWorkspace adds the workspace's name. */
export const InvitationList = ({ invites, onChanged, onMessage, showWorkspace = false }) => {
    const resend = (i) => api(`/portal/invites/${i.id}/resend`, 'POST').then((r) => {
        onMessage(r && r.link
            /* translators: 1: email, 2: invitation link */
            ? sprintf(__('This site could not send the email to %1$s. Send them this link yourself: %2$s', 'professional-notebook'), i.email, r.link)
            /* translators: %s: email */
            : sprintf(__('Invitation sent again to %s.', 'professional-notebook'), i.email));
        onChanged();
    }).catch(err => onMessage(err.message));
    const revoke = (i) => {
        if (!window.confirm(__('Cancel this invitation? The link in the email will stop working.', 'professional-notebook'))) return;
        api(`/portal/invites/${i.id}`, 'DELETE').then(onChanged).catch(err => onMessage(err.message));
    };
    return (
        <ul className="pn-people">
            {invites.map(i => (
                <li key={i.id} className="pn-person pn-invitation">
                    <div className="pn-person-main"><strong>{i.email}</strong>
                        <span className="pn-person-sub">{showWorkspace ? i.workspace_name + ' · ' : ''}{roleLabel(i.role)} · {i.status === 'expired' ? __('expired', 'professional-notebook') : i.sent === false ? <strong style={{ color: '#b91c1c' }}>{__('email not sent: Resend', 'professional-notebook')}</strong> : sprintf(__('sent %s', 'professional-notebook'), day(i.created_at))}</span></div>
                    <button type="button" className="pn-btn pn-btn-small" onClick={() => resend(i)}>{__('Resend', 'professional-notebook')}</button>
                    <button type="button" className="pn-btn pn-btn-small" onClick={() => revoke(i)}>{__('Cancel', 'professional-notebook')}</button>
                </li>
            ))}
        </ul>
    );
};
