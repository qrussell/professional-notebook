/**
 * Table block: inventories, medicine logs, kids' sizes, warranties, grades.
 * Columns have a kind (text, number, checkbox, date, choice). Anyone can sort
 * by a column and filter rows; people who can edit the note type straight into
 * the cells and change columns from each column's menu.
 */
import { __, sprintf } from '@wordpress/i18n';
import { useState, useMemo } from '@wordpress/element';
import { Sheet, ActionMenu, useIsMobile } from '../components/ui';
import { newId } from './lists';

export const COLUMN_KINDS = () => [
    { id: 'text', label: __('Text', 'professional-notebook') },
    { id: 'number', label: __('Number', 'professional-notebook') },
    { id: 'checkbox', label: __('Checkbox', 'professional-notebook') },
    { id: 'date', label: __('Date', 'professional-notebook') },
    { id: 'choice', label: __('Choice', 'professional-notebook') },
];

export const newColumn = (name = '', kind = 'text') => ({ id: newId('col'), name, kind, options: [] });

const cellValue = (row, col) => (row.cells && row.cells[col.id] !== undefined ? row.cells[col.id] : (col.kind === 'checkbox' ? false : ''));

/** Value as text, for filtering and for people who can't edit. */
const cellText = (v, col) => {
    if (col.kind === 'checkbox') return v ? '✓' : '';
    if (col.kind === 'date' && v) {
        const d = new Date(`${v}T00:00:00`);
        return isNaN(d) ? String(v) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    }
    return v === null || v === undefined ? '' : String(v);
};

const compare = (a, b, col) => {
    if (col.kind === 'number') {
        const x = parseFloat(a), y = parseFloat(b);
        if (isNaN(x) && isNaN(y)) return 0;
        if (isNaN(x)) return 1;
        if (isNaN(y)) return -1;
        return x - y;
    }
    if (col.kind === 'checkbox') return (a ? 1 : 0) - (b ? 1 : 0);
    const s = String(a || ''), t = String(b || '');
    if (!s && t) return 1;
    if (s && !t) return -1;
    return s.localeCompare(t, undefined, { numeric: true, sensitivity: 'base' });
};

