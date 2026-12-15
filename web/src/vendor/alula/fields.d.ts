import { AlFormControl } from './base.js';
type NativeField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
declare class AlField extends AlFormControl {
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
        value: {};
        label: {};
        placeholder: {};
        density: {
            reflect: boolean;
        };
        readOnly: {
            type: BooleanConstructor;
            attribute: string;
            reflect: boolean;
        };
        invalid: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    value: string;
    label: string;
    placeholder: string;
    density?: 'compact' | 'standard' | 'comfortable';
    invalid: boolean;
    readOnly: boolean;
    protected initialValue?: string;
    private customError;
    protected get control(): NativeField | null;
    protected get description(): "hint" | "hint error";
    protected get accessibleName(): string | undefined;
    connectedCallback(): void;
    formResetCallback(): void;
    formStateRestoreCallback(state: string | File | FormData | null): void;
    setCustomValidity(message: string): void;
    protected updated(): void;
    protected syncValue(): void;
    protected onInput(event: Event): void;
    protected onChange(event: Event): void;
    protected field(): import("lit").TemplateResult<1>;
    protected render(): import("lit").TemplateResult<1>;
}
/**
 * @customElement al-text-field
 * @slot label - Visible label
 * @slot hint - Supporting information
 * @slot error - Error explanation
 * @csspart control - Native input
 * @csspart label - Label wrapper
 * @csspart supporting-text - Hint wrapper
 * @csspart error - Error wrapper
 */
export declare class AlTextField extends AlField {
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
        value: {};
        label: {};
        placeholder: {};
        density: {
            reflect: boolean;
        };
        readOnly: {
            type: BooleanConstructor;
            attribute: string;
            reflect: boolean;
        };
        invalid: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        type: {};
    };
    type: 'text' | 'email' | 'password' | 'url' | 'tel' | 'search' | 'number';
    protected field(): import("lit").TemplateResult<1>;
    private submitOnEnter;
    select(): void;
    setSelectionRange(start: number, end: number, direction?: 'forward' | 'backward' | 'none'): void;
}
/**
 * @customElement al-textarea
 * @slot label - Visible label
 * @slot hint - Supporting information
 * @slot error - Error explanation
 * @csspart control - Native textarea
 */
export declare class AlTextarea extends AlField {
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
        value: {};
        label: {};
        placeholder: {};
        density: {
            reflect: boolean;
        };
        readOnly: {
            type: BooleanConstructor;
            attribute: string;
            reflect: boolean;
        };
        invalid: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        rows: {
            type: NumberConstructor;
        };
    };
    rows: number;
    protected field(): import("lit").TemplateResult<1>;
    select(): void;
}
/** @customElement al-select
 * @slot - Native options and option groups
 * @slot label - Visible label
 * @slot hint - Supporting information
 * @slot error - Error explanation
 * @csspart control - Native select
 */
export declare class AlSelect extends AlField {
    private options;
    private initialized;
    private observer;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private copyOptions;
    protected field(): import("lit").TemplateResult<1>;
}
/** @customElement al-slider
 * @slot label - Visible label
 * @csspart control - Native range input
 * @csspart track - Visual range track
 * @cssproperty --al-slider-fill - Filled track and thumb color
 * @cssproperty --al-slider-track - Unfilled track color
 */
export declare class AlSlider extends AlField {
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
        value: {};
        label: {};
        placeholder: {};
        density: {
            reflect: boolean;
        };
        readOnly: {
            type: BooleanConstructor;
            attribute: string;
            reflect: boolean;
        };
        invalid: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        min: {
            type: NumberConstructor;
        };
        max: {
            type: NumberConstructor;
        };
        step: {};
        valueText: {
            attribute: string;
        };
    };
    static styles: import("lit").CSSResult[];
    min: number;
    max: number;
    step: string;
    valueText?: string;
    constructor();
    protected field(): import("lit").TemplateResult<1>;
}
export {};
