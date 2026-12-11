/**
 * Contacts block: the people a client may need to reach: their account manager, support, the office. Each contact
 * has one-tap Call, Text, Email and Map buttons. People who can edit the note can
 * add, edit, reorder and delete contacts while viewing it.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, ActionMenu, useIsMobile } from '../components/ui';
import { newId } from './lists';

/** Digits and dial characters only, for tel: and sms: links. */
export const dialable = (phone) => String(phone || '').replace(/[^0-9+*#,;]/g, '');
const isEmail = (v) => /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v);
export const mapsUrl = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

const FIELDS = ['name', 'role', 'phone', 'email', 'address', 'note'];

const ContactForm = ({ contact, onSave, onCancel, onDelete }) => {
    const [v, setV] = useState(() => FIELDS.reduce((acc, f) => ({ ...acc, [f]: (contact && contact[f]) || '' }), {}));
    const [error, setError] = useState('');
    const set = (f) => (e) => { setV({ ...v, [f]: e.target.value }); setError(''); };

    const submit = (e) => {
        e.preventDefault();
        const out = FIELDS.reduce((acc, f) => ({ ...acc, [f]: v[f].trim() }), {});
        if (!out.name && !out.phone && !out.email) { setError(__('Add at least a name, a phone number or an email address.', 'professional-notebook')); return; }
        if (out.email && !isEmail(out.email)) { setError(__('That email address does not look right.', 'professional-notebook')); return; }
        onSave(out);
    };

    const field = (f, label, props = {}) => (
        <div className="pn-field">
            <label className="pn-label" htmlFor={`pn-contact-${f}`}>{label}</label>
            <input id={`pn-contact-${f}`} className="pn-input" type="text" value={v[f]} onChange={set(f)} {...props} />
        </div>
    );

    return (
        <form className="pn-form" onSubmit={submit}>
            {field('name', __('Name', 'professional-notebook'), { autoFocus: !contact, placeholder: __('e.g. Dr. Patel', 'professional-notebook') })}
            {field('role', __('Who they are (optional)', 'professional-notebook'), { placeholder: __('e.g. Account manager, Support, Front desk', 'professional-notebook') })}
            {field('phone', __('Phone', 'professional-notebook'), { type: 'tel', inputMode: 'tel', autoComplete: 'off' })}
            {field('email', __('Email', 'professional-notebook'), { type: 'email', inputMode: 'email', autoCapitalize: 'off', autoComplete: 'off', spellCheck: 'false' })}
            {field('address', __('Address (optional)', 'professional-notebook'))}
            {field('note', __('Note (optional)', 'professional-notebook'), { placeholder: __('e.g. Call after 6 pm, gate code 1234', 'professional-notebook') })}
            {error && <span className="pn-field-error" role="alert">{error}</span>}
            <div className="pn-form-actions">
                {onDelete && <button type="button" className="pn-btn pn-btn-danger" onClick={onDelete}>{__('Delete', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{contact ? __('Save', 'professional-notebook') : __('Add Contact', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const ContactsBlock = ({ block, updateBlock, isEditMode, canEdit = true }) => {
    const isMobile = useIsMobile();
    const items = Array.isArray(block.items) ? block.items : [];
    const [editing, setEditing] = useState(null); // null | 'new' | contact id

    const save = (newItems) => updateBlock(block.id, { items: newItems });

    const handleSave = (data) => {
        if (editing === 'new') save([...items, { id: newId('contact'), ...data }]);
        else save(items.map(c => c.id === editing ? { ...c, ...data } : c));
        setEditing(null);
    };

    const handleDelete = (id) => {
        const c = items.find(i => i.id === id);
        if (!window.confirm(sprintf(__('Delete the contact "%s"?', 'professional-notebook'), c ? c.name || c.phone || c.email : ''))) return;
        save(items.filter(i => i.id !== id));
        setEditing(null);
    };

    const move = (index, delta) => {
        const to = index + delta;
        if (to < 0 || to >= items.length) return;
        const next = [...items];
        [next[index], next[to]] = [next[to], next[index]];
        save(next);
    };

    const editingContact = editing && editing !== 'new' ? items.find(i => i.id === editing) : null;
    const heading = (block.title || '').trim() || __('Contacts', 'professional-notebook');

    return (
        <div className="pn-org-block pn-contacts-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder={__('Contacts', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}

            {items.length === 0 && (
                <p className="pn-org-empty">{canEdit ? __('No contacts yet. Add the people to reach, like an account manager, support or the front desk.', 'professional-notebook') : __('No contacts yet.', 'professional-notebook')}</p>
            )}

            <ul className="pn-org-list pn-contact-list">
                {items.map((c, index) => {
                    const tel = dialable(c.phone);
                    const actions = [
                        { label: __('Edit', 'professional-notebook'), icon: '✎', onClick: () => setEditing(c.id) },
                        { label: __('Move Up', 'professional-notebook'), icon: '↑', onClick: () => move(index, -1), hidden: index === 0 },
                        { label: __('Move Down', 'professional-notebook'), icon: '↓', onClick: () => move(index, 1), hidden: index === items.length - 1 },
                        { label: __('Delete', 'professional-notebook'), icon: '🗑️', onClick: () => handleDelete(c.id), danger: true },
                    ];
                    return (
                        <li key={c.id} className="pn-contact">
                            <div className="pn-contact-head">
                                <span className="pn-org-main">
                                    <span className="pn-org-name">{c.name || c.phone || c.email}</span>
                                    {c.role && <span className="pn-org-meta">{c.role}</span>}
                                </span>
                                {canEdit && <ActionMenu items={actions} isMobile={isMobile} label={__('Contact actions', 'professional-notebook')} title={c.name || ''} />}
                            </div>
                            <div className="pn-contact-details">
                                {c.phone && <span>{c.phone}</span>}
                                {c.email && <span>{c.email}</span>}
                                {c.address && <span>{c.address}</span>}
                                {c.note && <span className="pn-contact-note">{c.note}</span>}
                            </div>
                            <div className="pn-contact-actions pn-hide-print">
                                {tel && <a className="pn-chip-btn" href={`tel:${tel}`}>📞 {__('Call', 'professional-notebook')}</a>}
                                {tel && <a className="pn-chip-btn" href={`sms:${tel}`}>💬 {__('Text', 'professional-notebook')}</a>}
                                {c.email && isEmail(c.email) && <a className="pn-chip-btn" href={`mailto:${c.email}`}>✉️ {__('Email', 'professional-notebook')}</a>}
                                {c.address && <a className="pn-chip-btn" href={mapsUrl(c.address)} target="_blank" rel="noopener noreferrer">📍 {__('Map', 'professional-notebook')}</a>}
                            </div>
                        </li>
                    );
                })}
            </ul>

            {canEdit && (
                <button type="button" className="pn-org-add pn-hide-print" onClick={() => setEditing('new')}>+ {__('Add Contact', 'professional-notebook')}</button>
            )}

            {editing && (editing === 'new' || editingContact) && (
                <Sheet title={editing === 'new' ? __('Add Contact', 'professional-notebook') : __('Edit Contact', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <ContactForm contact={editingContact} onSave={handleSave} onCancel={() => setEditing(null)}
                        onDelete={editingContact ? () => handleDelete(editingContact.id) : null} />
                </Sheet>
            )}
        </div>
    );
};

export default ContactsBlock;
