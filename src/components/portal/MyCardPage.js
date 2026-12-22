import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api, TextField, ImageField, ContactCard, SaveBar } from './common';

/**
 * Staff: their own contact card (#20). Clients of the shared workspaces they manage see it in
 * place of the owner's name, with the business name and branding kept.
 */
const MyCardPage = ({ me }) => {
    const [card, setCard] = useState(null);
    const [state, setState] = useState('');
    useEffect(() => { api('/portal/my-card').then(setCard).catch(() => setCard({})); }, []);
    if (!card) return <div className="pn-skeleton" style={{ height: '200px' }} />;
    const set = (k) => (v) => { setCard({ ...card, [k]: v }); setState(''); };
    const save = (e) => {
        e.preventDefault();
        setState('saving');
        api('/portal/my-card', 'POST', { person_name: card.person_name, title: card.title, phone: card.phone, email: card.email, photo_id: card.photo_id || 0 })
            .then(c => { setCard(c); setState('saved'); }).catch(err => setState(err.message));
    };
    const biz = card.business || {};
    const shown = card.person_name
        ? { ...biz, person_name: card.person_name, title: card.title, phone: card.phone || biz.phone, email: card.email || biz.email, photo: card.photo || '' }
        : biz;
    return (
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <form onSubmit={save} className="pn-form" style={{ flex: '1 1 320px', maxWidth: '520px' }}>
                <p style={{ marginTop: 0, color: '#475569' }}>{__('Clients of the shared workspaces you manage see this card. Leave your name empty to show the business profile instead.', 'professional-notebook')}</p>
                <TextField id="pn-mc-name" label={__('Your name', 'professional-notebook')} value={card.person_name} onChange={set('person_name')} />
                <TextField id="pn-mc-title" label={__('Job title', 'professional-notebook')} value={card.title} onChange={set('title')} />
                <TextField id="pn-mc-phone" type="tel" label={__('Phone', 'professional-notebook')} value={card.phone} onChange={set('phone')} help={__('Empty: the business phone is shown.', 'professional-notebook')} />
                <TextField id="pn-mc-email" type="email" label={__('Email', 'professional-notebook')} value={card.email} onChange={set('email')} help={__('Empty: the business email is shown.', 'professional-notebook')} />
                <ImageField label={__('Photo', 'professional-notebook')} round value={{ id: card.photo_id, url: card.photo }} onChange={img => setCard({ ...card, photo_id: img.id, photo: img.url })} />
                <SaveBar state={state} />
            </form>
            <div style={{ flex: '0 1 280px' }}>
                <div className="pn-label" style={{ marginBottom: '8px' }}>{__('What clients see', 'professional-notebook')}</div>
                <ContactCard card={shown} accent={me && me.brand && me.brand.accent} />
            </div>
        </div>
    );
};

export default MyCardPage;
