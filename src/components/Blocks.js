import { __, sprintf } from '@wordpress/i18n';
import { useRef, useEffect, useState } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';
import { daysUntil } from '../blocks/DatesBlock';
import { shortDate, useMembers, memberName } from '../blocks/members';

// Categories in the order they first appear in the list (the author's order); items with no
// category come last. Used for display and the edit-mode suggestions (they were sorted A to Z,
// which put "Moving day" before "One week before").
export const categoryOrder = (list) => {
    const seen = [];
    let blank = false;
    list.forEach((x) => {
        const cat = (x.category || '').trim();
        if (cat === '') blank = true;
        else if (!seen.includes(cat)) seen.push(cat);
    });
    return blank ? [...seen, ''] : seen;
};

// Moves every entry of one category up or down past the next category, keeping the entries'
// own order. Returns a new list.
export const moveCategory = (list, cat, dir) => {
    const order = categoryOrder(list).filter(c => c !== '');
    const i = order.indexOf(cat);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return list;
    [order[i], order[j]] = [order[j], order[i]];
    const byCat = (c) => list.filter(x => (x.category || '').trim() === c);
    return [...order.flatMap(byCat), ...byCat('')];
};

// Edit Layout: the block's categories with up and down buttons.
const CategoryOrder = ({ list, onChange }) => {
    const cats = categoryOrder(list).filter(c => c !== '');
    if (cats.length < 2) return null;
    const btn = { border: '1px solid #cbd5e1', background: 'white', borderRadius: '4px', width: '28px', height: '28px', cursor: 'pointer', color: '#475569', padding: 0 };
    return (
        <div className="pn-cat-order" style={{ marginBottom: '15px', padding: '10px', background: 'white', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
            <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#475569', marginBottom: '6px' }}>{__('Category order', 'professional-notebook')}</div>
            {cats.map((cat, i) => (
                <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '3px 0' }}>
                    <span style={{ flex: 1, fontSize: '14px', color: '#334155' }}>{cat}</span>
                    <button type="button" style={btn} disabled={i === 0} onClick={() => onChange(moveCategory(list, cat, -1))}
                        aria-label={__('Move up', 'professional-notebook') + ': ' + cat} title={__('Move up', 'professional-notebook')}>↑</button>
                    <button type="button" style={btn} disabled={i === cats.length - 1} onClick={() => onChange(moveCategory(list, cat, 1))}
                        aria-label={__('Move down', 'professional-notebook') + ': ' + cat} title={__('Move down', 'professional-notebook')}>↓</button>
                </div>
            ))}
        </div>
    );
};

// -----------------------------
// 1. CHECKLIST BLOCK
// -----------------------------
/** Who a to-do is for and when it is due, under its text. */
const TodoMeta = ({ item, members }) => {
    const name = memberName(members, item.assignee);
    const left = item.due ? daysUntil(item.due) : null;
    if (!name && left === null) return null;
    const late = left !== null && left < 0 && !item.completed;
    return (
        <span className="pn-todo-meta">
            {name && <span>👤 {name}</span>}
            {left !== null && <span className={late ? 'is-late' : ''}>📅 {late ? sprintf(__('Overdue, was due %s', 'professional-notebook'), shortDate(item.due)) : sprintf(__('Due %s', 'professional-notebook'), shortDate(item.due))}</span>}
        </span>
    );
};

