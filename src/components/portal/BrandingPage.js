import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, ImageField, TextField, PhonePreview, SaveBar } from './common';

/** App name, short name, icon, logo, accent colour, login welcome and background. */
const BrandingPage = ({ me, reloadMe }) => {
    const [b, setB] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/brand').then(setB).catch(() => {}); }, []);
    if (!b) return <div className="pn-skeleton" style={{ height: '300px' }} />;
    const img = (k) => ({ id: b[k + '_id'], url: b[k] });
    const setImg = (k) => (v) => setB({ ...b, [k + '_id']: v.id, [k]: v.url });
    const save = (e) => {
        e.preventDefault(); setState('saving');
        api('/portal/brand', 'POST', { app_name: b.app_name, short_name: b.short_name, accent: b.accent, login_welcome: b.login_welcome, logo_id: b.logo_id || 0, icon_id: b.icon_id || 0, login_bg_id: b.login_bg_id || 0 })
            .then(nb => { setB(nb); setState('saved'); reloadMe && reloadMe(); }).catch(err => setState(err.message || 'error'));
    };
    return (
        <div className="pn-wizard">
            <form onSubmit={save} className="pn-form">
                <TextField id="pn-br-name" label={__('App name', 'professional-notebook')} value={b.app_name} onChange={v => setB({ ...b, app_name: v })} />
                <TextField id="pn-br-short" label={__('Short name (under the icon on phones)', 'professional-notebook')} value={b.short_name} onChange={v => setB({ ...b, short_name: v })} />
                <ImageField label={__('Logo', 'professional-notebook')} value={img('logo')} onChange={setImg('logo')} />
                <ImageField label={__('App icon', 'professional-notebook')} value={img('icon')} onChange={setImg('icon')} help={__('Square, at least 512 by 512 pixels. People who installed the app may need to reinstall it to see a new icon.', 'professional-notebook')} />
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-br-accent">{__('Accent colour', 'professional-notebook')}</label>
                    <input id="pn-br-accent" type="color" value={b.accent || '#0284c7'} onChange={e => setB({ ...b, accent: e.target.value })} style={{ width: '100%', height: '44px', padding: '2px', border: '1px solid #cbd5e1', borderRadius: '10px', background: '#fff' }} />
                </div>
                <TextField id="pn-br-welcome" type="textarea" label={__('Sign-in page welcome', 'professional-notebook')} value={b.login_welcome} onChange={v => setB({ ...b, login_welcome: v })} />
                <ImageField label={__('Sign-in page background', 'professional-notebook')} value={img('login_bg')} onChange={setImg('login_bg')} />
                <SaveBar state={state} />
            </form>
            <div className="pn-wizard-preview"><PhonePreview appName={b.app_name} logo={b.logo} accent={b.accent} card={me && me.owner_card} /></div>
        </div>
    );
};

export default BrandingPage;
