import { css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { AlFormControl, focus, foundation } from './base.js';
class AlChoice extends AlFormControl {
    constructor() {
        super(...arguments);
        this.checked = false;
        this.value = 'on';
        this.label = '';
        this.kind = 'checkbox';
        this.mixed = false;
        this.groupDisabled = false;
        this.groupManaged = false;
    }
    static { this.properties = {
        ...AlFormControl.properties,
        checked: { type: Boolean, reflect: true }, value: {}, label: {},
    }; }
    static { this.styles = [foundation, focus, css `
    :host { display: inline-block; }
    label { display: inline-flex; gap: 8px; align-items: center; min-block-size: 32px; font-weight: 500; }
    input { appearance: none; display: grid; place-items: center; flex: none; margin: 4px;
      inline-size: 20px; block-size: 20px; border: 1px solid var(--al-color-outline, #777b89);
      background: var(--al-color-surface, white); border-radius: 6px; }
    input:is(:checked,:indeterminate) { background: var(--al-selection-active, #344b80); color: var(--al-selection-indicator, white); }
    input:checked::before { content: ''; inline-size: 9px; block-size: 5px; border: solid currentColor; border-width: 0 0 2px 2px; transform: translateY(-1px) rotate(-45deg); }
    input:indeterminate::before { content: ''; inline-size: 10px; block-size: 2px; background: currentColor; border: 1px solid currentColor; transform: none; }
    input:disabled { background: var(--al-color-disabled-container, #d9dce5); color: var(--al-color-on-disabled, #777b89); }
    label:has(:disabled) { color: var(--al-color-on-disabled, #777b89); }
    @media (forced-colors: active) {
      input { border-color: ButtonText; }
      input:is(:checked,:indeterminate) { color: Highlight; }
      input:disabled { border-color: GrayText; color: GrayText; }
    }
  `]; }
    get control() { return super.control; }
    connectedCallback() { super.connectedCallback(); this.initialChecked ??= this.checked; }
    formResetCallback() { this.checked = this.initialChecked ?? false; this.syncChecked(); }
    formStateRestoreCallback(state) {
        this.checked = state === 'checked';
        this.syncChecked();
    }
    updated() { this.syncChecked(); }
    syncChecked() {
        const input = this.control;
        if (!input)
            return;
        input.checked = this.checked;
        input.indeterminate = this.mixed;
        const checked = this.checked && !this.effectivelyDisabled;
        this.internals.setFormValue(checked && !this.groupManaged ? this.value : null, checked ? 'checked' : 'unchecked');
        this.internals.setValidity(input.validity, input.validationMessage, input);
    }
    onInput() {
        this.checked = this.control.checked;
        this.mixed = this.control.indeterminate;
        this.syncChecked();
    }
    onChange(event) { this.onInput(); this.relayChange(event); }
    render() {
        return html `<label><input part="control" type=${this.kind} role=${ifDefined(this.switchRole)}
      tabindex=${ifDefined(this.tabStop)} .checked=${this.checked} .indeterminate=${this.mixed}
      ?disabled=${this.effectivelyDisabled || this.groupDisabled} ?required=${this.required && !this.groupManaged}
      aria-label=${ifDefined(this.formLabel || this.label || undefined)} @input=${this.onInput} @change=${this.onChange}>
      <span part="label"><slot>${this.label}</slot></span></label>`;
    }
}
/** @customElement al-checkbox
 * @slot - Checkbox label
 * @csspart control - Native checkbox
 * @csspart label - Label wrapper
 */
export class AlCheckbox extends AlChoice {
    static { this.properties = { ...AlChoice.properties, indeterminate: { type: Boolean } }; }
    get indeterminate() { return this.mixed; }
    set indeterminate(value) {
        const previous = this.mixed;
        this.mixed = value;
        this.requestUpdate('indeterminate', previous);
    }
}
/** @customElement al-radio
 * @slot - Radio label
 * @csspart control - Native radio
 */
export class AlRadio extends AlChoice {
    constructor() {
        super(...arguments);
        this.kind = 'radio';
    }
    static { this.properties = { ...AlChoice.properties, value: { reflect: true } }; }
    static { this.styles = [...AlChoice.styles, css `
    input { border-radius: 50%; }
    input:checked { background: var(--al-color-surface, white); color: var(--al-selection-active, #344b80); border-color: currentColor; }
    input:checked::before { transform: none; inline-size: 10px; block-size: 10px; border: 5px solid currentColor; border-radius: 50%; }
    input:checked:disabled { color: var(--al-color-on-disabled, #777b89); }
  `]; }
    configure(checked, tabStop, disabled) {
        this.groupManaged = true;
        this.groupDisabled = disabled;
        this.tabStop = tabStop;
        this.checked = checked;
        this.requestUpdate();
    }
}
/** @customElement al-switch
 * @slot - Switch label
 * @csspart control - Switch track and native checkbox
 */
export class AlSwitch extends AlChoice {
    constructor() {
        super(...arguments);
        this.switchRole = 'switch';
    }
    static { this.styles = [...AlChoice.styles, css `
    input { inline-size: 40px; block-size: 24px; border-radius: 999px; display: flex; padding: 3px;
      color: var(--al-color-outline, #777b89); }
    input::before, input:checked::before {
      content: ''; inline-size: 16px; block-size: 16px; border: 8px solid currentColor;
      border-radius: 50%; transform: none;
    }
    input:checked::before { margin-inline-start: auto; }
  `]; }
}
