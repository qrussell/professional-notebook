/**
 * Block registry. Each block type registers what the editor needs to know about
 * it, so adding a type means adding one entry here plus its component:
 *
 *   type        stored in block.type
 *   label, icon shown in the Add block sheet
 *   group       section of the Add block sheet: write | lists | organize | media
 *   create()    extra fields of a new block (id and type are added for you)
 *   Component   renders the block; gets { block, updateBlock, isEditMode, canEdit, workspaceId, noteTitle, availableCategories }
 *   listKey     the block's item list (used to give copies fresh ids and to merge)
 *   categories  (block) => category names used by the block, offered when typing a category
 *
 * A block whose type is not registered here (saved by a newer version of the app)
 * is shown as a notice and kept exactly as stored.
 */
import { __ } from '@wordpress/i18n';
import { RichTextBlock, ChecklistBlock, ChoreChartBlock, RecipePrepBlock } from '../components/Blocks';
import LinksBlock from './LinksBlock';
import ContactsBlock from './ContactsBlock';
import DatesBlock from './DatesBlock';
import PhotosBlock from './PhotosBlock';
import FilesBlock from './FilesBlock';
import TableBlock, { newColumn } from './TableBlock';
import BoardBlock, { defaultBoardColumns } from './BoardBlock';
import MealPlanBlock from './MealPlanBlock';
import { BLOCK_LISTS, newId } from './lists';
import { mediaEnabled } from './media';

const itemCategories = (key) => (block) => (block[key] || []).map(i => i.category);

const BLOCKS = [
    { type: 'rich-text', label: __('Text', 'professional-notebook'), icon: '📝', group: 'write', Component: RichTextBlock },
    { type: 'checklist', label: __('Checklist', 'professional-notebook'), icon: '✅', group: 'lists', Component: ChecklistBlock, categories: itemCategories('items') },
    { type: 'chore-chart', label: __('Chore Chart', 'professional-notebook'), icon: '💰', group: 'lists', Component: ChoreChartBlock, categories: itemCategories('rows') },
    { type: 'recipe-prep', label: __('Recipe', 'professional-notebook'), icon: '🍳', group: 'lists', Component: RecipePrepBlock },
    { type: 'links', label: __('Links', 'professional-notebook'), icon: '🔗', group: 'organize', Component: LinksBlock, create: () => ({ title: '', items: [] }) },
    { type: 'table', label: __('Table', 'professional-notebook'), icon: '▦', group: 'lists', Component: TableBlock, create: () => ({ title: '', columns: [newColumn(__('Name', 'professional-notebook')), newColumn(__('Notes', 'professional-notebook'))], rows: [{ id: newId('row'), cells: {} }] }) },
    { type: 'board', label: __('Board', 'professional-notebook'), icon: '🗂️', group: 'lists', Component: BoardBlock, create: () => ({ title: '', columns: defaultBoardColumns(), items: [] }) },
    { type: 'meal-plan', label: __('Meal Plan', 'professional-notebook'), icon: '🍽️', group: 'lists', Component: MealPlanBlock, create: () => ({ title: '', meals: ['dinner'], items: [] }) },
    { type: 'contacts', label: __('Contacts', 'professional-notebook'), icon: '📇', group: 'organize', Component: ContactsBlock, create: () => ({ title: '', items: [] }) },
    { type: 'dates', label: __('Dates', 'professional-notebook'), icon: '📅', group: 'organize', Component: DatesBlock, create: () => ({ title: '', items: [] }) },
    { type: 'photos', label: __('Photos', 'professional-notebook'), icon: '🖼️', group: 'media', Component: PhotosBlock, create: () => ({ title: '', items: [] }) },
    { type: 'files', label: __('Files', 'professional-notebook'), icon: '📎', group: 'media', Component: FilesBlock, create: () => ({ title: '', items: [] }) },
];

const byType = {};
BLOCKS.forEach(b => { byType[b.type] = { ...b, listKey: BLOCK_LISTS[b.type] }; });

export const getBlockType = (type) => byType[type] || null;

export const BLOCK_GROUPS = [
    { id: 'write', label: __('Write', 'professional-notebook') },
    { id: 'lists', label: __('Lists', 'professional-notebook') },
    { id: 'organize', label: __('Organize', 'professional-notebook') },
    { id: 'media', label: __('Photos and Files', 'professional-notebook') },
];

/** Block types the site admin turned off (Settings, Blocks). Text is always on. */
export const isBlockEnabled = (type) => {
    if (type === 'rich-text') return true;
    const off = (window.pronbAppConfig || {}).disabledBlocks;
    return !(Array.isArray(off) && off.includes(type));
};

/** The block types people can add in one section of the Add Block sheet. Photos and Files
 *  also leave it when the site turns file storage off. */
export const blocksInGroup = (group) => BLOCKS.filter(b => b.group === group && isBlockEnabled(b.type) && (group !== 'media' || mediaEnabled())).map(b => byType[b.type]);

/** A new, empty block of a registered type. */
export const createBlock = (type) => {
    const def = byType[type];
    return { id: newId('blk'), type, ...(def && def.create ? def.create() : {}) };
};

/** A deep copy of a block with fresh ids for the block and its list items. */
export const cloneBlock = (block) => {
    const copy = JSON.parse(JSON.stringify(block));
    copy.id = newId('blk');
    const key = BLOCK_LISTS[copy.type];
    if (key && Array.isArray(copy[key])) copy[key] = copy[key].map(item => ({ ...item, id: newId('item') }));
    return copy;
};

/** Category names used across these blocks, for the category suggestions. */
export const categoriesIn = (blocks) => [...new Set(
    blocks.reduce((acc, b) => {
        const def = byType[b.type];
        return def && def.categories ? acc.concat(def.categories(b)) : acc;
    }, []).filter(c => typeof c === 'string' && c.trim() !== '')
)].sort();

/** Shown in place of a block this version of the app does not know. Never changes it. */
export const UnknownBlock = ({ block }) => (
    <div className="pn-unknown-block" role="note">
        <strong>{__('This block needs a newer version of Professional Notebook.', 'professional-notebook')}</strong>
        <span>{__('It is kept as it is. Reload the page, or ask the site owner to update the plugin, to see it.', 'professional-notebook')}</span>
        {block && block.type ? <code>{String(block.type).slice(0, 40)}</code> : null}
    </div>
);