const ColumnForm = ({ column, onSave, onCancel, onDelete }) => {
    const [name, setName] = useState(column ? column.name : '');
    const [kind, setKind] = useState(column ? column.kind : 'text');
    const [options, setOptions] = useState(column && column.options ? column.options.join('\n') : '');
    const submit = (e) => {
        e.preventDefault();
        onSave({ name: name.trim() || __('Column', 'professional-notebook'), kind, options: kind === 'choice' ? options.split('\n').map(o => o.trim()).filter(Boolean).slice(0, 30) : [] });
    };
    return (
        <form className="pn-form" onSubmit={submit}>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-col-name">{__('Column name', 'professional-notebook')}</label>
                <input id="pn-col-name" className="pn-input" type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus placeholder={__('e.g. Size, Expires, Paid', 'professional-notebook')} />
            </div>
            <div className="pn-field">
                <label className="pn-label" htmlFor="pn-col-kind">{__('Kind', 'professional-notebook')}</label>
                <select id="pn-col-kind" className="pn-input" value={kind} onChange={(e) => setKind(e.target.value)}>
                    {COLUMN_KINDS().map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
                </select>
            </div>
            {kind === 'choice' && (
                <div className="pn-field">
                    <label className="pn-label" htmlFor="pn-col-options">{__('Choices, one per line', 'professional-notebook')}</label>
                    <textarea id="pn-col-options" className="pn-input" rows={4} value={options} onChange={(e) => setOptions(e.target.value)} placeholder={__('e.g.\nTo buy\nOrdered\nHave it', 'professional-notebook')} />
                </div>
            )}
            <div className="pn-form-actions">
                {onDelete && <button type="button" className="pn-btn pn-btn-danger" onClick={onDelete}>{__('Delete Column', 'professional-notebook')}</button>}
                <button type="button" className="pn-btn" onClick={onCancel}>{__('Cancel', 'professional-notebook')}</button>
                <button type="submit" className="pn-btn pn-btn-primary">{column ? __('Save', 'professional-notebook') : __('Add Column', 'professional-notebook')}</button>
            </div>
        </form>
    );
};

const Cell = ({ value, col, onChange, label }) => {
    if (col.kind === 'checkbox') {
        return <input type="checkbox" className="pn-cell-check" checked={!!value} onChange={(e) => onChange(e.target.checked)} aria-label={label} />;
    }
    if (col.kind === 'choice') {
        const opts = col.options || [];
        return (
            <select className="pn-cell-input" value={value || ''} onChange={(e) => onChange(e.target.value)} aria-label={label}>
                <option value="">—</option>
                {opts.map(o => <option key={o} value={o}>{o}</option>)}
                {value && !opts.includes(value) && <option value={value}>{value}</option>}
            </select>
        );
    }
    return (
        <input className="pn-cell-input" type={col.kind === 'date' ? 'date' : 'text'} inputMode={col.kind === 'number' ? 'decimal' : undefined}
            value={value === null || value === undefined ? '' : value} aria-label={label}
            onChange={(e) => onChange(col.kind === 'number' ? e.target.value.replace(/[^0-9.,\-]/g, '') : e.target.value)} />
    );
};

const TableBlock = ({ block, updateBlock, isEditMode, canEdit = true }) => {
    const isMobile = useIsMobile();
    const columns = Array.isArray(block.columns) ? block.columns : [];
    const rows = Array.isArray(block.rows) ? block.rows : [];
    const [sort, setSort] = useState(null); // { col, dir }
    const [filter, setFilter] = useState('');
    const [editingCol, setEditingCol] = useState(null); // null | 'new' | column id

    const save = (patch) => updateBlock(block.id, patch);

    const shown = useMemo(() => {
        let list = rows.map((r, index) => ({ r, index }));
        const q = filter.trim().toLowerCase();
        if (q) list = list.filter(({ r }) => columns.some(c => cellText(cellValue(r, c), c).toLowerCase().includes(q)));
        if (sort) {
            const col = columns.find(c => c.id === sort.col);
            if (col) list = [...list].sort((a, b) => compare(cellValue(a.r, col), cellValue(b.r, col), col) * (sort.dir === 'desc' ? -1 : 1));
        }
        return list;
    }, [rows, columns, filter, sort]);

    const setCell = (rowId, colId, value) => save({ rows: rows.map(r => r.id === rowId ? { ...r, cells: { ...(r.cells || {}), [colId]: value } } : r) });
    const addRow = () => save({ rows: [...rows, { id: newId('row'), cells: {} }] });
    const deleteRow = (rowId) => {
        const r = rows.find(x => x.id === rowId);
        const hasData = r && columns.some(c => cellText(cellValue(r, c), c) !== '');
        if (hasData && !window.confirm(__('Delete this row?', 'professional-notebook'))) return;
        save({ rows: rows.filter(x => x.id !== rowId) });
    };
    const saveColumn = (data) => {
        if (editingCol === 'new') save({ columns: [...columns, { ...newColumn(), ...data }] });
        else save({ columns: columns.map(c => c.id === editingCol ? { ...c, ...data } : c) });
        setEditingCol(null);
    };
    const deleteColumn = (colId) => {
        const c = columns.find(x => x.id === colId);
        if (!window.confirm(sprintf(__('Delete the column "%s" and everything in it?', 'professional-notebook'), c ? c.name : ''))) return;
        save({ columns: columns.filter(x => x.id !== colId), rows: rows.map(r => { const cells = { ...(r.cells || {}) }; delete cells[colId]; return { ...r, cells }; }) });
        if (sort && sort.col === colId) setSort(null);
        setEditingCol(null);
    };
    const moveColumn = (index, delta) => {
        const to = index + delta;
        if (to < 0 || to >= columns.length) return;
        const next = [...columns];
        [next[index], next[to]] = [next[to], next[index]];
        save({ columns: next });
    };
    const toggleSort = (colId) => setSort(!sort || sort.col !== colId ? { col: colId, dir: 'asc' } : sort.dir === 'asc' ? { col: colId, dir: 'desc' } : null);

    const totals = columns.map(c => c.kind === 'number' ? shown.reduce((sum, { r }) => { const n = parseFloat(String(cellValue(r, c)).replace(',', '.')); return isNaN(n) ? sum : sum + n; }, 0) : null);
    const hasTotals = totals.some(t => t !== null) && shown.length > 1;
    const editingColumn = editingCol && editingCol !== 'new' ? columns.find(c => c.id === editingCol) : null;
    const heading = (block.title || '').trim() || __('Table', 'professional-notebook');

    return (
        <div className="pn-org-block pn-table-block">
            {isEditMode && canEdit ? (
                <input className="pn-org-title-input" type="text" value={block.title || ''} onChange={(e) => save({ title: e.target.value })}
                    placeholder={__('Table', 'professional-notebook')} aria-label={__('Block title', 'professional-notebook')} />
            ) : (
                <h4 className="pn-org-title">{heading}</h4>
            )}

            {rows.length > 5 && (
                <input className="pn-input pn-table-filter pn-hide-print" type="search" value={filter} onChange={(e) => setFilter(e.target.value)}
                    placeholder={__('Filter rows…', 'professional-notebook')} aria-label={__('Filter rows', 'professional-notebook')} />
            )}

            <div className="pn-table-scroll">
                <table className="pn-table">
                    <thead>
                        <tr>
                            {columns.map((c, index) => {
                                const sorted = sort && sort.col === c.id ? sort.dir : null;
                                const actions = [
                                    { label: __('Edit Column', 'professional-notebook'), icon: '✎', onClick: () => setEditingCol(c.id) },
                                    { label: __('Move Left', 'professional-notebook'), icon: '←', onClick: () => moveColumn(index, -1), hidden: index === 0 },
                                    { label: __('Move Right', 'professional-notebook'), icon: '→', onClick: () => moveColumn(index, 1), hidden: index === columns.length - 1 },
                                    { label: __('Delete Column', 'professional-notebook'), icon: '🗑️', onClick: () => deleteColumn(c.id), danger: true },
                                ];
                                return (
                                    <th key={c.id} className={`is-${c.kind}`} aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}>
                                        <span className="pn-th">
                                            <button type="button" className="pn-th-sort" onClick={() => toggleSort(c.id)} title={__('Sort', 'professional-notebook')}>
                                                {c.name || __('Column', 'professional-notebook')}<span className="pn-sort-mark" aria-hidden="true">{sorted === 'asc' ? ' ▲' : sorted === 'desc' ? ' ▼' : ''}</span>
                                            </button>
                                            {canEdit && <ActionMenu items={actions} isMobile={isMobile} buttonClass="pn-icon-btn pn-th-menu" label={sprintf(__('Column %s actions', 'professional-notebook'), c.name)} title={c.name} />}
                                        </span>
                                    </th>
                                );
                            })}
                            {canEdit && (
                                <th className="pn-th-add pn-hide-print">
                                    <button type="button" className="pn-icon-btn" onClick={() => setEditingCol('new')} aria-label={__('Add Column', 'professional-notebook')} title={__('Add Column', 'professional-notebook')}>+</button>
                                </th>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {shown.map(({ r }) => (
                            <tr key={r.id}>
                                {columns.map(c => (
                                    <td key={c.id} className={`is-${c.kind}`}>
                                        {canEdit
                                            ? <Cell value={cellValue(r, c)} col={c} label={c.name} onChange={(v) => setCell(r.id, c.id, v)} />
                                            : <span className="pn-cell-text">{cellText(cellValue(r, c), c)}</span>}
                                    </td>
                                ))}
                                {canEdit && (
                                    <td className="pn-td-del pn-hide-print">
                                        <button type="button" className="pn-icon-btn" onClick={() => deleteRow(r.id)} aria-label={__('Delete row', 'professional-notebook')} title={__('Delete row', 'professional-notebook')}>✕</button>
                                    </td>
                                )}
                            </tr>
                        ))}
                    </tbody>
                    {hasTotals && (
                        <tfoot>
                            <tr>
                                {columns.map((c, i) => (
                                    <td key={c.id} className={`is-${c.kind}`}>{totals[i] !== null ? <strong title={__('Total', 'professional-notebook')}>Σ {Math.round(totals[i] * 100) / 100}</strong> : null}</td>
                                ))}
                                {canEdit && <td className="pn-hide-print" />}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>

            {columns.length === 0 && <p className="pn-org-empty">{__('Add a column to start.', 'professional-notebook')}</p>}
            {columns.length > 0 && rows.length === 0 && <p className="pn-org-empty">{canEdit ? __('No rows yet.', 'professional-notebook') : __('Nothing here yet.', 'professional-notebook')}</p>}
            {filter && shown.length === 0 && rows.length > 0 && <p className="pn-org-empty">{__('No rows match.', 'professional-notebook')}</p>}

            {canEdit && columns.length > 0 && (
                <button type="button" className="pn-org-add pn-hide-print" onClick={addRow}>+ {__('Add Row', 'professional-notebook')}</button>
            )}

            {editingCol && (editingCol === 'new' || editingColumn) && (
                <Sheet title={editingCol === 'new' ? __('Add Column', 'professional-notebook') : __('Edit Column', 'professional-notebook')} onClose={() => setEditingCol(null)}>
                    <ColumnForm column={editingColumn} onSave={saveColumn} onCancel={() => setEditingCol(null)} onDelete={editingColumn ? () => deleteColumn(editingColumn.id) : null} />
                </Sheet>
            )}
        </div>
    );
};

export default TableBlock;
