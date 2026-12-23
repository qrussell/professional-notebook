/**
 * Upcoming: every date in the workspace for the next 60 days, from Dates
 * blocks and date chips in text, grouped Today / This week / Later.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from './ui';
import { relativeDay } from './TextInserts';
import { DateBadge, formatTime, repeatLabel, isoDay } from '../blocks/DatesBlock';

const DAYS = 60;

export const fetchUpcoming = (workspaceId) => apiFetch({ path: `/professional-notebook/v1/upcoming?workspace_id=${workspaceId}&days=${DAYS}&today=${isoDay(new Date())}` });

/** How many dates are inside their reminder window, for the badge. */
export const useSoonCount = (workspaceId, refreshKey) => {
    const [count, setCount] = useState(0);
    useEffect(() => {
        let live = true;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return undefined;
        fetchUpcoming(workspaceId).then(list => { if (live) setCount(list.filter(d => d.soon).length); }).catch(() => {});
        return () => { live = false; };
    }, [workspaceId, refreshKey]);
    return count;
};

export const CalendarIcon = ({ size = 18 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="4.5" width="18" height="17" rx="2.5" /><line x1="3" y1="9.5" x2="21" y2="9.5" /><line x1="8" y1="2.5" x2="8" y2="6.5" /><line x1="16" y1="2.5" x2="16" y2="6.5" />
    </svg>
);

export const UpcomingButton = ({ onClick, isMobile, count = 0 }) => {
    const badge = count > 0 && <span className="pn-badge" aria-hidden="true">{count}</span>;
    const label = count > 0 ? sprintf(_n('Upcoming, %d soon', 'Upcoming, %d soon', count, 'professional-notebook'), count) : __('Upcoming', 'professional-notebook');
    return isMobile ? (
        <button type="button" className="pn-icon-btn pn-has-badge" onClick={onClick} aria-label={label} title={label}><CalendarIcon size={20} />{badge}</button>
    ) : (
        <button type="button" className="pn-appbar-btn pn-has-badge pn-upcoming-btn" onClick={onClick} title={label} aria-label={label}><CalendarIcon />{badge}</button>
    );
};

const UpcomingSheet = ({ workspaceId, folders = [], onOpen, onClose }) => {
    const [list, setList] = useState(null);
    const [error, setError] = useState('');
    useEffect(() => {
        fetchUpcoming(workspaceId).then(setList).catch(err => { setList([]); setError((err && err.message) || __('Could not load upcoming dates.', 'professional-notebook')); });
    }, [workspaceId]);

    const folderName = (id) => { const f = folders.find(x => Number(x.id) === Number(id)); return f ? f.title : ''; };
    const groups = [
        { id: 'today', label: __('Today', 'professional-notebook'), items: (list || []).filter(d => d.in_days === 0) },
        { id: 'week', label: __('Next 7 days', 'professional-notebook'), items: (list || []).filter(d => d.in_days > 0 && d.in_days <= 7) },
        { id: 'later', label: __('Later', 'professional-notebook'), items: (list || []).filter(d => d.in_days > 7) },
    ].filter(g => g.items.length);

    return (
        <Sheet title={__('Upcoming', 'professional-notebook')} onClose={onClose}>
            {list === null && <p className="pn-search-note">{__('Loading...', 'professional-notebook')}</p>}
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            {list !== null && !error && list.length === 0 && (
                <p className="pn-search-note">{sprintf(__('Nothing in the next %d days. Add a Dates block to a note, a due date to a checklist item, or a date in any text, and it shows here.', 'professional-notebook'), DAYS)}</p>
            )}
            {groups.map(g => (
                <div key={g.id} className="pn-upcoming-group">
                    <h4 className="pn-upcoming-head">{g.label}</h4>
                    <ul className="pn-upcoming-list">
                        {g.items.map((d, i) => (
                            <li key={`${d.note_id}-${d.page_id}-${d.date}-${i}`}>
                                <button type="button" className={`pn-upcoming-row ${d.soon ? 'is-soon' : ''}`} onClick={() => onOpen(d)}>
                                    <DateBadge date={d.date} />
                                    <span className="pn-org-main">
                                        <span className="pn-org-name">{d.title || d.note_title}</span>
                                        <span className="pn-org-meta">{[relativeDay(d.date), formatTime(d.time), repeatLabel(d.repeat), d.mine ? __('For you', 'professional-notebook') : (d.who ? sprintf(__('For %s', 'professional-notebook'), d.who) : '')].filter(Boolean).join(' · ')}</span>
                                        <span className="pn-org-meta">{[folderName(d.parent_id), d.note_title, d.page_title].filter(Boolean).join(' › ')}</span>
                                    </span>
                                    {d.soon && <span className="pn-soon-pill">{d.in_days === 0 ? __('Today', 'professional-notebook') : __('Soon', 'professional-notebook')}</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </Sheet>
    );
};

export default UpcomingSheet;
