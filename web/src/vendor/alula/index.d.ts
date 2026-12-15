import { AlButton, AlChip, AlIconButton } from './actions.js';
import { AlCheckbox, AlRadio, AlSwitch } from './choices.js';
import { AlSelect, AlSlider, AlTextarea, AlTextField } from './fields.js';
import { AlRadioGroup, AlSegment, AlSegmentGroup, AlTab, AlTabs } from './groups.js';
import { AlDialog, AlMenu, AlMenuItem, AlTooltip } from './overlays.js';
import { AlAccordion, AlAlert, AlAvatar, AlBadge, AlCard, AlDivider, AlNavItem, AlProgress } from './surfaces.js';
export { AlButton, AlChip, AlIconButton, AlCheckbox, AlRadio, AlSwitch, AlSelect, AlSlider, AlTextarea, AlTextField, AlRadioGroup, AlSegment, AlSegmentGroup, AlTab, AlTabs, AlDialog, AlMenu, AlMenuItem, AlTooltip, AlAccordion, AlAlert, AlAvatar, AlBadge, AlCard, AlDivider, AlNavItem, AlProgress };
export declare const elements: {
    readonly 'al-button': typeof AlButton;
    readonly 'al-icon-button': typeof AlIconButton;
    readonly 'al-segment': typeof AlSegment;
    readonly 'al-segment-group': typeof AlSegmentGroup;
    readonly 'al-text-field': typeof AlTextField;
    readonly 'al-checkbox': typeof AlCheckbox;
    readonly 'al-radio': typeof AlRadio;
    readonly 'al-radio-group': typeof AlRadioGroup;
    readonly 'al-switch': typeof AlSwitch;
    readonly 'al-select': typeof AlSelect;
    readonly 'al-textarea': typeof AlTextarea;
    readonly 'al-slider': typeof AlSlider;
    readonly 'al-tab': typeof AlTab;
    readonly 'al-tabs': typeof AlTabs;
    readonly 'al-nav-item': typeof AlNavItem;
    readonly 'al-card': typeof AlCard;
    readonly 'al-accordion': typeof AlAccordion;
    readonly 'al-divider': typeof AlDivider;
    readonly 'al-alert': typeof AlAlert;
    readonly 'al-badge': typeof AlBadge;
    readonly 'al-progress': typeof AlProgress;
    readonly 'al-menu': typeof AlMenu;
    readonly 'al-menu-item': typeof AlMenuItem;
    readonly 'al-tooltip': typeof AlTooltip;
    readonly 'al-dialog': typeof AlDialog;
    readonly 'al-chip': typeof AlChip;
    readonly 'al-avatar': typeof AlAvatar;
};
declare global {
    interface HTMLElementTagNameMap extends InstanceTypeMap {
    }
}
type InstanceTypeMap = {
    [Tag in keyof typeof elements]: InstanceType<(typeof elements)[Tag]>;
};
export declare function registerAlula(registry?: CustomElementRegistry): void;
