/**
 * Offline mode: keeps a copy of the app and the user's notebooks on this device and
 * queues note edits made without a connection, then syncs them when the network
 * comes back (three-way merge with whatever changed on the server meanwhile).
 *
 * The site admin allows it (Professional Notebook settings); each person then turns it on
 * per device. All local data is scoped to this site + user and is wiped on logout.
 */
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import { idb, deleteDatabase } from './idb';
import { mergeNoteTabs, toTabs } from './merge';

const cfg = (window.pronbAppConfig && window.pronbAppConfig.offline) || {};
const SCOPE = cfg.scope || '0-0';
const SITE_PREFIX = `pronb-offline-${String(SCOPE).split('-')[0]}-`;
const DB_NAME = `pronb-offline-${SCOPE}`;
const SHELL_CACHE = `pronb-shell-${SCOPE}`;
const OPT_KEY = `pronb-offline-optin-${SCOPE}`;
const DISMISS_KEY = `pronb-offline-dismissed-${SCOPE}`;
const RECENT_KEY = `pronb-offline-recent-${SCOPE}`;
const PREFETCH_KEY = `pronb-offline-prefetched-${SCOPE}`;

const NS = '/professional-notebook/v1/';
const CACHEABLE = /^\/professional-notebook\/v1\/(workspaces$|notes\?workspace_id=\d+$|notes\/\d+$|templates\?workspace_id=\d+$)/;
const NOTE_PUT = /^\/professional-notebook\/v1\/notes\/(\d+)$/;
const NOTE_LIST = /^\/professional-notebook\/v1\/notes\?workspace_id=(\d+)$/;
const notePath = (id) => `${NS}notes/${id}`;

const READ_WAIT_MS = 3500;   // a read slower than this shows the saved copy instead
const WRITE_WAIT_MS = 8000;  // a save slower than this is queued instead
const RETRY_MS = 20000;
const PREFETCH_EVERY_MS = 10 * 60 * 1000;

const db = idb(DB_NAME);

const ls = {
    get: (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del: (k) => { try { window.localStorage.removeItem(k); } catch (e) { /* private mode */ } },
};

const supported = () => typeof window.indexedDB !== 'undefined';
export const isAllowed = () => !!cfg.enabled && supported();
export const isActive = () => isAllowed() && ls.get(OPT_KEY) === '1';
export const noticeText = () => cfg.notice || __('Your notebooks will be stored locally on this device so they open quickly and keep working without a connection. Changes you make offline sync when you are back online. Only turn this on for a device you trust.', 'professional-notebook');
/** How many workspaces this device keeps; 0 = all of them (only the owner and staff have a limit). */
export const recentLimit = () => parseInt(cfg.recent, 10) || 0;
export const wasPromptDismissed = () => ls.get(DISMISS_KEY) === '1';
export const dismissPrompt = () => ls.set(DISMISS_KEY, '1');

// --- Status, for the status bar ---
let status = { active: false, online: true, syncing: false, pending: 0, conflicts: [], signedOut: false };
const listeners = new Set();
export const getStatus = () => status;
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function setStatus(patch) {
    status = { ...status, ...patch };
    listeners.forEach(fn => fn(status));
}
async function refreshCounts() {
    if (!isActive()) return setStatus({ active: false, pending: 0, conflicts: [] });
    const all = await db.all('outbox').catch(() => []);
    setStatus({
        active: true,
        pending: all.filter(e => e.status === 'pending').length,
        conflicts: all.filter(e => e.status === 'conflict').map(e => ({ id: e.id, title: e.title })),
    });
}

// --- Helpers ---
const TIMEOUT = { timeout: true };
function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const t = setTimeout(() => { promise.catch(() => {}); reject(TIMEOUT); }, ms);
        promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
    });
}
const NET_CODES = ['fetch_error', 'offline_error'];
const isNetErr = (e) => !!e && (e === TIMEOUT || NET_CODES.indexOf(e.code) !== -1 || e.name === 'TypeError');
const statusOf = (e) => (e && ((e.data && e.data.status) || e.status)) || 0;
const offlineError = () => ({
    code: 'pronb_offline',
    message: __('You are offline. This needs a connection, so try again when you are back online.', 'professional-notebook'),
    data: { status: 0 },
});
function emit(name, detail) { window.dispatchEvent(new CustomEvent(name, { detail })); }

