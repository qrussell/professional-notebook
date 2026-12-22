/**
 * Trash and note history (includes/trash.php).
 * - TrashSheet: what was deleted in a workspace; Restore (Editors and up), Delete forever and
 *   Empty trash (workspace owner).
 * - HistorySheet: earlier versions of a note; preview and Restore (Editors and up).
 * - RecentlyDeleted: deleted workspaces the person can bring back, under the workspace list.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';

const NS = '/professional-notebook/v1';

const when = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};
const day = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleDateString(undefined, { dateStyle: 'medium' });
};
const errText = (err, fallback) => (err && err.message) || fallback;

const STYLE = `
.pn-trash-list { list-style: none; margin: 0; padding: 0; }
.pn-trash-row { display: flex; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--pn-line, #e2e8f0); }
.pn-trash-row:last-child { border-bottom: 0; }
.pn-trash-main { flex: 1; min-width: 0; }
.pn-trash-title { font-weight: 600; overflow-wrap: anywhere; }
.pn-trash-meta { font-size: 13px; color: #64748b; margin-top: 2px; }
.pn-trash-acts { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.pn-trash-note { font-size: 14px; color: #64748b; margin: 0 0 12px; }
.pn-history-btn { background: none; border: 0; padding: 0; text-align: left; cursor: pointer; width: 100%; font: inherit; color: inherit; min-height: 44px; }
.pn-history-page { border: 1px solid var(--pn-line, #e2e8f0); border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; }
.pn-history-page h4 { margin: 0 0 6px; font-size: 14px; }
.pn-history-page pre { white-space: pre-wrap; font: inherit; font-size: 14px; margin: 0; max-height: 260px; overflow: auto; }
.pn-recent { margin-top: 20px; }
`;

export const TrashSheet = ({ workspaceId, onClose, onRestored }) => {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(0);

    const load = () => apiFetch({ path: `${NS}/workspaces/${workspaceId}/trash` })
        .then(setData)
        .catch(err => setError(errText(err, __('Could not open the trash.', 'professional-notebook'))));
    useEffect(() => { load(); }, [workspaceId]);

    const restore = (item) => {
        setBusy(item.id); setError('');
        apiFetch({ path: `${NS}/notes/${item.id}/restore`, method: 'POST' })
            .then((r) => { load(); if (onRestored) onRestored(r); })
            .catch(err => setError(errText(err, __('Could not restore it.', 'professional-notebook'))))
            .then(() => setBusy(0));
    };
    const forever = (item) => {
        if (!window.confirm(sprintf(__('Delete "%s" for good? This cannot be undone.', 'professional-notebook'), item.title))) return;
        setBusy(item.id); setError('');
        apiFetch({ path: `${NS}/notes/${item.id}/forever`, method: 'DELETE' })
            .then(load)
            .catch(err => setError(errText(err, __('Could not delete it.', 'professional-notebook'))))
            .then(() => setBusy(0));
    };
    const empty = () => {
        if (!window.confirm(__('Empty the trash? Everything in it is deleted for good.', 'professional-notebook'))) return;
        setBusy(-1); setError('');
        apiFetch({ path: `${NS}/workspaces/${workspaceId}/trash`, method: 'DELETE' })
            .then(load)
            .catch(err => setError(errText(err, __('Could not empty the trash.', 'professional-notebook'))))
            .then(() => setBusy(0));
    };

    return (
        <Sheet title={__('Trash', 'professional-notebook')} onClose={onClose} className="pn-trash">
            <style>{STYLE}</style>
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            {!data && !error && <p className="pn-trash-note">{__('Loading...', 'professional-notebook')}</p>}
            {data && (
                <>
                    <p className="pn-trash-note">{data.days > 0
                        ? sprintf(_n('Deleted notes and folders stay here for %d day, then they are deleted for good.', 'Deleted notes and folders stay here for %d days, then they are deleted for good.', data.days, 'professional-notebook'), data.days)
                        : __('This site deletes things at once, so nothing is kept here.', 'professional-notebook')}</p>
                    {data.items.length === 0 && <p className="pn-trash-note">{__('The trash is empty.', 'professional-notebook')}</p>}
                    <ul className="pn-trash-list">
                        {data.items.map(item => (
                            <li key={item.id} className="pn-trash-row">
                                <span aria-hidden="true">{item.folder ? '📁' : '📄'}</span>
                                <div className="pn-trash-main">
                                    <div className="pn-trash-title">{item.title || __('(untitled)', 'professional-notebook')}</div>
                                    <div className="pn-trash-meta">
                                        {item.folder && item.notes > 0 && sprintf(_n('with %d note', 'with %d notes', item.notes, 'professional-notebook'), item.notes) + ' · '}
                                        {item.deleted_by
                                            ? sprintf(__('Deleted by %1$s, %2$s', 'professional-notebook'), item.deleted_by, when(item.deleted_at))
                                            : sprintf(__('Deleted %s', 'professional-notebook'), when(item.deleted_at))}
                                    </div>
                                </div>
                                <div className="pn-trash-acts">
                                    <button type="button" className="pn-btn" disabled={!!busy} onClick={() => restore(item)}>{__('Restore', 'professional-notebook')}</button>
                                    {data.can_empty && <button type="button" className="pn-btn pn-btn-danger" disabled={!!busy} onClick={() => forever(item)}
                                        aria-label={sprintf(__('Delete "%s" for good', 'professional-notebook'), item.title)}>{__('Delete', 'professional-notebook')}</button>}
                                </div>
                            </li>
                        ))}
                    </ul>
                    {data.can_empty && data.items.length > 0 && (
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn pn-btn-danger" disabled={!!busy} onClick={empty}>{__('Empty trash', 'professional-notebook')}</button>
                        </div>
                    )}
                </>
            )}
        </Sheet>
    );
};

export const HistorySheet = ({ noteId, title, onClose, onRestored }) => {
    const [list, setList] = useState(null);
    const [open, setOpen] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        apiFetch({ path: `${NS}/notes/${noteId}/history` }).then(setList)
            .catch(err => setError(errText(err, __('Could not load the history.', 'professional-notebook'))));
    }, [noteId]);

    const show = (v) => {
        setError('');
        apiFetch({ path: `${NS}/notes/${noteId}/history/${v.id}` }).then(setOpen)
            .catch(err => setError(errText(err, __('Could not open that version.', 'professional-notebook'))));
    };
    const restore = () => {
        if (!window.confirm(__('Restore this version? The note as it is now is kept in the history.', 'professional-notebook'))) return;
        setBusy(true); setError('');
        apiFetch({ path: `${NS}/notes/${noteId}/history/${open.id}/restore`, method: 'POST' })
            .then((r) => { if (onRestored) onRestored(r); onClose(); })
            .catch(err => { setError(errText(err, __('Could not restore it.', 'professional-notebook'))); setBusy(false); });
    };

    return (
        <Sheet title={open ? when(open.date) : sprintf(__('History: %s', 'professional-notebook'), title || '')} onClose={onClose} className="pn-history">
            <style>{STYLE}</style>
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            {!open && !list && !error && <p className="pn-trash-note">{__('Loading...', 'professional-notebook')}</p>}
            {!open && list && list.length === 0 && <p className="pn-trash-note">{__('No earlier versions yet. A version is kept each time someone changes the note (at most one every 10 minutes while they type).', 'professional-notebook')}</p>}
            {!open && list && list.length > 0 && (
                <ul className="pn-trash-list">
                    {list.map(v => (
                        <li key={v.id} className="pn-trash-row">
                            <button type="button" className="pn-history-btn" onClick={() => show(v)}>
                                <div className="pn-trash-title">{when(v.date)}</div>
                                <div className="pn-trash-meta">{v.by}{v.title && v.title !== title ? ' · ' + v.title : ''}</div>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {open && (
                <>
                    <p className="pn-trash-note">{sprintf(__('Saved by %s', 'professional-notebook'), open.by || __('someone', 'professional-notebook'))}{open.title ? ' · ' + open.title : ''}</p>
                    {(open.pages || []).map((p, i) => (
                        <div key={i} className="pn-history-page">
                            {(open.pages.length > 1 || p.title) && <h4>{p.title || sprintf(__('Page %d', 'professional-notebook'), i + 1)}</h4>}
                            <pre>{p.text || __('(empty)', 'professional-notebook')}</pre>
                        </div>
                    ))}
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn" onClick={() => setOpen(null)}>{__('Back', 'professional-notebook')}</button>
                        <button type="button" className="pn-btn pn-btn-primary" disabled={busy} onClick={restore}>{__('Restore this version', 'professional-notebook')}</button>
                    </div>
                </>
            )}
        </Sheet>
    );
};

export const RecentlyDeleted = () => {
    // From the page (window.pronbPreload) on first draw; asked again only after a change.
    const pre = (typeof window !== 'undefined' && window.pronbPreload) || {};
    const [data, setData] = useState(pre.trashedWorkspaces || null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(0);
    const load = () => apiFetch({ path: `${NS}/trash/workspaces` }).then((d) => { setData(d); if (window.pronbPreload) window.pronbPreload.trashedWorkspaces = d; }).catch(() => setData(null));
    useEffect(() => { if (!('trashedWorkspaces' in pre)) load(); }, []);
    if (!data || !data.items || data.items.length === 0) return null;

    const restore = (w) => {
        setBusy(w.id); setError('');
        apiFetch({ path: `${NS}/trash/workspaces/${w.id}`, method: 'POST' })
            .then(() => window.location.reload())
            .catch(err => { setError(errText(err, __('Could not restore it.', 'professional-notebook'))); setBusy(0); });
    };
    const forever = (w) => {
        if (!window.confirm(sprintf(__('Delete the workspace "%s" and all its notes for good? This cannot be undone.', 'professional-notebook'), w.name))) return;
        setBusy(w.id); setError('');
        apiFetch({ path: `${NS}/trash/workspaces/${w.id}`, method: 'DELETE' })
            .then(load)
            .catch(err => setError(errText(err, __('Could not delete it.', 'professional-notebook'))))
            .then(() => setBusy(0));
    };

    return (
        <div className="pn-recent">
            <style>{STYLE}</style>
            <p className="pn-dash-sub">{__('Recently deleted', 'professional-notebook')}</p>
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            <ul className="pn-trash-list">
                {data.items.map(w => (
                    <li key={w.id} className="pn-trash-row">
                        <div className="pn-trash-main">
                            <div className="pn-trash-title">{w.name}</div>
                            <div className="pn-trash-meta">{sprintf(__('Deleted for good on %s', 'professional-notebook'), day(w.purge_at))}</div>
                        </div>
                        <div className="pn-trash-acts">
                            <button type="button" className="pn-btn" disabled={!!busy} onClick={() => restore(w)}>{__('Restore', 'professional-notebook')}</button>
                            <button type="button" className="pn-btn pn-btn-danger" disabled={!!busy} onClick={() => forever(w)}
                                aria-label={sprintf(__('Delete "%s" for good', 'professional-notebook'), w.name)}>{__('Delete', 'professional-notebook')}</button>
                        </div>
                    </li>
                ))}
            </ul>
        </div>
    );
};
