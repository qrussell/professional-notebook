/**
 * Owner portal: Announcements (1.1.0). Write, schedule, expire and delete the cards
 * members see on their home screen. Needs pronb_manage_notebook.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from '../ui';

const NS = '/professional-notebook/v1';

// ISO (UTC) ⇄ the browser's datetime-local value (local time).
const toLocalInput = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : '');
const formatDate = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '');

// The stored body is simple HTML (paragraphs, line breaks); the editor shows plain text.
const htmlToText = (html) => {
    const doc = new DOMParser().parseFromString(html.replace(/<\/p>\s*<p>/g, '\n\n').replace(/<br\s*\/?>/g, '\n'), 'text/html');
    return (doc.body.textContent || '').trim();
};

const stateLabel = (s) => ({
    live: __('Showing', 'professional-notebook'),
    scheduled: __('Scheduled', 'professional-notebook'),
    expired: __('Ended', 'professional-notebook'),
    draft: __('Draft', 'professional-notebook'),
})[s] || s;

const empty = { title: '', body: '', link: '', audience: 'all', starts_at: '', ends_at: '', status: 'publish' };

const AnnouncementsPage = () => {
    const [items, setItems] = useState(null);
    const [workspaces, setWorkspaces] = useState([]);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const load = () => apiFetch({ path: `${NS}/portal/announcements` }).then(setItems).catch(() => setItems([]));
    useEffect(() => {
        load();
        apiFetch({ path: `${NS}/workspaces` }).then(ws => setWorkspaces((ws || []).filter(w => w.kind === 'shared' && !w.archived))).catch(() => {});
    }, []);

    const open = (a) => setEditing(a ? {
        ...a,
        // Plain text in the editor; paragraphs come back as <p> on save.
        body: htmlToText(a.body || ''),
        starts_at: toLocalInput(a.starts_at), ends_at: toLocalInput(a.ends_at),
    } : { ...empty });

    const save = (e) => {
        e.preventDefault();
        setSaving(true); setError('');
        const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const body = editing.body.trim() ? editing.body.trim().split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('') : '';
        const data = { title: editing.title, body, link: editing.link, audience: editing.audience, status: editing.status,
            starts_at: fromLocalInput(editing.starts_at), ends_at: fromLocalInput(editing.ends_at) };
        apiFetch({ path: editing.id ? `${NS}/portal/announcements/${editing.id}` : `${NS}/portal/announcements`, method: 'POST', data })
            .then(() => { setEditing(null); return load(); })
            .catch(err => setError(err.message || __('Could not save. Please try again.', 'professional-notebook')))
            .finally(() => setSaving(false));
    };

    const remove = (a) => {
        // eslint-disable-next-line no-alert
        if (!window.confirm(sprintf(__('Delete "%s"?', 'professional-notebook'), a.title))) return;
        apiFetch({ path: `${NS}/portal/announcements/${a.id}`, method: 'DELETE' }).then(load);
    };

    const audienceText = (a) => (a.audience === 'all'
        ? __('Everyone', 'professional-notebook')
        : (a.audience || []).map(id => (workspaces.find(w => w.id === id) || {}).name || `#${id}`).join(', '));

    const toggleWs = (id) => {
        const cur = editing.audience === 'all' ? [] : editing.audience;
        const next = cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id];
        setEditing({ ...editing, audience: next.length ? next : 'all' });
    };

    return (
        <div className="pn-portal-page">
            <div className="pn-portal-head">
                <div>
                    <h2>{__('Announcements', 'professional-notebook')}</h2>
                    <p className="pn-check-help">{__('Short news cards on your members\' home screen. Each member can dismiss them.', 'professional-notebook')}</p>
                </div>
                <button type="button" className="pn-btn pn-btn-primary" onClick={() => open(null)}>{__('New announcement', 'professional-notebook')}</button>
            </div>

            {items === null ? <div className="pn-skeleton" style={{ height: '80px' }} /> : items.length === 0 ? (
                <p className="pn-check-help">{__('No announcements yet.', 'professional-notebook')}</p>
            ) : (
                <div className="pn-list">
                    {items.map(a => (
                        <div key={a.id} className="pn-row" style={{ cursor: 'default' }}>
                            <span className="pn-row-text">
                                <span className="pn-row-title" style={{ display: 'block' }}>{a.title}</span>
                                <span className="pn-row-meta" style={{ display: 'block' }}>
                                    {stateLabel(a.state)} · {audienceText(a)}
                                    {a.starts_at && ` · ${sprintf(__('from %s', 'professional-notebook'), formatDate(a.starts_at))}`}
                                    {a.ends_at && ` · ${sprintf(__('until %s', 'professional-notebook'), formatDate(a.ends_at))}`}
                                </span>
                            </span>
                            <button type="button" className="pn-btn" onClick={() => open(a)}>{__('Edit', 'professional-notebook')}</button>
                            <button type="button" className="pn-btn pn-btn-danger" onClick={() => remove(a)}>{__('Delete', 'professional-notebook')}</button>
                        </div>
                    ))}
                </div>
            )}

            {editing && (
                <Sheet title={editing.id ? __('Edit announcement', 'professional-notebook') : __('New announcement', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <form className="pn-form" onSubmit={save}>
                        {error && <p role="alert" className="pn-alert">{error}</p>}
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-ann-title">{__('Title', 'professional-notebook')}</label>
                            <input id="pn-ann-title" className="pn-input" value={editing.title} maxLength={120} required autoFocus onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                        </div>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-ann-body">{__('Message', 'professional-notebook')}</label>
                            <textarea id="pn-ann-body" className="pn-input" rows={4} value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} />
                        </div>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-ann-link">{__('Link (optional)', 'professional-notebook')}</label>
                            <input id="pn-ann-link" className="pn-input" type="url" placeholder="https://" value={editing.link} onChange={(e) => setEditing({ ...editing, link: e.target.value })} />
                        </div>
                        <fieldset className="pn-field" style={{ border: 0, padding: 0, margin: 0 }}>
                            <legend className="pn-label">{__('Who sees it', 'professional-notebook')}</legend>
                            <label className="pn-check-row">
                                <input type="checkbox" checked={editing.audience === 'all'} onChange={() => setEditing({ ...editing, audience: 'all' })} />
                                <span>{__('Everyone', 'professional-notebook')}</span>
                            </label>
                            {workspaces.map(w => (
                                <label key={w.id} className="pn-check-row">
                                    <input type="checkbox" checked={editing.audience !== 'all' && editing.audience.includes(w.id)} onChange={() => toggleWs(w.id)} />
                                    {/* translators: %s: shared workspace name */}
                                    <span>{sprintf(__('Members of %s', 'professional-notebook'), w.name)}</span>
                                </label>
                            ))}
                        </fieldset>
                        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                            <div className="pn-field" style={{ flex: '1 1 180px' }}>
                                <label className="pn-label" htmlFor="pn-ann-start">{__('Show from', 'professional-notebook')}</label>
                                <input id="pn-ann-start" className="pn-input" type="datetime-local" value={editing.starts_at} onChange={(e) => setEditing({ ...editing, starts_at: e.target.value })} />
                            </div>
                            <div className="pn-field" style={{ flex: '1 1 180px' }}>
                                <label className="pn-label" htmlFor="pn-ann-end">{__('Stop showing on', 'professional-notebook')}</label>
                                <input id="pn-ann-end" className="pn-input" type="datetime-local" value={editing.ends_at} min={editing.starts_at || undefined} onChange={(e) => setEditing({ ...editing, ends_at: e.target.value })} />
                            </div>
                        </div>
                        <label className="pn-check-row">
                            <input type="checkbox" checked={editing.status === 'draft'} onChange={(e) => setEditing({ ...editing, status: e.target.checked ? 'draft' : 'publish' })} />
                            <span>{__('Save as draft (not shown to anyone)', 'professional-notebook')}</span>
                        </label>
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => setEditing(null)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="submit" className="pn-btn pn-btn-primary" disabled={saving}>{saving ? __('Saving...', 'professional-notebook') : __('Save', 'professional-notebook')}</button>
                        </div>
                    </form>
                </Sheet>
            )}
        </div>
    );
};

export default AnnouncementsPage;
