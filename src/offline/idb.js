// Minimal IndexedDB key-value helper: one database per site + user, two stores.
const STORES = ['cache', 'outbox'];
const dbs = {};

function open(name) {
    if (!dbs[name]) {
        dbs[name] = new Promise((resolve, reject) => {
            const req = indexedDB.open(name, 1);
            req.onupgradeneeded = () => STORES.forEach(s => {
                if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
            });
            req.onsuccess = () => {
                const db = req.result;
                // Let a wipe (deleteDatabase) from another tab or the service worker go through.
                db.onversionchange = () => { db.close(); delete dbs[name]; };
                resolve(db);
            };
            req.onerror = () => { delete dbs[name]; reject(req.error); };
            req.onblocked = () => { delete dbs[name]; reject(new Error('IndexedDB blocked')); };
        });
    }
    return dbs[name];
}

function run(name, store, mode, fn) {
    return open(name).then(db => new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const result = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    }));
}

export const idb = (name) => ({
    get: (store, key) => run(name, store, 'readonly', s => s.get(key)),
    put: (store, key, value) => run(name, store, 'readwrite', s => { s.put(value, key); }),
    // [[key, value], …] in one go; keep(old, key) true leaves what is stored alone.
    putMany: (store, pairs, keep) => run(name, store, 'readwrite', s => {
        pairs.forEach(([key, value]) => {
            const got = s.get(key);
            got.onsuccess = () => { if (!keep || !keep(got.result, key)) s.put(value, key); };
        });
    }),
    del: (store, key) => run(name, store, 'readwrite', s => { s.delete(key); }),
    keys: (store) => run(name, store, 'readonly', s => s.getAllKeys()),
    all: (store) => run(name, store, 'readonly', s => s.getAll()),
});

export function deleteDatabase(name) {
    if (dbs[name]) {
        dbs[name].then(db => db.close()).catch(() => {});
        delete dbs[name];
    }
    return new Promise(resolve => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
}