function markOffline() { if (status.online) setStatus({ online: false }); }
function markOnline() {
    if (!status.online || status.signedOut) {
        setStatus({ online: true, signedOut: false });
        scheduleFlush();
    }
}

// Serialize outbox read-modify-write so a save and a sync never interleave.
let lockChain = Promise.resolve();
function locked(fn) {
    const run = lockChain.then(fn, fn);
    lockChain = run.catch(() => {});
    return run;
}

async function storeNote(id, title, content, lastModified) {
    const hit = await db.get('cache', notePath(id)).catch(() => null);
    const base = (hit && hit.data) || { id };
    await db.put('cache', notePath(id), {
        at: Date.now(),
        data: { ...base, title: title !== undefined ? title : base.title, content, last_modified: lastModified },
    }).catch(() => {});
}

// A note with edits still waiting to sync reads back with those edits applied.
async function overlay(path, data) {
    const m = path.match(NOTE_PUT);
    if (!m || !data) return data;
    const entry = await db.get('outbox', parseInt(m[1], 10)).catch(() => null);
    if (!entry || entry.status !== 'pending') return data;
    return { ...data, title: entry.sendTitle !== undefined ? entry.sendTitle : data.title, content: entry.content, last_modified: entry.baseLastModified };
}

// --- Workspaces opened last on this device (the owner and staff keep only those) ---
const recentIds = () => {
    try { const v = JSON.parse(ls.get(RECENT_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
};
function rememberOpened(id) {
    const ids = recentIds();
    if (ids[0] !== id) ls.set(RECENT_KEY, JSON.stringify([id, ...ids.filter(x => x !== id)].slice(0, recentLimit())));
    // New on this device: fetch the rest of it now, not at the next round.
    if (ids.indexOf(id) === -1 && isActive()) setTimeout(() => cacheWorkspace(id).catch(() => {}), 1500);
}
/** The workspaces to keep: all, or the ones opened last, filled up with the latest changed. */
function toKeep(workspaces) {
    const limit = recentLimit();
    if (!limit || workspaces.length <= limit) return workspaces;
    const ids = recentIds();
    const place = (ws) => { const i = ids.indexOf(Number(ws.id)); return i === -1 ? ids.length : i; };
    return [...workspaces]
        .sort((a, b) => place(a) - place(b) || String(b.changed || '').localeCompare(String(a.changed || '')) || b.id - a.id)
        .slice(0, limit);
}

// --- apiFetch middleware ---
export function offlineMiddleware(options, next) {
    if (options.pnBypass) {
        const { pnBypass, ...rest } = options;
        return next(rest);
    }
    const path = options.path;
    const opened = recentLimit() && isAllowed() && path && (options.method || 'GET').toUpperCase() === 'GET' && path.match(NOTE_LIST);
    if (opened) rememberOpened(parseInt(opened[1], 10));
    if (!isActive() || !path || path.indexOf(NS) !== 0) return next(options);
    const method = (options.method || 'GET').toUpperCase();

    if (method === 'GET') {
        return CACHEABLE.test(path) ? cachedGet(path, options, next) : liveOnly(options, next);
    }
    const d = options.data;
    if (method === 'PUT' && NOTE_PUT.test(path) && d && d.content !== undefined && d.parent_id === undefined) {
        return notePut(parseInt(path.match(NOTE_PUT)[1], 10), options, next);
    }
    // Creating, deleting, moving, sharing: these need the server.
    return liveOnly(options, next);
}

function liveOnly(options, next) {
    return next(options).then(
        res => { markOnline(); return res; },
        err => {
            if (isNetErr(err)) { markOffline(); throw offlineError(); }
            throw err;
        }
    );
}

async function cachedGet(path, options, next) {
    const network = next(options).then(async (data) => {
        markOnline();
        await db.put('cache', path, { data, at: Date.now() }).catch(() => {});
        return data;
    }, async (err) => {
        if (isNetErr(err)) markOffline();
        const st = statusOf(err);
        if (st === 403 || st === 404) await db.del('cache', path).catch(() => {});
        if (st === 401) setStatus({ signedOut: true });
        throw err;
    });

    let data;
    try {
        data = await withTimeout(network, READ_WAIT_MS);
    } catch (e) {
        const fallBack = isNetErr(e) || statusOf(e) === 401;
        if (!fallBack) throw e;
        const hit = await db.get('cache', path).catch(() => null);
        if (hit) {
            data = hit.data;
        } else if (e === TIMEOUT) {
            data = await network.catch(err => { throw isNetErr(err) ? offlineError() : err; });
        } else {
            throw isNetErr(e) ? offlineError() : e;
        }
    }
    return overlay(path, data);
}

async function notePut(id, options, next) {
    const d = options.data;
    const existing = await db.get('outbox', id).catch(() => null);
    // While earlier edits to this note wait to sync, later ones join them (keeps order).
    if (existing && existing.status === 'pending') return queue(id, d);

    let res;
    try {
        res = await withTimeout(next(options), WRITE_WAIT_MS);
    } catch (e) {
        if (isNetErr(e)) {
            if (e !== TIMEOUT) markOffline();
            return queue(id, d);
        }
        if (statusOf(e) === 401) { setStatus({ signedOut: true }); return queue(id, d); }
        throw e; // 409 and friends: the editor's own conflict handling takes it
    }
    markOnline();
    if (existing) await locked(() => db.del('outbox', id)).catch(() => {}); // the editor resolved a sync conflict
    await storeNote(id, d.title, d.content, res.last_modified);
    refreshCounts();
    return res;
}

function queue(id, d) {
    return locked(async () => {
        const cur = await db.get('outbox', id).catch(() => null);
        let entry;
        if (cur && cur.status === 'pending') {
            entry = { ...cur, content: d.content, rev: cur.rev + 1 };
            if (d.title !== undefined) entry.sendTitle = d.title;
        } else {
            const hit = await db.get('cache', notePath(id)).catch(() => null);
            const server = hit ? hit.data : null;
            let baseContent = server ? server.content : null;
            if (cur && cur.status === 'conflict' && d.last_modified && d.last_modified === cur.dbModified) baseContent = { tabs: cur.serverTabs };
            entry = {
                id,
                status: 'pending',
                title: d.title !== undefined ? d.title : (server && server.title) || '',
                sendTitle: d.title,
                content: d.content,
                baseContent,
                baseLastModified: d.last_modified || (server && server.last_modified) || null,
                force: !d.last_modified,
                rev: 1,
                queuedAt: Date.now(),
            };
        }
        if (d.title !== undefined) entry.title = d.title;
        await db.put('outbox', id, entry);
        return entry;
    }).then((entry) => {
        refreshCounts();
        scheduleFlush();
        return { id, title: entry.title, last_modified: entry.baseLastModified, queued: true };
    });
}

// --- Sync ---
let flushing = null;
let again = false;
let flushTimer = null;
let retryTimer = null;

function scheduleFlush(delay = 1500) {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, delay);
}

export function flush() {
    if (!isActive()) return Promise.resolve();
    if (flushing) { again = true; return flushing; }
    clearTimeout(retryTimer);
    flushing = (async () => {
        setStatus({ syncing: true });
        try {
            do {
                again = false;
                await flushOnce();
            } while (again && status.online && !status.signedOut);
        } catch (e) {
            // storage trouble; try again later
        } finally {
            flushing = null;
            setStatus({ syncing: false });
            await refreshCounts();
            if (status.pending > 0) retryTimer = setTimeout(flush, RETRY_MS);
        }
    })();
    return flushing;
}

const STOP = 'stop';

async function flushOnce() {
    const entries = (await db.all('outbox')).filter(e => e.status === 'pending').sort((a, b) => a.queuedAt - b.queuedAt);
    for (const e of entries) {
        if ((await pushEntry(e)) === STOP) return;
    }
}

async function pushEntry(e) {
    let lastModified = e.force ? null : e.baseLastModified;
    let content = e.content;
    let merged = false;

    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const data = { content, last_modified: lastModified };
            if (e.sendTitle !== undefined) data.title = e.sendTitle;
            const res = await withTimeout(apiFetch({ path: notePath(e.id), method: 'PUT', data, pnBypass: true }), WRITE_WAIT_MS);
            markOnline();
            await settle(e, content, res.last_modified, merged);
            return null;
        } catch (err) {
            if (isNetErr(err)) { markOffline(); return STOP; }
            const st = statusOf(err);
            if (st === 401) { setStatus({ signedOut: true }); return STOP; }
            if (err.code === 'conflict' || st === 409) {
                // Someone changed the note while this device was offline: combine both.
                const serverContent = err.data && err.data.server_blocks;
                const result = mergeNoteTabs(toTabs(e.baseContent), toTabs(e.content), toTabs(serverContent));
                if (result.conflicts.length === 0) {
                    content = { tabs: result.tabs };
                    lastModified = err.data && err.data.db_modified;
                    merged = true;
                    continue;
                }
                await locked(async () => {
                    const cur = await db.get('outbox', e.id);
                    if (!cur || cur.rev !== e.rev) { again = true; return; }
                    await db.put('outbox', e.id, { ...cur, status: 'conflict', serverTabs: toTabs(serverContent), dbModified: err.data && err.data.db_modified });
                });
                emit('pronb-offline-conflict', { noteId: e.id });
                return null;
            }
            if (st === 403 || st === 404) {
                // The note was deleted or this user lost edit access: nothing to sync to.
                await locked(() => db.del('outbox', e.id));
                await db.del('cache', notePath(e.id)).catch(() => {});
                emit('pronb-offline-dropped', { noteId: e.id, title: e.title, reason: st });
                return null;
            }
            return STOP; // server error: leave it queued and retry later
        }
    }
    return STOP;
}

