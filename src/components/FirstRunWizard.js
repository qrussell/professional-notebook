/**
 * First-run wizard: shown to someone with no workspaces yet. Three short
 * steps: name the workspace (colour and emoji logo), pick some ready-made
 * notes, then invite people. Every step uses the normal REST routes, and the
 * person can skip to the plain workspace list at any time.
 * Professional Notebook: shown only to people with no workspaces at all who don't
 * run shared workspaces (not the notebook owner, who has the portal setup wizard,
 * nor staff); the business's Clients templates are left out of step 2.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { InviteLink, JoinWithCode } from './Invite';
import { WorkspaceLogo, MAX_PINNED } from './WorkspaceCard';

const COLORS = ['#0284c7', '#0f766e', '#7c3aed', '#db2777', '#ea580c', '#334155'];
const EMOJI = ['🏠', '👨‍👩‍👧‍👦', '💼', '❤️', '⭐', '🌳', '📚', '✈️'];
// Ticked at the start: the notes most households want first.
const SUGGESTED = ['builtin-emergency-info', 'builtin-wifi-utilities', 'builtin-grocery-list'];
export const WIZARD_SKIP_KEY = 'pronb-wizard-skipped';

const Steps = ({ step }) => (
    <ol className="pn-wiz-steps" aria-label={__('Steps', 'professional-notebook')}>
        {[__('Name', 'professional-notebook'), __('Notes', 'professional-notebook'), __('Invite', 'professional-notebook')].map((label, i) => (
            <li key={label} className={i + 1 === step ? 'is-now' : i + 1 < step ? 'is-done' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
                <span className="pn-wiz-dot">{i + 1 < step ? '✓' : i + 1}</span>{label}
            </li>
        ))}
    </ol>
);

const FirstRunWizard = ({ appName, onCreated, onFinish, onSkip, onJoined }) => {
    const [step, setStep] = useState(0);
    const [name, setName] = useState('');
    const [color, setColor] = useState(COLORS[0]);
    const [logo, setLogo] = useState('🏠');
    const [workspace, setWorkspace] = useState(null);
    const [templates, setTemplates] = useState(null);
    const [picked, setPicked] = useState(SUGGESTED);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [isJoining, setIsJoining] = useState(false);

    useEffect(() => {
        if (step !== 2 || !workspace || templates) return;
        apiFetch({ path: `/professional-notebook/v1/templates?workspace_id=${workspace.id}&kind=note` })
            .then((list) => setTemplates(list.filter(t => t.builtin && t.pack !== 'clients')))
            .catch(() => setTemplates([]));
    }, [step, workspace]);

    const createWorkspace = (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true); setError('');
        apiFetch({ path: '/professional-notebook/v1/workspaces/create', method: 'POST', data: { name: name.trim(), color } })
            .then((ws) => {
                setWorkspace(ws);
                onCreated(ws);
                return logo ? apiFetch({ path: `/professional-notebook/v1/workspaces/${ws.id}/card`, method: 'PUT', data: { logo } }).catch(() => null) : null;
            })
            .then(() => { setBusy(false); setStep(2); })
            .catch((err) => { setBusy(false); setError(err.message || __('Could not create the workspace.', 'professional-notebook')); });
    };

    // One folder per category, the chosen notes inside, pinned to the card.
    const addNotes = async () => {
        const chosen = (templates || []).filter(t => picked.includes(t.id));
        if (!chosen.length) { setStep(3); return; }
        setBusy(true); setError('');
        try {
            const folders = {};
            const made = [];
            for (const t of chosen) {
                const cat = t.category || __('Notes', 'professional-notebook');
                if (!folders[cat]) {
                    const f = await apiFetch({ path: '/professional-notebook/v1/notes/create', method: 'POST', data: { workspace_id: workspace.id, title: cat, parent_id: 0 } });
                    folders[cat] = f.id;
                }
                const n = await apiFetch({ path: '/professional-notebook/v1/notes/create', method: 'POST', data: { workspace_id: workspace.id, title: t.title, parent_id: folders[cat], template_id: t.id } });
                made.push(n.id);
            }
            await apiFetch({ path: `/professional-notebook/v1/workspaces/${workspace.id}/card`, method: 'PUT', data: { pinned: made.slice(0, MAX_PINNED) } }).catch(() => null);
            setBusy(false); setStep(3);
        } catch (err) {
            setBusy(false); setError(err.message || __('Some notes could not be added.', 'professional-notebook'));
        }
    };

    const toggle = (id) => setPicked(picked.includes(id) ? picked.filter(p => p !== id) : [...picked, id]);
    const skip = (
        <button type="button" className="pn-link-btn pn-wiz-skip" onClick={onSkip}>{__('Skip setup', 'professional-notebook')}</button>
    );

    if (step === 0) {
        return (
            <section className="pn-wiz" aria-labelledby="pn-wiz-title">
                <div className="pn-wiz-hero" aria-hidden="true">📒</div>
                <h2 id="pn-wiz-title">{sprintf(__('Welcome to %s', 'professional-notebook'), appName)}</h2>
                <p className="pn-wiz-lead">{__('A workspace is your own notebook to share with family, friends or a team: lists, dates, links and notes, all in one place.', 'professional-notebook')}</p>
                <div className="pn-wiz-choices">
                    <button type="button" className="pn-btn pn-btn-primary pn-btn-lg" onClick={() => setStep(1)}>{__('Start a workspace', 'professional-notebook')}</button>
                    <button type="button" className="pn-btn pn-btn-lg" onClick={() => setIsJoining(true)}>{__('I have an invite code', 'professional-notebook')}</button>
                </div>
                {skip}
                {isJoining && <JoinWithCode onClose={() => setIsJoining(false)} onJoined={(r) => { setIsJoining(false); onJoined(r); }} />}
            </section>
        );
    }

    return (
        <section className="pn-wiz" aria-labelledby="pn-wiz-title">
            <Steps step={step} />
            {step === 1 && (
                <form className="pn-form" onSubmit={createWorkspace}>
                    <h2 id="pn-wiz-title">{__('Name your workspace', 'professional-notebook')}</h2>
                    <div className="pn-wiz-preview" style={{ backgroundColor: color }}>
                        <WorkspaceLogo logo={logo} name={name || '?'} size={44} />
                        <span>{name || __('The Smith Family', 'professional-notebook')}</span>
                    </div>
                    <div className="pn-field">
                        <label className="pn-label" htmlFor="pn-wiz-name">{__('Workspace Name', 'professional-notebook')}</label>
                        <input id="pn-wiz-name" className="pn-input" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={__('e.g. The Smith Family', 'professional-notebook')} required autoFocus />
                    </div>
                    <div className="pn-field">
                        <span className="pn-label">{__('Colour', 'professional-notebook')}</span>
                        <div className="pn-wiz-swatches" role="group" aria-label={__('Colour', 'professional-notebook')}>
                            {COLORS.map(c => <button type="button" key={c} className={`pn-swatch ${c === color ? 'is-on' : ''}`} style={{ backgroundColor: c }} onClick={() => setColor(c)} aria-label={c} aria-pressed={c === color} />)}
                            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} aria-label={__('Other colour', 'professional-notebook')} className="pn-swatch-picker" />
                        </div>
                    </div>
                    <div className="pn-field">
                        <span className="pn-label">{__('Logo', 'professional-notebook')}</span>
                        <div className="pn-emoji-row" role="group" aria-label={__('Pick an emoji', 'professional-notebook')}>
                            {EMOJI.map(em => <button type="button" key={em} className={`pn-emoji-btn ${logo === em ? 'is-on' : ''}`} onClick={() => setLogo(logo === em ? '' : em)} aria-pressed={logo === em}>{em}</button>)}
                        </div>
                        <p className="pn-search-note">{__('You can upload a picture later from the workspace card.', 'professional-notebook')}</p>
                    </div>
                    {error && <p className="pn-field-error" role="alert">{error}</p>}
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn" onClick={() => setStep(0)}>{__('Back', 'professional-notebook')}</button>
                        <button type="submit" className="pn-btn pn-btn-primary" disabled={busy || !name.trim()}>{busy ? __('Creating...', 'professional-notebook') : __('Next', 'professional-notebook')}</button>
                    </div>
                </form>
            )}
            {step === 2 && (
                <div>
                    <h2 id="pn-wiz-title">{__('Add some ready-made notes', 'professional-notebook')}</h2>
                    <p className="pn-wiz-lead">{__('Pick a few to start with. They go into folders by topic and are pinned to the workspace card. You can add more later from the template gallery.', 'professional-notebook')}</p>
                    {!templates ? <div className="pn-skeleton" style={{ height: '160px' }} /> : (
                        <div className="pn-wiz-tpls">
                            {templates.map(t => (
                                <label key={t.id} className={`pn-wiz-tpl ${picked.includes(t.id) ? 'is-on' : ''}`}>
                                    <input type="checkbox" checked={picked.includes(t.id)} onChange={() => toggle(t.id)} />
                                    <span className="pn-wiz-tpl-icon" aria-hidden="true">{t.icon || '📝'}</span>
                                    <span className="pn-wiz-tpl-text">
                                        <strong>{t.title}</strong>
                                        <span>{t.description}</span>
                                    </span>
                                </label>
                            ))}
                        </div>
                    )}
                    {error && <p className="pn-field-error" role="alert">{error}</p>}
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn" onClick={() => setStep(3)} disabled={busy}>{__('Skip', 'professional-notebook')}</button>
                        <button type="button" className="pn-btn pn-btn-primary" onClick={addNotes} disabled={busy || !templates}>
                            {busy ? __('Adding...', 'professional-notebook') : picked.length ? sprintf(__('Add %d notes', 'professional-notebook'), picked.length) : __('Next', 'professional-notebook')}
                        </button>
                    </div>
                </div>
            )}
            {step === 3 && (
                <div>
                    <h2 id="pn-wiz-title">{__('Invite your people', 'professional-notebook')}</h2>
                    <p className="pn-wiz-lead">{__('Share this link or let them scan the QR code. You can also invite by email from Manage Access.', 'professional-notebook')}</p>
                    <InviteLink workspaceId={workspace.id} workspaceName={workspace.name || name} />
                    <div className="pn-form-actions">
                        <button type="button" className="pn-btn pn-btn-primary pn-btn-lg" onClick={() => onFinish(workspace)}>{__('Open my workspace', 'professional-notebook')}</button>
                    </div>
                </div>
            )}
        </section>
    );
};

export default FirstRunWizard;
