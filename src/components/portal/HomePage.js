import { __, sprintf } from '@wordpress/i18n';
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

// Where each open step is done outside the wizard.
const stepPage = { password: 'setup', business: 'business', contact: 'business', workspace: 'workspaces', invite: 'members' };

/** Portal home: what's left to set up, and counts (never content). */
const HomePage = ({ me }) => {
    const [summary, setSummary] = useState(null);
    useEffect(() => { api('/portal/summary').then(setSummary).catch(() => setSummary({ counts: [] })); }, []);
    const setup = summary && summary.setup;
    const steps = setup ? Object.entries(setup.steps) : [];
    const done = steps.filter(([, v]) => v === 'done').length;
    return (
        <div>
            {setup && done < steps.length && (
                <div className="pn-setup-box" style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '16px', marginBottom: '18px', background: '#fff' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
                        <h3 style={{ margin: 0 }}>{__('Finish setting up', 'professional-notebook')}</h3>
                        <span className="pn-setup-count" style={{ fontSize: '14px', color: '#64748b' }}>{sprintf(
                            /* translators: 1: steps done, 2: all steps */
                            __('%1$d of %2$d done', 'professional-notebook'), done, steps.length)}</span>
                    </div>
                    <ul style={{ margin: '0 0 12px', padding: 0, listStyle: 'none' }}>
                        {steps.map(([s, v]) => (
                            <li key={s} className={'pn-setup-step' + (v === 'done' ? ' is-done' : '')} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0' }}>
                                <span aria-hidden="true" style={{ width: '20px', height: '20px', borderRadius: '50%', flex: 'none', display: 'grid', placeItems: 'center', fontSize: '12px', fontWeight: 700,
                                    background: v === 'done' ? 'var(--pn-accent)' : '#fff', color: 'var(--pn-accent-text)', border: v === 'done' ? 'none' : '2px solid #cbd5e1' }}>{v === 'done' ? '✓' : ''}</span>
                                {v === 'done' ? (
                                    <span style={{ color: '#64748b' }}><span className="screen-reader-text pn-sr">{__('Done:', 'professional-notebook')} </span>{stepLabel(s)}</span>
                                ) : (
                                    <button type="button" className="pn-link-btn" onClick={() => navigate({ portal: stepPage[s] })}
                                        style={{ background: 'none', border: 0, padding: 0, color: 'var(--pn-accent)', fontWeight: 600, cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
                                        {stepLabel(s)}{v === 'skipped' ? ` (${__('skipped', 'professional-notebook')})` : ''}
                                    </button>
                                )}
                            </li>
                        ))}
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
