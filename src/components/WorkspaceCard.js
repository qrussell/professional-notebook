/**
 * Workspace card: logo, a short "about" line, members and pinned notes, at the
 * top of the workspace. The workspace owner and Managers edit it. A logo is an emoji or
 * a picture shrunk here to 256 px before it is sent.
 * Professional Notebook: shared workspaces also show their contact card and, when the
 * card has no logo of its own, the logo chosen in the owner portal (brand_logo).
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

export const MAX_PINNED = 6;
const LOGO_PX = 256;
const QUICK_EMOJI = ['🏠', '🏢', '💼', '🔑', '📁', '⭐', '❤️', '🌳', '🌻', '📚', '✈️', '🎉'];

/** Logo: a picture, an emoji, or the workspace's first letter. */
export const WorkspaceLogo = ({ logo, name, size = 40, className = '' }) => {
    const style = { width: size, height: size, fontSize: Math.round(size * 0.55) };
    if (logo && (logo.indexOf('data:image/') === 0 || /^https?:\/\//.test(logo))) {
        return <img className={`pn-logo pn-logo-img ${className}`} src={logo} alt="" style={style} />;
    }
    const letter = (name || '?').trim().charAt(0).toUpperCase() || '?';
    return <span className={`pn-logo ${logo ? 'pn-logo-emoji' : 'pn-logo-letter'} ${className}`} style={style} aria-hidden="true">{logo || letter}</span>;
};

/** Shrink and square-crop a picture file to a data URL (WebP, else JPEG). */
export const shrinkLogo = (file) => new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('type')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const out = Math.min(LOGO_PX, side);
        const canvas = document.createElement('canvas');
        canvas.width = out; canvas.height = out;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, out, out);
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
        URL.revokeObjectURL(url);
        let data = canvas.toDataURL('image/webp', 0.85);
        if (data.indexOf('data:image/webp') !== 0) data = canvas.toDataURL('image/jpeg', 0.85);
        resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load')); };
    img.src = url;
});

