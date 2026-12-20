/**
 * Invite link with a QR code (Workspace owners and Managers), and "Join with a code"
 * for everyone. The QR code is drawn here; nothing is sent to a QR service.
 * Professional Notebook: the link is off until a manager turns it on, and opening a
 * link shows the Join card (prefilled) instead of joining by itself.
 */
import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

// The QR code drawing library loads only when a QR code is shown.
let qrLib = null;
const loadQr = () => import(/* webpackChunkName: "qrcode" */ 'qrcode-generator').then((m) => { qrLib = m.default || m; return qrLib; });

/** QR code as an SVG of dark squares. */
export const QrCode = ({ text, size = 200, label }) => {
    const [lib, setLib] = useState(() => qrLib);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        // setLib(() => fn): the library is a function, which setState would call as an updater.
        if (!lib) loadQr().then((fn) => setLib(() => fn)).catch(() => setFailed(true));
    }, []);
    if (!lib) {
        return failed
            ? <p className="pn-search-note" role="alert">{__('The QR code could not be loaded. Check your connection.', 'professional-notebook')}</p>
            : <div className="pn-skeleton" style={{ width: size, height: size }} aria-busy="true" />;
    }
    const qr = lib(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 4;
    const total = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    return (
        <svg className="pn-qr" width={size} height={size} viewBox={`0 0 ${total} ${total}`} role="img" aria-label={label} shapeRendering="crispEdges">
            <rect width={total} height={total} fill="#fff" />
            <path d={d} fill="#000" />
        </svg>
    );
};

