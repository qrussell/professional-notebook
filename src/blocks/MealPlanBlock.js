/**
 * Meal plan block: a week of meals. Each meal is free text or a link to a
 * recipe note; "Add ingredients to a list" collects the ingredients of the
 * linked recipes into a checklist note, like Recipe's own "Send to".
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { Sheet } from '../components/ui';
import { navigate } from '../nav';
import { newId } from './lists';

export const MEALS = () => [
    { id: 'breakfast', label: __('Breakfast', 'professional-notebook') },
    { id: 'lunch', label: __('Lunch', 'professional-notebook') },
    { id: 'dinner', label: __('Dinner', 'professional-notebook') },
    { id: 'snack', label: __('Snack', 'professional-notebook') },
];

// Weekdays use JavaScript's numbering (0 = Sunday) so a plan reads the same
// whatever day the site's week starts on.
const weekdayName = (d) => new Date(2023, 0, 1 + d).toLocaleDateString(undefined, { weekday: 'long' });
const startOfWeek = () => Number((window.pronbAppConfig || {}).startOfWeek || 0) % 7;
const weekOrder = () => { const s = startOfWeek(); return [0, 1, 2, 3, 4, 5, 6].map(i => (s + i) % 7); };

const notesCache = {};
const useWorkspaceNotes = (workspaceId, enabled) => {
    const [notes, setNotes] = useState(notesCache[workspaceId] || null);
    useEffect(() => {
        if (!enabled || !workspaceId || notesCache[workspaceId]) return;
        apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspaceId}` })
            .then((list) => { notesCache[workspaceId] = list; setNotes(list); })
            .catch(() => setNotes([]));
    }, [workspaceId, enabled]);
    return notes;
};

const MealForm = ({ meal, dayLabel, mealLabel, notes, onSave, onCancel, onClear }) => {
    const [text, setText] = useState(meal ? meal.text || '' : '');
    const [noteId, setNoteId] = useState(meal && meal.noteId ? String(meal.noteId) : '');
    const folders = (notes || []).filter(n => Number(n.parent_id) === 0);
    const pick = (id) => {
        setNoteId(id);
        const n = (notes || []).find(x => String(x.id) === id);
        if (n && (!text.trim() || (meal && meal.noteId && text === meal.text))) setText(n.title);
    };
    return (
        <form className="pn-form" onSubmit={(e) => { e.preventDefault(); onSave({ text: text.trim(), noteId: noteId ? Number(noteId) : 0 }); }}>
            <p className="pn-search-note">{sprintf(__('%1$s, %2$s', 'professional-notebook'), dayLabel, mealLabel)}</p>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-meal-text">{__('Meal', 'professional-notebook')}</label>
                <input id="pn-meal-text" className="pn-input" type="text" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} autoFocus placeholder={__('e.g. Tacos, Leftovers, Eat out', 'professional-notebook')} />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-meal-note">{__('Recipe note (optional)', 'professional-notebook')}</label>
                <select id="pn-meal-note" className="pn-input" value={noteId} onChange={(e) => pick(e.target.value)} disabled={!notes}>
                    <option value="">{notes ? __('No recipe', 'professional-notebook') : __('Loading notes…', 'professional-notebook')}</option>
                    {folders.map(f => (
                        <optgroup key={f.id} label={f.title}>
                            {(notes || []).filter(n => Number(n.parent_id) === Number(f.id)).map(n => <option key={n.id} value={String(n.id)}>{n.title}</option>)}
                        </optgroup>
                    ))}
                </select>
            </div>
            <div className="pn-form-actions">
                {onClear && <button type="button" className="pn-btn pn-btn-danger" onClick={onClear}>{__('Clear', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{__('Save', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

/** Ingredients still to buy from the recipe blocks of these notes. */
const collectIngredients = async (noteIds) => {
    const out = [];
    for (const id of noteIds) {
        try {
            const n = await apiFetch({ path: `/professional-notebook/v1/notes/${id}` });
            const c = n.content || [];
            const tabs = c.tabs ? c.tabs : [{ blocks: Array.isArray(c) ? c : [] }];
            tabs.forEach(t => (t.blocks || []).forEach(b => {
                if (b.type !== 'recipe-prep') return;
                (b.ingredients || []).forEach(ing => {
                    if ((ing.text || '').trim() && !ing.completed) out.push({ text: `${ing.qty ? `${ing.qty} ` : ''}${ing.text} [${n.title}]`, category: ing.category || '' });
                });
            }));
        } catch (e) { /* a deleted or unreadable recipe is skipped */ }
    }
    return out;
};

