// Block types whose items live in a list that can be merged item by item (by id)
// when two people edit the same block. Kept free of React so the offline sync code
// can import it without pulling in the editor.
export const BLOCK_LISTS = {
    'checklist': 'items',
    'recipe-prep': 'ingredients',
    'chore-chart': 'rows',
    'links': 'items',
    'contacts': 'items',
    'dates': 'items',
    'photos': 'items',
    'files': 'items',
    'table': 'rows',
    'board': 'items',
    'meal-plan': 'items',
};

/** New id for a list item or block, unique enough across devices. */
export const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
