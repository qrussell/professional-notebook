/**
 * Dates block: birthdays, appointments, renewals, bin days. Each date can repeat
 * weekly, monthly or yearly and has a reminder window: within it the date is
 * marked "Soon" here and in the workspace's Upcoming list.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { Sheet, ActionMenu, useIsMobile } from '../components/ui';
import { relativeDay } from '../components/TextInserts';
import { newId } from './lists';

const pad = (n) => String(n).padStart(2, '0');
export const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Same rules as pronb_next_occurrence() in includes/dates.php. */
export const nextOccurrence = (date, repeat, today = isoDay(new Date())) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    if (!m) return '';
    if (!repeat || repeat === 'none' || date >= today) return date;
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    const [ty, tm, td] = today.split('-').map(Number);
    const fit = (year, month) => `${year}-${pad(month)}-${pad(Math.min(d, new Date(Date.UTC(year, month, 0)).getUTCDate()))}`;
    if (repeat === 'weekly') {
        const start = Date.UTC(y, mo - 1, d), now = Date.UTC(ty, tm - 1, td);
        const weeks = Math.ceil((now - start) / (7 * 86400000));
        const n = new Date(start + weeks * 7 * 86400000);
        return `${n.getUTCFullYear()}-${pad(n.getUTCMonth() + 1)}-${pad(n.getUTCDate())}`;
    }
    if (repeat === 'monthly') {
        let next = fit(ty, tm);
        if (next < today) next = tm === 12 ? fit(ty + 1, 1) : fit(ty, tm + 1);
        return next;
    }
    if (repeat === 'yearly') {
        const next = fit(ty, mo);
        return next < today ? fit(ty + 1, mo) : next;
    }
    return date;
};

export const daysUntil = (date, today = isoDay(new Date())) => {
    const a = today.split('-').map(Number), b = (date || '').split('-').map(Number);
    if (b.length !== 3) return 0;
    return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 86400000);
};

export const repeatLabel = (r) => ({
    weekly: __('Every week', 'professional-notebook'),
    monthly: __('Every month', 'professional-notebook'),
    yearly: __('Every year', 'professional-notebook'),
}[r] || '');

/** Month + day badge, in the person's language. */
export const DateBadge = ({ date }) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    if (!m) return <span className="pn-date-badge" aria-hidden="true">?</span>;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return (
        <span className="pn-date-badge" aria-hidden="true">
            <span className="pn-date-badge-m">{d.toLocaleDateString(undefined, { month: 'short' })}</span>
            <span className="pn-date-badge-d">{d.getDate()}</span>
        </span>
    );
};

