import { css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { live } from 'lit/directives/live.js';
import { AlFormControl, focus, foundation } from './base.js';
class AlField extends AlFormControl {
    constructor() {
        super(...arguments);
        this.value = '';
        this.label = '';
        this.placeholder = '';
        this.invalid = false;
        this.readOnly = false;
        this.customError = '';
    }
    static { this.properties = {
        ...AlFormControl.properties,
        value: {}, label: {}, placeholder: {}, density: { reflect: true },
        readOnly: { type: Boolean, attribute: 'readonly', reflect: true },
        invalid: { type: Boolean, reflect: true },
    }; }
    static { this.styles = [foundation, focus, css `
    :host { display: block; max-inline-size: 100%; }
    label { display: grid; gap: 4px; font-weight: 500; }
    input, select, textarea {
      width: 100%; min-width: 0; min-block-size: var(--al-control-height, 40px); padding: 6px 12px;
      border: 1px solid var(--al-field-outline, color-mix(in srgb, var(--al-field-border, #777b89) 90%, var(--al-field-background, white))); border-radius: var(--al-field-radius, 8px);
      background: var(--al-field-background, white); color: var(--al-field-foreground, #141519); font-weight: 400;
    }
    @media (forced-colors: active) {
      input, select, textarea { border-color: ButtonText; }
      [aria-invalid=true] { border-color: LinkText; }
    }
    :host([density="compact"]) { --al-control-height: var(--al-size-control-compact, 32px); }
    :host([density="standard"]) { --al-control-height: var(--al-size-control-standard, 40px); }
    :host([density="comfortable"]) { --al-control-height: var(--al-size-control-comfortable, 48px); }
    textarea { resize: vertical; }
    :disabled { background: var(--al-field-background-disabled, #d9dce5); color: var(--al-field-foreground-disabled, #777b89); }
    [aria-invalid=true] { border-color: var(--al-field-border-error, #79353e); }
    ::placeholder, [part=supporting-text] { color: var(--al-field-placeholder, #292c37); opacity: 1; }
    [part=supporting-text], [part=error] { display: block; font-size: .75rem; margin-block-start: 4px; }
    [part=error] { color: var(--al-field-border-error, #79353e); }
    :host(:not([invalid])) [part=error] { display: none; }
  `]; }
    get control() { return super.control; }
    get description() { return this.invalid ? 'hint error' : 'hint'; }
    get accessibleName() { return this.formLabel || this.label || undefined; }
    connectedCallback() {
        super.connectedCallback();
        this.initialValue ??= this.getAttribute('value') ?? this.value;
    }
    formResetCallback() { this.value = this.initialValue ?? ''; this.syncValue(); }
    formStateRestoreCallback(state) {
        if (typeof state === 'string') {
            this.value = state;
            this.syncValue();
        }
    }
    setCustomValidity(message) { this.customError = message; this.syncValue(); }
    updated() { this.syncValue(); }
    syncValue() {
        const input = this.control;
        if (!input)
            return;
        if (input.value !== this.value)
            input.value = this.value;
        if (input.type === 'range')
            this.value = input.value;
        const selectedOption = input instanceof HTMLSelectElement ? input.selectedOptions[0] : undefined;
        const omitOption = input instanceof HTMLSelectElement && (!selectedOption || selectedOption.matches(':disabled'));
        this.internals.setFormValue(this.effectivelyDisabled || omitOption ? null : input.value);
        const error = this.customError || (this.invalid ? 'Check this value.' : '');
        input.setCustomValidity(error);
        this.internals.setValidity(input.validity, input.validationMessage, input);
    }
    onInput(event) {
        this.value = event.target.value;
        this.syncValue();
    }
    onChange(event) { this.onInput(event); this.relayChange(event); }
    field() { return html ``; }
    render() {
        return html `<label><span part="label"><slot name="label">${this.label}</slot></span>${this.field()}</label>
      <div id="hint" part="supporting-text"><slot name="hint"></slot></div>
      <div id="error" part="error"><slot name="error"></slot></div>`;
    }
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
export class AlTextField extends AlField {
    constructor() {
        super(...arguments);
        this.type = 'text';
    }
    static { this.properties = { ...AlField.properties, type: {} }; }
    field() {
        return html `<input part="control" type=${['text', 'email', 'password', 'url', 'tel', 'search', 'number'].includes(this.type) ? this.type : 'text'}
      .value=${live(this.value)} placeholder=${this.placeholder} ?disabled=${this.effectivelyDisabled}
      ?required=${this.required} ?readonly=${this.readOnly} aria-label=${ifDefined(this.accessibleName)}
      aria-invalid=${this.invalid} aria-describedby=${this.description} @input=${this.onInput} @change=${this.onChange} @keydown=${this.submitOnEnter}>`;
    }
    submitOnEnter(event) {
        if (event.key !== 'Enter' || event.isComposing || event.repeat || this.effectivelyDisabled)
            return;
        const form = this.form;
        if (!form)
            return;
        queueMicrotask(() => {
            if (event.defaultPrevented || this.form !== form || this.effectivelyDisabled)
                return;
            const inputs = Array.from(form.elements);
            const submitter = inputs.find(element => element.matches('button[type=submit], button:not([type]), input[type=submit], al-button[type=submit], al-icon-button[type=submit]'));
            if (submitter instanceof HTMLElement) {
                if (!submitter.matches(':disabled,[disabled]'))
                    submitter.click();
                return;
            }
            if (inputs.filter(element => element.matches('al-text-field, input:not([type]), input:is([type=text],[type=search],[type=url],[type=tel],[type=email],[type=password],[type=number],[type=date],[type=month],[type=week],[type=time],[type=datetime-local])')).length === 1)
                form.requestSubmit();
        });
    }
    select() { this.control?.select(); }
    setSelectionRange(start, end, direction) {
        this.control?.setSelectionRange(start, end, direction);
    }
}
/**
 * @customElement al-textarea
 * @slot label - Visible label
 * @slot hint - Supporting information
 * @slot error - Error explanation
 * @csspart control - Native textarea
 */
export class AlTextarea extends AlField {
    constructor() {
        super(...arguments);
        this.rows = 3;
    }
    static { this.properties = { ...AlField.properties, rows: { type: Number } }; }
    field() {
        return html `<textarea part="control" rows=${this.rows} .value=${live(this.value)} placeholder=${this.placeholder}
      ?disabled=${this.effectivelyDisabled} ?required=${this.required} ?readonly=${this.readOnly}
      aria-label=${ifDefined(this.accessibleName)} aria-invalid=${this.invalid} aria-describedby=${this.description}
      @input=${this.onInput} @change=${this.onChange}></textarea>`;
    }
    select() { this.control?.select(); }
}
/** @customElement al-select
 * @slot - Native options and option groups
 * @slot label - Visible label
 * @slot hint - Supporting information
 * @slot error - Error explanation
 * @csspart control - Native select
 */
export class AlSelect extends AlField {
    constructor() {
        super(...arguments);
        this.options = [];
        this.initialized = false;
        this.observer = new MutationObserver(() => this.copyOptions());
    }
    connectedCallback() {
        super.connectedCallback();
        this.observer.observe(this, {
            childList: true, subtree: true, attributes: true, characterData: true,
            attributeFilter: ['selected', 'disabled', 'label', 'value', 'slot'],
        });
        this.copyOptions();
    }
    disconnectedCallback() { this.observer.disconnect(); super.disconnectedCallback(); }
    copyOptions() {
        this.options = Array.from(this.children).filter((node) => node.matches('option:not([slot]), optgroup:not([slot])')).map(node => node.cloneNode(true));
        if (!this.initialized && this.options.length) {
            if (!this.hasAttribute('value') && this.value === '') {
                const select = this.ownerDocument.createElement('select');
                select.append(...this.options);
                this.value = select.value;
                this.initialValue = this.value;
            }
            this.initialized = true;
        }
        this.requestUpdate();
    }
    field() {
        return html `<select part="control" ?disabled=${this.effectivelyDisabled} ?required=${this.required}
      aria-label=${ifDefined(this.accessibleName)} aria-invalid=${this.invalid} aria-describedby=${this.description}
      @input=${this.onInput} @change=${this.onChange}>${this.options}</select>`;
    }
}
/** @customElement al-slider
 * @slot label - Visible label
 * @csspart control - Native range input
 * @csspart track - Visual range track
 * @cssproperty --al-slider-fill - Filled track and thumb color
 * @cssproperty --al-slider-track - Unfilled track color
 */
export class AlSlider extends AlField {
    static { this.properties = { ...AlField.properties, min: { type: Number }, max: { type: Number }, step: {}, valueText: { attribute: 'aria-valuetext' } }; }
    static { this.styles = [...AlField.styles, css `
    label { gap: var(--al-space-8, 8px); }
    .range {
      position: relative; display: grid; align-items: center;
      --_fill: var(--al-slider-fill, var(--al-selection-active, #344b80));
      --_track: var(--al-slider-track, var(--al-color-outline, #777b89));
      --_direction: to right;
    }
    .range:dir(rtl) { --_direction: to left; }
    .range:has(:disabled) { --_fill: var(--al-color-on-disabled, #777b89); --_track: var(--al-field-background-disabled, #d9dce5); }
    [part=track] {
      position: absolute; inset-inline: 10px; inset-block-start: 50%; translate: 0 -50%; height: 6px;
      border-radius: 999px; pointer-events: none;
      background: linear-gradient(var(--_direction), var(--_fill) var(--_ratio), var(--_track) var(--_ratio));
    }
    input {
      appearance: none; position: relative; z-index: 1; display: block; margin: 0; border: 0; padding: 0;
      min-block-size: var(--al-control-height, 32px); background: transparent; cursor: pointer; color: var(--_fill);
    }
    input:disabled { background: transparent; cursor: default; }
    input::-webkit-slider-runnable-track { background: transparent; }
    input::-moz-range-track { background: transparent; }
    input::-webkit-slider-thumb { appearance: none; inline-size: 20px; block-size: 20px; border-radius: 50%; border: 0; background: currentColor; }
    input::-moz-range-thumb { inline-size: 20px; block-size: 20px; border-radius: 50%; border: 0; background: currentColor; }
    @media (forced-colors: active) {
      input { appearance: auto; accent-color: Highlight; }
      [part=track] { display: none; }
      input::-webkit-slider-thumb { appearance: auto; }
    }
  `]; }
    constructor() {
        super();
        this.min = 0;
        this.max = 100;
        this.step = '1';
        this.value = '50';
    }
    field() {
        const span = this.max - this.min;
        const percent = span > 0 ? (Number(this.value) - this.min) / span * 100 : 0;
        const ratio = Number.isFinite(percent) ? Math.max(0, Math.min(percent, 100)) : 0;
        return html `<span class="range" style="--_ratio:${ratio}%">
      <span part="track" aria-hidden="true"></span>
      <input part="control" type="range" min=${this.min} max=${this.max} step=${this.step}
        .value=${live(this.value)} ?disabled=${this.effectivelyDisabled} aria-label=${ifDefined(this.accessibleName)}
        aria-valuetext=${ifDefined(this.valueText)} @input=${this.onInput} @change=${this.onChange}>
    </span>`;
    }
}
