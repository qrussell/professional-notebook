import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { useInstallProgress, isAndroid } from '../install';
import { Icon } from './ui';

const text = (state) => {
    if (state === 'installing') {
        return [__('Installing the app…', 'professional-notebook'), isAndroid()
            ? __('Your phone is still setting it up. This can take a minute or two. You can keep using the notebook.', 'professional-notebook')
            : __('This can take a moment. You can keep using the notebook.', 'professional-notebook')];
    }
    if (state === 'done') {
        return [__('The app is installed', 'professional-notebook'), isAndroid()
            ? __('Open it from your home screen or your list of apps.', 'professional-notebook')
            : __('Open it from your computer\'s list of apps.', 'professional-notebook')];
    }
    return [__('The app should be ready soon', 'professional-notebook'), __('Look for it in your list of apps. If it is not there after a few minutes, install it again from Account.', 'professional-notebook')];
};

/** The install's progress, over the app until closed. Closing "Installing" still shows the end result. */
const InstallProgress = () => {
    const [state, clear] = useInstallProgress();
    const [hidden, setHidden] = useState('');
    const open = !!state && hidden !== state;
    const [title, note] = open ? text(state) : ['', ''];
    const close = () => { if (state === 'installing') setHidden(state); else { clear(); setHidden(''); } };
    return (
        <div role="status" className="pn-install-status pn-hide-print">
            {open && (
                <div className="pn-install-card">
                    <span className={`pn-install-mark is-${state}`} aria-hidden="true">{state === 'done' ? '✓' : ''}</span>
                    <span className="pn-install-text"><strong>{title}</strong><span>{note}</span></span>
                    <button type="button" className="pn-icon-btn" onClick={close} aria-label={__('Close', 'professional-notebook')}>{Icon.close ? Icon.close(18) : '✕'}</button>
                </div>
            )}
        </div>
    );
};

export const installProgressStyles = `
.pn-install-status { position: fixed; left: 12px; right: 12px; bottom: calc(16px + env(safe-area-inset-bottom)); z-index: 9997; display: flex; justify-content: center; pointer-events: none; }
.pn-app-container:has(.pn-tabs) .pn-install-status { bottom: calc(80px + env(safe-area-inset-bottom)); }
/* Above the round + button where there is one. */
.pn-app-container:has(.pn-fab) .pn-install-status { bottom: calc(96px + env(safe-area-inset-bottom)); }
.pn-app-container:has(.pn-tabs):has(.pn-fab) .pn-install-status { bottom: calc(154px + env(safe-area-inset-bottom)); }
.pn-install-card { pointer-events: auto; display: flex; align-items: center; gap: 12px; width: 100%; max-width: 440px; box-sizing: border-box; padding: 12px 8px 12px 16px; background: #0f172a; color: #fff; border-radius: 14px; box-shadow: 0 10px 30px -8px rgba(15,23,42,.55); font-size: 14px; line-height: 1.4; }
.pn-install-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.pn-install-card .pn-icon-btn { color: #fff !important; flex: none; }
.pn-install-mark { flex: none; width: 24px; height: 24px; border-radius: 50%; box-sizing: border-box; border: 3px solid rgba(255,255,255,.3); border-top-color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; }
.pn-install-mark.is-installing { animation: pnInstallSpin 1s linear infinite; }
.pn-install-mark.is-slow { border-color: rgba(255,255,255,.5); }
.pn-install-mark.is-done { background: #16a34a; border: none; }
@keyframes pnInstallSpin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .pn-install-mark.is-installing { animation-duration: 4s; } }
`;

export default InstallProgress;
