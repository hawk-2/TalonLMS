import { AlButton, AlChip, AlIconButton } from './actions.js';
import { AlCheckbox, AlRadio, AlSwitch } from './choices.js';
import { AlSelect, AlSlider, AlTextarea, AlTextField } from './fields.js';
import { AlRadioGroup, AlSegment, AlSegmentGroup, AlTab, AlTabs } from './groups.js';
import { AlDialog, AlMenu, AlMenuItem, AlTooltip } from './overlays.js';
import { AlAccordion, AlAlert, AlAvatar, AlBadge, AlCard, AlDivider, AlNavItem, AlProgress } from './surfaces.js';
export { AlButton, AlChip, AlIconButton, AlCheckbox, AlRadio, AlSwitch, AlSelect, AlSlider, AlTextarea, AlTextField, AlRadioGroup, AlSegment, AlSegmentGroup, AlTab, AlTabs, AlDialog, AlMenu, AlMenuItem, AlTooltip, AlAccordion, AlAlert, AlAvatar, AlBadge, AlCard, AlDivider, AlNavItem, AlProgress };
export const elements = {
    'al-button': AlButton, 'al-icon-button': AlIconButton, 'al-segment': AlSegment,
    'al-segment-group': AlSegmentGroup, 'al-text-field': AlTextField, 'al-checkbox': AlCheckbox,
    'al-radio': AlRadio, 'al-radio-group': AlRadioGroup, 'al-switch': AlSwitch, 'al-select': AlSelect,
    'al-textarea': AlTextarea, 'al-slider': AlSlider, 'al-tab': AlTab, 'al-tabs': AlTabs,
    'al-nav-item': AlNavItem, 'al-card': AlCard, 'al-accordion': AlAccordion, 'al-divider': AlDivider,
    'al-alert': AlAlert, 'al-badge': AlBadge, 'al-progress': AlProgress, 'al-menu': AlMenu,
    'al-menu-item': AlMenuItem, 'al-tooltip': AlTooltip, 'al-dialog': AlDialog, 'al-chip': AlChip, 'al-avatar': AlAvatar,
};
export function registerAlula(registry = globalThis.customElements) {
    if (!registry)
        return;
    for (const [tag, constructor] of Object.entries(elements)) {
        const existing = registry.get(tag);
        if (existing && existing !== constructor)
            throw new Error(`Unable to register ${tag}: another constructor is registered.`);
    }
    for (const [tag, constructor] of Object.entries(elements))
        if (!registry.get(tag))
            registry.define(tag, constructor);
}
