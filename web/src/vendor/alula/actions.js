import { css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { AlControl, AlFormControl, focus, foundation } from './base.js';
export const actionStyle = css `
  :host { display: inline-block; max-inline-size: 100%; }
  button {
    display: inline-flex; align-items: center; justify-content: center; gap: var(--al-space-8, 8px);
    max-inline-size: 100%; min-block-size: var(--al-control-height, 40px);
    border: 1px solid transparent; border-radius: var(--al-action-radius, var(--al-density-radius, 12px));
    padding: 4px var(--al-density-padding, 16px); overflow-wrap: anywhere;
    background: var(--_background); color: var(--_foreground);
    font-weight: 500;
    transition: border-radius var(--al-motion-duration-quick, 0ms) var(--al-motion-easing-standard, linear);
  }
  button:hover { background: var(--_hover, var(--_background)); color: var(--_hover-color, var(--_foreground)); }
  button:active { border-radius: var(--al-action-pressed-radius, 6px); background: var(--_pressed, var(--_hover, var(--_background)));
    color: var(--_hover-color, var(--_foreground)); }
  button:disabled { border-color: transparent; background: var(--al-button-disabled-background, #d9dce5); color: var(--al-button-disabled-foreground, #777b89); }
  :host([density="compact"]) button { --al-control-height: var(--al-size-control-compact, 32px); --al-density-radius: 8px; --al-density-padding: 12px; }
  :host([density="standard"]) button { --al-control-height: var(--al-size-control-standard, 40px); --al-density-radius: 12px; --al-density-padding: 16px; }
  :host([density="comfortable"]) button { --al-control-height: var(--al-size-control-comfortable, 48px); --al-density-radius: 24px; --al-density-padding: 20px; }
  @media (forced-colors: active) { button { border-color: ButtonText; } button:disabled { border-color: GrayText; } }
`;
/**
 * @customElement al-button
 * @slot - Visible label
 * @slot leading - Leading icon
 * @slot trailing - Trailing icon
 * @csspart control - Native button
 * @csspart label - Label wrapper
 * @cssproperty --al-action-radius - Resting corner radius
 */
export class AlButton extends AlFormControl {
    constructor() {
        super(...arguments);
        this.variant = 'filled';
        this.type = 'button';
        this.value = '';
    }
    static { this.properties = {
        ...AlFormControl.properties,
        variant: { reflect: true }, density: { reflect: true }, type: { reflect: true }, value: {},
        popup: { attribute: 'aria-haspopup' }, expanded: { attribute: 'aria-expanded' },
    }; }
    static { this.styles = [foundation, actionStyle, css `
    button {
      --_background: var(--al-button-filled-background, #344b80); --_foreground: var(--al-button-filled-foreground, white);
      --_hover: var(--al-button-filled-background-hover, #19274a); --_pressed: var(--al-button-filled-background-pressed, #283a67);
    }
    :host([variant="tonal"]) button {
      --_background: var(--al-button-tonal-background, #e0e7ff); --_foreground: var(--al-button-tonal-foreground, #19274a);
      --_hover: var(--al-color-selected, #e0e7ff); --_pressed: var(--_background);
    }
    :host([variant="outline"]) button {
      --_background: transparent; --_foreground: var(--al-button-outline-foreground, #344b80);
      --_hover: var(--al-color-selected, #e0e7ff); --_hover-color: var(--al-color-on-selected, #19274a);
      --_pressed: var(--_hover);
    }
    :host([variant="outline"]) button:not(:disabled) { border-color: var(--al-button-outline-border, #777b89); }
  `, focus]; }
    content() {
        return html `<slot name="leading"></slot><span part="label"><slot></slot></span><slot name="trailing"></slot>`;
    }
    activate(event) {
        if (!this.form || this.effectivelyDisabled || this.type === 'button')
            return;
        const button = this.ownerDocument.createElement('button');
        button.type = this.type;
        button.hidden = true;
        button.name = this.name;
        button.value = this.value;
        const form = this.form;
        queueMicrotask(() => {
            if (event.defaultPrevented || this.effectivelyDisabled || this.form !== form)
                return;
            form.append(button);
            try {
                if (this.type === 'reset')
                    button.click();
                else
                    form.requestSubmit(button);
            }
            finally {
                button.remove();
            }
        });
    }
    render() {
        return html `<button part="control" type="button" ?disabled=${this.effectivelyDisabled}
      aria-label=${ifDefined(this.formLabel)} aria-haspopup=${ifDefined(this.popup)}
      aria-expanded=${ifDefined(this.expanded)} @click=${this.activate}>${this.content()}</button>`;
    }
}
/**
 * @customElement al-icon-button
 * @slot - Icon
 * @csspart control - Native button
 * @csspart icon - Icon wrapper
 */
export class AlIconButton extends AlButton {
    static { this.styles = [...AlButton.styles, css `
    button { inline-size: var(--al-control-height, 40px); padding: 0; }
    :host([variant="tonal"]) button { --_hover: var(--al-color-surface-raised, #d9dce5); }
    :host([density="compact"]) button { --al-density-radius: 12px; }
    [part=icon] { display: inline-grid; place-items: center; }
  `]; }
    constructor() { super(); this.variant = 'tonal'; }
    content() { return html `<span part="icon" aria-hidden="true"><slot></slot></span>`; }
}
/**
 * @customElement al-chip
 * @slot - Filter label
 * @slot icon - Optional leading icon
 * @csspart control - Toggle button
 * @fires change - User toggled the filter
 */
export class AlChip extends AlControl {
    constructor() {
        super(...arguments);
        this.selected = false;
    }
    static { this.properties = { ...AlControl.properties, selected: { type: Boolean, reflect: true } }; }
    static { this.styles = [foundation, actionStyle, focus, css `
    button { --_background: var(--al-color-surface, white); --al-action-radius: 999px; --al-action-pressed-radius: 999px;
      --al-control-height: 32px; font-size: .75rem; padding: 4px 12px; }
    button:not(:disabled) { border-color: var(--al-color-outline, #777b89); }
    button[aria-pressed=true]:not(:disabled) { --_background: var(--al-color-selected, #e0e7ff);
      --_foreground: var(--al-color-on-selected, #19274a); border-color: transparent; }
  `]; }
    toggle() {
        this.selected = !this.selected;
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    render() {
        return html `<button type="button" part="control" ?disabled=${this.disabled} aria-pressed=${this.selected}
      aria-label=${ifDefined(this.controlLabel)} @click=${this.toggle}><slot name="icon"></slot><slot></slot></button>`;
    }
}
