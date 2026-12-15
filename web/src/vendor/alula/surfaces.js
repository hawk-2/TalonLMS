import { LitElement, css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { AlControl, focus, foundation } from './base.js';
/** @customElement al-nav-item
 * @slot - Link text
 * @slot icon - Leading icon
 * @csspart control - Native anchor
 */
export class AlNavItem extends AlControl {
    constructor() {
        super(...arguments);
        this.selected = false;
    }
    static { this.properties = { ...AlControl.properties, href: {}, selected: { type: Boolean, reflect: true } }; }
    static { this.styles = [foundation, focus, css `
    :host { display: inline-block; }
    a { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 12px;
      border-radius: 12px; color: inherit; text-decoration: none; font-weight: 500; }
    a[href]:hover { background: var(--al-color-surface-raised); }
    a[aria-current] { background: var(--al-color-selected); color: var(--al-color-on-selected); }
    a[aria-disabled=true] { color: var(--al-color-on-disabled); background: var(--al-color-disabled-container); }
  `]; }
    render() {
        return html `<a part="control" href=${ifDefined(this.disabled ? undefined : this.href)}
      role=${ifDefined(this.disabled ? 'link' : undefined)} aria-disabled=${ifDefined(this.disabled ? 'true' : undefined)}
      aria-label=${ifDefined(this.controlLabel)} aria-current=${ifDefined(this.selected ? 'page' : undefined)}>
      <slot name="icon"></slot><slot></slot></a>`;
    }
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
export class AlCard extends LitElement {
    constructor() {
        super(...arguments);
        this.emphasis = 'flat';
    }
    static { this.properties = { emphasis: { reflect: true } }; }
    static { this.styles = [foundation, css `
    :host { display: block; }
    article { display: grid; gap: 12px; padding: 24px; border: 1px solid transparent; border-radius: var(--al-card-radius, 16px);
      background: var(--al-surface-card-background, white); overflow-wrap: anywhere; }
    :host([emphasis=outlined]) article { border-color: var(--al-color-outline, #777b89); }
    :host([emphasis=raised]) article { background: var(--al-surface-card-background-raised, #d9dce5); }
    [part=header] { font-weight: 700; font-size: 1.125rem; line-height: 1.333; }
    [part=body] { color: var(--al-color-on-surface-muted, #292c37); }
    [part]:has(slot:empty) { min-inline-size: 0; }
    [part=header]:not(:has(slot)) { display: none; }
  `]; }
    check(event) {
        const slot = event.target;
        slot.parentElement.hidden = !slot.assignedNodes().length;
    }
    render() {
        return html `<article part="container"><header part="header" hidden><slot name="heading" @slotchange=${this.check}></slot></header>
      <div part="body"><slot></slot></div><footer part="footer" hidden><slot name="footer" @slotchange=${this.check}></slot></footer></article>`;
    }
}
/** @customElement al-accordion
 * @slot summary - Disclosure label
 * @slot - Disclosure content
 * @csspart control - Native summary
 * @csspart panel - Content wrapper
 * @fires toggle - Disclosure changed
 */
export class AlAccordion extends LitElement {
    constructor() {
        super(...arguments);
        this.expanded = false;
        this.disabled = false;
    }
    static { this.properties = { expanded: { type: Boolean, reflect: true }, disabled: { type: Boolean, reflect: true } }; }
    static { this.styles = [foundation, focus, css `
    :host { display: block; }
    details { border: 1px solid var(--al-color-outline, #777b89); border-radius: 12px; background: var(--al-color-surface, white); }
    summary { min-block-size: 44px; padding: 12px 16px; cursor: pointer; font-weight: 500; }
    summary[aria-disabled=true] { cursor: default; }
    [part=panel] { padding: 0 16px 16px; }
  `]; }
    guard(event) { if (this.disabled)
        event.preventDefault(); }
    toggle(event) {
        const detail = event.target;
        if (detail.open === this.expanded)
            return;
        this.expanded = detail.open;
        this.dispatchEvent(new Event('toggle', { bubbles: true, composed: true }));
    }
    render() {
        return html `<details .open=${this.expanded} @toggle=${this.toggle}><summary part="control"
      tabindex=${this.disabled ? -1 : 0} aria-disabled=${this.disabled} @click=${this.guard}><slot name="summary"></slot></summary>
      <div part="panel"><slot></slot></div></details>`;
    }
}
/** @customElement al-divider
 * @csspart control - Separator rule
 */
export class AlDivider extends LitElement {
    constructor() {
        super(...arguments);
        this.orientation = 'horizontal';
        this.decorative = false;
    }
    static { this.properties = { orientation: { reflect: true }, decorative: { type: Boolean } }; }
    static { this.styles = css `
    :host { display: block; }
    hr { border: 0; border-block-start: 1px solid var(--al-color-outline, #777b89); margin: 0; }
    :host([orientation=vertical]) { display: inline-flex; align-self: stretch; min-block-size: 24px; }
    :host([orientation=vertical]) hr { border-block-start: 0; border-inline-start: 1px solid var(--al-color-outline, #777b89); }
  `; }
    render() { return html `<hr part="control" aria-orientation=${this.orientation} aria-hidden=${this.decorative}>`; }
}
const toneStyle = css `
  :host { --_tone-bg: var(--al-color-primary-container, #e0e7ff); --_tone-fg: var(--al-color-on-primary-container, #19274a); }
  :host([tone=success]) { --_tone-bg: var(--al-color-tertiary-container, #c9f4e9); --_tone-fg: var(--al-color-on-tertiary-container, #153d35); }
  :host([tone=neutral]) { --_tone-bg: var(--al-color-surface-raised, #d9dce5); --_tone-fg: var(--al-color-on-surface, #141519); }
  :host([tone=error]) { --_tone-bg: var(--al-color-error-container, #ffdee1); --_tone-fg: var(--al-color-on-error-container, #421c23); }
`;
/** @customElement al-alert
 * @slot title - Status heading
 * @slot - Status message
 * @csspart body - Status surface
 */
export class AlAlert extends LitElement {
    constructor() {
        super(...arguments);
        this.tone = 'info';
    }
    static { this.properties = { tone: { reflect: true }, announce: {} }; }
    static { this.styles = [foundation, toneStyle, css `
    :host { display: block; }
    [part=body] { padding: 16px; border-radius: 12px; background: var(--_tone-bg); color: var(--_tone-fg); }
    strong { display: block; font-size: 1rem; line-height: 1.5; }
  `]; }
    render() {
        return html `<div part="body" aria-live=${ifDefined(this.announce)}><strong><slot name="title"></slot></strong><slot></slot></div>`;
    }
}
/** @customElement al-badge
 * @slot - Badge label
 * @csspart label - Badge surface
 */
export class AlBadge extends LitElement {
    constructor() {
        super(...arguments);
        this.tone = 'info';
    }
    static { this.properties = { tone: { reflect: true } }; }
    static { this.styles = [foundation, toneStyle, css `
    :host { display: inline-block; }
    span { display: inline-block; border-radius: 999px; background: var(--_tone-bg); color: var(--_tone-fg);
      padding: 4px 8px; font-size: .75rem; font-weight: 500; overflow-wrap: anywhere; }
  `]; }
    render() { return html `<span part="label"><slot></slot></span>`; }
}
/** @customElement al-progress
 * @csspart control - Native progress bar
 */
export class AlProgress extends LitElement {
    constructor() {
        super(...arguments);
        this.max = 100;
        this.label = 'Progress';
    }
    static { this.properties = { value: { type: Number }, max: { type: Number }, label: {} }; }
    static { this.styles = [foundation, css `
    :host { display: grid; gap: 8px; }
    progress { inline-size: 100%; block-size: 8px; accent-color: var(--al-color-primary, #344b80); appearance: none; border: 0;
      background: var(--al-color-surface-raised, #d9dce5); border-radius: 999px; overflow: hidden; }
    progress::-webkit-progress-bar { background: var(--al-color-surface-raised, #d9dce5); }
    progress::-webkit-progress-value { background: var(--al-color-primary, #344b80); border-radius: 999px; }
    progress::-moz-progress-bar { background: var(--al-color-primary, #344b80); border-radius: 999px; }
    progress:indeterminate { background: var(--al-color-surface-raised, #d9dce5); }
    @media (forced-colors: active) { progress { appearance: auto; } }
  `]; }
    render() {
        return html `<label for="bar">${this.label}</label><progress id="bar" part="control"
      value=${ifDefined(this.value ?? undefined)} max=${this.max}></progress>`;
    }
}
/** @customElement al-avatar
 * @csspart label - Initials fallback
 * @csspart image - Optional image
 */
export class AlAvatar extends LitElement {
    constructor() {
        super(...arguments);
        this.size = 32;
        this.initials = '';
        this.failed = false;
    }
    static { this.properties = { size: { type: Number }, initials: {}, src: {}, label: {}, failed: { state: true } }; }
    static { this.styles = [foundation, css `
    :host { display: inline-block; vertical-align: middle; }
    span { display: inline-grid; place-items: center; border-radius: 50%; overflow: hidden;
      background: var(--al-color-primary-container, #e0e7ff); color: var(--al-color-on-primary-container, #19274a);
      font-size: .75rem; font-weight: 700; }
    img { width: 100%; height: 100%; object-fit: cover; }
  `]; }
    willUpdate(changes) { if (changes.has('src'))
        this.failed = false; }
    render() {
        const size = [24, 32, 40, 48].includes(this.size) ? this.size : 32;
        return html `<span part="label" style="width:${size}px;height:${size}px" role=${ifDefined(this.label ? 'img' : undefined)}
      aria-label=${ifDefined(this.label)} aria-hidden=${this.label ? 'false' : 'true'}>
      ${this.src && !this.failed ? html `<img part="image" src=${this.src} alt="" @error=${() => this.failed = true}>` : this.initials}</span>`;
    }
}
