import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import WorkspaceList from './components/WorkspaceList';
import WorkspaceView from './components/WorkspaceView';
import InviteCard, { inviteTokenFromUrl } from './components/InviteCard';
import { JoinWithCode, joinCodeFromUrl, clearJoinCode } from './components/Invite';
import FirstRunWizard, { WIZARD_SKIP_KEY } from './components/FirstRunWizard';
import { lazyComponent } from './lazy';
import { switcherStyles } from './components/WorkspaceSwitcher';
import { textOn } from './components/portal/common';
import { OfflineToggleButton, OfflinePrompt, OfflineDialog, OfflineStatusBar, offlineStyles } from './components/OfflineBar';
import * as offline from './offline';
import { useNav, navigate } from './nav';
import { uiStyles, noteToolbarStyles, Icon } from './components/ui';
import { AccountSheet, stayInTouchStyles, portalStyles, loadHome } from './components/StayInTouch';
import { useInstall, useInstallProgress, runInstallPrompt, wasInstallSeen, markInstallSeen, isStandalone } from './install';
import { phoneStyles } from './components/PhoneTabs';
import InstallProgress, { installProgressStyles } from './components/InstallProgress';

// The owner portal loads on demand (its own file in build/).
const loadPortal = () => import(/* webpackChunkName: "portal" */ './components/portal/Portal');
const Portal = lazyComponent(loadPortal);

// Register the REST nonce once at module load (calling apiFetch.use inside the
// component re-registered the middleware on every render).
// WordPress core already sets one up (and refreshes it when it expires, e.g. after a
// long time offline); a second one would keep sending the expired nonce.
if (!apiFetch.nonceMiddleware) {
    apiFetch.use(apiFetch.createNonceMiddleware(window.pronbAppConfig?.nonce || ''));
}
// Registered last so it runs first: answers from the device copy when offline.
apiFetch.use(offline.offlineMiddleware);
offline.init();

// App name and icon from the Professional Notebook settings (empty icon: none shown).
const appConfig = window.pronbAppConfig || {};

// The page carries the signed-in person, their workspaces and home data (includes/app-data.php),
// so the first screen draws without waiting for REST calls.
const preload = window.pronbPreload || {};
const preWorkspaces = Array.isArray(preload.workspaces) ? preload.workspaces : null;
const preMe = preload.me && typeof preload.me === 'object' ? preload.me : null;
// Data older than this when the tab comes back is fetched again.
const STALE_MS = 60 * 1000;