async function settle(e, sentContent, lastModified, merged) {
    let stillPending = false;
    await locked(async () => {
        const cur = await db.get('outbox', e.id);
        if (cur && cur.status === 'pending' && cur.rev !== e.rev) {
            // More edits arrived while syncing. They were made on top of e.content.
            // Unmerged: the server now holds e.content, so build on the new stamp.
            // Merged: keep the old stamp so the next sync merges again with e.content as base.
            await db.put('outbox', e.id, {
                ...cur,
                baseContent: e.content,
                baseLastModified: merged ? e.baseLastModified : lastModified,
                force: false,
            });
            stillPending = true;
            again = true;
        } else {
            await db.del('outbox', e.id);
        }
    });
    await storeNote(e.id, e.sendTitle, sentContent, lastModified);
    emit('pronb-offline-synced', { noteId: e.id, lastModified, merged, content: sentContent, stillPending });
}

/** The unsynced version of a note that could not be merged automatically, if any. */
export async function getConflict(noteId) {
    if (!isActive()) return null;
    const entry = await db.get('outbox', noteId).catch(() => null);
    return entry && entry.status === 'conflict' ? entry : null;
}

/** Throw away this device's unsynced edits to a note. */
export function discard(noteId) {
    if (!isActive()) return Promise.resolve();
    return locked(() => db.del('outbox', noteId)).then(refreshCounts);
}

