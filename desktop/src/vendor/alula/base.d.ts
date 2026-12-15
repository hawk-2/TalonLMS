import { LitElement } from 'lit';
export declare const focus: import("lit").CSSResult;
export declare const foundation: import("lit").CSSResult;
export declare class AlControl extends LitElement {
    static shadowRootOptions: ShadowRootInit;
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
    };
    disabled: boolean;
    accessibleLabel: string;
    labelledBy: string;
    protected get control(): HTMLElement | null;
    protected get controlLabel(): string | undefined;
    focus(options?: FocusOptions): void;
    click(): void;
}
export declare class AlFormControl extends AlControl {
    static formAssociated: boolean;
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
    };
    protected readonly internals: ElementInternals;
    protected fieldsetDisabled: boolean;
    private stopWatchingLabels?;
    private previousLabel?;
    name: string;
    required: boolean;
    get form(): HTMLFormElement | null;
    get labels(): NodeList;
    get validity(): ValidityState;
    get validationMessage(): string;
    get willValidate(): boolean;
    checkValidity(): boolean;
    reportValidity(): boolean;
    get effectivelyDisabled(): boolean;
    formDisabledCallback(disabled: boolean): void;
    protected get formLabel(): string | undefined;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private onLabelClick;
    protected relayChange(event: Event): void;
}
