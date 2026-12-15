import { LitElement } from 'lit';
import { AlControl } from './base.js';
/** @customElement al-nav-item
 * @slot - Link text
 * @slot icon - Leading icon
 * @csspart control - Native anchor
 */
export declare class AlNavItem extends AlControl {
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
        href: {};
        selected: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    href?: string;
    selected: boolean;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-card
 * @slot heading - Card heading
 * @slot - Card body
 * @slot footer - Card footer
 * @csspart container - Card surface
 * @cssproperty --al-card-radius - Card corner radius
 * @csspart header - Heading wrapper
 * @csspart body - Body wrapper
 * @csspart footer - Footer wrapper
 */
export declare class AlCard extends LitElement {
    static properties: {
        emphasis: {
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    emphasis: 'flat' | 'raised' | 'outlined';
    private check;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-accordion
 * @slot summary - Disclosure label
 * @slot - Disclosure content
 * @csspart control - Native summary
 * @csspart panel - Content wrapper
 * @fires toggle - Disclosure changed
 */
export declare class AlAccordion extends LitElement {
    static properties: {
        expanded: {
            type: BooleanConstructor;
            reflect: boolean;
        };
        disabled: {
            type: BooleanConstructor;
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    expanded: boolean;
    disabled: boolean;
    private guard;
    private toggle;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-divider
 * @csspart control - Separator rule
 */
export declare class AlDivider extends LitElement {
    static properties: {
        orientation: {
            reflect: boolean;
        };
        decorative: {
            type: BooleanConstructor;
        };
    };
    static styles: import("lit").CSSResult;
    orientation: 'horizontal' | 'vertical';
    decorative: boolean;
    protected render(): import("lit").TemplateResult<1>;
}
type Tone = 'info' | 'success' | 'neutral' | 'error';
/** @customElement al-alert
 * @slot title - Status heading
 * @slot - Status message
 * @csspart body - Status surface
 */
export declare class AlAlert extends LitElement {
    static properties: {
        tone: {
            reflect: boolean;
        };
        announce: {};
    };
    static styles: import("lit").CSSResult[];
    tone: Tone;
    announce?: 'polite' | 'assertive';
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-badge
 * @slot - Badge label
 * @csspart label - Badge surface
 */
export declare class AlBadge extends LitElement {
    static properties: {
        tone: {
            reflect: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    tone: Tone;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-progress
 * @csspart control - Native progress bar
 */
export declare class AlProgress extends LitElement {
    static properties: {
        value: {
            type: NumberConstructor;
        };
        max: {
            type: NumberConstructor;
        };
        label: {};
    };
    static styles: import("lit").CSSResult[];
    value?: number;
    max: number;
    label: string;
    protected render(): import("lit").TemplateResult<1>;
}
/** @customElement al-avatar
 * @csspart label - Initials fallback
 * @csspart image - Optional image
 */
export declare class AlAvatar extends LitElement {
    static properties: {
        size: {
            type: NumberConstructor;
        };
        initials: {};
        src: {};
        label: {};
        failed: {
            state: boolean;
        };
    };
    static styles: import("lit").CSSResult[];
    size: number;
    initials: string;
    src?: string;
    label?: string;
    private failed;
    protected willUpdate(changes: Map<string, unknown>): void;
    protected render(): import("lit").TemplateResult<1>;
}
export {};
