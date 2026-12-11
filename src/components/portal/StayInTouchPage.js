/**
 * Owner portal: Stay in touch (1.1.0). Consent wording, the people who opted in to
 * news (with CSV export) and whether members may hide the "Provided by" line.
 * Needs pronb_manage_notebook.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

const NS = '/professional-notebook/v1';

const StayInTouchPage = () => {
    const [data, setData] = useState(null);
    const [text, setText] = useState('');
    const [footer, setFooter] = useState(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        apiFetch({ path: `${NS}/portal/consent` }).then(d => { setData(d); setText(d.custom ? d.text : ''); }).catch(() => setData({ people: [] }));
        apiFetch({ path: `${NS}/portal/footer` }).then(setFooter).catch(() => {});
    }, []);

    const saveText = (e) => {
        e.preventDefault();
        apiFetch({ path: `${NS}/portal/consent`, method: 'POST', data: { text } })
            .then(d => { setData(d); setNote(__('Saved.', 'professional-notebook')); })
            .catch(err => setNote(err.message || __('Could not save.', 'professional-notebook')));
    };

    const saveFooter = (hideable) => {
        setFooter({ ...footer, hideable });
        apiFetch({ path: `${NS}/portal/footer`, method: 'POST', data: { hideable } }).then(setFooter);
    };

    // The REST nonce goes in a header, so the file is fetched and saved from memory.
    const downloadCsv = () => {
        apiFetch({ path: `${NS}/portal/consent.csv`, parse: false })
            .then(r => r.blob())
            .then(blob => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `marketing-consent-${new Date().toISOString().slice(0, 10)}.csv`;
                document.body.appendChild(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            })
            .catch(() => setNote(__('Could not download the list.', 'professional-notebook')));
    };

    if (!data) return <div className="pn-skeleton" style={{ height: '120px' }} />;
    const people = data.people || [];

    return (
        <div className="pn-portal-page">
            <h2>{__('Stay in touch', 'professional-notebook')}</h2>

            <section className="pn-portal-section">
                <h3>{__('News by email', 'professional-notebook')}</h3>
                <p className="pn-check-help">{__('Members choose this themselves: an unticked box when they sign up and in their account settings. Only people who opted in are listed and exported.', 'professional-notebook')}</p>
                <form className="pn-form" onSubmit={saveText}>
                    <div className="pn-field">
                        <label className="pn-label" htmlFor="pn-consent-text">{__('Wording next to the box', 'professional-notebook')}</label>
                        <textarea id="pn-consent-text" className="pn-input" rows={3} maxLength={500} value={text} placeholder={data.default_text} onChange={(e) => { setText(e.target.value); setNote(''); }} />
                        <span className="pn-check-help">{__('Each person\'s record keeps the wording they agreed to. Leave empty for the default.', 'professional-notebook')}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <button type="submit" className="pn-btn pn-btn-primary">{__('Save wording', 'professional-notebook')}</button>
                        {note && <span className="pn-check-help" role="status">{note}</span>}
                    </div>
                </form>
            </section>

            <section className="pn-portal-section">
                <div className="pn-portal-head">
                    {/* translators: %d: number of people */}
                    <h3>{sprintf(__('Opted in (%d)', 'professional-notebook'), people.length)}</h3>
                    <button type="button" className="pn-btn" onClick={downloadCsv} disabled={!people.length}>{__('Download CSV', 'professional-notebook')}</button>
                </div>
                {people.length === 0 ? <p className="pn-check-help">{__('Nobody has opted in yet.', 'professional-notebook')}</p> : (
                    <div className="pn-list">
                        {people.map(p => (
                            <div key={p.id} className="pn-row" style={{ cursor: 'default' }}>
                                <span className="pn-row-text">
                                    <span className="pn-row-title" style={{ display: 'block' }}>{p.name}</span>
                                    <span className="pn-row-meta" style={{ display: 'block' }}>{p.email} · {new Date(p.at).toLocaleDateString()}</span>
                                </span>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            {footer && (
                <section className="pn-portal-section">
                    <h3>{__('"Provided by" line', 'professional-notebook')}</h3>
                    {/* translators: %s: business name */}
                    <p className="pn-check-help">{sprintf(__('Members see "Provided by %s" at the bottom of their workspace list and their own workspaces.', 'professional-notebook'), footer.name)}</p>
                    <label className="pn-check-row">
                        <input type="checkbox" checked={!!footer.hideable} onChange={(e) => saveFooter(e.target.checked)} />
                        <span>{__('Let members hide it in their account settings', 'professional-notebook')}</span>
                    </label>
                </section>
            )}
        </div>
    );
};

export default StayInTouchPage;
