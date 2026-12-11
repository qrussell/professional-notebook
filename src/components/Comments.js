/**
 * Comments under a note, with @mentions of workspace members. Comments need a
 * connection; they are not kept offline.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef, Fragment } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

const me = () => (window.pronbAppConfig && window.pronbAppConfig.currentUser) || {};

const timeAgo = (iso) => {
    const t = Date.parse(iso || '');
    if (!t) return '';
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    if (s < 60) return __('just now', 'professional-notebook');
    const m = Math.round(s / 60);
    if (m < 60) return sprintf(_n('%d minute ago', '%d minutes ago', m, 'professional-notebook'), m);
    const h = Math.round(m / 60);
    if (h < 24) return sprintf(_n('%d hour ago', '%d hours ago', h, 'professional-notebook'), h);
    const d = Math.round(h / 24);
    if (d < 7) return sprintf(_n('%d day ago', '%d days ago', d, 'professional-notebook'), d);
    return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Comment text with @Name of each mentioned member highlighted. */
export const CommentText = ({ text, mentions = [], members = [] }) => {
    const names = members.filter(m => mentions.includes(m.id)).map(m => m.name).sort((a, b) => b.length - a.length);
    if (!names.length) return <>{text}</>;
    const re = new RegExp(`(@(?:${names.map(escapeRe).join('|')}))`, 'g');
    return <>{text.split(re).map((part, i) => (i % 2 === 1 ? <span key={i} className="pn-mention">{part}</span> : <Fragment key={i}>{part}</Fragment>))}</>;
};

