import { __, _n, sprintf } from '@wordpress/i18n';
import { useEffect } from '@wordpress/element';
import { Icon } from './ui';
import { CalendarIcon } from './UpcomingSheet';

// Phones narrower than this get the bottom tab bar inside a workspace.
export const TAB_BREAKPOINT = 600;

const isTextField = (el) => {
    if (!el || !el.tagName) return false;
    if (el.isContentEditable) return true;
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag !== 'input') return false;
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'range', 'file', 'image'].includes((el.type || '').toLowerCase());
};

// Adds body class pn-kbd while the on-screen keyboard is (probably) open: a text field
// has focus, or the visual viewport is much shorter than the window.
export const useKeyboardClass = (enabled) => {
    useEffect(() => {
        if (!enabled) return undefined;
        const body = document.body;
        const vv = window.visualViewport;
        const update = () => {
            const focused = isTextField(document.activeElement);
            const squeezed = vv ? (window.innerHeight - vv.height) > 150 : false;
            body.classList.toggle('pn-kbd', focused || squeezed);
        };
        const later = () => setTimeout(update, 50);
        document.addEventListener('focusin', update);
        document.addEventListener('focusout', later);
        if (vv) vv.addEventListener('resize', update);
        update();
        return () => {
            document.removeEventListener('focusin', update);
            document.removeEventListener('focusout', later);
            if (vv) vv.removeEventListener('resize', update);
            body.classList.remove('pn-kbd');
        };
    }, [enabled]);
};

const Tab = ({ label, icon, on, onClick, badge = 0, badgeLabel }) => (
    <button type="button" className={`pn-tab ${on ? 'is-on' : ''}`} aria-current={on ? 'page' : undefined} onClick={onClick} aria-label={badgeLabel || label}>
        <span className="pn-tab-icon pn-has-badge" aria-hidden="true">
            {icon}
            {badge > 0 && <span className="pn-badge">{badge}</span>}
        </span>
        <span className="pn-tab-label" aria-hidden="true">{label}</span>
    </button>
);

// Bottom tab bar on phones: Home, Search, Upcoming, Account.
const PhoneTabs = ({ active = 'home', soonCount = 0, onHome, onSearch, onUpcoming, onAccount }) => {
    useKeyboardClass(true);
    const upcomingLabel = soonCount > 0
        ? sprintf(_n('Upcoming, %d soon', 'Upcoming, %d soon', soonCount, 'professional-notebook'), soonCount)
        : __('Upcoming', 'professional-notebook');
    return (
        <nav className="pn-tabs pn-hide-print" aria-label={__('Main', 'professional-notebook')}>
            <Tab label={__('Home', 'professional-notebook')} icon={Icon.home(22)} on={active === 'home'} onClick={onHome} />
            <Tab label={__('Search', 'professional-notebook')} icon={Icon.search(22)} on={active === 'search'} onClick={onSearch} />
            <Tab label={__('Upcoming', 'professional-notebook')} icon={<CalendarIcon size={22} />} on={active === 'upcoming'} onClick={onUpcoming} badge={soonCount} badgeLabel={upcomingLabel} />
            <Tab label={__('Account', 'professional-notebook')} icon={Icon.user(22)} on={active === 'account'} onClick={onAccount} />
        </nav>
    );
};

// Styles for phones: tab bar, the + button kept inside the app, 16 px fields (no iOS zoom).
export const phoneStyles = `
.pn-fab { right: calc(var(--pn-fab-right, 0px) + max(22px, env(safe-area-inset-right))); }
.pn-tabs { position: fixed; left: 0; right: 0; bottom: 0; z-index: 9998; display: flex; background: #fff; border-top: 1px solid var(--pn-line, #e2e8f0); padding: 4px 4px env(safe-area-inset-bottom); box-shadow: 0 -6px 18px -12px rgba(15,23,42,.35); }
.pn-tabs .pn-tab { flex: 1 1 0; min-width: 0; min-height: 56px; margin: 0 !important; padding: 6px 2px 4px !important; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; background: none !important; border: none !important; border-radius: 12px; box-shadow: none !important; color: var(--pn-muted, #475569) !important; font: inherit; font-size: 11px !important; font-weight: 600; line-height: 1.1 !important; text-transform: none !important; letter-spacing: 0 !important; cursor: pointer; }
.pn-tabs .pn-tab.is-on { color: var(--pn-accent, #2563eb) !important; }
.pn-tabs .pn-tab.is-on .pn-tab-icon { background: color-mix(in srgb, var(--pn-accent, #2563eb) 14%, transparent); }
.pn-tabs .pn-tab-icon { position: relative; display: flex; align-items: center; justify-content: center; width: 52px; height: 28px; border-radius: 14px; }
.pn-tabs .pn-badge { position: absolute; top: -4px; right: 6px; }
.pn-ws.has-tabs { padding-bottom: calc(68px + env(safe-area-inset-bottom)); }
.pn-ws.has-tabs .pn-fab { bottom: calc(80px + env(safe-area-inset-bottom)); }
body.pn-kbd .pn-tabs, body.pn-text-editing .pn-tabs { display: none !important; }
body.pn-kbd .pn-ws.has-tabs .pn-fab { bottom: calc(22px + env(safe-area-inset-bottom)); }
@media (max-width: 767px) {
    .pn-app-container input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]):not([type=file]),
    .pn-app-container textarea, .pn-app-container select, .pn-app-container [contenteditable=true] { font-size: 16px !important; }
}
@media print { .pn-tabs { display: none !important; } }
`;

export default PhoneTabs;
