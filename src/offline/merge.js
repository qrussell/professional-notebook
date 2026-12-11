// Three-way merge of note content, shared by the note editor (live 409 conflicts)
// and the offline sync queue (edits made without a connection).
// Block types whose sub-list merges item by item are listed in blocks/lists.js.
import { BLOCK_LISTS } from '../blocks/lists';

export function mergeArrayById(baseArray, localArray, serverArray) {
    const mergedArray = [];
    const conflicts = [];

    const allIds = new Set([
        ...(baseArray || []).map(item => item.id),
        ...(localArray || []).map(item => item.id),
        ...(serverArray || []).map(item => item.id)
    ]);

    allIds.forEach(id => {
        const base = (baseArray || []).find(item => item.id === id);
        const local = (localArray || []).find(item => item.id === id);
        const server = (serverArray || []).find(item => item.id === id);

        const strBase = JSON.stringify(base || null);
        const strLocal = JSON.stringify(local || null);
        const strServer = JSON.stringify(server || null);

        // No changes, or both deleted cleanly
        if (strLocal === strBase && strServer === strBase) {
            if (base) mergedArray.push(base);
            return;
        }

        // Only Local (User 1) changed/added/deleted
        if (strServer === strBase && strLocal !== strBase) {
            if (local) mergedArray.push(local);
            return;
        }

        // Only Server (User 2) changed/added/deleted
        if (strLocal === strBase && strServer !== strBase) {
            if (server) mergedArray.push(server);
            return;
        }

        // Both changed it to the exact same thing
        if (strLocal === strServer) {
            if (local) mergedArray.push(local);
            return;
        }

        // HARD CONFLICT on this specific item
        conflicts.push({ id, localItem: local, serverItem: server, baseItem: base });
    });

    return { mergedArray: mergedArray.filter(Boolean), conflicts };
}

// Merge an object's own fields (not its sub-list) three ways. clash is true when
// both sides changed the same field to different values.
function mergeFields(base, local, server, skipKey) {
    const out = { ...server };
    let clash = false;
    const keys = new Set([...Object.keys(base || {}), ...Object.keys(local || {}), ...Object.keys(server || {})]);
    keys.forEach(k => {
        if (k === skipKey) return;
        const b = JSON.stringify((base || {})[k]);
        const l = JSON.stringify((local || {})[k]);
        const s = JSON.stringify((server || {})[k]);
        if (l === b || l === s) return; // only the server changed it, or nobody did
        if (s !== b) { clash = true; return; }
        if (local[k] === undefined) delete out[k]; else out[k] = local[k];
    });
    return { obj: out, clash };
}


// Put merged items back in the order the person sees: their own order first, then
// items only the other side has, in the other side's order. (Items whose conflict was
// resolved are added after the clean ones, so without this pages and blocks could swap.)
function inOrder(items, localArray, serverArray, baseArray) {
    const ids = [];
    [localArray, serverArray, baseArray].forEach(arr => (arr || []).forEach(item => { if (!ids.includes(item.id)) ids.push(item.id); }));
    return [...items].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

/**
 * Merge note tabs: tabs by id, then blocks inside a tab both sides changed, then
 * list items inside a block both sides changed. Returns { tabs, conflicts };
 * conflicts is empty when everything combined cleanly.
 */
export function mergeNoteTabs(baseTabs, localTabs, serverTabs) {
    const tabMergeResult = mergeArrayById(baseTabs, localTabs, serverTabs);
    const finalMergedTabs = [...tabMergeResult.mergedArray];
    const finalConflicts = [];

    tabMergeResult.conflicts.forEach(tabConflict => {
        const { localItem: localTab, serverItem: serverTab, baseItem: baseTab } = tabConflict;

        if (localTab && serverTab && localTab.blocks && serverTab.blocks) {
            const blockMergeResult = mergeArrayById(baseTab?.blocks || [], localTab.blocks, serverTab.blocks);
            const finalMergedBlocks = [...blockMergeResult.mergedArray];

            blockMergeResult.conflicts.forEach(blockConflict => {
                const { localItem: localBlock, serverItem: serverBlock, baseItem: baseBlock } = blockConflict;
                const key = localBlock && serverBlock && localBlock.type === serverBlock.type ? BLOCK_LISTS[localBlock.type] : null;

                if (key) {
                    const listMerge = mergeArrayById(baseBlock?.[key] || [], localBlock[key] || [], serverBlock[key] || []);
                    const fields = mergeFields(baseBlock, localBlock, serverBlock, key);
                    if (listMerge.conflicts.length === 0 && !fields.clash) {
                        finalMergedBlocks.push({ ...fields.obj, [key]: inOrder(listMerge.mergedArray, localBlock[key], serverBlock[key], baseBlock?.[key]) });
                        return; // Conflict resolved!
                    }
                }

                finalConflicts.push({ type: 'block', conflict: blockConflict });
            });

            const tabFields = mergeFields(baseTab, localTab, serverTab, 'blocks');
            if (finalConflicts.length === 0 && !tabFields.clash) {
                finalMergedTabs.push({ ...tabFields.obj, blocks: inOrder(finalMergedBlocks, localTab.blocks, serverTab.blocks, baseTab?.blocks) });
                return; // Tab Conflict resolved!
            }
        }

        finalConflicts.push({ type: 'tab', conflict: tabConflict });
    });

    return { tabs: inOrder(finalMergedTabs, localTabs, serverTabs, baseTabs), conflicts: finalConflicts };
}

/** Note content as stored ({ tabs } or a legacy block array) to a tabs array. */
export function toTabs(content) {
    if (!content) return [];
    if (Array.isArray(content)) return content.length ? [{ id: 'tab_1', title: 'Page 1', blocks: content }] : [];
    return Array.isArray(content.tabs) ? content.tabs : [];
}