export const formatTime = (t) => {
    const m = /^(\d{2}):(\d{2})$/.exec(t || '');
    if (!m) return '';
    return new Date(2000, 0, 1, +m[1], +m[2]).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

const REMIND = [0, 1, 3, 7, 14, 30];

const DateForm = ({ item, onSave, onCancel, onDelete }) => {
    const [v, setV] = useState({
        title: (item && item.title) || '', date: (item && item.date) || '', time: (item && item.time) || '',
        repeat: (item && item.repeat) || 'none', remindDays: item && item.remindDays !== undefined ? Number(item.remindDays) : 7, note: (item && item.note) || '',
    });
    const [error, setError] = useState('');
    const set = (f) => (e) => { setV({ ...v, [f]: f === 'remindDays' ? Number(e.target.value) : e.target.value }); setError(''); };

    const submit = (e) => {
        e.preventDefault();
        if (!v.title.trim()) { setError(__('Give the date a name.', 'professional-notebook')); return; }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) { setError(__('Pick a date.', 'professional-notebook')); return; }
        onSave({ ...v, title: v.title.trim(), note: v.note.trim() });
    };

    return (
        <form className="pn-form" onSubmit={submit}>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-dates-title">{__('What', 'professional-notebook')}</label>
                <input id="pn-dates-title" className="pn-input" type="text" value={v.title} onChange={set('title')} autoFocus={!item} placeholder={__("e.g. Grandma's birthday, Car insurance renewal", 'professional-notebook')} />
            </div>
            <div className="pn-dates-row">
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-dates-date">{__('Date', 'professional-notebook')}</label>
                    <input id="pn-dates-date" className="pn-input" type="date" value={v.date} onChange={set('date')} />
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-dates-time">{__('Time (optional)', 'professional-notebook')}</label>
                    <input id="pn-dates-time" className="pn-input" type="time" value={v.time} onChange={set('time')} />
                </div>
            </div>
            <div className="pn-dates-row">
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-dates-repeat">{__('Repeats', 'professional-notebook')}</label>
                    <select id="pn-dates-repeat" className="pn-input" value={v.repeat} onChange={set('repeat')}>
                        <option value="none">{__('Does not repeat', 'professional-notebook')}</option>
                        <option value="weekly">{__('Every week', 'professional-notebook')}</option>
                        <option value="monthly">{__('Every month', 'professional-notebook')}</option>
                        <option value="yearly">{__('Every year', 'professional-notebook')}</option>
                    </select>
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-dates-remind">{__('Mark as soon', 'professional-notebook')}</label>
                    <select id="pn-dates-remind" className="pn-input" value={v.remindDays} onChange={set('remindDays')}>
                        {REMIND.map(n => <option key={n} value={n}>{n === 0 ? __('On the day', 'professional-notebook') : sprintf(_n('%d day before', '%d days before', n, 'professional-notebook'), n)}</option>)}
                    </select>
                </div>
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-dates-note">{__('Note (optional)', 'professional-notebook')}</label>
                <input id="pn-dates-note" className="pn-input" type="text" value={v.note} onChange={set('note')} placeholder={__('e.g. Bring the blue folder', 'professional-notebook')} />
            </div>
            {error && <span className="pn-field-error" role="alert">{error}</span>}
            <div className="pn-form-actions">
                {onDelete && <button type="button" className="pn-btn pn-btn-danger" onClick={onDelete}>{__('Delete', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{item ? __('Save', 'professional-notebook') : __('Add Date', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const DatesBlock = ({ block, updateBlock, isEditMode, canEdit = true }) => {
    const isMobile = useIsMobile();
    const items = Array.isArray(block.items) ? block.items : [];
    const [editing, setEditing] = useState(null); // null | 'new' | item id
    const [showPast, setShowPast] = useState(false);
    const today = isoDay(new Date());

    const save = (newItems) => updateBlock(block.id, { items: newItems });
    const handleSave = (data) => {
        if (editing === 'new') save([...items, { id: newId('date'), ...data }]);
        else save(items.map(i => i.id === editing ? { ...i, ...data } : i));
        setEditing(null);
    };
    const handleDelete = (id) => {
        const it = items.find(i => i.id === id);
        if (!window.confirm(sprintf(__('Delete "%s"?', 'professional-notebook'), it ? it.title : ''))) return;
        save(items.filter(i => i.id !== id));
        setEditing(null);
    };

    const rows = items.map(it => {
        const next = nextOccurrence(it.date, it.repeat, today);
        const inDays = daysUntil(next, today);
        const remind = it.remindDays !== undefined ? Number(it.remindDays) : 7;
        return { it, next, inDays, soon: inDays >= 0 && inDays <= remind };
    }).sort((a, b) => (a.next + (a.it.time || '99')).localeCompare(b.next + (b.it.time || '99')));
    const upcoming = rows.filter(r => r.inDays >= 0);
    const past = rows.filter(r => r.inDays < 0).reverse();

    const editingItem = editing && editing !== 'new' ? items.find(i => i.id === editing) : null;
    const heading = (block.title || '').trim() || __('Dates', 'professional-notebook');

    const row = ({ it, next, inDays, soon }) => (
        <li key={it.id} className={`pn-date-row ${soon ? 'is-soon' : ''} ${inDays < 0 ? 'is-past' : ''}`}>
            <DateBadge date={next} />
            <span className="pn-org-main">
                <span className="pn-org-name">{it.title}</span>
                <span className="pn-org-meta">
                    {[relativeDay(next), formatTime(it.time), repeatLabel(it.repeat)].filter(Boolean).join(' · ')}
                </span>
                {it.note && <span className="pn-org-meta">{it.note}</span>}
            </span>
            {soon && <span className="pn-soon-pill">{inDays === 0 ? __('Today', 'professional-notebook') : __('Soon', 'professional-notebook')}</span>}
            {canEdit && <ActionMenu isMobile={isMobile} label={__('Date actions', 'professional-notebook')} title={it.title} items={[
                { label: __('Edit', 'professional-notebook'), icon: '✎', onClick: () => setEditing(it.id) },
                { label: __('Delete', 'professional-notebook'), icon: '🗑️', onClick: () => handleDelete(it.id), danger: true },
            ]} />}
        </li>
    );

    return (
        <div className="pn-org-block pn-dates-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => updateBlock(block.id, { title: e.target.value })}
                    placeholder={__('Dates', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}
            {items.length === 0 && (
                <p className="pn-org-empty">{canEdit ? __('No dates yet. Add birthdays, appointments, renewals or bin days. They also show in Upcoming.', 'professional-notebook') : __('No dates yet.', 'professional-notebook')}</p>
            )}
            <ul className="pn-org-list">{upcoming.map(row)}</ul>
            {past.length > 0 && (
                <>
                    <button type="button" className="pn-dates-past-toggle pn-hide-print" onClick={() => setShowPast(!showPast)} aria-expanded={showPast}>
                        {showPast ? __('Hide past dates', 'professional-notebook') : sprintf(_n('Show %d past date', 'Show %d past dates', past.length, 'professional-notebook'), past.length)}
                    </button>
                    {showPast && <ul className="pn-org-list">{past.map(row)}</ul>}
                </>
            )}
            {canEdit && <button type="button" className="pn-org-add pn-hide-print" onClick={() => setEditing('new')}>+ {__('Add Date', 'professional-notebook')}</button>}
            {editing && (editing === 'new' || editingItem) && (
                <Sheet title={editing === 'new' ? __('Add Date', 'professional-notebook') : __('Edit Date', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <DateForm item={editingItem} onSave={handleSave} onCancel={() => setEditing(null)} onDelete={editingItem ? () => handleDelete(editingItem.id) : null} />
                </Sheet>
            )}
        </div>
    );
};

export default DatesBlock;
