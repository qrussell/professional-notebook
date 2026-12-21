/**
 * Light template helpers used outside the (on-demand) template gallery.
 */
import { __ } from '@wordpress/i18n';
import { cloneBlock } from '../blocks/lists';

export const tabsOf = (content) => {
    if (!content) return [];
    if (Array.isArray(content)) return [{ id: 't', title: '', blocks: content }];
    return Array.isArray(content.tabs) ? content.tabs : [];
};

/** A page from a page template, with fresh ids so it can be added to any note. */
export const pageFromTemplate = (tpl) => {
    const tab = tabsOf(tpl.content)[0] || { title: tpl.title, blocks: [] };
    return {
        id: `tab_${Date.now()}`,
        title: tab.title || tpl.title,
        blocks: (tab.blocks || []).map(b => cloneBlock(b)),
    };
};

/** Form field for a new note: shows the chosen template and opens the gallery. */
export const TemplateField = ({ id, value, onOpen, onClear }) => (
    <div className="pn-tpl-field">
        <button type="button" id={id} className="pn-input pn-tpl-field-btn" onClick={onOpen} aria-haspopup="dialog">
            <span aria-hidden="true">{value ? (value.icon || '📝') : '＋'}</span>
            <span className="pn-tpl-field-text">{value ? value.title : __('Blank Note', 'professional-notebook')}</span>
            <span className="pn-tpl-field-more">{__('Browse templates', 'professional-notebook')}</span>
        </button>
        {value && <button type="button" className="pn-icon-btn" onClick={onClear} aria-label={__('Use a blank note instead', 'professional-notebook')}>✕</button>}
    </div>
);