const EditCardSheet = ({ workspace, card, notes, folders, onClose, onSaved }) => {
    const [logo, setLogo] = useState(card.logo || '');
    const [about, setAbout] = useState(card.about || '');
    const [pinned, setPinned] = useState(card.pinned.map(p => Number(p.id)));
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const fileRef = useRef(null);
    const isPicture = logo.indexOf('data:image/') === 0;

    const pickFile = (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        setError('');
        shrinkLogo(file).then(setLogo).catch(() => setError(__('That picture could not be used. Try a PNG, JPEG or WebP image.', 'professional-notebook')));
    };

    const togglePin = (id) => {
        if (pinned.includes(id)) setPinned(pinned.filter(p => p !== id));
        else if (pinned.length < MAX_PINNED) setPinned([...pinned, id]);
    };

    const save = (e) => {
        e.preventDefault();
        setSaving(true);
        setError('');
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/card`, method: 'PUT', data: { logo, about, pinned } })
            .then((c) => { setSaving(false); onSaved(c); })
            .catch((err) => { setSaving(false); setError(err.message || __('Could not save the card.', 'professional-notebook')); });
    };

    return (
        <Sheet title={__('Edit Workspace Card', 'professional-notebook')} onClose={onClose}>
            <form className="pn-form" onSubmit={save}>
                <div className="pn-field">
                    <span className="pn-label">{__('Logo', 'professional-notebook')}</span>
                    <div className="pn-logo-edit">
                        <WorkspaceLogo logo={logo} name={workspace.name} size={64} />
                        <div className="pn-logo-actions">
                            <button type="button" className="pn-btn" onClick={() => fileRef.current && fileRef.current.click()}>{__('Upload picture', 'professional-notebook')}</button>
                            {logo && <button type="button" className="pn-btn" onClick={() => setLogo('')}>{__('Remove', 'professional-notebook')}</button>}
                            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={pickFile} />
                        </div>
                    </div>
                    <div className="pn-emoji-row" role="group" aria-label={__('Pick an emoji', 'professional-notebook')}>
                        {QUICK_EMOJI.map(em => (
                            <button type="button" key={em} className={`pn-emoji-btn ${logo === em ? 'is-on' : ''}`} onClick={() => setLogo(em)} aria-pressed={logo === em}>{em}</button>
                        ))}
                    </div>
                    <input className="pn-input" type="text" maxLength={8} value={isPicture ? '' : logo} onChange={(e) => setLogo(e.target.value)}
                        placeholder={__('Or type any emoji', 'professional-notebook')} aria-label={__('Emoji logo', 'professional-notebook')} />
                    <p className="pn-search-note">{__('Pictures are shrunk to 256 px on this device and only members can see them.', 'professional-notebook')}</p>
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-card-about">{__('About', 'professional-notebook')}</label>
                    <textarea id="pn-card-about" className="pn-input" rows={2} maxLength={200} value={about} onChange={(e) => setAbout(e.target.value)}
                        placeholder={__('e.g. Your purchase of 12 Oak Lane. Key papers are pinned below.', 'professional-notebook')} />
                </div>
                <div className="pn-field">
                    <span className="pn-label">{sprintf(__('Pinned notes (%1$d of %2$d)', 'professional-notebook'), pinned.length, MAX_PINNED)}</span>
                    {notes.length === 0 ? <p className="pn-search-note">{__('Add some notes first, then pin the ones everyone needs.', 'professional-notebook')}</p> : (
                        <div className="pn-pin-pick">
                            {folders.map(f => {
                                const inFolder = notes.filter(n => Number(n.parent_id) === Number(f.id));
                                if (!inFolder.length) return null;
                                return (
                                    <fieldset key={f.id}>
                                        <legend>📁 {f.title}</legend>
                                        {inFolder.map(n => {
                                            const on = pinned.includes(Number(n.id));
                                            return (
                                                <label key={n.id} className="pn-pin-opt">
                                                    <input type="checkbox" checked={on} disabled={!on && pinned.length >= MAX_PINNED} onChange={() => togglePin(Number(n.id))} />
                                                    <span>{n.title}</span>
                                                </label>
                                            );
                                        })}
                                    </fieldset>
                                );
                            })}
                        </div>
                    )}
                </div>
                {error && <p className="pn-field-error" role="alert">{error}</p>}
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onClose}>{__('Cancel', 'professional-notebook')}</button>
                    <button type="submit" className="pn-btn pn-btn-primary" disabled={saving}>{saving ? __('Saving...', 'professional-notebook') : __('Save Card', 'professional-notebook')}</button>
                </div>
            </form>
        </Sheet>
    );
};

const telHref = (phone) => {
    const n = String(phone || '').replace(/[^\d+]/g, '');
    return n.length >= 3 ? `tel:${n}` : '';
};
const webHref = (url) => (/^https?:\/\//i.test(url || '') ? url : '');

/** The contact person of a shared workspace with Call, Email and Website buttons. */
export const ContactActions = ({ card }) => {
    if (!card || !(card.person_name || card.business_name)) return null;
    const name = card.person_name || card.business_name;
    const sub = [card.title, card.person_name ? card.business_name : ''].filter(Boolean).join(', ');
    const tel = telHref(card.phone);
    const mail = card.email && /@/.test(card.email) ? `mailto:${card.email}` : '';
    const web = webHref(card.website);
    return (
        <div className="pn-contact">
            <div className="pn-contact-who">
                {card.photo ? <img className="pn-contact-photo" src={card.photo} alt="" width="44" height="44" />
                    : <span className="pn-contact-photo pn-contact-initial" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>}
                <div className="pn-contact-text">
                    <div className="pn-contact-name">{name}</div>
                    {sub && <div className="pn-contact-sub">{sub}</div>}
                </div>
            </div>
            {(tel || mail || web) && (
                <div className="pn-contact-actions">
                    {/* translators: %s: the contact person's name */}
                    {tel && <a className="pn-contact-btn" href={tel} aria-label={sprintf(__('Call %s', 'professional-notebook'), name)}><span aria-hidden="true">📞</span> {__('Call', 'professional-notebook')}</a>}
                    {/* translators: %s: the contact person's name */}
                    {mail && <a className="pn-contact-btn" href={mail} aria-label={sprintf(__('Email %s', 'professional-notebook'), name)}><span aria-hidden="true">✉️</span> {__('Email', 'professional-notebook')}</a>}
                    {web && <a className="pn-contact-btn" href={web} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">🌐</span> {__('Website', 'professional-notebook')}</a>}
                </div>
            )}
        </div>
    );
};

/** The card at the top of the workspace. */
export const WorkspaceCard = ({ workspace, canManage, items, onOpenNote, onLogoChange, editRequest }) => {
    const [card, setCard] = useState(null);
    const [isEditing, setIsEditing] = useState(false);

    useEffect(() => {
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/card` }).then(setCard).catch(() => setCard(null));
    }, [workspace.id]);

    // The workspace menu can open the editor too.
    useEffect(() => { if (editRequest && card) setIsEditing(true); }, [editRequest]);

    if (!card) return null;
    const folders = items.filter(i => Number(i.parent_id) === 0);
    const notes = items.filter(i => Number(i.parent_id) !== 0);
    const empty = !card.logo && !card.about && card.pinned.length === 0;
    const shownMembers = card.members.slice(0, 8);
    const isShared = workspace.kind === 'shared';
    const coverStyle = card.cover ? { backgroundImage: `url("${encodeURI(card.cover)}")` } : undefined;

    return (
        <section className={`pn-ws-card ${isShared ? 'is-shared' : ''}`} aria-label={__('Workspace card', 'professional-notebook')}>
            {isShared && <div className={`pn-ws-card-cover ${card.cover ? 'has-image' : ''}`} style={coverStyle} aria-hidden="true" />}
            <div className="pn-ws-card-top">
                <WorkspaceLogo logo={card.logo || card.brand_logo} name={workspace.name} size={52} />
                <div className="pn-ws-card-text">
                    <h2 className="pn-ws-card-name">{workspace.name}</h2>
                    {card.about && <p className="pn-ws-card-about">{card.about}</p>}
                    <div className="pn-ws-card-members" aria-label={__('Members', 'professional-notebook')}>
                        {shownMembers.map(m => <span key={m.id} className="pn-member-chip" title={m.name}>{m.name}</span>)}
                        {card.members.length > shownMembers.length && <span className="pn-member-chip pn-member-more">{sprintf(__('+%d more', 'professional-notebook'), card.members.length - shownMembers.length)}</span>}
                    </div>
                </div>
                {canManage && (
                    <button type="button" className="pn-btn pn-ws-card-edit" onClick={() => setIsEditing(true)}>
                        {empty ? __('Set up card', 'professional-notebook') : __('Edit', 'professional-notebook')}
                    </button>
                )}
            </div>
            {card.contact && <div className="pn-ws-card-contact"><ContactActions card={card.contact} /></div>}
            {card.pinned.length > 0 && (
                <div className="pn-ws-card-pins" aria-label={__('Pinned notes', 'professional-notebook')}>
                    {card.pinned.map(p => (
                        <button type="button" key={p.id} className="pn-pin" onClick={() => onOpenNote(p.id, p.parent_id)}>
                            <span aria-hidden="true">📌</span> {p.title}
                        </button>
                    ))}
                </div>
            )}
            {isEditing && (
                <EditCardSheet workspace={workspace} card={card} notes={notes} folders={folders}
                    onClose={() => setIsEditing(false)}
                    onSaved={(c) => { setCard(c); setIsEditing(false); if (onLogoChange) onLogoChange(c.logo || c.brand_logo); }} />
            )}
        </section>
    );
};
