/**
 * In-app navigation that works with the browser's Back button, the Android back
 * gesture and iOS swipe-back. Where you are (workspace, folder, note) lives in the
 * URL hash, e.g. #/w/2/f/22/n/24, so a reload or a shared link opens the same place.
 */
import { useState, useEffect } from '@wordpress/element';

const EMPTY = { ws: null, folder: null, note: null, portal: null, item: null };

export const parse = (hash = window.location.hash) => {
    // The owner portal: #/portal/<page> (home when no page is given), #/portal/workspaces/<id>.
    const pm = /^#\/portal(?:\/([a-z0-9-]+)(?:\/(\d+))?)?\/?$/.exec(hash || '');
    if (pm) return { ...EMPTY, portal: pm[1] || 'home', item: pm[2] ? Number(pm[2]) : null };
    const m = /^#\/w\/([^/]+)(?:\/f\/(\d+))?(?:\/n\/(\d+))?\/?$/.exec(hash || '');
    if (!m) return { ...EMPTY };
    return {
        ws: decodeURIComponent(m[1]),
        folder: m[2] ? Number(m[2]) : null,
        note: m[2] && m[3] ? Number(m[3]) : null,
    };
};

const toHash = (s) => {
    if (s.portal) return '#/portal/' + s.portal + (s.item ? '/' + s.item : '');
    if (!s.ws) return '';
    let h = '#/w/' + encodeURIComponent(s.ws);
    if (s.folder) {
        h += '/f/' + s.folder;
        if (s.note) h += '/n/' + s.note;
    }
    return h;
};

const url = (s) => window.location.pathname + window.location.search + (toHash(s) || '');

export const level = (s) => (s.note ? 3 : s.folder ? 2 : s.item ? 2 : (s.ws || s.portal) ? 1 : 0);

let current = parse();
let direction = 'none';
let leaveGuard = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn(current));

const depth = () => (window.history.state && window.history.state.pnDepth) || 0;

/** A check run before leaving the open note (unsaved edits). Return false to stay. */
export const setLeaveGuard = (fn) => { leaveGuard = fn; };

const leavingNoteBlocked = (next) => current.note && next.note !== current.note && leaveGuard && !leaveGuard();

/** Go somewhere. Pushes a history entry unless replace is set. Returns false if blocked. */
export const navigate = (patch, { replace = false } = {}) => {
    const next = { ...EMPTY, ...patch };
    if (toHash(next) === toHash(current)) return true;
    if (leavingNoteBlocked(next)) return false;
    direction = level(next) >= level(current) ? 'forward' : 'back';
    if (replace) {
        window.history.replaceState({ ...(window.history.state || {}), pnDepth: depth() }, '', url(next));
    } else {
        window.history.pushState({ pnDepth: depth() + 1, pnPrev: toHash(current) }, '', url(next));
    }
    current = next;
    notify();
    return true;
};

/** The place one level up. */
export const parentOf = (s) => {
    if (s.note) return { ws: s.ws, folder: s.folder };
    if (s.folder) return { ws: s.ws };
    if (s.item) return { portal: s.portal };
    return {};
};

/** Back one level: uses the browser history when we came from inside the app. */
export const goBack = () => {
    if (!level(current)) return;
    const parent = parentOf(current);
    const prev = window.history.state && window.history.state.pnPrev;
    if (depth() > 0 && prev === toHash(parent)) {
        window.history.back();
    } else {
        navigate(parent, { replace: depth() === 0 });
    }
};

window.addEventListener('popstate', () => {
    const next = parse();
    if (toHash(next) === toHash(current)) return;
    if (leavingNoteBlocked(next)) {
        // Stay on the note: put its address back.
        window.history.pushState({ pnDepth: depth() + 1, pnPrev: toHash(next) }, '', url(current));
        return;
    }
    direction = level(next) >= level(current) ? 'forward' : 'back';
    current = next;
    notify();
});

export const getDirection = () => direction;

/** Current place; re-renders on every change. */
export const useNav = () => {
    const [s, setS] = useState(current);
    useEffect(() => {
        listeners.add(setS);
        setS(current);
        return () => listeners.delete(setS);
    }, []);
    return s;
};

// A page (tab) to open first when a note opens, e.g. the page a search matched.
let pendingPage = null;
export const setPendingPage = (noteId, pageId) => {
    pendingPage = pageId ? { noteId: Number(noteId), pageId } : null;
    // The note may already be open: tell it to switch pages (it takes the page if so).
    if (pendingPage) window.dispatchEvent(new CustomEvent('pronb-open-page', { detail: { noteId: Number(noteId) } }));
};
export const takePendingPage = (noteId) => {
    if (!pendingPage || pendingPage.noteId !== Number(noteId)) return null;
    const id = pendingPage.pageId;
    pendingPage = null;
    return id;
};