const App = () => {
    const [workspaces, setWorkspaces] = useState(preWorkspaces || []);
    const [loading, setLoading] = useState(!preWorkspaces);
    // Who is signed in and what they may do (site roles, brand), from /me.
    const [me, setMe] = useState(preMe);
    const [inviteToken] = useState(inviteTokenFromUrl);
    // Join code from an invite link (?pronb_join=…): the Join card opens prefilled; nobody joins without a tap.
    const [joinCode, setJoinCode] = useState(joinCodeFromUrl);
    const afterJoin = (r) => loadWorkspaces().then(() => { setShowWizard(false); navigate({ ws: String(r.workspace_id) }); });
    // First-run wizard (from Family Notebook): someone with no workspaces who doesn't run shared
    // workspaces (owner and staff have the portal) and has not skipped it on this device.
    const [showWizard, setShowWizard] = useState(false);
    const nav = useNav();
    const activeWorkspace = nav.ws ? (workspaces.find(w => String(w.id) === nav.ws) || null) : null;
    const containerRef = useRef(null);
    
    // Install: the browser's prompt or, without one, the steps to do it by hand. The button is
    // prominent on the first visit only; after that it is in the Account sheet.
    const [showInstallModal, setShowInstallModal] = useState(false);
    const install = useInstall();
    const [installProgress] = useInstallProgress();
    // No second Install while one is running or just finished.
    const offerInstall = install && installProgress !== 'installing' && installProgress !== 'done';
    const [installFirstVisit] = useState(() => !wasInstallSeen());
    useEffect(() => { if (install) markInstallSeen(); }, [install]);
    const startInstall = () => {
        markInstallSeen();
        if (install === 'prompt') runInstallPrompt();
        else setShowInstallModal(true);
    };
    const [showOfflineDialog, setShowOfflineDialog] = useState(false);
    const [showAccount, setShowAccount] = useState(false);

    // Fetch existing data on load
    useEffect(() => {
        // The installed app (iPhone home screen or a desktop/Android install) gets a body class.
        if (isStandalone()) {
            document.body.classList.add('pn-is-standalone');
        }

        // Use what the page carried; ask only for what is missing. A stored copy of the page
        // (offline mode) may be old, so then refresh in the background.
        const first = Promise.all([preWorkspaces ? Promise.resolve(preWorkspaces) : loadWorkspaces(), preMe ? Promise.resolve(preMe) : loadMe()]);
        if ((preWorkspaces || preMe) && offline.isActive()) {
            if (preWorkspaces) loadWorkspaces();
            if (preMe) loadMe();
        }
        first.then(([list, m]) => {
            let skipped = false;
            try { skipped = window.localStorage.getItem(WIZARD_SKIP_KEY) === '1'; } catch (e) { /* private mode */ }
            const runsShared = !!(m && m.can && (m.can.manage_workspaces || m.can.manage_notebook));
            // Not while a deleted workspace can still be restored: the list shows Recently deleted.
            const trashed = window.pronbPreload && window.pronbPreload.trashedWorkspaces;
            const hasTrashed = !!(trashed && trashed.items && trashed.items.length);
            if (m && !runsShared && Array.isArray(list) && list.length === 0 && !skipped && !inviteToken && !joinCode && !hasTrashed) setShowWizard(true);

            // The notebook owner's first visit: open the setup wizard (once per browser session).
            if (m && m.is_notebook_owner && m.setup && !m.setup.finished && !nav.ws && !nav.portal && !inviteToken && !joinCode) {
                try {
                    if (window.sessionStorage.getItem('pronb-setup-shown')) return;
                    window.sessionStorage.setItem('pronb-setup-shown', '1');
                } catch (e) { /* private mode */ }
                navigate({ portal: 'setup' }, { replace: true });
            }
        });
    }, []);

    // Those who run the notebook: fetch the portal while the browser is idle, so it opens at once.
    const runsPortal = !!(me && me.can && me.can.manage_workspaces);
    useEffect(() => {
        if (!runsPortal) return;
        const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 2000));
        idle(() => { loadPortal().catch(() => {}); });
    }, [runsPortal]);

    // Coming back to the app after a while (installed app, another tab): fetch fresh data.
    useEffect(() => {
        let hiddenAt = 0;
        const onVis = () => {
            if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
            if (hiddenAt && Date.now() - hiddenAt > STALE_MS) { loadWorkspaces(); loadMe(); loadHome(true); }
        };
        document.addEventListener('visibilitychange', onVis);
        return () => document.removeEventListener('visibilitychange', onVis);
    }, []);

    const loadMe = () => apiFetch({ path: '/professional-notebook/v1/me' }).then((m) => { setMe(m); return m; }).catch(() => null);

    const loadWorkspaces = () => apiFetch({ path: '/professional-notebook/v1/workspaces' })
        .then((data) => {
            setWorkspaces(data);
            setLoading(false);
            return data;
        })
        .catch((error) => {
            console.error("Error fetching workspaces:", error);
            setLoading(false);
            return [];
        });

    // A link to a workspace you can no longer open goes back to the list.
    useEffect(() => {
        if (!loading && nav.ws && !activeWorkspace) navigate({}, { replace: true });
    }, [loading, nav.ws, activeWorkspace]);

    // Keep the sticky app bar below the WordPress admin bar / the installed app's status bar.
    useEffect(() => {
        const update = () => {
            let top = 0;
            const bar = document.getElementById('wpadminbar');
            if (bar && window.getComputedStyle(bar).position === 'fixed') top += bar.offsetHeight;
            const native = document.querySelector('.pn-status-strip');
            if (native) {
                const cs = window.getComputedStyle(native);
                if (cs.display !== 'none' && (cs.position === 'sticky' || cs.position === 'fixed')) top += native.offsetHeight;
            }
            const el = containerRef.current;
            if (!el) return;
            el.style.setProperty('--pn-sticky-top', top + 'px');
            // Square the app bar's corners when the app runs edge to edge (phones, installed app).
            const r = el.getBoundingClientRect();
            el.classList.toggle('pn-edge', r.left < 2 && r.right > window.innerWidth - 2);
            // Keep the floating + button inside the app, not at the window's edge, when a theme
            // shows the app in a narrower column.
            const outside = Math.max(0, window.innerWidth - r.right);
            el.style.setProperty('--pn-fab-right', `${Math.round(outside)}px`);
        };
        update();
        window.addEventListener('resize', update);
        return () => window.removeEventListener('resize', update);
    }, []);

    // The phone's status bar takes the colour of the bar below it: the workspace's or the brand's.
    const barColor = (activeWorkspace && activeWorkspace.color) || (me && me.brand && me.brand.accent) || '#0f172a';
    useEffect(() => {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = barColor;
        // iPhones write the time and battery in white over the strip, so keep it dark under a light bar.
        const strip = document.querySelector('.pn-status-strip');
        if (strip) strip.style.backgroundColor = textOn(barColor) === '#fff' ? barColor : '#0f172a';
    }, [barColor]);

    const handleCreateWorkspace = (name, color, kind = 'personal', extra = {}) => {
        return apiFetch({
            path: '/professional-notebook/v1/workspaces/create',
            method: 'POST',
            data: { ...extra, name: name, color: color, kind: kind }
        }).then((newWorkspace) => {
            setWorkspaces([...workspaces, newWorkspace]);
        }).catch((error) => {
            console.error("Failed to create workspace:", error);
            alert(__("Error creating workspace. Check console.", 'professional-notebook'));
        });
    };

    return (
        <div className="pn-app-container" ref={containerRef} style={{ '--pn-bar': barColor, '--pn-bar-text': textOn(barColor), ...(me && me.brand && me.brand.accent ? { '--pn-accent': me.brand.accent, '--pn-accent-text': textOn(me.brand.accent) } : {}) }}>
            {/* RESPONSIVE CSS ENGINE: Maximize space up to 1080px */}
            <style>{`
                .pn-app-container {
                    width: 100%;
                    max-width: 1080px;
                    margin: 0 auto;
                }

                /* Keep the Dashboard nicely padded since it doesn't have internal panels */
                .pn-app-header-padding { padding: 16px 20px 0; }
                .pn-app-list-padding { padding: 0 20px 20px; }

                /* Mobile edge-to-edge overrides for dashboard */
                @media (max-width: 768px) {
                    .pn-app-header-padding { padding: 12px 15px 0; }
                    .pn-app-list-padding { padding: 0 15px 15px; }
                }

                /* NEW: iOS Install Button and Modal Styles */
                .pn-ios-install-btn {
                    background-color: #e2e8f0;
                    color: #0f172a;
                    border: none;
                    padding: 6px 12px;
                    border-radius: 20px;
                    cursor: pointer;
                    font-size: 13px;
                    font-weight: bold;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                }
                .pn-modal-overlay {
                    position: fixed;
                    top: 0; left: 0; right: 0; bottom: 0;
                    background: rgba(0,0,0,0.6);
                    display: flex;
                    align-items: flex-end; /* Pin to bottom for mobile */
                    justify-content: center;
                    z-index: 999999;
                    padding: 15px;
                }
                .pn-modal-content {
                    background: white;
                    padding: 25px;
                    border-radius: 16px;
                    max-width: 400px;
                    width: 100%;
                    text-align: center;
                    box-shadow: 0 10px 25px rgba(0,0,0,0.2);
                    animation: slideUp 0.3s ease-out forwards;
                }
                ${offlineStyles}
                ${uiStyles}
                ${switcherStyles}
                ${noteToolbarStyles}
                ${stayInTouchStyles}
                ${portalStyles}
                ${phoneStyles}
                ${installProgressStyles}
                @keyframes slideUp {
                    from { transform: translateY(100%); opacity: 0; }
                    to { transform: translateY(0); opacity: 1; }
                }
            `}</style>

            <OfflineStatusBar />

            {!activeWorkspace && (
                <div className="pn-app-header-padding">
                    <div className="pn-dash-head">
                        <h1 className="pn-app-title">
                            {((me && me.brand && me.brand.icon) || appConfig.appIcon) && <img className="pn-app-icon" src={(me && me.brand && me.brand.icon) || appConfig.appIcon} alt="" />}
                            <span>{(me && me.brand && me.brand.app_name) || appConfig.appName || __('Professional Notebook', 'professional-notebook')}</span>
                        </h1>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                            {me && me.can && me.can.manage_workspaces && !nav.portal && (
                                <button type="button" className="pn-btn" onClick={() => navigate({ portal: 'home' })}>⚙️ {__('Portal', 'professional-notebook')}</button>
                            )}
                            <OfflineToggleButton onClick={() => setShowOfflineDialog(true)} />
                            <button type="button" className="pn-icon-btn" onClick={() => setShowAccount(true)}
                                title={__('Account', 'professional-notebook')} aria-label={__('Account', 'professional-notebook')}>{Icon.user(20)}</button>
                            {offerInstall && installFirstVisit && (
                                <button type="button" className="pn-ios-install-btn" onClick={startInstall}>
                                    📱 {__('Install App', 'professional-notebook')}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {loading ? (
                <div className="pn-app-list-padding" aria-label={__('Loading workspaces...', 'professional-notebook')}>
                    <div className="pn-ws-grid">{[0, 1].map(i => <div key={i} className="pn-skeleton" style={{ height: '128px' }} />)}</div>
                </div>
            ) : (
                nav.portal ? (
                    <Portal me={me} page={nav.portal} reloadMe={() => { loadMe(); loadWorkspaces(); }} />
) : showWizard && !activeWorkspace ? (
                    <div className="pn-app-list-padding">
                        <FirstRunWizard
                            appName={(me && me.brand && me.brand.app_name) || __('Professional Notebook', 'professional-notebook')}
                            onCreated={(ws) => setWorkspaces(list => [...list, ws])}
                            onFinish={(ws) => loadWorkspaces().then(() => { setShowWizard(false); navigate({ ws: String(ws.id) }); })}
                            onSkip={() => { try { window.localStorage.setItem(WIZARD_SKIP_KEY, '1'); } catch (e) { /* private mode */ } setShowWizard(false); }}
                            onJoined={afterJoin}
                        />
                    </div>
                ) : activeWorkspace ? (
                    <WorkspaceView 
                        key={activeWorkspace.id}
                        workspace={activeWorkspace} 
                        workspaces={workspaces}
                        appName={(me && me.brand && me.brand.app_name) || ''}
                        onBack={() => navigate({})} 
                        onAccount={() => setShowAccount(true)}
                        onWorkspaceChange={(patch) => setWorkspaces(list => list.map(w => String(w.id) === String(patch.id) ? { ...w, ...patch } : w))}
                        extraActions={[
                            { label: __('Portal', 'professional-notebook'), icon: '⚙️', onClick: () => navigate({ portal: 'home' }), hidden: !(me && me.can && me.can.manage_workspaces) },
                            { label: __('Account', 'professional-notebook'), icon: '👤', onClick: () => setShowAccount(true), tab: true },
                        ]}
                    />
                ) : (
                    <div className="pn-app-list-padding">
                        <OfflinePrompt onOpen={() => setShowOfflineDialog(true)} />
                        <WorkspaceList 
                            workspaces={workspaces} 
                            onSelect={(workspace) => navigate({ ws: String(workspace.id) })} 
                            onCreateWorkspace={handleCreateWorkspace}
                            onJoined={afterJoin}
                            onStartWizard={me && me.can && (me.can.manage_workspaces || me.can.manage_notebook) ? null : () => setShowWizard(true)}
                            me={me}
                        />
                    </div>
                )
            )}

            {joinCode && !inviteToken && (
                <JoinWithCode initialCode={joinCode} onClose={() => { clearJoinCode(); setJoinCode(''); }} onJoined={(r) => { clearJoinCode(); setJoinCode(''); afterJoin(r); }} />
            )}

            {inviteToken && (
                <InviteCard token={inviteToken} onJoined={(wsId) => loadWorkspaces().then(() => navigate({ ws: String(wsId) }))} />
            )}

            {showOfflineDialog && <OfflineDialog onClose={() => setShowOfflineDialog(false)} />}
            {showAccount && <AccountSheet onClose={() => setShowAccount(false)}
                onPortal={me && me.can && me.can.manage_workspaces ? () => { setShowAccount(false); navigate({ portal: 'home' }); } : null}
                onInstall={offerInstall ? () => { setShowAccount(false); startInstall(); } : null} />}

            <InstallProgress />

            {/* How to install when the browser has no prompt: iPhones, Android phones, computers */}
            {showInstallModal && (
                <div className="pn-modal-overlay" onClick={() => setShowInstallModal(false)}>
                    <div className="pn-modal-content" onClick={e => e.stopPropagation()}>
                        <h3 style={{ marginTop: 0, color: '#0f172a' }}>{sprintf(
                            /* translators: %s: the app's name */
                            __('Install %s', 'professional-notebook'), (me && me.brand && me.brand.app_name) || appConfig.appName || __('Professional Notebook', 'professional-notebook'))}</h3>
                        <p style={{ fontSize: '15px', lineHeight: '1.5', color: '#475569' }}>
                            {__('Install this application to open it like any other app, in its own window without the browser around it.', 'professional-notebook')}
                        </p>
                        
                        {install === 'android' ? (
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '15px', borderRadius: '8px', textAlign: 'left', marginBottom: '20px', fontSize: '15px', color: '#0f172a' }}>
                                <p style={{ margin: '0 0 12px 0' }}><strong>1.</strong> {__('Tap the menu button (⋮) of your browser.', 'professional-notebook')}</p>
                                <p style={{ margin: '0 0 12px 0' }}><strong>2.</strong> {__('Tap Add to Home screen or Install app, then Install.', 'professional-notebook')}</p>
                                <p style={{ margin: 0, fontSize: '13px', color: '#475569' }}>{__('Already installed? Open it from your home screen or your list of apps.', 'professional-notebook')}</p>
                            </div>
                        ) : install === 'desktop' || install === 'safari' ? (
                            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '15px', borderRadius: '8px', textAlign: 'left', marginBottom: '20px', fontSize: '15px', color: '#0f172a' }}>
                                {install === 'safari' ? (
                                    <p style={{ margin: '0 0 12px 0' }}>{__('In Safari, open the File menu and choose Add to Dock.', 'professional-notebook')}</p>
                                ) : (
                                    <>
                                        <p style={{ margin: '0 0 12px 0' }}>{__('Click the install icon at the right end of the address bar.', 'professional-notebook')}</p>
                                        <p style={{ margin: '0 0 12px 0' }}>{__('No icon? Open the browser\'s menu (⋮ or …) and look for Install. In Chrome it is under Cast, save, and share.', 'professional-notebook')}</p>
                                    </>
                                )}
                                <p style={{ margin: 0, fontSize: '13px', color: '#475569' }}>{__('Already installed? Open it from your computer\'s list of apps.', 'professional-notebook')}</p>
                            </div>
                        ) : (
                        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', padding: '15px', borderRadius: '8px', textAlign: 'left', marginBottom: '20px' }}>
                            <p style={{ margin: '0 0 12px 0', display: 'flex', alignItems: 'center', fontSize: '15px' }}>
                                <strong style={{ marginRight: '8px' }}>1.</strong> {__('Tap the ', 'professional-notebook')} 
                                {/* iOS Safari Share Icon SVG */}
                                <svg style={{ margin: '0 6px' }} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0284c7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"></path>
                                    <polyline points="16 6 12 2 8 6"></polyline>
                                    <line x1="12" y1="2" x2="12" y2="15"></line>
                                </svg>
                                {__('Share button at the bottom of Safari.', 'professional-notebook')}
                            </p>
                            <p style={{ margin: 0, display: 'flex', alignItems: 'center', fontSize: '15px' }}>
                                <strong style={{ marginRight: '8px' }}>2.</strong> {__('Scroll down and tap ', 'professional-notebook')} 
                                <strong style={{ margin: '0 6px' }}>{__('Add to Home Screen', 'professional-notebook')}</strong> 
                                <span style={{fontSize: '18px'}}>➕</span>
                            </p>
                        </div>
                        )}

                        <button 
                            onClick={() => setShowInstallModal(false)}
                            style={{ width: '100%', padding: '12px', background: '#0284c7', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '16px' }}
                        >
                            {__('Got it', 'professional-notebook')}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default App;