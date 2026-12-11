/**
 * Photos block: a grid of private photos (shrunk on this device before
 * upload) and links to shared albums kept elsewhere (Google Photos, iCloud,
 * OneDrive). Tap a photo to see it large. People who can edit the note can add,
 * caption, reorder and remove photos while viewing it.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useRef, useEffect } from '@wordpress/element';
import { Sheet } from '../components/ui';
import { newId } from './lists';
import { mediaUrl, shrinkPhoto, uploadMedia, mediaEnabled } from './media';

const isHttpUrl = (v) => /^https?:\/\/[^\s]+\.[^\s]+/i.test(v);
const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };

const Lightbox = ({ items, index, onClose, onIndex, canEdit, onCaption, onMove, onRemove }) => {
    const photos = items.filter(i => i.kind !== 'album');
    const item = photos[index];
    const [caption, setCaption] = useState(item ? item.caption || '' : '');
    useEffect(() => { setCaption(item ? item.caption || '' : ''); }, [item && item.id]);
    useEffect(() => {
        const onKey = (e) => {
            if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
            if (e.key === 'ArrowRight') onIndex(Math.min(photos.length - 1, index + 1));
            if (e.key === 'ArrowLeft') onIndex(Math.max(0, index - 1));
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [index, photos.length]);
    if (!item) return null;
    return (
        <Sheet title={sprintf(__('Photo %1$d of %2$d', 'professional-notebook'), index + 1, photos.length)} onClose={onClose} wide className="pn-lightbox">
            <div className="pn-lightbox-stage">
                <img src={mediaUrl(item.mediaId)} alt={item.caption || ''} />
                {index > 0 && <button type="button" className="pn-lightbox-nav is-prev" onClick={() => onIndex(index - 1)} aria-label={__('Previous photo', 'professional-notebook')}>‹</button>}
                {index < photos.length - 1 && <button type="button" className="pn-lightbox-nav is-next" onClick={() => onIndex(index + 1)} aria-label={__('Next photo', 'professional-notebook')}>›</button>}
            </div>
            {canEdit ? (
                <div className="pn-lightbox-edit">
                    <input className="pn-input" type="text" value={caption} maxLength={300} placeholder={__('Add a caption', 'professional-notebook')} aria-label={__('Caption', 'professional-notebook')}
                        onChange={(e) => setCaption(e.target.value)} onBlur={() => caption !== (item.caption || '') && onCaption(item.id, caption)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onCaption(item.id, caption); } }} />
                </div>
            ) : item.caption && <p className="pn-lightbox-caption">{item.caption}</p>}
            <div className="pn-form-actions pn-lightbox-actions">
                <a className="pn-btn" href={mediaUrl(item.mediaId, 'full', true)}>{__('Download', 'professional-notebook')}</a>
                {canEdit && <button type="button" className="pn-btn" onClick={() => onMove(item.id, -1)} disabled={index === 0}>{__('Move Left', 'professional-notebook')}</button>}
                {canEdit && <button type="button" className="pn-btn" onClick={() => onMove(item.id, 1)} disabled={index === photos.length - 1}>{__('Move Right', 'professional-notebook')}</button>}
                {canEdit && <button type="button" className="pn-btn pn-btn-danger" onClick={() => onRemove(item.id)}>{__('Remove', 'professional-notebook')}</button>}
            </div>
        </Sheet>
    );
};

const AlbumForm = ({ onSave, onCancel }) => {
    const [url, setUrl] = useState('');
    const [name, setName] = useState('');
    const [error, setError] = useState('');
    const submit = (e) => {
        e.preventDefault();
        const u = url.trim();
        if (!isHttpUrl(u)) { setError(__('Paste the album\'s web address, starting with https://', 'professional-notebook')); return; }
        onSave({ url: u, name: name.trim() || hostOf(u) });
    };
    return (
        <form className="pn-form" onSubmit={submit}>
            <p className="pn-search-note">{__('Big collections can stay where they are: paste the share link of a Google Photos, iCloud or OneDrive album. Only the link is stored here.', 'professional-notebook')}</p>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-album-url">{__('Album link', 'professional-notebook')}</label>
                <input id="pn-album-url" className="pn-input" type="url" inputMode="url" value={url} onChange={(e) => { setUrl(e.target.value); setError(''); }} placeholder="https://" autoFocus />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-album-name">{__('Name (optional)', 'professional-notebook')}</label>
                <input id="pn-album-name" className="pn-input" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={__('e.g. Summer trip 2026', 'professional-notebook')} />
            </div>
            {error && <span className="pn-field-error" role="alert">{error}</span>}
            <div className="pn-form-actions">
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{__('Add Album', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const PhotosBlock = ({ block, updateBlock, isEditMode, canEdit = true, workspaceId, noteId }) => {
    const items = Array.isArray(block.items) ? block.items : [];
    const photos = items.filter(i => i.kind !== 'album');
    const albums = items.filter(i => i.kind === 'album');
    const [open, setOpen] = useState(null);
    const [addingAlbum, setAddingAlbum] = useState(false);
    const [progress, setProgress] = useState(null);
    const [error, setError] = useState('');
    const inputRef = useRef(null);
    // Uploads finish one by one; keep the newest list so none is lost.
    const itemsRef = useRef(items);
    itemsRef.current = items;

    const save = (next) => { itemsRef.current = next; updateBlock(block.id, { items: next }); };

    const addPhotos = async (fileList) => {
        const files = Array.from(fileList || []).filter(f => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name));
        if (!files.length) return;
        setError('');
        const failed = [];
        for (let i = 0; i < files.length; i++) {
            setProgress(sprintf(__('Adding photo %1$d of %2$d…', 'professional-notebook'), i + 1, files.length));
            try {
                const shrunk = await shrinkPhoto(files[i]);
                const rec = await uploadMedia({ file: shrunk.file, thumb: shrunk.thumb, workspaceId, noteId, kind: 'photo' });
                save([...itemsRef.current, { id: newId('photo'), kind: 'photo', mediaId: rec.id, caption: '', w: rec.w, h: rec.h }]);
            } catch (err) {
                failed.push(files[i].name);
                setError(err && err.message && err.message !== 'decode' ? err.message : sprintf(__('"%s" could not be read on this device. Try a JPEG or PNG.', 'professional-notebook'), files[i].name));
                if (err && err.code === 'pronb_quota') break;
            }
        }
        setProgress(null);
    };

    const remove = (id) => {
        if (!window.confirm(__('Remove this photo from the note?', 'professional-notebook'))) return;
        const next = items.filter(i => i.id !== id);
        save(next);
        const left = next.filter(i => i.kind !== 'album').length;
        if (!left) setOpen(null); else if (open >= left) setOpen(left - 1);
    };
    const move = (id, delta) => {
        const list = [...photos];
        const at = list.findIndex(i => i.id === id);
        const to = at + delta;
        if (at < 0 || to < 0 || to >= list.length) return;
        [list[at], list[to]] = [list[to], list[at]];
        save([...list, ...albums]);
        setOpen(to);
    };
    const caption = (id, text) => save(items.map(i => i.id === id ? { ...i, caption: text } : i));

    const heading = (block.title || '').trim() || __('Photos', 'professional-notebook');

    return (
        <div className="pn-org-block pn-photos-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder={__('Photos', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}

            {items.length === 0 && (
                <p className="pn-org-empty">{canEdit ? (mediaEnabled() ? __('No photos yet. Add site photos, receipts or project progress. Photos are shrunk on this device and only members can see them.', 'professional-notebook') : __('No photos yet. Adding photos is turned off on this site; you can still link to an album.', 'professional-notebook')) : __('No photos yet.', 'professional-notebook')}</p>
            )}

            {photos.length > 0 && (
                <div className="pn-photo-grid">
                    {photos.map((p, index) => (
                        <button type="button" key={p.id} className="pn-photo" onClick={() => setOpen(index)} aria-label={p.caption || sprintf(__('Photo %d', 'professional-notebook'), index + 1)}>
                            <img src={mediaUrl(p.mediaId, 'thumb')} alt="" loading="lazy" onError={(e) => e.currentTarget.parentNode.classList.add('is-missing')} />
                            {p.caption && <span className="pn-photo-cap">{p.caption}</span>}
                        </button>
                    ))}
                </div>
            )}

            {albums.length > 0 && (
                <ul className="pn-album-list">
                    {albums.map(a => (
                        <li key={a.id} className="pn-album">
                            <a href={a.url} target="_blank" rel="noopener noreferrer">
                                <span className="pn-album-icon" aria-hidden="true">🖼️</span>
                                <span className="pn-org-main"><span className="pn-org-name">{a.name || hostOf(a.url)}</span><span className="pn-org-meta">{hostOf(a.url)} ↗</span></span>
                            </a>
                            {canEdit && <button type="button" className="pn-icon-btn" onClick={() => { if (window.confirm(__('Remove this album link?', 'professional-notebook'))) save(items.filter(i => i.id !== a.id)); }} aria-label={__('Remove album link', 'professional-notebook')}>✕</button>}
                        </li>
                    ))}
                </ul>
            )}

            {progress && <p className="pn-upload-progress" role="status">{progress}</p>}
            {error && <p className="pn-field-error" role="alert">{error}</p>}

            {canEdit && (
                <div className="pn-org-add-row pn-hide-print">
                    {mediaEnabled() && <button type="button" className="pn-org-add" onClick={() => inputRef.current && inputRef.current.click()} disabled={!!progress}>+ {__('Add Photos', 'professional-notebook')}</button>}
                    <button type="button" className="pn-org-add" onClick={() => setAddingAlbum(true)}>+ {__('Album Link', 'professional-notebook')}</button>
                    <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => { const f = e.target.files; addPhotos(f).then(() => { if (inputRef.current) inputRef.current.value = ''; }); }} />
                </div>
            )}

            {open !== null && (
                <Lightbox items={items} index={open} onIndex={setOpen} onClose={() => setOpen(null)} canEdit={canEdit}
                    onCaption={caption} onMove={move} onRemove={remove} />
            )}
            {addingAlbum && (
                <Sheet title={__('Add Album Link', 'professional-notebook')} onClose={() => setAddingAlbum(false)}>
                    <AlbumForm onCancel={() => setAddingAlbum(false)} onSave={(a) => { save([...items, { id: newId('album'), kind: 'album', ...a }]); setAddingAlbum(false); }} />
                </Sheet>
            )}
        </div>
    );
};

export default PhotosBlock;
