import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import pages, { groups } from './pages';
import { navigate } from '../../nav';
import { Sheet, useIsMobile } from '../ui';

const portalNavStyles = `
.pn-portal-layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 24px; align-items: start; }
.pn-portal-side { position: sticky; top: 12px; }
.pn-portal-nav { margin: 0; padding: 0; list-style: none; }
.pn-portal-group { margin: 14px 0 4px; padding: 0 10px; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #475569; }
.pn-portal-nav button { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; border: 0; background: transparent; border-radius: 8px; padding: 8px 10px; font-size: 15px; cursor: pointer; color: #334155; }
.pn-portal-nav button:hover { background: #f1f5f9; }
.pn-portal-nav button[aria-current="page"] { background: var(--pn-accent); color: var(--pn-accent-text); font-weight: 700; }
.pn-portal-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.pn-portal-top h2 { margin: 8px 0; }
.pn-portal-menu-btn { display: inline-flex; align-items: center; gap: 6px; }
.pn-portal-sheet .pn-portal-nav button { padding: 12px 10px; font-size: 16px; }
.pn-portal-tools { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 14px; }
.pn-portal-search { flex: 1; min-width: 200px; }
.pn-client-filters { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.pn-ws-page section { margin-top: 26px; }
.pn-portal-main, .pn-person-sheet .pn-sheet-body { font-size: 15px; line-height: 1.5; }
.pn-ws-page h3 { font-weight: 700; font-size: 20px; }
.pn-ws-page h4, .pn-person-sheet h4 { margin: 0 0 8px; font-size: 16px; font-weight: 700; }
.pn-portal-main p { font-size: inherit; line-height: inherit; }
.pn-ws-back { margin-bottom: 12px; }
@media (max-width: 767px) { .pn-portal-layout { display: block; } }
`;

/** The page list, grouped: top-level pages first, then each group with its heading. */
const PortalNav = ({ allowed, active, onPick }) => {
    const top = allowed.filter(p => !p.group && (!p.hidden || p.id === active.id));
    const item = (p) => (
        <li key={p.id}>
            <button type="button" aria-current={p.id === active.id ? 'page' : undefined} onClick={() => onPick(p.id)}>
                <span aria-hidden="true">{p.icon}</span> {p.label()}
            </button>
        </li>
    );
    return (
        <nav aria-label={__('Portal', 'professional-notebook')}>
            <ul className="pn-portal-nav">{top.map(item)}</ul>
            {groups.map(g => {
                const list = allowed.filter(p => p.group === g.id && (!p.hidden || p.id === active.id));
                if (!list.length) return null;
                return (
                    <div key={g.id}>
                        <p className="pn-portal-group" id={`pn-portal-group-${g.id}`}>{typeof g.label === 'function' ? g.label() : g.label}</p>
                        <ul className="pn-portal-nav" aria-labelledby={`pn-portal-group-${g.id}`}>{list.map(item)}</ul>
                    </div>
                );
            })}
        </nav>
    );
};

/** The owner portal: a grouped menu of the pages this person may open, and the open page. */
const Portal = ({ me, page, item, reloadMe }) => {
    const isMobile = useIsMobile();
    const [menuOpen, setMenuOpen] = useState(false);
    if (!me) return <div className="pn-app-list-padding"><div className="pn-skeleton" style={{ height: '200px' }} /></div>;
    const can = (cap) => !!(me && me.can && me.can[cap]);
    const allowed = pages.filter(p => can(p.cap) && !(p.hideCap && can(p.hideCap)));
    const active = allowed.find(p => p.id === page) || allowed[0];
    if (!active) {
        return <div className="pn-app-list-padding"><p>{__('The portal is for the notebook owner and staff.', 'professional-notebook')}</p></div>;
    }
    const Page = active.component;
    const pick = (id) => { setMenuOpen(false); navigate({ portal: id }); };
    return (
        <div className="pn-app-list-padding pn-portal-wrap">
            <style>{portalNavStyles}</style>
            <div className="pn-portal-top">
                <h2>{__('Portal', 'professional-notebook')}</h2>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {isMobile && (
                        <button type="button" className="pn-btn pn-portal-menu-btn" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
                            <span aria-hidden="true">{active.icon}</span> {active.label()} <span aria-hidden="true">▾</span>
                        </button>
                    )}
                    <button type="button" className="pn-btn" onClick={() => navigate({})}>{__('Back to the notebook', 'professional-notebook')}</button>
                </div>
            </div>
            <div className="pn-portal-layout">
                {!isMobile && <aside className="pn-portal-side"><PortalNav allowed={allowed} active={active} onPick={pick} /></aside>}
                <div className="pn-portal-main"><Page key={active.id + (item || '')} item={item} me={me} reloadMe={reloadMe} onChanged={reloadMe} /></div>
            </div>
            {isMobile && menuOpen && (
                <Sheet title={__('Portal', 'professional-notebook')} onClose={() => setMenuOpen(false)} className="pn-portal-sheet">
                    <PortalNav allowed={allowed} active={active} onPick={pick} />
                </Sheet>
            )}
        </div>
    );
};

export default Portal;
