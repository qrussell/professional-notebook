/**
 * Owner portal: Activity. Who opened, changed, deleted or invited what in the shared
 * workspaces (GET /portal/activity, 50 a page, newest first), with filters, a CSV download
 * and, for the notebook owner, how long entries are kept (POST /portal/activity/settings).
 * Staff see the shared workspaces they manage.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { api } from './common';

const NS = '/professional-notebook/v1';

const groups = () => [
    { id: '', label: __('Everything', 'professional-notebook') },
    { id: 'opened', label: __('Opened', 'professional-notebook') },
    { id: 'changes', label: __('Added and changed', 'professional-notebook') },
    { id: 'deleted', label: __('Deleted and restored', 'professional-notebook') },
    { id: 'people', label: __('Invitations and access', 'professional-notebook') },
    { id: 'workspace', label: __('Workspace changes', 'professional-notebook') },
];

const periods = () => [
    { id: 0, label: __('Any time', 'professional-notebook') },
    { id: 1, label: __('Last 24 hours', 'professional-notebook') },
    { id: 7, label: __('Last 7 days', 'professional-notebook') },
    { id: 30, label: __('Last 30 days', 'professional-notebook') },
];

const keepOptions = () => [
    { id: 1, label: __('1 month', 'professional-notebook') },
    { id: 3, label: __('3 months', 'professional-notebook') },
    { id: 6, label: __('6 months', 'professional-notebook') },
    { id: 12, label: __('12 months', 'professional-notebook') },
    { id: 24, label: __('2 years', 'professional-notebook') },
    { id: 36, label: __('3 years', 'professional-notebook') },
    { id: 0, label: __('Don\'t keep a log', 'professional-notebook') },
];

const when = (iso) => {
    const d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

const query = (f, page) => {
    const q = new URLSearchParams();
    if (f.workspace_id) q.set('workspace_id', f.workspace_id);
    if (f.user_id) q.set('user_id', f.user_id);
    if (f.group) q.set('group', f.group);
    if (f.days) q.set('days', f.days);
    if (page) q.set('page', page);
    const s = q.toString();
    return s ? '?' + s : '';
};

const ActivityPage = () => {
    const [filters, setFilters] = useState({ workspace_id: 0, user_id: 0, group: '', days: 0 });
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        let gone = false;
        api('/portal/activity' + query(filters, page))
            .then(d => { if (!gone) setData(d); })
            .catch(() => { if (!gone) setNote(__('Could not load the activity log.', 'professional-notebook')); });
        return () => { gone = true; };
    }, [filters, page]);

    const set = (key, value) => { setPage(1); setFilters({ ...filters, [key]: value }); };

    const downloadCsv = () => {
        apiFetch({ path: NS + '/portal/activity.csv' + query(filters, 0), parse: false })
            .then(r => r.blob())
            .then(blob => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `activity-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            })
            .catch(() => setNote(__('Could not download the log.', 'professional-notebook')));
    };

    const saveKeep = (months) => {
        setNote('');
        api('/portal/activity/settings', 'POST', { months })
            .then(d => { setData({ ...data, months: d.months }); setNote(__('Saved.', 'professional-notebook')); if (!d.months) setPage(1); })
            .catch(err => setNote(err.message || __('Could not save.', 'professional-notebook')));
    };

    if (!data) return note ? <p className="pn-field-error" role="alert">{note}</p> : <div className="pn-skeleton" style={{ height: '120px' }} />;

    const select = (id, label, value, options, onChange) => (
        <label className="pn-field" htmlFor={id} style={{ flex: '1 1 160px', margin: 0 }}>
            <span className="pn-label">{label}</span>
            <select id={id} className="pn-input" value={value} onChange={(e) => onChange(e.target.value)}>
                {options.map(o => <option key={o.id} value={o.id}>{o.label || o.name}</option>)}
            </select>
        </label>
    );

    return (
        <div className="pn-portal-page pn-activity">
            <h2>{__('Activity', 'professional-notebook')}</h2>
            <p className="pn-check-help">{data.months
                /* translators: %d: number of months */
                ? sprintf(__('Who opened, added, changed, deleted or invited what in your shared workspaces. People\'s own workspaces are never logged. Entries are kept %d months.', 'professional-notebook'), data.months)
                : __('The activity log is off: nothing is recorded.', 'professional-notebook')}</p>

            <div className="pn-activity-filters" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px', marginBottom: '12px' }}>
                {select('pn-activity-ws', __('Workspace', 'professional-notebook'), filters.workspace_id,
                    [{ id: 0, name: __('All shared workspaces', 'professional-notebook') }, ...data.workspaces], (v) => set('workspace_id', Number(v)))}
                {select('pn-activity-person', __('Person', 'professional-notebook'), filters.user_id,
                    [{ id: 0, name: __('Everyone', 'professional-notebook') }, ...data.people], (v) => set('user_id', Number(v)))}
                {select('pn-activity-group', __('What', 'professional-notebook'), filters.group, groups(), (v) => set('group', v))}
                {select('pn-activity-days', __('When', 'professional-notebook'), filters.days, periods(), (v) => set('days', Number(v)))}
            </div>

            {data.items.length === 0
                ? <p className="pn-check-help">{__('Nothing to show yet.', 'professional-notebook')}</p>
                : (
                    <ul className="pn-activity-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                        {data.items.map(e => (
                            <li key={e.id} className="pn-activity-item" style={{ padding: '10px 0', borderBottom: '1px solid var(--pn-border, #e5e7eb)' }}>
                                <div><strong>{e.user_name}</strong> {e.label}{e.title ? <> <span className="pn-activity-title">“{e.title}”</span></> : null}</div>
                                <div className="pn-check-help" style={{ margin: 0 }}>
                                    {e.workspace_name ? e.workspace_name + ' · ' : ''}<time dateTime={e.at}>{when(e.at)}</time>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginTop: '12px' }}>
                {data.pages > 1 && <>
                    <button type="button" className="pn-btn pn-btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{__('Newer', 'professional-notebook')}</button>
                    {/* translators: 1: page number, 2: number of pages */}
                    <span className="pn-check-help" style={{ margin: 0 }}>{sprintf(__('Page %1$d of %2$d', 'professional-notebook'), page, data.pages)}</span>
                    <button type="button" className="pn-btn pn-btn-secondary" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>{__('Older', 'professional-notebook')}</button>
                </>}
                {data.total > 0 && <button type="button" className="pn-btn pn-btn-secondary" onClick={downloadCsv}>{__('Download CSV', 'professional-notebook')}</button>}
            </div>

            {data.can_change && (
                <section className="pn-portal-section" style={{ marginTop: '20px' }}>
                    <h3>{__('Keep the log for', 'professional-notebook')}</h3>
                    <label className="pn-field" htmlFor="pn-activity-keep">
                        <span className="pn-label">{__('Older entries are deleted every day.', 'professional-notebook')}</span>
                        <select id="pn-activity-keep" className="pn-input" value={data.months} onChange={(e) => saveKeep(Number(e.target.value))}>
                            {keepOptions().map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                        </select>
                    </label>
                </section>
            )}

            {note && <p className="pn-check-help" role="status">{note}</p>}
        </div>
    );
};

export default ActivityPage;
