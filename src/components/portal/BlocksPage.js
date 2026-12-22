/**
 * Owner portal: Blocks and storage. Which block types people can add, and whether
 * photos and files can be uploaded. Saves at once (GET|POST /portal/settings).
 * Needs pronb_manage_notebook.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api } from './common';

/** Keep the running app in step, so Add Block changes without a reload. */
const applyToApp = (d) => {
    const cfg = window.pronbAppConfig;
    if (!cfg || !d) return;
    cfg.disabledBlocks = d.blocks.filter(b => !b.on).map(b => b.type);
    cfg.mediaEnabled = d.media ? '1' : '0';
};

const BlocksPage = () => {
    const [data, setData] = useState(null);
    const [note, setNote] = useState('');

    useEffect(() => {
        api('/portal/settings').then(setData).catch(() => setNote(__('Could not load the settings.', 'professional-notebook')));
    }, []);

    const save = (patch) => {
        setNote('');
        api('/portal/settings', 'POST', patch)
            .then(d => { setData(d); applyToApp(d); setNote(__('Saved.', 'professional-notebook')); })
            .catch(err => setNote(err.message || __('Could not save.', 'professional-notebook')));
    };

    const toggle = (type, on) => {
        const next = data.blocks.map(b => (b.type === type ? { ...b, on } : b));
        setData({ ...data, blocks: next });
        save({ on: next.filter(b => b.on).map(b => b.type) });
    };

    if (!data) return note ? <p className="pn-field-error" role="alert">{note}</p> : <div className="pn-skeleton" style={{ height: '120px' }} />;

    const groups = [];
    data.blocks.forEach(b => { if (!groups.includes(b.group)) groups.push(b.group); });

    return (
        <div className="pn-portal-page">
            <h2>{__('Blocks and storage', 'professional-notebook')}</h2>

            <section className="pn-portal-section">
                <h3>{__('Blocks people can add', 'professional-notebook')}</h3>
                <p className="pn-check-help">{__('Unticked blocks leave the Add Block sheet and the template gallery. Blocks already in notes stay and keep working. Text is always on.', 'professional-notebook')}</p>
                {groups.map(g => (
                    <fieldset key={g} className="pn-field" style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
                        <legend className="pn-label">{g}</legend>
                        {data.blocks.filter(b => b.group === g).map(b => (
                            <label key={b.type} className="pn-check-row">
                                <input type="checkbox" checked={b.on} disabled={b.fixed} onChange={(e) => toggle(b.type, e.target.checked)} />
                                <span>{b.label}{b.fixed ? ' ' + __('(set by your developer)', 'professional-notebook') : ''}</span>
                            </label>
                        ))}
                    </fieldset>
                ))}
            </section>

            <section className="pn-portal-section">
                <h3>{__('Photos and files', 'professional-notebook')}</h3>
                {/* translators: 1: storage per workspace in MB, 2: largest file in MB */}
                <p className="pn-check-help">{sprintf(__('Files are private to each workspace\'s members. Each workspace can store %1$d MB, and each file can be up to %2$d MB (your developer sets these limits).', 'professional-notebook'), data.quota_mb, data.file_mb)}</p>
                <label className="pn-check-row">
                    <input type="checkbox" checked={data.media} disabled={data.media_fixed} onChange={(e) => { setData({ ...data, media: e.target.checked }); save({ media: e.target.checked }); }} />
                    <span>{__('People can upload photos and files', 'professional-notebook')}{data.media_fixed ? ' ' + __('(set by your developer)', 'professional-notebook') : ''}</span>
                </label>
                <p className="pn-check-help">{__('When this is off, photos and files already added can still be opened.', 'professional-notebook')}</p>
            </section>

            {note && <p className="pn-check-help" role="status">{note}</p>}
        </div>
    );
};

export default BlocksPage;
