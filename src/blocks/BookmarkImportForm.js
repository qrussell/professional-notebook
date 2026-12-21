/**
 * Links block: import sheet for a browser bookmarks file or pasted addresses.
 * Its own chunk, loaded when someone opens Import in a Links block.
 */
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import { parseBookmarksHtml, parseBookmarksText, withoutDuplicates, MAX_IMPORT, MAX_FILE_BYTES } from './bookmarkImport';

const MAX_LINKS = 2000; // the server keeps at most this many items in a block

/** Import sheet: pick a browser bookmarks file or paste addresses, choose folders, import. */
const ImportForm = ({ existing, onImport, onCancel }) => {
    const [found, setFound] = useState(null); // null until something is read
    const [paste, setPaste] = useState('');
    const [error, setError] = useState('');
    const [skipFolders, setSkipFolders] = useState([]);
    const [useFolders, setUseFolders] = useState(true);

    const readFile = (file) => {
        setError('');
        if (!file) return;
        if (file.size > MAX_FILE_BYTES) { setError(__('That file is too big. Bookmark exports are usually well under 5 MB.', 'professional-notebook')); return; }
        const reader = new FileReader();
        reader.onload = () => {
            const links = parseBookmarksHtml(String(reader.result || ''));
            if (!links.length) { setError(__('No web links found in that file. Choose the HTML file your browser exported.', 'professional-notebook')); return; }
            setSkipFolders([]);
            setFound(links);
        };
        reader.onerror = () => setError(__('Could not read that file.', 'professional-notebook'));
        reader.readAsText(file);
    };
    const readPaste = () => {
        const links = parseBookmarksText(paste);
        if (!links.length) { setError(__('No web addresses found. Put one address on each line.', 'professional-notebook')); return; }
        setError('');
        setSkipFolders([]);
        setFound(links);
    };

    if (!found) {
        return (
            <div className="pn-form">
                <p className="pn-search-note">{__('In Chrome, Edge, Firefox or Safari, export your bookmarks to an HTML file (look for "Export bookmarks" in the bookmarks manager), then choose that file here. It is read on this device; only the links you import are saved.', 'professional-notebook')}</p>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-bm-file">{__('Bookmarks file', 'professional-notebook')}</label>
                    <input id="pn-bm-file" className="pn-input" type="file" accept=".html,.htm,text/html" onChange={(e) => readFile(e.target.files && e.target.files[0])} />
                </div>
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-bm-paste">{__('Or paste web addresses, one per line', 'professional-notebook')}</label>
                    <textarea id="pn-bm-paste" className="pn-input" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'https://portal.example.com  Client portal\nbooking.example.com'} />
                </div>
                {error && <span className="pn-field-error" role="alert">{error}</span>}
                <div className="pn-form-actions">
                    <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                    <button type="button" className="pn-btn pn-btn-primary" onClick={readPaste} disabled={!paste.trim()}>{__('Read Addresses', 'professional-notebook')}</button>
                </div>
            </div>
        );
    }

    const folders = {};
    found.forEach(l => { folders[l.folder] = (folders[l.folder] || 0) + 1; });
    const folderNames = Object.keys(folders).sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
    const chosen = found.filter(l => !skipFolders.includes(l.folder));
    const { fresh, dupes } = withoutDuplicates(chosen, existing);
    const room = Math.max(0, Math.min(MAX_IMPORT, MAX_LINKS - existing.length));
    const toImport = fresh.slice(0, room);
    const toggle = (f) => setSkipFolders(s => (s.includes(f) ? s.filter(x => x !== f) : [...s, f]));

    return (
        <div className="pn-form">
            <p className="pn-search-note">
                {sprintf(_n('Found %d link.', 'Found %d links.', found.length, 'professional-notebook'), found.length)}
                {folderNames.length > 1 && ` ${sprintf(__('They are in %d folders; untick any you want to leave out.', 'professional-notebook'), folderNames.length)}`}
            </p>
            {folderNames.length > 1 && (
                <div className="pn-bm-folders" role="group" aria-label={__('Folders to import', 'professional-notebook')}>
                    {folderNames.map(f => (
                        <label key={`f-${f}`} className="pn-pin-opt">
                            <input type="checkbox" checked={!skipFolders.includes(f)} onChange={() => toggle(f)} />
                            <span>{f || __('Not in a folder', 'professional-notebook')} <span className="pn-org-meta">({folders[f]})</span></span>
                        </label>
                    ))}
                </div>
            )}
            {folderNames.some(Boolean) && (
                <label className="pn-pin-opt">
                    <input type="checkbox" checked={useFolders} onChange={(e) => setUseFolders(e.target.checked)} />
                    <span>{__('Use folder names as categories', 'professional-notebook')}</span>
                </label>
            )}
            {dupes > 0 && <p className="pn-search-note">{sprintf(_n('%d link is already in this block and will be skipped.', '%d links are already in this block and will be skipped.', dupes, 'professional-notebook'), dupes)}</p>}
            {fresh.length > room && <p className="pn-field-error" role="status">{sprintf(__('Only the first %d links will be imported. Split big collections across several Links blocks.', 'professional-notebook'), room)}</p>}
            <div className="pn-form-actions">
                <button type="button" className="pn-btn" onClick={() => setFound(null)}>{__('Back', 'professional-notebook')}</button>
                <button type="button" className="pn-btn pn-btn-primary" disabled={!toImport.length}
                    onClick={() => onImport(toImport.map(l => ({ ...l, category: useFolders ? l.folder : '' })))}>
                    {sprintf(_n('Import %d Link', 'Import %d Links', toImport.length, 'professional-notebook'), toImport.length)}
                </button>
            </div>
        </div>
    );
};

export default ImportForm;