// --- Keeping a copy ---
async function cacheNet(path) {
    const data = await apiFetch({ path, pnBypass: true });
    await db.put('cache', path, { data, at: Date.now() });
    return data;
}

/** Everything in a workspace, in one request. False when this user can no longer see it. */
async function cacheWorkspace(id) {
    const started = Date.now();
    let bundle;
    try {
        bundle = await apiFetch({ path: `${NS}workspaces/${id}/bundle`, pnBypass: true });
    } catch (e) {
        if (statusOf(e) === 403 || statusOf(e) === 404) return false;
        throw e;
    }
    const at = Date.now();
    await db.putMany('cache', [
        [`${NS}notes?workspace_id=${id}`, { data: bundle.notes, at }],
        [`${NS}templates?workspace_id=${id}`, { data: bundle.templates, at }],
        ...bundle.contents.map(n => [notePath(n.id), { data: n, at }]),
    ], old => !!old && old.at > started); // saved or read while the bundle was on its way: newer
    return true;
}

let prefetching = null;
export function prefetchAll(force = false) {
    if (!isActive() || prefetching) return prefetching || Promise.resolve();
    const last = parseInt(ls.get(PREFETCH_KEY) || '0', 10);
    if (!force && Date.now() - last < PREFETCH_EVERY_MS) return Promise.resolve();

    prefetching = (async () => {
        const keep = new Set();
        const wsPath = `${NS}workspaces`;
        const workspaces = await cacheNet(wsPath);
        keep.add(wsPath);
        for (const ws of toKeep(workspaces || [])) {
            const listPath = `${NS}notes?workspace_id=${ws.id}`;
            let seen = true;
            try {
                seen = await cacheWorkspace(ws.id);
            } catch (e) {
                if (isNetErr(e)) throw e; // no connection: keep what there is, try again later
            }
            if (!seen) continue;
            keep.add(listPath);
            keep.add(`${NS}templates?workspace_id=${ws.id}`);
            const list = await db.get('cache', listPath);
            ((list && list.data) || []).forEach(n => keep.add(notePath(n.id)));
        }
        (await db.all('outbox')).forEach(e => keep.add(notePath(e.id)));
        // Forget notes and workspaces this user can no longer see or this device no longer keeps.
        for (const key of await db.keys('cache')) {
            if (!keep.has(key)) await db.del('cache', key);
        }
        markOnline();
        ls.set(PREFETCH_KEY, String(Date.now()));
    })().catch((e) => { if (isNetErr(e)) markOffline(); }).finally(() => { prefetching = null; });
    return prefetching;
}

