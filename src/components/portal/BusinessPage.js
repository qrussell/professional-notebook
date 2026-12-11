import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, ImageField, TextField, ContactCard, SaveBar } from './common';

const NETWORKS = { facebook: 'Facebook', instagram: 'Instagram', linkedin: 'LinkedIn', x: 'X', youtube: 'YouTube', tiktok: 'TikTok' };

/** The business profile: the contact card on every shared workspace. */
const BusinessPage = ({ me, reloadMe }) => {
    const [b, setB] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/business').then(setB).catch(() => {}); }, []);
    if (!b) return <div className="pn-skeleton" style={{ height: '300px' }} />;
    const set = (k) => (v) => setB({ ...b, [k]: v });
    const save = (e) => {
        e.preventDefault(); setState('saving');
        const { photo, ...rest } = b;
        api('/portal/business', 'POST', rest).then(nb => { setB(nb); setState('saved'); reloadMe && reloadMe(); }).catch(err => setState(err.message || 'error'));
    };
    return (
        <div className="pn-wizard">
            <form onSubmit={save} className="pn-form">
                <TextField id="pn-bz-bname" label={__('Business name', 'professional-notebook')} value={b.business_name} onChange={set('business_name')} required />
                <TextField id="pn-bz-name" label={__('Your name', 'professional-notebook')} value={b.person_name} onChange={set('person_name')} />
                <TextField id="pn-bz-title" label={__('Title', 'professional-notebook')} value={b.title} onChange={set('title')} />
                <ImageField label={__('Photo', 'professional-notebook')} round value={{ id: b.photo_id, url: b.photo }} onChange={v => setB({ ...b, photo_id: v.id, photo: v.url })} />
                <TextField id="pn-bz-phone" type="tel" label={__('Phone', 'professional-notebook')} value={b.phone} onChange={set('phone')} />
                <TextField id="pn-bz-email" type="email" label={__('Email', 'professional-notebook')} value={b.email} onChange={set('email')} />
                <TextField id="pn-bz-web" label={__('Website', 'professional-notebook')} value={b.website} onChange={set('website')} placeholder="https://" />
                <TextField id="pn-bz-addr" type="textarea" label={__('Address', 'professional-notebook')} value={b.address} onChange={set('address')} />
                <TextField id="pn-bz-lic" label={__('Licence number', 'professional-notebook')} value={b.licence} onChange={set('licence')} />
                {Object.entries(NETWORKS).map(([k, label]) => (
                    <TextField key={k} id={'pn-bz-' + k} label={label} value={(b.social || {})[k]} onChange={v => setB({ ...b, social: { ...(b.social || {}), [k]: v } })} placeholder="https://" />
                ))}
                <SaveBar state={state} />
            </form>
            <div className="pn-wizard-preview"><ContactCard card={b} accent={me && me.brand && me.brand.accent} /></div>
        </div>
    );
};

export default BusinessPage;
