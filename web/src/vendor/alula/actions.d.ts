import { AlControl, AlFormControl } from './base.js';
export declare const actionStyle: import("lit").CSSResult;
/**
 * @customElement al-button
 * @slot - Visible label
 * @slot leading - Leading icon
 * @slot trailing - Trailing icon
 * @csspart control - Native button
 * @csspart label - Label wrapper
 * @cssproperty --al-action-radius - Resting corner radius
 */
export declare class AlButton extends AlFormControl {
    static properties: {
        disabled: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        accessibleLabel: {
            attribute: string;
        };
        labelledBy: {
            attribute: string;
        };
        name: {
            reflect: boolean;
        };
        required: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        fieldsetDisabled: {
            state: boolean;
        };
        variant: {
            reflect: boolean;
        };
        density: {
            reflect: boolean;
        };
        type: {
            reflect: boolean;
        };
        value: {};
        popup: {
            attribute: string;
        };
        expanded: {
            attribute: string;
        };
    };
    static styles: import("lit").CSSResult[];
    variant: 'filled' | 'tonal' | 'outline';
    density?: 'compact' | 'standard' | 'comfortable';
    type: 'button' | 'submit' | 'reset';
    value: string;
    popup?: string;
    expanded?: string;
    protected content(): import("lit").TemplateResult<1>;
    protected activate(event: MouseEvent): void;
    protected render(): import("lit").TemplateResult<1>;
}
/**
 * @customElement al-icon-button
 * @slot - Icon
 * @csspart control - Native button
 * @csspart icon - Icon wrapper
 */
export declare class AlIconButton extends AlButton {
    static styles: import("lit").CSSResult[];
    constructor();
    protected content(): import("lit").TemplateResult<1>;
}
/**
 * @customElement al-chip
 * @slot - Filter label
 * @slot icon - Optional leading icon
 * @csspart control - Toggle button
 * @fires change - User toggled the filter
 */
export declare class AlChip extends AlControl {
    static properties: {
        disabled: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        accessibleLabel: {
            attribute: string;
        };
        labelledBy: {
            attribute: string;
        };
        selected: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    selected: boolean;
    private toggle;
    protected render(): import("lit").TemplateResult<1>;
}