const initials = (name) => (name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();

/** Textarea with @ suggestions. value/onChange as usual; onMention(id) when one is picked. */
const MentionInput = ({ id, value, onChange, onMention, members, placeholder, autoFocus, onSubmit }) => {
    const ref = useRef(null);
    const [query, setQuery] = useState(null); // { start, text }
    const [active, setActive] = useState(0);
    const others = members.filter(m => m.id !== Number(me().id));
    const matches = query ? others.filter(m => m.name.toLowerCase().includes(query.text.toLowerCase())).slice(0, 6) : [];

    const update = (e) => {
        onChange(e.target.value);
        const caret = e.target.selectionStart;
        const before = e.target.value.slice(0, caret);
        const m = /(^|\s)@([^\s@]{0,30})$/.exec(before);
        setQuery(m ? { start: caret - m[2].length - 1, text: m[2] } : null);
        setActive(0);
    };
    const pick = (member) => {
        const el = ref.current;
        const caret = el.selectionStart;
        const next = `${value.slice(0, query.start)}@${member.name} ${value.slice(caret)}`;
        onChange(next);
        onMention(member.id);
        setQuery(null);
        const pos = query.start + member.name.length + 2;
        requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos); });
    };
    const keyDown = (e) => {
        if (query && matches.length) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % matches.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + matches.length) % matches.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(matches[active]); return; }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(null); return; }
        }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onSubmit(); }
    };

    return (
        <div className="pn-mention-wrap">
            <textarea id={id} ref={ref} className="pn-input pn-comment-input" rows={2} value={value} placeholder={placeholder} autoFocus={autoFocus}
                onChange={update} onKeyDown={keyDown} onBlur={() => setTimeout(() => setQuery(null), 150)} maxLength={2000} />
            {query && matches.length > 0 && (
                <ul className="pn-mention-menu" role="listbox" aria-label={__('Mention someone', 'professional-notebook')}>
                    {matches.map((m, i) => (
                        <li key={m.id} role="option" aria-selected={i === active}>
                            <button type="button" className={i === active ? 'is-active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(m); }}>
                                <span className="pn-avatar" aria-hidden="true">{initials(m.name)}</span>{m.name}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

const Comments = ({ noteId, workspaceId, tabs = [], activeTabId, onSelectTab, canManage = false }) => {
    const [data, setData] = useState(null); // { can_comment, comments }
    const [error, setError] = useState('');
    const [members, setMembers] = useState([]);
    const [text, setText] = useState('');
    const [mentioned, setMentioned] = useState([]);
    const [busy, setBusy] = useState(false);
    const [editing, setEditing] = useState(null); // { id, text, mentions }
    const [online, setOnline] = useState(typeof navigator === 'undefined' || navigator.onLine !== false);

    const load = () => apiFetch({ path: `/professional-notebook/v1/notes/${noteId}/comments` })
        .then(d => { setData(d); setError(''); })
        .catch(err => setError((err && err.message) || __('Could not load comments.', 'professional-notebook')));

    useEffect(() => {
        const on = () => setOnline(true), off = () => setOnline(false);
        window.addEventListener('online', on); window.addEventListener('offline', off);
        return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
    }, []);
    useEffect(() => { if (online) load(); }, [noteId, online]);
    useEffect(() => {
        if (!online) return;
        apiFetch({ path: `/professional-notebook/v1/workspaces/${workspaceId}/users` })
            .then(list => setMembers(list.map(m => ({ id: Number(m.id), name: m.name }))))
            .catch(() => {});
    }, [workspaceId, online]);

    const post = () => {
        if (!text.trim() || busy) return;
        setBusy(true);
        apiFetch({ path: `/professional-notebook/v1/notes/${noteId}/comments`, method: 'POST', data: { content: text, page_id: activeTabId || '', mentions: mentioned } })
            .then(c => { setData({ ...data, comments: [...data.comments, c] }); setText(''); setMentioned([]); })
            .catch(err => window.alert((err && err.message) || __('Could not post the comment.', 'professional-notebook')))
            .then(() => setBusy(false));
    };
    const saveEdit = () => {
        if (!editing.text.trim()) return;
        apiFetch({ path: `/professional-notebook/v1/comments/${editing.id}`, method: 'PUT', data: { content: editing.text, mentions: editing.mentions } })
            .then(c => { setData({ ...data, comments: data.comments.map(x => x.id === c.id ? c : x) }); setEditing(null); })
            .catch(err => window.alert((err && err.message) || __('Could not save the comment.', 'professional-notebook')));
    };
    const remove = (c) => {
        if (!window.confirm(__('Delete this comment?', 'professional-notebook'))) return;
        apiFetch({ path: `/professional-notebook/v1/comments/${c.id}`, method: 'DELETE' })
            .then(() => setData({ ...data, comments: data.comments.filter(x => x.id !== c.id) }))
            .catch(err => window.alert((err && err.message) || __('Could not delete the comment.', 'professional-notebook')));
    };

    const pageTitle = (pid) => { const t = tabs.find(x => x.id === pid); return t ? t.title : ''; };
    const comments = (data && data.comments) || [];
    const myId = Number(me().id);

    return (
        <section className="pn-comments pn-hide-print" aria-labelledby={`pn-comments-${noteId}`}>
            <h3 id={`pn-comments-${noteId}`} className="pn-comments-title">💬 {comments.length ? sprintf(_n('%d comment', '%d comments', comments.length, 'professional-notebook'), comments.length) : __('Comments', 'professional-notebook')}</h3>
            {!online && <p className="pn-search-note">{__('Comments need an internet connection.', 'professional-notebook')}</p>}
            {error && <p className="pn-field-error" role="alert">{error}</p>}
            {online && data === null && !error && <p className="pn-search-note">{__('Loading...', 'professional-notebook')}</p>}
            <ol className="pn-comment-list">
                {comments.map(c => {
                    const page = pageTitle(c.page_id);
                    const mine = c.author_id === myId;
                    return (
                        <li key={c.id} className={`pn-comment ${c.mentions.includes(myId) ? 'is-for-me' : ''}`}>
                            <span className="pn-avatar" aria-hidden="true">{initials(c.author_name)}</span>
                            <div className="pn-comment-body">
                                <div className="pn-comment-head">
                                    <strong>{c.author_name}</strong>
                                    <span className="pn-comment-meta">{timeAgo(c.created)}{c.edited ? ` · ${__('edited', 'professional-notebook')}` : ''}</span>
                                    {page && tabs.length > 1 && (
                                        <button type="button" className="pn-comment-page" onClick={() => onSelectTab && onSelectTab(c.page_id)} title={__('Go to this page', 'professional-notebook')}>{page}</button>
                                    )}
                                </div>
                                {editing && editing.id === c.id ? (
                                    <div className="pn-comment-edit">
                                        <MentionInput id={`pn-comment-edit-${c.id}`} value={editing.text} members={members} autoFocus
                                            onChange={(v) => setEditing({ ...editing, text: v })} onMention={(mid) => setEditing(e => ({ ...e, mentions: [...new Set([...e.mentions, mid])] }))} onSubmit={saveEdit} />
                                        <div className="pn-form-actions">
                                            <button type="button" className="pn-btn" onClick={() => setEditing(null)}>{__('Cancel', 'professional-notebook')}</button>
                                            <button type="button" className="pn-btn pn-btn-primary" onClick={saveEdit}>{__('Save', 'professional-notebook')}</button>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="pn-comment-text"><CommentText text={c.content} mentions={c.mentions} members={members} /></p>
                                )}
                                {!editing && (mine || canManage) && (
                                    <div className="pn-comment-actions">
                                        {mine && data.can_comment && <button type="button" onClick={() => setEditing({ id: c.id, text: c.content, mentions: c.mentions })}>{__('Edit', 'professional-notebook')}</button>}
                                        <button type="button" onClick={() => remove(c)}>{__('Delete', 'professional-notebook')}</button>
                                    </div>
                                )}
                            </div>
                        </li>
                    );
                })}
            </ol>
            {online && data && data.can_comment && (
                <form className="pn-comment-form" onSubmit={(e) => { e.preventDefault(); post(); }}>
                    <label className="screen-reader-text pn-sr" htmlFor={`pn-comment-new-${noteId}`}>{__('Add a comment', 'professional-notebook')}</label>
                    <MentionInput id={`pn-comment-new-${noteId}`} value={text} members={members} onSubmit={post}
                        onChange={setText} onMention={(mid) => setMentioned(m => [...new Set([...m, mid])])}
                        placeholder={__('Add a comment. Type @ to mention someone.', 'professional-notebook')} />
                    <button type="submit" className="pn-btn pn-btn-primary" disabled={busy || !text.trim()}>{busy ? __('Posting...', 'professional-notebook') : __('Post', 'professional-notebook')}</button>
                </form>
            )}
        </section>
    );
};

export default Comments;
