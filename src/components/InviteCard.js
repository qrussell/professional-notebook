import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

/** The invitation token in the page address (?pronb_invite=…), or ''. */
export const inviteTokenFromUrl = () => {
    try {
        const t = new URLSearchParams(window.location.search).get('pronb_invite') || '';
        return /^[0-9a-f]{64}$/i.test(t) ? t : '';
    } catch (e) {
        return '';
    }
};

/** Removes the token from the address bar so Back and reloads don't show the card again. */
const clearToken = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('pronb_invite');
    url.searchParams.delete('pronb_invite_error');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
};

/**
 * A signed-in person who followed an invitation link: shows what they're invited to and
 * joins on their tap (never automatically, so a link alone can't add anyone).
 */
const InviteCard = ({ token, onJoined }) => {
    const [info, setInfo] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(true);

    useEffect(() => {
        apiFetch({ path: `/professional-notebook/v1/invites/${token}` })
            .then(setInfo)
            .catch(err => setError(err.message || __('This invitation link is not valid.', 'professional-notebook')));
    }, [token]);

    const close = () => { clearToken(); setOpen(false); };

    const join = () => {
        setBusy(true);
        apiFetch({ path: `/professional-notebook/v1/invites/${token}/accept`, method: 'POST' })
            .then(res => { clearToken(); setOpen(false); onJoined(res.workspace_id); })
            .catch(err => { setBusy(false); setError(err.message || __('Could not accept the invitation.', 'professional-notebook')); });
    };

    if (!open) return null;
    const status = info && info.status;
    let body;
    if (error) {
        body = <p role="alert">{error}</p>;
    } else if (!info) {
        body = <p>{__('Loading...', 'professional-notebook')}</p>;
    } else if (status === 'accepted') {
        body = <p>{__('This invitation has already been used.', 'professional-notebook')}</p>;
    } else if (status === 'expired') {
        body = <p>{__('This invitation has expired. Ask the person who invited you for a new one.', 'professional-notebook')}</p>;
    } else {
        body = (
            <p style={{ fontSize: '16px' }}>{sprintf(
                /* translators: %s: workspace name */
                __('You are invited to %s.', 'professional-notebook'), info.workspace_name)}</p>
        );
    }

    return (
        <Sheet title={__('Invitation', 'professional-notebook')} onClose={close}>
            {body}
            <div className="pn-form-actions">
                <button type="button" className="pn-btn" onClick={close}>{status === 'pending' && !error ? __('Not now', 'professional-notebook') : __('Close', 'professional-notebook')}</button>
                {status === 'pending' && !error && (
                    <button type="button" className="pn-btn pn-btn-primary" onClick={join} disabled={busy}>
                        {busy ? __('Joining...', 'professional-notebook') : __('Join', 'professional-notebook')}
                    </button>
                )}
            </div>
        </Sheet>
    );
};

export default InviteCard;
