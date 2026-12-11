import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

export const api = (path, method = 'GET', data) => apiFetch({ path: '/professional-notebook/v1' + path, method, ...(data !== undefined ? { data } : {}) });

/** Uploads an image to the Media Library (the owner may upload files) and returns { id, url }. */
export const uploadImage = (file) => {
    const body = new window.FormData();
    body.append('file', file, file.name);
    return apiFetch({ path: '/wp/v2/media', method: 'POST', body }).then(m => ({
        id: m.id,
        url: (m.media_details && m.media_details.sizes && (m.media_details.sizes.medium || m.media_details.sizes.thumbnail || {}).source_url) || m.source_url,
    }));
};

/** An image field: preview, "Upload" and "Remove". value = { id, url }. */
export const ImageField = ({ label, value, onChange, round = false, help }) => {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pick = (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        if (!/^image\//.test(file.type)) { setError(__('Please choose an image (PNG or JPG).', 'professional-notebook')); return; }
        setBusy(true); setError('');
        uploadImage(file).then(img => { setBusy(false); onChange(img); })
            .catch(err => { setBusy(false); setError(err.message || __('Upload failed.', 'professional-notebook')); });
    };
    return (
        <div className="pn-field">
            <span className="pn-label">{label}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: round ? '50%' : '12px', border: '1px solid #e2e8f0', background: value && value.url ? `#fff url(${value.url}) center/cover no-repeat` : '#f8fafc', flexShrink: 0 }} aria-hidden="true" />
                <label className="pn-btn" style={{ cursor: 'pointer' }}>
                    {busy ? __('Uploading...', 'professional-notebook') : (value && value.id ? __('Change', 'professional-notebook') : __('Upload', 'professional-notebook'))}
                    <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={pick} style={{ display: 'none' }} disabled={busy} />
                </label>
                {value && value.id ? <button type="button" className="pn-btn" onClick={() => onChange({ id: 0, url: '' })}>{__('Remove', 'professional-notebook')}</button> : null}
            </div>
            {help && <div style={{ fontSize: '13px', color: '#64748b', marginTop: '6px' }}>{help}</div>}
            {error && <div role="alert" style={{ fontSize: '13px', color: '#b91c1c', marginTop: '6px' }}>{error}</div>}
        </div>
    );
};

export const TextField = ({ id, label, value, onChange, type = 'text', required = false, placeholder = '', help, autoFocus }) => (
    <div className="pn-field">
        <label className="pn-label" htmlFor={id}>{label}{required ? ' *' : ''}</label>
        {type === 'textarea'
            ? <textarea id={id} className="pn-input" rows={3} value={value || ''} onChange={e => onChange(e.target.value)} placeholder={placeholder} required={required} />
            : <input id={id} className="pn-input" type={type} value={value || ''} onChange={e => onChange(e.target.value)} placeholder={placeholder} required={required} autoFocus={autoFocus} />}
        {help && <div style={{ fontSize: '13px', color: '#64748b', marginTop: '6px' }}>{help}</div>}
    </div>
);

/** Black or white text, whichever reads better on a colour. */
export const textOn = (hex) => {
    const h = (hex || '#0284c7').replace('#', '');
    if (h.length !== 6) return '#fff';
    const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0f172a' : '#fff';
};

/** The owner's contact card as clients see it. */
export const ContactCard = ({ card, accent }) => {
    if (!card || !(card.person_name || card.business_name)) return null;
    return (
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', padding: '10px', border: '1px solid #e2e8f0', borderRadius: '10px', background: '#fff' }}>
            {card.photo ? <img src={card.photo} alt="" width="40" height="40" style={{ borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                : <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: '50%', background: accent || '#0284c7', color: textOn(accent), display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0 }}>{(card.person_name || card.business_name || '?').slice(0, 1).toUpperCase()}</div>}
            <div style={{ minWidth: 0, fontSize: '12px', color: '#475569', lineHeight: 1.4 }}>
                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '13px' }}>{card.person_name || card.business_name}</div>
                {(card.title || card.business_name) && <div>{[card.title, card.person_name ? card.business_name : ''].filter(Boolean).join(', ')}</div>}
                {card.phone && <div>{card.phone}</div>}
                {card.email && <div style={{ wordBreak: 'break-all' }}>{card.email}</div>}
            </div>
        </div>
    );
};

/** A phone-sized preview of what clients will see. */
export const PhonePreview = ({ appName, logo, accent, card, workspaceName }) => (
    <div aria-label={__('Preview', 'professional-notebook')} style={{ width: '240px', maxWidth: '100%', margin: '0 auto', border: '8px solid #0f172a', borderRadius: '28px', overflow: 'hidden', background: '#f8fafc', boxShadow: '0 10px 30px -12px rgba(15,23,42,.5)' }}>
        <div style={{ background: accent || '#0284c7', color: textOn(accent), padding: '14px 12px', display: 'flex', alignItems: 'center', gap: '8px', minHeight: '28px' }}>
            {logo && <img src={logo} alt="" style={{ height: '28px', maxWidth: '70px', objectFit: 'contain', background: '#fff', borderRadius: '6px', padding: '2px' }} />}
            <strong style={{ fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{appName || __('Your notebook', 'professional-notebook')}</strong>
        </div>
        <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', minHeight: '300px' }}>
            <ContactCard card={card} accent={accent} />
            <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 600 }}>{__('Shared with you', 'professional-notebook')}</div>
            <div style={{ background: accent || '#0284c7', color: textOn(accent), borderRadius: '10px', padding: '12px', minHeight: '56px', display: 'flex', alignItems: 'flex-end', fontWeight: 700, fontSize: '13px' }}>
                {workspaceName || __('Smith home search', 'professional-notebook')}
            </div>
            <div style={{ border: '2px dashed #cbd5e1', borderRadius: '10px', padding: '12px', color: '#64748b', fontSize: '12px', textAlign: 'center' }}>{__('+ Their own workspaces', 'professional-notebook')}</div>
        </div>
    </div>
);

/** Save button with "Saved" / error feedback. */
export const SaveBar = ({ state, extra }) => (
    <div className="pn-form-actions" style={{ alignItems: 'center', justifyContent: 'flex-start', flexWrap: 'wrap' }}>
        <button type="submit" className="pn-btn pn-btn-primary" disabled={state === 'saving'}>{state === 'saving' ? __('Saving...', 'professional-notebook') : __('Save', 'professional-notebook')}</button>
        {extra}
        {state === 'saved' && <span role="status" style={{ color: '#15803d' }}>{__('Saved', 'professional-notebook')}</span>}
        {state && !['saving', 'saved'].includes(state) && <span role="alert" style={{ color: '#b91c1c' }}>{state}</span>}
    </div>
);
