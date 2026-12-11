/** Web address helpers shared by the Links block and bookmark import. */

/** A typed address as a safe http(s) URL, or '' if it isn't one. */
export const normalizeUrl = (raw) => {
    let v = String(raw || '').trim();
    if (!v) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v.replace(/^\/+/, '');
    try {
        const u = new URL(v);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
        if (!u.hostname || u.hostname.indexOf('.') === -1 && u.hostname !== 'localhost') return '';
        return u.href;
    } catch (e) {
        return '';
    }
};

export const domainOf = (url) => {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; }
};
