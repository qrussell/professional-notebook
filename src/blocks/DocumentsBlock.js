/**
 * Requested documents block: the business lists what it needs (ID, pre-approval
 * letter) and clients send a file for each item. A client sees only what they
 * sent themselves; people who can edit the note see every file. The files are
 * not part of the note, so they come from their own address
 * (includes/documents.php) and nothing here saves the note when one is sent.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet, ActionMenu, useIsMobile } from '../components/ui';
import { newId } from './lists';
import { ACCEPT, fileIcon } from './FilesBlock';
import { mediaUrl, sendDocument, formatSize, mediaEnabled } from './media';

const ItemForm = ({ item, onSave, onCancel }) => {
    const [name, setName] = useState(item ? item.name || '' : '');
    const [note, setNote] = useState(item ? item.note || '' : '');
    return (
        <form className="pn-form" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onSave({ name: name.trim(), note: note.trim() }); }}>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-doc-name">{__('Document', 'professional-notebook')}</label>
                <input id="pn-doc-name" className="pn-input" type="text" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder={__('e.g. Pre-approval letter', 'professional-notebook')} required autoFocus />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-doc-note">{__('Details (optional)', 'professional-notebook')}</label>
                <input id="pn-doc-note" className="pn-input" type="text" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={__('e.g. From your lender, less than 90 days old', 'professional-notebook')} />
            </div>
            <div className="pn-form-actions">
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{item ? __('Save', 'professional-notebook') : __('Add', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const sentOn = (at) => {
    const d = new Date(at);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const DocumentsBlock = ({ block, updateBlock, isEditMode, canEdit = true, canTick = canEdit, noteId }) => {
    const isMobile = useIsMobile();
    const items = Array.isArray(block.items) ? block.items : [];
    const [docs, setDocs] = useState(null); // null = not loaded
    const [editing, setEditing] = useState(null); // item id | 'new'
    const [sending, setSending] = useState(null); // item id
    const [message, setMessage] = useState({ id: '', text: '', error: false });
    const inputRef = useRef(null);
    const targetRef = useRef('');

    const load = () => apiFetch({ path: `/professional-notebook/v1/notes/${noteId}/documents` })
        .then(d => setDocs(Array.isArray(d) ? d : []))
        .catch(() => {});
    useEffect(() => {
        if (!noteId) return undefined;
        load();
        const onShow = () => { if (document.visibilityState === 'visible') load(); };
        document.addEventListener('visibilitychange', onShow);
        return () => document.removeEventListener('visibilitychange', onShow);
    }, [noteId]);

    const docsOf = (item) => (docs || []).filter(d => d.item === String(item.id));
    const canSend = canTick && !isEditMode && mediaEnabled();

    const pick = (item) => { targetRef.current = String(item.id); if (inputRef.current) inputRef.current.click(); };
    const send = async (fileList) => {
        const id = targetRef.current;
        const files = Array.from(fileList || []);
        if (!files.length || !id) return;
        setSending(id);
        setMessage({ id, text: '', error: false });
        let sent = 0;
        let problem = '';
        for (const file of files) {
            try {
                const doc = await sendDocument({ file, noteId, item: id });
                setDocs(d => [...(d || []), doc]);
                sent++;
            } catch (err) {
                problem = sprintf(__('%1$s: %2$s', 'professional-notebook'), file.name, (err && err.message) || __('Upload failed.', 'professional-notebook'));
                break;
            }
        }
        setSending(null);
        setMessage({ id, error: !!problem, text: problem || (canEdit ? '' : sprintf(_n('Sent. Thank you!', '%d files sent. Thank you!', sent, 'professional-notebook'), sent)) });
        if (inputRef.current) inputRef.current.value = '';
    };
    const removeDoc = (doc) => {
        if (!window.confirm(sprintf(__('Delete "%s"? This can\'t be undone.', 'professional-notebook'), doc.name))) return;
        apiFetch({ path: `/professional-notebook/v1/documents/${doc.id}`, method: 'DELETE' })
            .then(() => { setDocs(d => d.filter(x => x.id !== doc.id)); setMessage({ id: '', text: '', error: false }); })
            .catch(err => setMessage({ id: doc.item, error: true, text: (err && err.message) || __('Could not delete the file.', 'professional-notebook') }));
    };

    const save = (next) => updateBlock(block.id, { items: next });
    const saveItem = (data) => {
        save(editing === 'new' ? [...items, { id: newId('doc'), ...data }] : items.map(i => i.id === editing ? { ...i, ...data } : i));
        setEditing(null);
    };
    const removeItem = (item) => {
        const n = docsOf(item).length;
        const text = n
            ? sprintf(_n('Take "%1$s" off the list? The %2$d file sent for it is deleted after 30 days.', 'Take "%1$s" off the list? The %2$d files sent for it are deleted after 30 days.', n, 'professional-notebook'), item.name, n)
            : sprintf(__('Take "%s" off the list?', 'professional-notebook'), item.name);
        if (window.confirm(text)) save(items.filter(i => i.id !== item.id));
    };
    const move = (index, delta) => {
        const next = [...items];
        [next[index], next[index + delta]] = [next[index + delta], next[index]];
        save(next);
    };

    const received = items.filter(i => docsOf(i).length > 0).length;
    const editingItem = editing && editing !== 'new' ? items.find(i => i.id === editing) : null;
    const heading = (block.title || '').trim() || __('Requested documents', 'professional-notebook');

    return (
        <div className="pn-org-block pn-docs-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder={__('Requested documents', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}

            {items.length === 0 && (
                <p className="pn-org-empty">{canEdit ? __('List what you need, such as an ID or a signed form. Each person sends their files privately and you get an email.', 'professional-notebook') : __('Nothing is needed from you right now.', 'professional-notebook')}</p>
            )}
            {items.length > 0 && canTick && (
                <p className="pn-org-empty">
                    {canEdit
                        ? (docs ? sprintf(__('%1$d of %2$d received. Clients see only their own files.', 'professional-notebook'), received, items.length) : __('Clients see only their own files.', 'professional-notebook'))
                        : __('Only you and the people who run this workspace can open what you send.', 'professional-notebook')}
                </p>
            )}

            <ul className="pn-org-list pn-doc-list">
                {items.map((item, index) => {
                    const own = docsOf(item);
                    const id = String(item.id);
                    const actions = [
                        { label: __('Edit', 'professional-notebook'), icon: '✎', onClick: () => setEditing(item.id) },
                        { label: __('Move Up', 'professional-notebook'), icon: '↑', onClick: () => move(index, -1), hidden: index === 0 },
                        { label: __('Move Down', 'professional-notebook'), icon: '↓', onClick: () => move(index, 1), hidden: index === items.length - 1 },
                        { label: __('Take off the list', 'professional-notebook'), icon: '🗑️', onClick: () => removeItem(item), danger: true },
                    ];
                    return (
                        <li key={item.id} className="pn-doc">
                            <div className="pn-doc-head">
                                <span className="pn-org-main">
                                    <span className="pn-org-name">{item.name}</span>
                                    {item.note && <span className="pn-org-meta">{item.note}</span>}
                                </span>
                                {canTick && docs && (own.length
                                    ? <span className="pn-doc-status is-in">✓ {__('Received', 'professional-notebook')}</span>
                                    : <span className="pn-doc-status">{__('Waiting', 'professional-notebook')}</span>)}
                                {canEdit && <ActionMenu items={actions} isMobile={isMobile} label={__('Document actions', 'professional-notebook')} title={item.name} />}
                            </div>
                            {own.length > 0 && (
                                <ul className="pn-org-list pn-file-list">
                                    {own.map(d => (
                                        <li key={d.id} className="pn-file">
                                            <a className="pn-file-link" href={mediaUrl(d.id)} target="_blank" rel="noopener">
                                                <span className="pn-file-icon" aria-hidden="true">{fileIcon(d.mime, d.name)}</span>
                                                <span className="pn-org-main">
                                                    <span className="pn-org-name">{d.name}</span>
                                                    <span className="pn-org-meta">{[canEdit ? d.by : '', sentOn(d.at), formatSize(d.size)].filter(Boolean).join(' · ')}</span>
                                                </span>
                                            </a>
                                            <ActionMenu isMobile={isMobile} label={__('File actions', 'professional-notebook')} title={d.name} items={[
                                                { label: __('Download', 'professional-notebook'), icon: '⬇️', onClick: () => { window.location.href = mediaUrl(d.id, 'full', true); } },
                                                { label: __('Delete File', 'professional-notebook'), icon: '🗑️', onClick: () => removeDoc(d), danger: true, hidden: !canTick },
                                            ]} />
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {message.text && message.id === id && <p className={message.error ? 'pn-field-error' : 'pn-doc-sent'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
                            {canSend && (
                                <button type="button" className="pn-btn pn-doc-send pn-hide-print" onClick={() => pick(item)} disabled={!!sending} aria-label={sprintf(__('Send a file for %s', 'professional-notebook'), item.name)}>
                                    {sending === id ? __('Sending...', 'professional-notebook') : (own.length ? __('Send another file', 'professional-notebook') : __('Send file', 'professional-notebook'))}
                                </button>
                            )}
                        </li>
                    );
                })}
            </ul>
            <input ref={inputRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => send(e.target.files)} />

            {canTick && !canEdit && items.length > 0 && !mediaEnabled() && <p className="pn-org-empty">{__('Sending files is turned off on this site.', 'professional-notebook')}</p>}

            {canEdit && (
                <div className="pn-org-add-row pn-hide-print">
                    <button type="button" className="pn-org-add" onClick={() => setEditing('new')}>+ {__('Add Document', 'professional-notebook')}</button>
                </div>
            )}

            {editing && (
                <Sheet title={editing === 'new' ? __('Ask for a Document', 'professional-notebook') : __('Edit Document', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <ItemForm item={editingItem} onCancel={() => setEditing(null)} onSave={saveItem} />
                </Sheet>
            )}
        </div>
    );
};

export default DocumentsBlock;
