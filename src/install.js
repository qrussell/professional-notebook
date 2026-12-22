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
    window.addEventListener('appinstalled', () => { deferred = null; publish(); });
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

/** Shows the browser's install prompt. Resolves true when the person installed the app. */
export const runInstallPrompt = async () => {
    if (!deferred) return false;
    const e = deferred;
    e.prompt();
    const choice = await e.userChoice;
    if (choice && choice.outcome === 'accepted') {
        deferred = null;
        publish();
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
