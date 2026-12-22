/* Professional Notebook service worker. professional-notebook.php serves it at pronb-sw.js and fills in the offline setting below. */
const PRONB_OFFLINE = __PRONB_OFFLINE__;
const NAV_WAIT_MS = 4000;

async function pnShellCaches() {
    return (await caches.keys()).filter((n) => n.indexOf('pronb-shell-') === 0);
}

async function pnWipe() {
    await Promise.all((await pnShellCaches()).map((n) => caches.delete(n)));
    if (self.indexedDB && indexedDB.databases) {
        const dbs = await indexedDB.databases();
        dbs.filter((d) => d.name && d.name.indexOf('pronb-offline-') === 0).forEach((d) => indexedDB.deleteDatabase(d.name));
    }
}

// Put into a stored copy only while it still exists (a logout may have just wiped it).
async function pnRefresh(name, key, res) {
    if (await caches.has(name)) await (await caches.open(name)).put(key, res);
}

// The installed app opens the page with ?pronb_app=1, a browser tab without it. Either stored copy will do.
function pnOtherAddress(address) {
    const url = new URL(address);
    if (url.searchParams.has('pronb_app')) url.searchParams.delete('pronb_app');
    else url.searchParams.set('pronb_app', '1');
    return url.href;
}

async function pnFromShell(request) {
    for (const name of await pnShellCaches()) {
        const hit = await (await caches.open(name)).match(request, { ignoreVary: true });
        if (hit) return { hit, name };
    }
    return null;
}

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => {
    e.waitUntil((PRONB_OFFLINE ? Promise.resolve() : pnWipe()).then(() => clients.claim()));
});

self.addEventListener('fetch', (e) => {
    if (!PRONB_OFFLINE) return;
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;

    if (req.mode === 'navigate') {
        e.respondWith((async () => {
            const network = fetch(req);
            const stored = await pnFromShell(req) || await pnFromShell(pnOtherAddress(req.url));
            if (!stored) return network;
            // Network first; a missing or slow network gets the stored copy.
            const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_WAIT_MS));
            try {
                const res = await Promise.race([network, timeout]);
                if (res) {
                    if (res.headers.get('X-PRONB-Offline') === 'wipe') await pnWipe();
                    else if (res.ok && !res.redirected && res.type === 'basic') pnRefresh(stored.name, req.url, res.clone());
                    return res;
                }
                network.then((r) => {
                    if (r.ok && !r.redirected && r.type === 'basic' && r.headers.get('X-PRONB-Offline') !== 'wipe') return pnRefresh(stored.name, req.url, r);
                }).catch(() => {});
            } catch (err) { /* offline */ }
            return stored.hit;
        })());
        return;
    }

    if (url.pathname.indexOf('/wp-content/') !== -1 || url.pathname.indexOf('/wp-includes/') !== -1) {
        e.respondWith((async () => {
            const stored = await pnFromShell(req);
            if (!stored) return fetch(req);
            // Versioned files: the stored copy is good. Refresh it in the background.
            e.waitUntil(fetch(req).then((r) => { if (r.ok) return pnRefresh(stored.name, req, r); }).catch(() => {}));
            return stored.hit;
        })());
    }
});
