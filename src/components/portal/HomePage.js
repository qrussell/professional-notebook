import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { api } from './common';
import { navigate } from '../../nav';

const stepLabel = (s) => ({
    password: __('Set your password', 'professional-notebook'),
    business: __('Add your business name, logo and colour', 'professional-notebook'),
    contact: __('Fill in your contact card', 'professional-notebook'),
    workspace: __('Create your first shared workspace', 'professional-notebook'),
    invite: __('Invite your first clients', 'professional-notebook'),
})[s];

/** Portal home: what's left to set up, and counts (never content). */
const HomePage = ({ me }) => {
    const [summary, setSummary] = useState(null);
    useEffect(() => { api('/portal/summary').then(setSummary).catch(() => setSummary({ counts: [] })); }, []);
    const setup = summary && summary.setup;
    const open = setup ? Object.entries(setup.steps).filter(([, v]) => v !== 'done') : [];
    return (
        <div>
            {setup && open.length > 0 && (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', marginBottom: '18px', background: '#fff' }}>
                    <h3 style={{ marginTop: 0 }}>{__('Finish setting up', 'professional-notebook')}</h3>
                    <ul style={{ margin: '0 0 12px', paddingLeft: '20px' }}>
                        {open.map(([s, v]) => <li key={s}>{stepLabel(s)}{v === 'skipped' ? ` (${__('skipped', 'professional-notebook')})` : ''}</li>)}
                    </ul>
                    <button type="button" className="pn-btn pn-btn-primary" onClick={() => navigate({ portal: 'setup' })}>{__('Continue setup', 'professional-notebook')}</button>
                </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '12px' }}>
                {(summary ? summary.counts : [0, 1, 2]).map((c, i) => summary ? (
                    <div key={c.key || i} style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '14px', background: '#fff' }}>
                        <div style={{ fontSize: '28px', fontWeight: 800, color: '#0f172a' }}>{c.value}</div>
                        <div style={{ fontSize: '13px', color: '#64748b' }}>{c.label}</div>
                    </div>
                ) : <div key={i} className="pn-skeleton" style={{ height: '84px' }} />)}
            </div>
        </div>
    );
};

export default HomePage;