/** Append items to the first checklist of a note (or a new one), with a retry on a concurrent edit. */
const appendToList = (noteId, items, retries = 1) => apiFetch({ path: `/professional-notebook/v1/notes/${noteId}` }).then((target) => {
    const c = target.content || [];
    let tabs = c.tabs ? c.tabs : (Array.isArray(c) ? [{ id: 'tab_1', title: __('Page 1', 'professional-notebook'), blocks: c }] : []);
    const add = items.map(i => ({ id: newId('item'), text: i.text, category: i.category, completed: false }));
    let done = false;
    tabs = tabs.map(t => {
        if (done) return t;
        const blocks = [...(t.blocks || [])];
        const at = blocks.findIndex(b => b.type === 'checklist');
        if (at === -1) return t;
        blocks[at] = { ...blocks[at], items: [...(blocks[at].items || []), ...add] };
        done = true;
        return { ...t, blocks };
    });
    if (!done) {
        if (!tabs.length) tabs = [{ id: newId('tab'), title: __('Page 1', 'professional-notebook'), blocks: [] }];
        tabs[0] = { ...tabs[0], blocks: [...(tabs[0].blocks || []), { id: newId('blk'), type: 'checklist', items: add }] };
    }
    return apiFetch({ path: `/professional-notebook/v1/notes/${noteId}`, method: 'PUT', data: { content: { tabs }, last_modified: target.last_modified } });
}).catch((err) => {
    if (retries > 0 && (err.code === 'conflict' || err.status === 409)) return appendToList(noteId, items, retries - 1);
    throw err;
});

