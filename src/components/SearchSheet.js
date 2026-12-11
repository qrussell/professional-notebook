/**
 * Search a workspace: note titles and the text of every block (checklist items,
 * links, contacts, recipe ingredients, text). Results open the note on the page
 * that matched. Needs a connection; the server only returns notes the person can see.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect, useRef } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet, Icon } from './ui';

const terms = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);

/** The snippet with the search words marked, built as React nodes (never as HTML). */
const Highlight = ({ text, query }) => {
    const words = terms(query).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length || !text) return text || null;
    const parts = String(text).split(new RegExp(`(${words.join('|')})`, 'gi'));
    return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
};

const SearchSheet = ({ workspaceId, folders, onOpen, onClose }) => {
    const [query, setQuery] = useState('');
    const [results, setResults] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const seq = useRef(0);

    useEffect(() => {
        const q = query.trim();
        if (q.length < 2) { seq.current += 1; setResults(null); setError(''); setBusy(false); return undefined; } // ++seq: ignore a reply still on its way
        const t = setTimeout(() => {
            const mine = ++seq.current;
            setBusy(true);
            apiFetch({ path: `/professional-notebook/v1/search?workspace_id=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(q)}` })
                .then(data => { if (mine === seq.current) { setResults(Array.isArray(data) ? data : []); setError(''); } })
                .catch(err => {
                    if (mine !== seq.current) return;
                    setResults(null);
                    setError(navigator.onLine === false ? __('Search needs a connection. Try again when you are back online.', 'professional-notebook') : ((err && err.message) || __('Search failed.', 'professional-notebook')));
                })
                .then(() => { if (mine === seq.current) setBusy(false); });
        }, 300);
        return () => clearTimeout(t);
    }, [query, workspaceId]);

    const folderName = (id) => {
        const f = folders.find(x => Number(x.id) === Number(id));
        return f ? f.title : '';
    };

    return (
        <Sheet title={__('Search', 'professional-notebook')} onClose={onClose} wide className="pn-search-sheet">
            <form className="pn-search-form" role="search" onSubmit={(e) => e.preventDefault()}>
                <input className="pn-input" type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus
                    placeholder={__('Search notes, lists, links and contacts', 'professional-notebook')} aria-label={__('Search this workspace', 'professional-notebook')} />
            </form>
            {error && <p className="pn-search-note" role="alert">{error}</p>}
            {!error && query.trim().length < 2 && <p className="pn-search-note">{__('Type at least two letters.', 'professional-notebook')}</p>}
            {!error && busy && results === null && <p className="pn-search-note">{__('Searching...', 'professional-notebook')}</p>}
            {!error && results && (
                <>
                    <p className="pn-search-note" aria-live="polite">
                        {results.length ? sprintf(_n('%d note found', '%d notes found', results.length, 'professional-notebook'), results.length) : __('Nothing found.', 'professional-notebook')}
                    </p>
                    <ul className="pn-search-results">
                        {results.map(r => (
                            <li key={r.id}>
                                <button type="button" className="pn-search-hit" onClick={() => onOpen(r)}>
                                    <span className="pn-search-title"><Highlight text={r.title} query={query} /></span>
                                    <span className="pn-search-where">
                                        📁 {folderName(r.parent_id)}{r.page_title ? ` › ${r.page_title}` : ''}
                                    </span>
                                    {r.snippet && <span className="pn-search-snippet"><Highlight text={r.snippet} query={query} /></span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </Sheet>
    );
};

export const SearchButton = ({ onClick, isMobile }) => (
    isMobile ? (
        <button type="button" className="pn-icon-btn" onClick={onClick} aria-label={__('Search', 'professional-notebook')} title={__('Search', 'professional-notebook')}>{Icon.search(20)}</button>
    ) : (
        <button type="button" className="pn-appbar-btn" onClick={onClick} title={__('Search this workspace', 'professional-notebook')}>{Icon.search(18)} {__('Search', 'professional-notebook')}</button>
    )
);

export default SearchSheet;