export const InviteLink = ({ workspaceId, workspaceName }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [showQr, setShowQr] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspaceId}/invite` }).then(setData)
            .catch(err => setError((err && err.message) || __('Could not load the invite link.', 'professional-notebook')));
    }, [workspaceId]);

    const copy = () => {
        const done = () => { setCopied(true); setTimeout(() => setCopied(false), 2000); };
        if (navigator.clipboard) navigator.clipboard.writeText(data.link).then(done).catch(() => window.prompt(__('Copy this link:', 'professional-notebook'), data.link));
        else window.prompt(__('Copy this link:', 'professional-notebook'), data.link);
    };
    const share = () => navigator.share({ title: workspaceName, text: __('Join our notebook', 'professional-notebook'), url: data.link }).catch(() => {});
    const save = (change) => apiFetch({ path: `/professional-notebook/v1/workspaces/${workspaceId}/invite`, method: 'PUT', data: change }).then(setData)
        .catch(err => window.alert((err && err.message) || __('Could not save.', 'professional-notebook')));
    const setRole = (role) => save({ role });
    const turnOff = () => {
        if (!window.confirm(__('Turn the invite link off? The link, its QR code and its code stop working. People who already joined stay.', 'professional-notebook'))) return;
        save({ enabled: false });
    };
    const reset = () => {
        if (!window.confirm(__('Make a new link? The current link, its QR code and its code stop working, including in invitation emails already sent.', 'professional-notebook'))) return;
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspaceId}/invite/reset`, method: 'POST' }).then(setData)
            .catch(err => window.alert((err && err.message) || __('Could not reset the link.', 'professional-notebook')));
    };

    if (error) return <p className="pn-field-error" role="alert">{error}</p>;
    if (!data) return null;
    if (!data.enabled) {
        return (
            <div className="pn-invite">
                <div className="pn-label">{__('Invite link', 'professional-notebook')}</div>
                <p className="pn-search-note">{__('Share one link or QR code instead of inviting people one by one. Anyone with an account on this site who opens it can join. It is off until you turn it on.', 'professional-notebook')}</p>
                <button type="button" className="pn-btn" onClick={() => save({ enabled: true })}>{__('Turn on invite link', 'professional-notebook')}</button>
            </div>
        );
    }
    return (
        <div className="pn-invite">
            <div className="pn-label">{__('Invite link', 'professional-notebook')}</div>
            <p className="pn-search-note">{__('Anyone with an account on this site who opens this link can join the workspace.', 'professional-notebook')}</p>
            <div className="pn-invite-row">
                <input className="pn-input pn-invite-url" type="text" readOnly value={data.link} aria-label={__('Invite link', 'professional-notebook')} onFocus={(e) => e.target.select()} />
                <button type="button" className="pn-btn" onClick={copy}>{copied ? __('Copied', 'professional-notebook') : __('Copy', 'professional-notebook')}</button>
                {typeof navigator !== 'undefined' && navigator.share && <button type="button" className="pn-btn" onClick={share}>{__('Share', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={() => setShowQr(!showQr)} aria-expanded={showQr}>{__('QR Code', 'professional-notebook')}</button>
            </div>
            {showQr && (
                <div className="pn-invite-qr">
                    <QrCode text={data.link} size={220} label={__('QR code for the invite link', 'professional-notebook')} />
                    <p className="pn-search-note">{__('Scan with a phone camera to open the link.', 'professional-notebook')}</p>
                </div>
            )}
            <div className="pn-invite-row pn-invite-meta">
                <span>{__('Code:', 'professional-notebook')} <strong className="pn-invite-code">{data.code}</strong></span>
                <label>
                    {__('People who join become', 'professional-notebook')}{' '}
                    <select className="pn-input pn-invite-role" value={data.role} onChange={(e) => setRole(e.target.value)}>
                        <option value="viewer">{__('Viewers', 'professional-notebook')}</option>
                        <option value="contributor">{__('Contributors (can tick lists)', 'professional-notebook')}</option>
                        <option value="user">{__('Editors (can edit)', 'professional-notebook')}</option>
                    </select>
                </label>
                <span style={{ display: 'flex', gap: '14px' }}>
                    <button type="button" className="pn-link-btn" onClick={reset}>{__('Reset link', 'professional-notebook')}</button>
                    <button type="button" className="pn-link-btn" onClick={turnOff}>{__('Turn off', 'professional-notebook')}</button>
                </span>
            </div>
        </div>
    );
};

/** The join code in the page address (?pronb_join=…), or ''. */
export const joinCodeFromUrl = () => {
    try {
        const c = (new URLSearchParams(window.location.search).get('pronb_join') || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        return c.length >= 8 && c.length <= 20 ? c : '';
    } catch (e) {
        return '';
    }
};

/** Removes the code from the address bar so Back and reloads don't show the card again. */
export const clearJoinCode = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete('pronb_join');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
};

export const JoinWithCode = ({ onJoined, onClose, initialCode = '' }) => {
    const [code, setCode] = useState(initialCode);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const submit = (e) => {
        e.preventDefault();
        if (!code.trim()) return;
        setBusy(true);
        apiFetch({ path: '/professional-notebook/v1/join', method: 'POST', data: { code } })
            .then(onJoined)
            .catch(err => { setError((err && err.message) || __('Could not join.', 'professional-notebook')); setBusy(false); });
    };
    return (
        <Sheet title={__('Join a Workspace', 'professional-notebook')} onClose={onClose}>
            <form className="pn-form" onSubmit={submit}>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-join-code">{__('Code', 'professional-notebook')}</label>
                    <input id="pn-join-code" className="pn-input pn-invite-code" type="text" value={code} autoFocus autoCapitalize="characters" autoComplete="off" spellCheck="false"
                        onChange={(e) => { setCode(e.target.value.toUpperCase()); setError(''); }} placeholder="ABCD1234EF" maxLength={20} />
                    <span className="pn-search-note">{initialCode
                        ? __('You opened an invite link. Tap Join to add this workspace to your notebook.', 'professional-notebook')
                        : __('Ask the workspace owner or a manager for the code, or open their invite link.', 'professional-notebook')}</span>
                    {error && <span className="pn-field-error" role="alert">{error}</span>}
                </div>
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button type="submit" className="pn-btn pn-btn-primary" disabled={busy || !code.trim()}>{busy ? __('Joining...', 'professional-notebook') : __('Join', 'professional-notebook')}</button>
                </div>
            </form>
        </Sheet>
    );
};
