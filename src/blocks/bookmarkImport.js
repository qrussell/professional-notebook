/**
 * Bookmark import for the Links block. Reads the HTML file every browser exports
 * (Chrome, Edge, Firefox and Safari all use the old Netscape bookmark format) or a
 * pasted list of addresses, entirely in the browser: nothing is uploaded.
 */
import { normalizeUrl, domainOf } from './urls';

export const MAX_IMPORT = 500;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Top-level browser folders that say nothing about the links inside them.
const ROOT_FOLDERS = [
    'bookmarks', 'bookmarks bar', 'bookmarks toolbar', 'bookmarks menu', 'favorites', 'favourites',
    'favorites bar', 'favourites bar', 'other bookmarks', 'mobile bookmarks', 'other favorites', 'reading list',
];
const isRootFolder = (name) => ROOT_FOLDERS.includes(String(name || '').trim().toLowerCase());

const dateFromEpoch = (v) => {
    const n = Number(v);
    if (!n || n < 0) return '';
    // Browsers write seconds; a few tools write milliseconds or microseconds.
    const ms = n > 1e14 ? n / 1000 : n > 1e11 ? n : n * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

/** The folder names around a link, outermost first, without the browser's own top folders. */
const folderPath = (a) => {
    const names = [];
    for (let el = a.parentElement; el; el = el.parentElement) {
        if (el.tagName === 'DL') {
            let h = el.previousElementSibling;
            while (h && h.tagName === 'P') h = h.previousElementSibling;
            if (h && h.tagName === 'H3') names.unshift(h.textContent.trim());
        }
    }
    return names.filter(n => n && !isRootFolder(n));
};

/** Links in a browser bookmarks export: [{url, title, folder, addedAt}]. */
export const parseBookmarksHtml = (html) => {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    const out = [];
    doc.querySelectorAll('a[href]').forEach((a) => {
        const url = normalizeUrl(a.getAttribute('href'));
        if (!url) return;
        const path = folderPath(a);
        out.push({
            url,
            title: (a.textContent || '').trim().slice(0, 300) || domainOf(url),
            folder: path.length ? path[path.length - 1].slice(0, 100) : '',
            addedAt: dateFromEpoch(a.getAttribute('add_date')),
        });
    });
    return out;
};

/** Links in pasted text, one per line: "https://site.com Optional title" or "Title - site.com". */
export const parseBookmarksText = (text) => {
    const out = [];
    String(text || '').split(/\r?\n/).forEach((line) => {
        const m = line.match(/(https?:\/\/[^\s<>"']+|(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s<>"']*)?)/i);
        if (!m) return;
        const url = normalizeUrl(m[1].replace(/[),.;]+$/, ''));
        if (!url) return;
        const rest = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[1].length)).replace(/^[\s\-–—:|•*]+|[\s\-–—:|]+$/g, '').trim();
        out.push({ url, title: rest.slice(0, 300) || domainOf(url), folder: '', addedAt: '' });
    });
    return out;
};

const urlKey = (url) => String(url || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').toLowerCase();

/** Drops links already in the block, and repeats within the import. */
export const withoutDuplicates = (found, existing) => {
    const seen = new Set((existing || []).map(i => urlKey(i.url)));
    const fresh = [];
    let dupes = 0;
    found.forEach((l) => {
        const k = urlKey(l.url);
        if (seen.has(k)) { dupes++; return; }
        seen.add(k);
        fresh.push(l);
    });
    return { fresh, dupes };
};