const MealPlanBlock = ({ block, updateBlock, isEditMode, canEdit = true, workspaceId, noteId }) => {
    const items = Array.isArray(block.items) ? block.items : [];
    const shownMeals = MEALS().filter(m => (Array.isArray(block.meals) && block.meals.length ? block.meals : ['dinner']).includes(m.id));
    const [editing, setEditing] = useState(null); // { day, meal }
    const [sending, setSending] = useState(false);
    const [target, setTarget] = useState('');
    const [status, setStatus] = useState('');
    const notes = useWorkspaceNotes(workspaceId, !!editing || sending);
    const today = new Date().getDay();

    const save = (patch) => updateBlock(block.id, patch);
    const find = (day, meal) => items.find(i => Number(i.day) === day && i.meal === meal);
    const setMeal = (day, meal, data) => {
        const rest = items.filter(i => !(Number(i.day) === day && i.meal === meal));
        save({ items: data && (data.text || data.noteId) ? [...rest, { id: (find(day, meal) || {}).id || newId('meal'), day, meal, ...data }] : rest });
        setEditing(null);
    };
    const toggleMeal = (id) => {
        const list = shownMeals.map(m => m.id);
        const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id];
        save({ meals: MEALS().map(m => m.id).filter(x => next.includes(x)) });
    };
    const openNote = (id) => {
        const n = (notesCache[workspaceId] || []).find(x => Number(x.id) === Number(id));
        if (n) { navigate({ ws: String(workspaceId), folder: Number(n.parent_id), note: Number(id) }); return; }
        apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspaceId}` }).then((list) => {
            notesCache[workspaceId] = list;
            const m = list.find(x => Number(x.id) === Number(id));
            if (m) navigate({ ws: String(workspaceId), folder: Number(m.parent_id), note: Number(id) });
        }).catch(() => {});
    };
    const linked = [...new Set(items.filter(i => i.noteId).map(i => Number(i.noteId)))];
    const sendIngredients = async () => {
        if (!target) return;
        setStatus(__('Collecting ingredients…', 'professional-notebook'));
        try {
            const ings = await collectIngredients(linked);
            if (!ings.length) { setStatus(__('The linked recipes have no ingredients left to buy.', 'professional-notebook')); return; }
            await appendToList(Number(target), ings);
            setStatus(sprintf(__('Added %d ingredients to the list.', 'professional-notebook'), ings.length));
            setTimeout(() => { setSending(false); setStatus(''); }, 1500);
        } catch (err) {
            setStatus((err && err.message) || __('Could not add the ingredients.', 'professional-notebook'));
        }
    };

    const heading = (block.title || '').trim() || __('Meal Plan', 'professional-notebook');
    const editingMeal = editing ? find(editing.day, editing.meal) : null;

    return (
        <div className="pn-org-block pn-meal-block">
            {isEditMode && canEdit ? (
                <>
                    <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => save({ title: e.target.value })}
                        placeholder={__('Meal Plan', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
                    <div className="pn-meal-toggles" role="group" aria-label={__('Meals to plan', 'professional-notebook')}>
                        {MEALS().map(m => (
                            <label key={m.id} className="pn-pin-opt">
                                <input type="checkbox" checked={shownMeals.some(x => x.id === m.id)} disabled={shownMeals.length === 1 && shownMeals[0].id === m.id} onChange={() => toggleMeal(m.id)} />
                                <span>{m.label}</span>
                            </label>
                        ))}
                    </div>
                </>
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}
            <div className="pn-meal-week">
                {weekOrder().map(day => (
                    <div key={day} className={`pn-meal-day ${day === today ? 'is-today' : ''}`}>
                        <div className="pn-meal-dayname">{weekdayName(day)}{day === today && <span className="pn-meal-today">{__('Today', 'professional-notebook')}</span>}</div>
                        <div className="pn-meal-slots">
                            {shownMeals.map(m => {
                                const it = find(day, m.id);
                                const label = shownMeals.length > 1 ? <span className="pn-meal-kind">{m.label}</span> : null;
                                if (!it) {
                                    return canEdit
                                        ? <button key={m.id} type="button" className="pn-meal-slot is-empty" onClick={() => setEditing({ day, meal: m.id })}>{label}<span>+ {__('Plan', 'professional-notebook')}</span></button>
                                        : <div key={m.id} className="pn-meal-slot is-empty">{label}<span>—</span></div>;
                                }
                                return (
                                    <div key={m.id} className="pn-meal-slot">
                                        {label}
                                        {canEdit
                                            ? <button type="button" className="pn-meal-text" onClick={() => setEditing({ day, meal: m.id })}>{it.text || '…'}</button>
                                            : <span className="pn-meal-text">{it.text}</span>}
                                        {it.noteId > 0 && <button type="button" className="pn-meal-recipe" onClick={() => openNote(it.noteId)} title={__('Open recipe', 'professional-notebook')}>📖 {__('Recipe', 'professional-notebook')}</button>}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>

            {canEdit && (
                <div className="pn-org-add-row pn-hide-print">
                    {linked.length > 0 && <button type="button" className="pn-org-add" onClick={() => { setSending(true); setStatus(''); }}>🛒 {__('Add ingredients to a list', 'professional-notebook')}</button>}
                    {items.length > 0 && <button type="button" className="pn-org-add" onClick={() => { if (window.confirm(__('Clear the whole week?', 'professional-notebook'))) save({ items: [] }); }}>{__('Clear week', 'professional-notebook')}</button>}
                </div>
            )}

            {editing && (
                <Sheet title={editingMeal ? __('Edit Meal', 'professional-notebook') : __('Plan a Meal', 'professional-notebook')} onClose={() => setEditing(null)}>
                    <MealForm meal={editingMeal} notes={notes} dayLabel={weekdayName(editing.day)} mealLabel={(MEALS().find(m => m.id === editing.meal) || {}).label}
                        onSave={(data) => setMeal(editing.day, editing.meal, data)} onCancel={() => setEditing(null)}
                        onClear={editingMeal ? () => setMeal(editing.day, editing.meal, null) : null} />
                </Sheet>
            )}
            {sending && (
                <Sheet title={__('Add Ingredients to a List', 'professional-notebook')} onClose={() => setSending(false)}>
                    <div className="pn-form">
                        <p className="pn-search-note">{sprintf(__('Ingredients not yet ticked in %d linked recipes go to the first checklist of the note you pick.', 'professional-notebook'), linked.length)}</p>
                        <div className="pn-field">
                            <label className="pn-label" htmlFor="pn-meal-target">{__('Shopping list note', 'professional-notebook')}</label>
                            <select id="pn-meal-target" className="pn-input" value={target} onChange={(e) => setTarget(e.target.value)}>
                                <option value="">{notes ? __('Pick a note', 'professional-notebook') : __('Loading notes…', 'professional-notebook')}</option>
                                {(notes || []).filter(n => Number(n.parent_id) !== 0 && Number(n.id) !== Number(noteId)).map(n => <option key={n.id} value={String(n.id)}>{n.title}</option>)}
                            </select>
                        </div>
                        {status && <p className="pn-upload-progress" role="status">{status}</p>}
                        <div className="pn-form-actions">
                            <button type="button" className="pn-btn" onClick={() => setSending(false)}>{__('Cancel', 'professional-notebook')}</button>
                            <button type="button" className="pn-btn pn-btn-primary" onClick={sendIngredients} disabled={!target}>{__('Add Ingredients', 'professional-notebook')}</button>
                        </div>
                    </div>
                </Sheet>
            )}
        </div>
    );
};

export default MealPlanBlock;
