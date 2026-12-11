import { __ } from '@wordpress/i18n';
import pages from './pages';
import { navigate } from '../../nav';

/** The owner portal: a menu of the pages this person may open, and the open page. */
const Portal = ({ me, page, reloadMe }) => {
    if (!me) return <div className="pn-app-list-padding"><div className="pn-skeleton" style={{ height: '200px' }} /></div>;
    const can = (cap) => !!(me && me.can && me.can[cap]);
    const allowed = pages.filter(p => can(p.cap));
    const active = allowed.find(p => p.id === page) || allowed[0];
    if (!active) {
        return <div className="pn-app-list-padding"><p>{__('The portal is for the notebook owner and staff.', 'professional-notebook')}</p></div>;
    }
    const Page = active.component;
    return (
        <div className="pn-app-list-padding pn-portal-wrap">
            <style>{`.pn-portal-nav { display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0 18px; padding: 0; list-style: none; }
                .pn-portal-nav button { border: 1px solid #e2e8f0; background: #fff; border-radius: 999px; padding: 6px 12px; font-size: 14px; cursor: pointer; color: #334155; }
                .pn-portal-nav button[aria-current="page"] { background: var(--pn-accent); color: var(--pn-accent-text); border-color: transparent; font-weight: 700; }`}</style>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <h2 style={{ margin: '8px 0' }}>{__('Portal', 'professional-notebook')}</h2>
                <button type="button" className="pn-btn" onClick={() => navigate({})}>{__('Back to the notebook', 'professional-notebook')}</button>
            </div>
            <ul className="pn-portal-nav">
                {allowed.filter(p => !p.hidden || p.id === active.id).map(p => (
                    <li key={p.id}><button type="button" aria-current={p.id === active.id ? 'page' : undefined} onClick={() => navigate({ portal: p.id })}><span aria-hidden="true">{p.icon}</span> {p.label()}</button></li>
                ))}
            </ul>
            <Page me={me} reloadMe={reloadMe} onChanged={reloadMe} />
        </div>
    );
};

export default Portal;
