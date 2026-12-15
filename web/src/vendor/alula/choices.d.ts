import { AlFormControl } from './base.js';
declare class AlChoice extends AlFormControl {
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
        checked: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        value: {};
        label: {};
    };
    static styles: import("lit").CSSResult[];
    checked: boolean;
    value: string;
    label: string;
    protected kind: 'checkbox' | 'radio';
    protected mixed: boolean;
    protected switchRole?: 'switch';
    protected groupDisabled: boolean;
    protected groupManaged: boolean;
    protected tabStop?: number;
    private initialChecked?;
    protected get control(): HTMLInputElement | null;
    connectedCallback(): void;
    formResetCallback(): void;
    formStateRestoreCallback(state: string | File | FormData | null): void;
    protected updated(): void;
    private syncChecked;
    private onInput;
    private onChange;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-checkbox
 * @slot - Checkbox label
 * @csspart control - Native checkbox
 * @csspart label - Label wrapper
 */
export declare class AlCheckbox extends AlChoice {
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
        checked: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        value: {};
        label: {};
        indeterminate: {
            type: BooleanConstructor;
        };
    };
    get indeterminate(): boolean;
    set indeterminate(value: boolean);
}
/** @customElement al-radio
 * @slot - Radio label
 * @csspart control - Native radio
 */
export declare class AlRadio extends AlChoice {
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
        checked: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        label: {};
        value: {
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    protected kind: 'radio';
    configure(checked: boolean, tabStop: number, disabled: boolean): void;
}
/** @customElement al-switch
 * @slot - Switch label
 * @csspart control - Switch track and native checkbox
 */
export declare class AlSwitch extends AlChoice {
    protected switchRole: 'switch';
    static styles: import("lit").CSSResult[];
}
export {};