// Store the page and its scripts and styles so the app opens with no connection.
async function cacheShell() {
    if (!('caches' in window)) return;
    const urls = new Set([window.location.href.split('#')[0]]);
    document.querySelectorAll('script[src], link[rel~="stylesheet"][href], link[rel~="icon"][href], link[rel="apple-touch-icon"][href], link[rel="manifest"][href]').forEach(el => {
        try {
            const u = new URL(el.src || el.href, window.location.href);
            if (u.origin === window.location.origin) urls.add(u.href);
        } catch (e) { /* bad URL */ }
    });
    // The app's on-demand parts (portal, big blocks, templates...), so they open offline too.
    ((window.pronbAppConfig && window.pronbAppConfig.chunks) || []).forEach(src => {
        try {
            const u = new URL(src, window.location.href);
            if (u.origin === window.location.origin) urls.add(u.href);
        } catch (e) { /* bad URL */ }
    });
    const cache = await caches.open(SHELL_CACHE);
    const old = await cache.keys();
    await Promise.all([...urls].map(u => fetch(u, { credentials: 'same-origin', cache: 'no-cache' })
        .then(r => (r.ok && !r.redirected ? cache.put(u, r) : null))
        .catch(() => {})));
    await Promise.all(old.filter(req => !urls.has(req.url)).map(req => cache.delete(req)));
}

function registerWorker() {
    if ('serviceWorker' in navigator) {
        return navigator.serviceWorker.register('/pronb-sw.js', { scope: window.location.pathname }).catch(() => {});
    }
    return Promise.resolve();
}

// --- Turning it on and off ---
export async function enable() {
    ls.set(OPT_KEY, '1');
    ls.del(DISMISS_KEY);
    setStatus({ active: true });
    startListeners();
    await registerWorker();
    await Promise.all([cacheShell().catch(() => {}), prefetchAll(true)]);
    await refreshCounts();
}

export async function pendingCount() {
    if (!isActive()) return 0;
    return (await db.all('outbox').catch(() => [])).length;
}

export async function disable() {
    ls.del(OPT_KEY);
    await wipeLocal();
    setStatus({ active: false, pending: 0, conflicts: [] });
}

async function wipeLocal() {
    clearTimeout(retryTimer);
    clearTimeout(flushTimer);
    await deleteDatabase(DB_NAME);
    if ('caches' in window) await caches.delete(SHELL_CACHE).catch(() => {});
    ls.del(PREFETCH_KEY);
    ls.del(RECENT_KEY);
}

// Copies kept for other people who used this browser on this site.
async function wipeOtherUsers() {
    if (indexedDB.databases) {
        const list = await indexedDB.databases().catch(() => []);
        await Promise.all(list
            .filter(d => d.name && d.name.indexOf(SITE_PREFIX) === 0 && d.name !== DB_NAME)
            .map(d => deleteDatabase(d.name)));
    }
    if ('caches' in window) {
        const shellPrefix = SITE_PREFIX.replace('pronb-offline-', 'pronb-shell-');
        const names = await caches.keys().catch(() => []);
        await Promise.all(names.filter(n => n.indexOf(shellPrefix) === 0 && n !== SHELL_CACHE).map(n => caches.delete(n)));
    }
}

let listening = false;
function startListeners() {
    if (listening) return;
    listening = true;
    window.addEventListener('online', () => { setStatus({ online: true }); scheduleFlush(0); prefetchAll(); });
    window.addEventListener('offline', markOffline);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && isActive()) { scheduleFlush(0); prefetchAll(); }
    });
}

export function init() {
    if (!supported()) return;
    if (!cfg.enabled) {
        // The site turned offline use off: remove anything this device kept.
        if (ls.get(OPT_KEY) || ls.get(PREFETCH_KEY)) { ls.del(OPT_KEY); wipeLocal(); }
        return;
    }
    wipeOtherUsers().catch(() => {});
    if (!isActive()) return;
    setStatus({ active: true });
    startListeners();
    registerWorker();
    refreshCounts().then(() => flush());
    cacheShell().catch(() => {});
    prefetchAll();
}
