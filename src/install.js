/**
 * Installing the app on a phone or computer (1.0.0 phone first, M5).
 *
 * Chrome and Edge offer an install prompt (beforeinstallprompt), caught here as soon as the
 * app loads so it is not missed. iPhones and iPads have no prompt: the app shows how to use
 * Share > Add to Home Screen instead. Android phones and computers can install from the
 * browser's own menu, so when no prompt came (Chrome holds it back after a dismissal or while
 * the app is installed, other browsers have none) the app shows those steps. Install is never
 * silently missing: only the installed app itself has no button, and Account says so.
 *
 * The Install button is shown prominently on the first visit only; after that it lives in
 * the Account sheet.
 */
import { useState, useEffect } from '@wordpress/element';

const SEEN_KEY = 'pronb-install-seen';
let deferred = null;
const listeners = new Set();
const publish = () => listeners.forEach(fn => fn(deferred));

if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferred = e;
        publish();
    });
    window.addEventListener('appinstalled', () => { deferred = null; publish(); trackInstall(true); });
}

export const isIos = () => /iphone|ipad|ipod/.test(window.navigator.userAgent.toLowerCase())
    // iPadOS reports itself as a Mac with a touch screen.
    || (/macintosh/.test(window.navigator.userAgent.toLowerCase()) && window.navigator.maxTouchPoints > 1);

export const isAndroid = () => /android/i.test(window.navigator.userAgent);

// Safari on a Mac (Chrome, Edge and Firefox name themselves too).
export const isSafari = () => /macintosh.*safari/i.test(window.navigator.userAgent) && !/chrom|edg|firefox/i.test(window.navigator.userAgent);

export const isStandalone = () => !!(window.navigator.standalone)
    || !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

/** 'prompt' (the browser can install), 'ios', 'android', 'safari' or 'desktop' (show the steps) or '' (this is the installed app). */
export const useInstall = () => {
    const [prompt, setPrompt] = useState(deferred);
    useEffect(() => {
        listeners.add(setPrompt);
        setPrompt(deferred);
        return () => listeners.delete(setPrompt);
    }, []);
    if (isStandalone()) return '';
    if (prompt) return 'prompt';
    if (isIos()) return 'ios';
    if (isAndroid()) return 'android';
    return isSafari() ? 'safari' : 'desktop';
};

/**
 * How an install is going: '' (none), 'installing', 'done' or 'slow'.
 *
 * On computers appinstalled means the app is there. On Android it comes as soon as the person
 * accepts, while Chrome still builds and installs the app (seconds to minutes), so ask Chrome
 * whether the app is on the phone (getInstalledRelatedApps, Chrome 84+; the manifest names the
 * app in related_applications). Browsers that can't tell end on 'slow': look in the list of apps.
 */
let progress = '';
let poll = null;
const CHECK_EVERY_MS = 3000;
const GIVE_UP_MS = 3 * 60 * 1000;
const progressListeners = new Set();
const setProgress = (p) => { progress = p; progressListeners.forEach(fn => fn(p)); };
const finish = (p) => { clearInterval(poll); poll = null; setProgress(p); };

const isOnDevice = async () => {
    try { return (await window.navigator.getInstalledRelatedApps()).length > 0; } catch (e) { return false; }
};

/** Follows an accepted install. installedEvent: the browser sent appinstalled. */
function trackInstall(installedEvent = false) {
    if (installedEvent && !isAndroid()) { finish('done'); return; }
    if (poll) return;
    const started = Date.now();
    setProgress('installing');
    poll = setInterval(async () => {
        const there = await isOnDevice();
        if (!poll) return;
        if (there) finish('done');
        else if (Date.now() - started > GIVE_UP_MS) finish('slow');
    }, CHECK_EVERY_MS);
}

export const useInstallProgress = () => {
    const [p, setP] = useState(progress);
    useEffect(() => {
        progressListeners.add(setP);
        setP(progress);
        return () => progressListeners.delete(setP);
    }, []);
    return [p, () => setProgress('')];
};

/** Shows the browser's install prompt. Resolves true when the person installed the app. */
export const runInstallPrompt = async () => {
    if (!deferred) return false;
    const e = deferred;
    e.prompt();
    const choice = await e.userChoice;
    if (choice && choice.outcome === 'accepted') {
        deferred = null;
        publish();
        // On computers appinstalled may already have come.
        if (progress !== 'done') trackInstall();
        return true;
    }
    return false;
};

export const wasInstallSeen = () => {
    try { return window.localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return true; }
};

export const markInstallSeen = () => {
    try { window.localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* private mode */ }
};
