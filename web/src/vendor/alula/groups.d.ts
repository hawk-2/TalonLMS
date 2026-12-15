import { LitElement } from 'lit';
import { AlControl, AlFormControl } from './base.js';
/** @customElement al-segment
 * @slot - Segment label
 * @csspart control - Native button
 */
export declare class AlSegment extends AlControl {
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
        value: {};
        selected: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        position: {
            state: boolean;
        };
        radio: {
            state: boolean;
        };
        tabStop: {
            state: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    value: string;
    selected: boolean;
    position?: string;
    radio: boolean;
    tabStop?: number;
    private activate;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-segment-group
 * @slot - Segments
 * @csspart group - Continuous surface behind the segments
 * @cssproperty --al-segment-group-background - Connected surface background
 * @cssproperty --al-segment-outer-radius - Resting outside corners
 * @cssproperty --al-segment-inner-radius - Resting inside corners
 * @fires change - User selection changed
 */
export declare class AlSegmentGroup extends LitElement {
    static properties: {
        mode: {
            reflect: boolean;
        };
        value: {};
        values: {
            attribute: boolean;
        };
        label: {
            attribute: string;
        };
    };
    static styles: import("lit").CSSResult;
    mode: 'single' | 'multiple';
    value?: string;
    values?: string[];
    label: string;
    private get items();
    private sync;
    protected updated(): void;
    private select;
    private onClick;
    private onKey;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-radio-group
 * @slot - Radio controls
 * @fires change - User selection changed
 */
export declare class AlRadioGroup extends AlFormControl {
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
    };
    static styles: import("lit").CSSResult[];
    value?: string;
    label: string;
    private defaultValue?;
    private observer;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private get radios();
    private sync;
    protected updated(): void;
    focus(options?: FocusOptions): void;
    formResetCallback(): void;
    formStateRestoreCallback(state: string | File | FormData | null): void;
    private onInput;
    private onKey;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-tab
 * @slot - Tab label
 * @csspart control - Tab button
 * @csspart indicator - Selection underline
 */
export declare class AlTab extends AlControl {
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
        value: {
            reflect: boolean;
        };
        selected: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    value: string;
    selected: boolean;
    protected render(): import("lit").TemplateResult<1>;
    click(): void;
    focus(options?: FocusOptions): void;
    static shadowRootOptions: ShadowRootInit;
}
/**
 * @customElement al-tabs
 * @slot tabs - Tab elements
 * @slot - Panel elements with data-al-panel matching tab values
 * @fires change - User selected a tab
 */
export declare class AlTabs extends LitElement {
    static properties: {
        value: {};
        orientation: {
            reflect: boolean;
        };
        label: {
            attribute: string;
        };
    };
    static styles: import("lit").CSSResult[];
    value?: string;
    orientation: 'horizontal' | 'vertical';
    label: string;
    private static serial;
    private idPrefix;
    private nextId;
    private observer;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private get tabs();
    private sync;
    protected updated(): void;
    private select;
    private onClick;
    private onKey;
    protected render(): import("lit").TemplateResult<1>;
}
