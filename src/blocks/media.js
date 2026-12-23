/**
 * Private photos and files: links to the members-only file address, photo
 * shrinking in the browser, and upload. Nothing here talks to another site.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

const config = () => window.pronbAppConfig || {};

/** Members-only address of a stored file. */
export const mediaUrl = (id, size = 'full', download = false) => {
    const base = config().mediaUrl || '/';
    const sep = base.indexOf('?') === -1 ? '?' : '&';
    return `${base}${sep}pronb_media=${encodeURIComponent(id)}&size=${size === 'thumb' ? 'thumb' : 'full'}${download ? '&dl=1' : ''}`;
};

export const PHOTO_PX = 2048;
export const THUMB_PX = 400;

let webpOk = null;
const canWebp = () => {
    if (webpOk === null) {
        try { webpOk = document.createElement('canvas').toDataURL('image/webp').indexOf('data:image/webp') === 0; } catch (e) { webpOk = false; }
    }
    return webpOk;
};

const loadImage = (file) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, done: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
});

const draw = (img, maxPx, type, quality) => new Promise((resolve) => {
    const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    canvas.toBlob((blob) => resolve({ blob, w, h }), type, quality);
});

/**
 * Shrink a photo to 2048 px and make a 400 px thumbnail. Re-encoding also drops
 * the photo's hidden details (EXIF), including where it was taken.
 */
export const shrinkPhoto = async (file) => {
    const { img, done } = await loadImage(file);
    try {
        const type = canWebp() ? 'image/webp' : 'image/jpeg';
        const ext = type === 'image/webp' ? 'webp' : 'jpg';
        const full = await draw(img, PHOTO_PX, type, 0.8);
        const thumb = await draw(img, THUMB_PX, type, 0.75);
        const base = (file.name || 'photo').replace(/\.[^.]+$/, '').slice(0, 80) || 'photo';
        return { file: new File([full.blob], `${base}.${ext}`, { type }), thumb: new File([thumb.blob], `thumb.${ext}`, { type }), w: full.w, h: full.h };
    } finally {
        done();
    }
};

/** Upload one file. Returns the stored file's record { id, name, mime, size, w, h }. */
export const uploadMedia = ({ file, thumb, workspaceId, noteId, kind }) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return Promise.reject(new Error(__('You are offline. Photos and files can be added when you are back online.', 'professional-notebook')));
    }
    const body = new FormData();
    body.append('workspace_id', workspaceId);
    if (noteId) body.append('note_id', noteId);
    body.append('kind', kind);
    body.append('file', file, file.name);
    if (thumb) body.append('thumb', thumb, thumb.name);
    return apiFetch({ path: '/professional-notebook/v1/media', method: 'POST', body });
};

/** Send one file for an item of a Requested Documents block. */
export const sendDocument = ({ file, noteId, item }) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return Promise.reject(new Error(__('You are offline. Documents can be sent when you are back online.', 'professional-notebook')));
    }
    const body = new FormData();
    body.append('item', item);
    body.append('file', file, file.name);
    return apiFetch({ path: `/professional-notebook/v1/notes/${noteId}/documents`, method: 'POST', body });
};

export const formatSize = (bytes) => {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
};

/** False when the site has turned off photo and file storage (Settings > Professional Notebook). */
export const mediaEnabled = () => String((window.pronbAppConfig || {}).mediaEnabled ?? '1') === '1';

/** "12 MB of 500 MB used" with a bar, for the workspace's managers. */
export const StorageUsage = ({ workspaceId }) => {
    const [u, setU] = useState(null);
    useEffect(() => { apiFetch({ path: `/professional-notebook/v1/media/usage?workspace_id=${workspaceId}` }).then(setU).catch(() => setU(null)); }, [workspaceId]);
    if (!u || !mediaEnabled()) return null;
    const pct = u.quota > 0 ? Math.min(100, Math.round((u.used / u.quota) * 100)) : 0;
    return (
        <div className="pn-storage">
            <strong>{__('Photos and files', 'professional-notebook')}</strong>{' '}
            {u.quota > 0
                ? sprintf(__('%1$s of %2$s used', 'professional-notebook'), formatSize(u.used), formatSize(u.quota))
                : sprintf(__('%s used', 'professional-notebook'), formatSize(u.used))}
            {u.quota > 0 && <div className="pn-storage-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>}
        </div>
    );
};