export const ChecklistBlock = ({ block, updateBlock, isEditMode, canTick = true, workspaceId }) => {
    const [focusedCatId, setFocusedCatId] = useState(null);
    const items = block.items || [];
    const members = useMembers(isEditMode || items.some(i => i.assignee) ? workspaceId : 0);

    const blockCategories = categoryOrder(items).filter(c => c !== '');
    const inputRefs = useRef([]);
    const [nextFocusIndex, setNextFocusIndex] = useState(null);

    useEffect(() => {
        if (nextFocusIndex !== null && inputRefs.current[nextFocusIndex]) {
            inputRefs.current[nextFocusIndex].focus();
            setNextFocusIndex(null);
        }
    }, [items, nextFocusIndex]);

    const handleAddItem = (currentIndex) => {
        let inheritedCategory = '';
        if (currentIndex !== undefined && items[currentIndex]) {
            inheritedCategory = items[currentIndex].category || '';
        } else if (items.length > 0) {
            inheritedCategory = items[items.length - 1].category || '';
        }

        const newItem = { id: Date.now(), text: '', category: inheritedCategory, completed: false };
        const newItems = [...items];

        if (currentIndex !== undefined) {
            newItems.splice(currentIndex + 1, 0, newItem);
            setNextFocusIndex(currentIndex + 1);
        } else {
            newItems.push(newItem);
            setNextFocusIndex(newItems.length - 1);
        }

        updateBlock(block.id, { items: newItems });
    };

    const handleToggleItem = (itemId, currentCompleted) => {
        if (!canTick) return; // Viewers: their ticks would never be saved.
        const newItems = items.map(item => item.id === itemId ? { ...item, completed: !currentCompleted } : item);
        updateBlock(block.id, { items: newItems }, true);
    };

    const handleUpdateField = (itemId, field, newValue) => {
        const newItems = items.map(item => item.id === itemId ? { ...item, [field]: newValue } : item);
        updateBlock(block.id, { items: newItems });
    };

    const handleKeyDown = (e, index) => {
        if (!isEditMode) return;
        if (e.key === 'Enter') {
            e.preventDefault();
            handleAddItem(index);
        } else if (e.key === 'Backspace' && items[index].text === '' && items[index].category === '') {
            e.preventDefault();
            if (items.length > 1) {
                const newItems = items.filter((_, i) => i !== index);
                updateBlock(block.id, { items: newItems });
                setNextFocusIndex(index > 0 ? index - 1 : 0);
            }
        }
    };

    const groupedItems = items.reduce((acc, item) => {
        const cat = (item.category || '').trim();
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
    }, Object.create(null));

    const sortedCats = categoryOrder(items);

    return (
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '4px', padding: '15px', backgroundColor: '#f8fafc', textAlign: 'left' }}>
            <style>{`.responsive-center { text-align: left; } @media (min-width: 768px) { .responsive-center { text-align: center; } }`}</style>
            
            <h4 className="responsive-center" style={{ margin: '0 0 15px 0', color: '#475569', fontSize: '12px', textTransform: 'uppercase' }}>
                {__('Checklist', 'professional-notebook')}
            </h4>
                        
            {isEditMode && <CategoryOrder list={items} onChange={(newItems) => updateBlock(block.id, { items: newItems })} />}
            {isEditMode ? (
                items.map((item, index) => (
                    <div key={item.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', marginBottom: '15px', paddingBottom: '12px', borderBottom: '1px dashed #e2e8f0' }}>
                        
                        <input type="checkbox" disabled aria-label={item.text || __('Empty item', 'professional-notebook')} style={{ transform: 'scale(1.2)', flexShrink: 0, opacity: 0.5, marginTop: '8px' }} />
                        
                        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, gap: '6px' }}>
                            <input 
                                type="text" 
                                ref={el => inputRefs.current && (inputRefs.current[index] = el)}
                                value={item.text} 
                                onChange={(e) => handleUpdateField(item.id, 'text', e.target.value)}
                                onKeyDown={(e) => handleKeyDown(e, index)}
                                placeholder={__("Task description...", 'professional-notebook')}
                                style={{ width: '100%', border: 'none', borderBottom: '1px dashed #cbd5e1', background: 'transparent', outline: 'none', fontSize: '16px', padding: '4px 0', color: '#0f172a' }}
                            />
                            
                            <div style={{ position: 'relative', width: '100%', maxWidth: '180px' }}>
                                <input 
                                    type="text" 
                                    placeholder={__("+ Add Category (optional)", 'professional-notebook')}
                                    value={item.category || ''} 
                                    onChange={(e) => handleUpdateField(item.id, 'category', e.target.value)}
                                    onFocus={() => setFocusedCatId(item.id)}
                                    onBlur={() => setTimeout(() => setFocusedCatId(null), 150)}
                                    style={{ width: '100%', fontSize: '12px', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '4px 8px', outline: 'none', backgroundColor: '#f1f5f9', color: '#475569', boxSizing: 'border-box' }}
                                />

                                {focusedCatId === item.id && blockCategories.length > 0 && (
                                    <div style={{ position: 'absolute', top: '100%', left: 0, width: '100%', backgroundColor: 'white', border: '1px solid #cbd5e1', borderRadius: '4px', marginTop: '4px', zIndex: 100, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: '150px', overflowY: 'auto' }}>
                                        {blockCategories
                                            .filter(cat => cat.toLowerCase().includes((item.category || '').toLowerCase()))
                                            .map(cat => (
                                                <div 
                                                    key={cat} 
                                                    onClick={() => {
                                                        handleUpdateField(item.id, 'category', cat);
                                                        setFocusedCatId(null);
                                                    }}
                                                    style={{ padding: '8px 12px', fontSize: '12px', color: '#334155', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', backgroundColor: 'white' }}
                                                >
                                                    {cat}
                                                </div>
                                            ))}
                                        
                                        {blockCategories.filter(cat => cat.toLowerCase().includes((item.category || '').toLowerCase())).length === 0 && (
                                            <div style={{ padding: '8px 12px', fontSize: '12px', color: '#64748b', fontStyle: 'italic' }}>
                                                {__('New category...', 'professional-notebook')}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="pn-todo-fields">
                                <label>{__('Who', 'professional-notebook')}
                                    <select value={item.assignee || 0} onChange={(e) => handleUpdateField(item.id, 'assignee', Number(e.target.value))}>
                                        <option value={0}>{__('Anyone', 'professional-notebook')}</option>
                                        {members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                                        {!!item.assignee && members.length > 0 && !memberName(members, item.assignee) && <option value={item.assignee}>{__('Former member', 'professional-notebook')}</option>}
                                    </select>
                                </label>
                                <label>{__('Due', 'professional-notebook')}
                                    <input type="date" value={item.due || ''} onChange={(e) => handleUpdateField(item.id, 'due', e.target.value)} />
                                </label>
                            </div>
                        </div>
                    </div>
                ))
            ) : (
                sortedCats.map(cat => (
                    <div key={`cat-${cat}`} style={{ marginBottom: '15px' }}>
                        {cat ? (
                            <div className="responsive-center" style={{ fontSize: '12px', fontWeight: 'bold', color: '#334155', backgroundColor: '#e2e8f0', padding: '6px', borderRadius: '4px', marginBottom: '10px' }}>
                                {cat}
                            </div>
                        ) : (
                            <div style={{ borderBottom: '1px solid #e2e8f0', marginBottom: '8px' }}></div>
                        )}
                        {groupedItems[cat].map(item => (
                            <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px', opacity: item.completed ? 0.6 : 1 }}>
                                <input type="checkbox" checked={item.completed} disabled={!canTick} aria-label={item.text || __('Empty item', 'professional-notebook')} onChange={() => handleToggleItem(item.id, item.completed)} style={{ transform: 'scale(1.2)', cursor: canTick ? 'pointer' : 'default', flexShrink: 0 }} />
                                <span style={{ flex: 1, textAlign: 'left', fontSize: '16px', color: '#334155' }}>
                                    <span style={{ textDecoration: item.completed ? 'line-through' : 'none' }}>{item.text || __('Empty item', 'professional-notebook')}</span>
                                    <TodoMeta item={item} members={members} />
                                </span>
                            </div>
                        ))}
                    </div>
                ))
            )}
            
            {isEditMode && (
                <button onClick={() => handleAddItem()} style={{ marginTop: '10px', background: 'transparent', border: '1px dashed #cbd5e1', color: '#475569', padding: '8px 10px', borderRadius: '4px', cursor: 'pointer', width: '100%', fontWeight: 'bold' }}>
                    + {__('Add Item', 'professional-notebook')}
                </button>
            )}
        </div>
    );
};

// -----------------------------
// 2. CHORE CHART BLOCK
// -----------------------------
export const ChoreChartBlock = ({ block, updateBlock, isEditMode, canTick = true }) => {
    const [focusedCatId, setFocusedCatId] = useState(null);
    const inputRefs = useRef({}); 
    
    const rows = block.rows || [];
    const daysOfWeek = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

    const blockCategories = categoryOrder(rows).filter(c => c !== '');

    const handleAddRow = (inheritedCategory = '') => {
        const newRowId = `row_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
        const newRow = { id: newRowId, text: '', category: inheritedCategory, days: Array(7).fill(false) };
        updateBlock(block.id, { rows: [...rows, newRow] });
        return newRowId; 
    };

    const handleUpdateRow = (rowId, field, value) => {
        updateBlock(block.id, {
            rows: rows.map(r => r.id === rowId ? { ...r, [field]: value } : r)
        });
    };

    const handleDeleteRow = (rowId) => {
        updateBlock(block.id, { rows: rows.filter(r => r.id !== rowId) });
    };

    const handleToggleDay = (rowId, dayIndex) => {
        if (!canTick) return;
        updateBlock(block.id, {
            rows: rows.map(r => {
                if (r.id === rowId) {
                    const newDays = [...r.days];
                    newDays[dayIndex] = !newDays[dayIndex];
                    return { ...r, days: newDays };
                }
                return r;
            })
        });
    };

    const handleKeyDown = (e, rowId, currentCategory) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            const newRowId = handleAddRow(currentCategory);
            setTimeout(() => {
                if (inputRefs.current[newRowId]) {
                    inputRefs.current[newRowId].focus();
                }
            }, 50);
        }
    };

    const groupedRows = rows.reduce((acc, row) => {
        const cat = (row.category || '').trim();
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(row);
        return acc;
    }, Object.create(null));

    const sortedCats = categoryOrder(rows);

    return (
        <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', padding: '15px', backgroundColor: '#f8fafc' }}>
            
            <style>{`
                .pn-chore-row-layout {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .pn-chore-task-title {
                    font-size: 16px;
                    font-weight: bold;
                    color: #334155;
                    text-align: left;
                    position: sticky;
                    top: 0;
                    background-color: white;
                    z-index: 10;
                    padding: 5px 0;
                }
                .pn-chore-days-container {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    width: 100%;
                    overflow-x: auto;
                    padding-bottom: 8px;
                }
                .pn-chore-day-item {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 6px;
                    flex: 0 0 auto;
                    min-width: 45px;
                }
                
                @media (min-width: 768px) {
                    .pn-chore-row-layout {
                        flex-direction: row;
                        align-items: center;
                        justify-content: space-between;
                    }
                    .pn-chore-task-title {
                        flex: 1;
                        position: static;
                        padding: 0;
                        margin-right: 20px;
                    }
                    .pn-chore-days-container {
                        width: auto;
                        gap: 15px;
                        overflow-x: visible;
                        padding-bottom: 0;
                    }
                    .pn-chore-day-item {
                        min-width: auto;
                    }
                }
            `}</style>

            <h4 style={{ margin: '0 0 20px 0', color: '#475569', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '1px', textAlign: 'left' }}>
                {__('Chore Chart', 'professional-notebook')}
            </h4>

            {isEditMode && <CategoryOrder list={rows} onChange={(newRows) => updateBlock(block.id, { rows: newRows })} />}
            {isEditMode ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                    {rows.map(row => (
                        <div key={row.id} style={{ backgroundColor: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '15px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                                    <input 
                                        type="text" 
                                        ref={el => inputRefs.current[row.id] = el}
                                        value={row.text} 
                                        onChange={(e) => handleUpdateRow(row.id, 'text', e.target.value)}
                                        onKeyDown={(e) => handleKeyDown(e, row.id, row.category)}
                                        placeholder={__("Task description...", 'professional-notebook')}
                                        autoComplete="off"
                                        style={{ flex: 1, border: 'none', borderBottom: '1px dashed #cbd5e1', background: 'transparent', outline: 'none', fontSize: '16px', padding: '4px 0', color: '#0f172a', fontWeight: 'bold' }}
                                    />
                                    <button onClick={() => handleDeleteRow(row.id)} style={{ background: 'transparent', border: 'none', color: '#ef4444', fontSize: '18px', cursor: 'pointer', padding: '0 5px' }}>&times;</button>
                                </div>
                                
                                <div style={{ position: 'relative', width: '100%', maxWidth: '200px' }}>
                                    <input 
                                        type="text" 
                                        value={row.category || ''} 
                                        onChange={(e) => handleUpdateRow(row.id, 'category', e.target.value)}
                                        onFocus={() => setFocusedCatId(row.id)}
                                        onBlur={() => setTimeout(() => setFocusedCatId(null), 150)}
                                        placeholder={__("+ Add Category", 'professional-notebook')}
                                        autoComplete="off"
                                        spellCheck="false"
                                        style={{ width: '100%', fontSize: '13px', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '6px 10px', outline: 'none', backgroundColor: '#f1f5f9', color: '#475569', boxSizing: 'border-box' }}
                                    />
                                    
                                    {focusedCatId === row.id && blockCategories.length > 0 && (
                                        <div style={{ position: 'absolute', top: '100%', left: 0, width: '100%', backgroundColor: 'white', border: '1px solid #cbd5e1', borderRadius: '4px', marginTop: '4px', zIndex: 100, boxShadow: '0 4px 10px rgba(0,0,0,0.1)', maxHeight: '150px', overflowY: 'auto' }}>
                                            {blockCategories
                                                .filter(c => c.toLowerCase().includes((row.category || '').toLowerCase()))
                                                .map(c => (
                                                    <div 
                                                        key={c} 
                                                        onMouseDown={(e) => e.preventDefault()} 
                                                        onClick={() => {
                                                            handleUpdateRow(row.id, 'category', c);
                                                            setFocusedCatId(null);
                                                        }}
                                                        style={{ padding: '8px 12px', fontSize: '12px', color: '#334155', cursor: 'pointer', borderBottom: '1px solid #f1f5f9', backgroundColor: 'white' }}
                                                    >
                                                        {c}
                                                    </div>
                                                ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                sortedCats.map(cat => (
                    <div key={`cat-${cat}`} style={{ marginBottom: '25px' }}>
                        {cat ? (
                            <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#334155', backgroundColor: '#e2e8f0', padding: '6px 12px', borderRadius: '4px', marginBottom: '15px', display: 'inline-block' }}>
                                {cat}
                            </div>
                        ) : (
                            rows.length > 0 && groupedRows['']?.length > 0 && sortedCats.length > 1 && <div style={{ borderBottom: '2px solid #e2e8f0', marginBottom: '15px' }}></div>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                            {groupedRows[cat].map(row => (
                                <div key={row.id} style={{ backgroundColor: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '15px', boxShadow: '0 1px 3px rgba(0,0,0,0.05)' }}>
                                    
                                    <div className="pn-chore-row-layout">
                                        <div className="pn-chore-task-title">
                                            {row.text || __('Untitled Task', 'professional-notebook')}
                                        </div>
                                        
                                        <div className="pn-chore-days-container">
                                            {daysOfWeek.map((day, idx) => {
                                                const isChecked = row.days[idx];
                                                return (
                                                    <div key={idx} className="pn-chore-day-item">
                                                        <span style={{ fontSize: '11px', color: '#64748b', fontWeight: 'bold' }}>{day}</span>
                                                        <div 
                                                            onClick={() => handleToggleDay(row.id, idx)}
                                                            style={{ 
                                                                width: '32px', 
                                                                height: '32px', 
                                                                borderRadius: '50%',
                                                                backgroundColor: isChecked ? '#10b981' : '#f8fafc',
                                                                border: isChecked ? 'none' : '2px solid #e2e8f0',
                                                                display: 'flex', 
                                                                justifyContent: 'center', 
                                                                alignItems: 'center',
                                                                cursor: 'pointer',
                                                                color: 'white',
                                                                fontSize: '14px',
                                                                fontWeight: 'bold',
                                                                transition: 'all 0.2s ease'
                                                            }}
                                                        >
                                                            {isChecked ? '✓' : ''}
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>

                                </div>
                            ))}
                        </div>
                    </div>
                ))
            )}

            {isEditMode && (
                <button 
                    onClick={() => handleAddRow('')} 
                    style={{ marginTop: '15px', background: 'white', border: '1px dashed #cbd5e1', color: '#475569', padding: '10px', borderRadius: '8px', cursor: 'pointer', width: '100%', fontWeight: 'bold', transition: 'background 0.2s' }}
                >
                    + {__('Add Task', 'professional-notebook')}
                </button>
            )}
        </div>
    );
};

// -----------------------------
// 3. RICH TEXT BLOCK (see RichTextEditor.js)
// -----------------------------
export { RichTextBlock } from './RichTextEditor';

// -----------------------------
// 4. RECIPE PREP BLOCK
// -----------------------------

// Escape text from imported recipes before it goes into the instructions HTML.
const escapeHtml = (str) => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Parse "2", "1.5", "1/2" or "1 1/2" at the start of a quantity string.
const parseLeadingQty = (qty) => {
    const m = String(qty || '').trim().match(/^(\d+)\s+(\d+)\/(\d+)|^(\d+)\/(\d+)|^(\d*\.?\d+)/);
    if (!m) return null;
    let value;
    if (m[1] !== undefined) value = Number(m[1]) + Number(m[2]) / Number(m[3]);
    else if (m[4] !== undefined) value = Number(m[4]) / Number(m[5]);
    else value = Number(m[6]);
    if (!isFinite(value)) return null;
    return { value, rest: String(qty).trim().slice(m[0].length) };
};

// Scale a quantity like "1/2 cup" by the yield multiplier, keeping the unit text.
export const scaleQty = (qty, multiplier) => {
    if (!qty) return '';
    if (multiplier === 1) return String(qty);
    const parsed = parseLeadingQty(qty);
    if (!parsed) return String(qty);
    const scaled = Math.round(parsed.value * multiplier * 100) / 100;
    return `${scaled}${parsed.rest}`;
};

export const RecipePrepBlock = ({ block, updateBlock, isEditMode, workspaceId, noteTitle, canEdit = true, canTick = true }) => {
    const ingredients = block.ingredients || [];
    const instructions = block.instructions || '<p><br></p>';
    const yieldMultiplier = block.yieldMultiplier || 1;
    const baseServings = block.baseServings || 4;

    const [showTargetSelector, setShowTargetSelector] = useState(false);
    const [availableNotes, setAvailableNotes] = useState([]);
    const [targetNoteId, setTargetNoteId] = useState('');
    const [isPushing, setIsPushing] = useState(false);

    const [scrapeUrl, setScrapeUrl] = useState('');
    const [isScraping, setIsScraping] = useState(false);
    const [scrapedOptions, setScrapedOptions] = useState([]);

    const handleUpdateIngredient = (id, field, value) => {
        const newIngredients = ingredients.map(ing => 
            ing.id === id ? { ...ing, [field]: value } : ing
        );
        updateBlock(block.id, { ingredients: newIngredients });
    };

    const handleAddIngredient = () => {
        const newIngredient = { id: Date.now(), text: '', qty: '', category: '', completed: false };
        updateBlock(block.id, { ingredients: [...ingredients, newIngredient] });
    };

    const handleDeleteIngredient = (id) => {
        updateBlock(block.id, { ingredients: ingredients.filter(ing => ing.id !== id) });
    };

    const handleScrape = (e) => {
        e.preventDefault();
        if (!scrapeUrl.trim()) return;
        setIsScraping(true);
        setScrapedOptions([]);

        apiFetch({
            path: '/professional-notebook/v1/scrape-recipe',
            method: 'POST',
            data: { url: scrapeUrl, workspace_id: workspaceId }
        }).then(recipes => {
            setIsScraping(false);
            if (!recipes || recipes.length === 0) {
                return alert(__('No compatible recipe data found on this page.', 'professional-notebook'));
            }
            if (recipes.length === 1) {
                applyScrapedRecipe(recipes[0]);
            } else {
                setScrapedOptions(recipes);
            }
        }).catch(err => {
            setIsScraping(false);
            alert((err && err.message) || __('Failed to fetch URL.', 'professional-notebook'));
        });
    };

    const applyScrapedRecipe = (recipe) => {
        // Split a leading amount ("1 1/2", "2", "0.5") into qty so servings scaling works on imports.
        const parsedIngredients = (recipe.ingredients || []).map((ingText, idx) => {
            const m = String(ingText).match(/^((?:\d+\s+)?\d+\/\d+|\d*\.?\d+)\s+(.+)$/);
            return {
                id: Date.now() + idx,
                text: m ? m[2] : String(ingText),
                qty: m ? m[1] : '',
                category: '',
                completed: false
            };
        });

        // Imported text comes from a third-party site, so escape it before it becomes HTML.
        let htmlInstructions = '';
        (recipe.instructions || []).forEach(step => {
            const text = typeof step === 'string' ? step : (step && step.text) || '';
            if (text.trim()) htmlInstructions += `<p>${escapeHtml(text)}</p>`;
        });

        const updates = {
            ingredients: [...ingredients, ...parsedIngredients],
            instructions: instructions === '<p><br></p>' ? htmlInstructions : instructions + htmlInstructions
        };
        // Take the recipe's own serving count when this block is still empty.
        if (recipe.servings && ingredients.length === 0 && !block.baseServings) updates.baseServings = recipe.servings;
        updateBlock(block.id, updates);
        
        setScrapeUrl('');
        setScrapedOptions([]);
    };

    const handleOpenPusher = () => {
        setShowTargetSelector(!showTargetSelector);
        if (!showTargetSelector && availableNotes.length === 0) {
            apiFetch({ path: `/professional-notebook/v1/notes?workspace_id=${workspaceId}` })
                .then(notes => setAvailableNotes(notes.filter(n => n.parent_id !== 0)))
                .catch(console.error);
        }
    };

    const pushToNote = () => {
        if (!targetNoteId) return alert(__('Please select a destination list.', 'professional-notebook'));
        setIsPushing(true);

        // Read the list, append the items and save with its last_modified stamp so a
        // concurrent edit to the list is detected (409) instead of overwritten. Retry once.
        const attemptPush = (retriesLeft) => apiFetch({ path: `/professional-notebook/v1/notes/${targetNoteId}` })
            .then(targetNote => {
                let content = targetNote.content || [];
                let tabs = content.tabs ? content.tabs : (Array.isArray(content) ? [{id: 'tab_1', title: 'Page 1', blocks: content}] : []);
                let checklistFound = false;
                
                const itemsToPush = ingredients.filter(ing => (ing.text || '').trim() !== '' && !ing.completed).map(ing => {
                    const qtyString = ing.qty ? `${scaleQty(ing.qty, yieldMultiplier)} ` : '';

                    return {
                        id: `item_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
                        text: `${qtyString}${ing.text} [${noteTitle || __('Recipe', 'professional-notebook')}]`,
                        category: ing.category || '',
                        completed: false
                    };
                });

                if (itemsToPush.length === 0) throw new Error(__('No pending ingredients to push.', 'professional-notebook'));

                tabs = tabs.map(tab => {
                    if (checklistFound) return tab;
                    let newBlocks = tab.blocks || [];
                    const checklistIndex = newBlocks.findIndex(b => b.type === 'checklist');
                    if (checklistIndex !== -1) {
                        newBlocks[checklistIndex].items = [...(newBlocks[checklistIndex].items || []), ...itemsToPush];
                        checklistFound = true;
                    }
                    return { ...tab, blocks: newBlocks };
                });

                if (!checklistFound) {
                    if (tabs.length === 0) tabs = [{ id: `tab_${Date.now()}`, title: __('Page 1', 'professional-notebook'), blocks: [] }];
                    tabs[0] = { ...tabs[0], blocks: [...(tabs[0].blocks || []), { id: `blk_${Date.now()}`, type: 'checklist', items: itemsToPush }] };
                }

                return apiFetch({
                    path: `/professional-notebook/v1/notes/${targetNoteId}`,
                    method: 'PUT',
                    data: { content: { tabs: tabs }, last_modified: targetNote.last_modified }
                });
            })
            .catch(err => {
                if (retriesLeft > 0 && (err.code === 'conflict' || err.status === 409)) return attemptPush(retriesLeft - 1);
                throw err;
            });

        attemptPush(1)
            .then(() => {
                setIsPushing(false);
                setShowTargetSelector(false);
                alert(__('Ingredients successfully added to your shopping list!', 'professional-notebook'));
            })
            .catch(err => {
                setIsPushing(false);
                alert(err.message || __('Failed to push ingredients.', 'professional-notebook'));
            });
    };

    return (
        <div style={{ backgroundColor: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '20px', marginBottom: '15px', boxSizing: 'border-box' }}>
            
            {/* CSS Engine completely decouples the flex collapse on mobile */}
            <style>{`
                .pn-recipe-layout { display: flex; flex-direction: column; gap: 20px; box-sizing: border-box; }
                .pn-recipe-col-1, .pn-recipe-col-2 { width: 100%; box-sizing: border-box; }
                
                /* Only apply flex row ratios on desktop view mode */
                @media (min-width: 768px) { 
                    .pn-recipe-layout:not(.is-editing) { flex-direction: row; } 
                    .pn-recipe-layout:not(.is-editing) .pn-recipe-col-1 { flex: 1; width: auto; }
                    .pn-recipe-layout:not(.is-editing) .pn-recipe-col-2 { flex: 2; width: auto; }
                }
            `}</style>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #f1f5f9', paddingBottom: '15px', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
                <h3 style={{ margin: 0, color: '#0f172a' }}>{__('Recipe Prep', 'professional-notebook')}</h3>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ fontSize: '14px', color: '#475569', fontWeight: 'bold' }}>{__('Servings:', 'professional-notebook')}</span>
                    {isEditMode ? (
                        <input type="number" value={baseServings} onChange={(e) => updateBlock(block.id, { baseServings: Number(e.target.value) })} style={{ width: '60px', padding: '5px', border: '1px solid #cbd5e1', borderRadius: '4px' }} />
                    ) : (
                        <select value={yieldMultiplier} onChange={(e) => updateBlock(block.id, { yieldMultiplier: Number(e.target.value) })} style={{ padding: '5px 10px', border: '1px solid #cbd5e1', borderRadius: '4px', backgroundColor: '#f8fafc', fontWeight: 'bold' }}>
                            <option value={0.5}>½x ({Math.max(1, baseServings * 0.5)})</option>
                            <option value={1}>1x ({baseServings})</option>
                            <option value={2}>2x ({baseServings * 2})</option>
                            <option value={3}>3x ({baseServings * 3})</option>
                        </select>
                    )}

                    {!isEditMode && canEdit && (
                        <button onClick={handleOpenPusher} style={{ backgroundColor: '#10b981', color: 'white', border: 'none', padding: '6px 12px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}>
                            🛒 {__('Add to List', 'professional-notebook')}
                        </button>
                    )}
                </div>
            </div>

            {/* URL IMPORT UI */}
            {isEditMode && (
                <div className="pn-hide-print" style={{ marginBottom: '20px', padding: '15px', backgroundColor: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0', boxSizing: 'border-box' }}>
                    <form onSubmit={handleScrape} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <input 
                            type="url" 
                            placeholder={__("Paste a recipe URL to auto-fill...", 'professional-notebook')}
                            value={scrapeUrl}
                            onChange={(e) => setScrapeUrl(e.target.value)}
                            style={{ flex: 1, minWidth: '200px', padding: '10px', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box' }}
                        />
                        <button 
                            type="submit" 
                            disabled={isScraping || !scrapeUrl}
                            style={{ backgroundColor: '#0369a1', color: 'white', border: 'none', padding: '10px 20px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
                        >
                            {isScraping ? __('Scanning...', 'professional-notebook') : __('Import Recipe', 'professional-notebook')}
                        </button>
                    </form>

                    {scrapedOptions.length > 0 && (
                        <div style={{ marginTop: '15px', borderTop: '1px dashed #cbd5e1', paddingTop: '15px' }}>
                            <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#0f172a', fontWeight: 'bold' }}>
                                {__('Multiple recipes found! Select which one to import:', 'professional-notebook')}
                            </p>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                {scrapedOptions.map((recipe, idx) => (
                                    <button 
                                        key={idx} 
                                        onClick={() => applyScrapedRecipe(recipe)}
                                        style={{ textAlign: 'left', padding: '10px', backgroundColor: 'white', border: '1px solid #cbd5e1', borderRadius: '4px', cursor: 'pointer', color: '#0369a1', fontWeight: 'bold' }}
                                    >
                                        + {recipe.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {showTargetSelector && !isEditMode && (
                <div className="pn-hide-print" style={{ backgroundColor: '#f8fafc', padding: '15px', borderRadius: '8px', border: '1px solid #10b981', marginBottom: '15px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', boxSizing: 'border-box' }}>
                    <span style={{ fontSize: '14px', fontWeight: 'bold', color: '#0f172a' }}>{__('Send to:', 'professional-notebook')}</span>
                    <select value={targetNoteId} onChange={(e) => setTargetNoteId(e.target.value)} style={{ flex: 1, minWidth: '150px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '4px' }}>
                        <option value="" disabled>{__('-- Select Shopping List --', 'professional-notebook')}</option>
                        {availableNotes.map(n => <option key={n.id} value={n.id}>{n.title}</option>)}
                    </select>
                    <button onClick={pushToNote} disabled={isPushing || !targetNoteId} style={{ backgroundColor: '#0369a1', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>
                        {isPushing ? __('Sending...', 'professional-notebook') : __('Send Ingredients 🚀', 'professional-notebook')}
                    </button>
                </div>
            )}

            <div className={`pn-recipe-layout ${isEditMode ? 'is-editing' : ''}`}>
                
                {/* Ingredients Column */}
                <div className="pn-recipe-col-1" style={{ backgroundColor: '#f8fafc', padding: '15px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                    <h4 style={{ margin: '0 0 15px 0', color: '#334155', textTransform: 'uppercase', fontSize: '12px' }}>{__('Ingredients', 'professional-notebook')}</h4>
                    
                    {ingredients.map((ing) => (
                        <div key={ing.id} style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px', backgroundColor: isEditMode ? 'white' : 'transparent', padding: isEditMode ? '10px' : '0', border: isEditMode ? '1px solid #e2e8f0' : 'none', borderRadius: '6px', boxSizing: 'border-box' }}>
                            {isEditMode ? (
                                <>
                                    {/* Added flexWrap: wrap so they naturally stack on very narrow phones */}
                                    <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
                                        <input 
                                            type="text" 
                                            placeholder="Qty" 
                                            value={ing.qty || ''} 
                                            onChange={(e) => handleUpdateIngredient(ing.id, 'qty', e.target.value)} 
                                            style={{ flex: '1 1 80px', minWidth: '80px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '14px', boxSizing: 'border-box' }} 
                                        />
                                        <textarea 
                                            placeholder="Ingredient text..." 
                                            value={ing.text || ''} 
                                            onChange={(e) => handleUpdateIngredient(ing.id, 'text', e.target.value)} 
                                            style={{ flex: '3 1 150px', minWidth: '150px', padding: '8px', border: '1px solid #cbd5e1', borderRadius: '4px', fontSize: '14px', minHeight: '38px', resize: 'vertical', fontFamily: 'inherit', boxSizing: 'border-box' }} 
                                        />
                                        <button 
                                            onClick={() => handleDeleteIngredient(ing.id)} 
                                            style={{ flex: '0 0 auto', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer', fontSize: '24px', padding: '0 4px', lineHeight: '1' }}
                                        >
                                            &times;
                                        </button>
                                    </div>
                                    <div style={{ width: '100%', paddingTop: '5px' }}>
                                        <input 
                                            type="text" 
                                            placeholder="+ Add Category (e.g. Produce)" 
                                            value={ing.category || ''} 
                                            onChange={(e) => handleUpdateIngredient(ing.id, 'category', e.target.value)} 
                                            style={{ width: '100%', padding: '8px', border: '1px dashed #cbd5e1', borderRadius: '4px', fontSize: '13px', backgroundColor: '#f8fafc', color: '#475569', boxSizing: 'border-box' }} 
                                        />
                                    </div>
                                </>
                            ) : (
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', width: '100%', boxSizing: 'border-box' }}>
                                    <input 
                                        type="checkbox" 
                                        aria-label={ing.text || __('Ingredient', 'professional-notebook')}
                                        checked={!!ing.completed} 
                                        disabled={!canTick}
                                        onChange={() => canTick && handleUpdateIngredient(ing.id, 'completed', !ing.completed)} 
                                        style={{ transform: 'scale(1.2)', cursor: 'pointer', marginTop: '4px', flexShrink: 0 }} 
                                    />
                                    <span style={{ fontSize: '16px', color: ing.completed ? '#94a3b8' : '#334155', textDecoration: ing.completed ? 'line-through' : 'none', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                                        <strong>{ing.qty ? `${scaleQty(ing.qty, yieldMultiplier)} ` : ''}</strong>{ing.text}
                                    </span>
                                </div>
                            )}
                        </div>
                    ))}
                    
                    {isEditMode && (
                        <button 
                            onClick={handleAddIngredient} 
                            style={{ marginTop: '10px', background: 'white', border: '1px dashed #cbd5e1', color: '#475569', padding: '8px', borderRadius: '4px', cursor: 'pointer', width: '100%', fontWeight: 'bold', boxSizing: 'border-box' }}
                        >
                            + {__('Add Ingredient', 'professional-notebook')}
                        </button>
                    )}
                </div>

                {/* Instructions Column */}
                <div className="pn-recipe-col-2" style={{ padding: '10px' }}>
                    <h4 style={{ margin: '0 0 15px 0', color: '#334155', textTransform: 'uppercase', fontSize: '12px' }}>{__('Instructions', 'professional-notebook')}</h4>
                    <div 
                        contentEditable={isEditMode} 
                        onBlur={(e) => updateBlock(block.id, { instructions: e.target.innerHTML })} 
                        dangerouslySetInnerHTML={{ __html: instructions }} 
                        style={{ 
                            minHeight: '150px', 
                            outline: 'none', 
                            lineHeight: '1.6', 
                            color: '#334155', 
                            padding: isEditMode ? '10px' : '0', 
                            border: isEditMode ? '1px dashed #cbd5e1' : 'none', 
                            borderRadius: '4px', 
                            boxSizing: 'border-box', 
                            wordBreak: 'break-word' 
                        }} 
                    />
                </div>
            </div>
        </div>
    );
};