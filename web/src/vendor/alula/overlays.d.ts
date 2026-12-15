import { LitElement } from 'lit';
import { AlControl } from './base.js';
/** @customElement al-menu-item
 * @slot - Command label
 * @csspart control - Command button
 */
export declare class AlMenuItem extends AlControl {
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
        checkable: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    selected: boolean;
    checkable: boolean;
    private toggle;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-menu
 * @slot trigger - Menu button
 * @slot - Menu items
 * @csspart panel - Menu surface
 */
export declare class AlMenu extends LitElement {
    static properties: {
        open: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        label: {};
    };
    static styles: import("lit").CSSResult[];
    open: boolean;
    label: string;
    private restore?;
    private entry;
    private get items();
    private get trigger();
    private get panel();
    private position;
    private configureTrigger;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private startPositioning;
    private stopPositioning;
    protected updated(changes: Map<string, unknown>): void;
    private repositionOnScroll;
    private outside;
    private dismiss;
    private fromTrigger;
    private onClick;
    private onKey;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-tooltip
 * @slot - Associated native trigger
 * @csspart panel - Tooltip surface
 */
export declare class AlTooltip extends LitElement {
    static properties: {
        content: {};
        visible: {
            state: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    content: string;
    private visible;
    private hovered;
    private focused;
    private dismissed;
    private associated?;
    private description?;
    private static serial;
    private escape;
    connectedCallback(): void;
    disconnectedCallback(): void;
    private pointerEnter;
    private pointerLeave;
    private syncVisible;
    private disassociate;
    private associate;
    protected updated(): void;
    private focusIn;
    private focusOut;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-dialog
 * @slot title - Accessible dialog title
 * @slot description - Accessible description
 * @slot - Dialog body
 * @slot footer - Dialog actions
 * @csspart panel - Native dialog
 * @csspart header - Title wrapper
 * @csspart body - Body wrapper
 * @csspart footer - Action wrapper
 * @csspart close-button - Default close action shown without a footer slot
 * @fires close - Native dialog closed
 */
export declare class AlDialog extends LitElement {
    static properties: {
        open: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        modal: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        label: {
            attribute: string;
        };
    };
    static styles: import("lit").CSSResult[];
    open: boolean;
    modal: boolean;
    label: string;
    private restore?;
    private shownModal?;
    private get dialog();
    show(): void;
    showModal(): void;
    close(value?: string): void;
    protected updated(): void;
    private onClose;
    private onCancel;
    protected render(): import("lit").TemplateResult<1>;
}
