import { LitElement, css, html } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { AlControl, AlFormControl, focus, foundation } from './base.js';
import { actionStyle } from './actions.js';
import { AlRadio } from './choices.js';
function nextItem(event, items, vertical) {
    const current = items.findIndex(item => event.composedPath().includes(item));
    if (current < 0 || !items.length)
        return undefined;
    const rtl = getComputedStyle(items[current]).direction === 'rtl';
    const forward = vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight';
    const backward = vertical ? 'ArrowUp' : rtl ? 'ArrowRight' : 'ArrowLeft';
    switch (event.key) {
        case 'Home': return items[0];
        case 'End': return items.at(-1);
        case forward: return items[(current + 1) % items.length];
        case backward: return items[(current + items.length - 1) % items.length];
        default: return undefined;
    }
}
const selectionStyle = css `
  button {
    --_background: var(--al-button-connected-background, white);
    --_foreground: var(--al-color-on-surface, #141519);
    --_hover: var(--al-color-surface-raised, #d9dce5);
    --al-action-radius: 12px;
  }
  :host([selected]) button:not(:disabled) {
    --_background: var(--al-button-connected-background-selected, #e0e7ff);
    --_foreground: var(--al-button-connected-foreground-selected, #19274a);
    --_hover: var(--_background);
  }
  @media (forced-colors: active) {
    :host([selected]) button { outline: 2px solid Highlight; outline-offset: -3px; }
  }
`;
/** @customElement al-segment
 * @slot - Segment label
 * @csspart control - Native button
 */
export class AlSegment extends AlControl {
    constructor() {
        super(...arguments);
        this.value = '';
        this.selected = false;
        this.radio = false;
    }
    static { this.properties = {
        ...AlControl.properties, value: {}, selected: { type: Boolean, reflect: true },
        position: { state: true }, radio: { state: true }, tabStop: { state: true },
    }; }
    static { this.styles = [foundation, actionStyle, selectionStyle, focus, css `
    button[data-position] {
      inline-size: 100%; --al-action-radius: var(--al-segment-inner-radius, var(--al-radius-6, 6px));
      --al-action-pressed-radius: var(--al-segment-pressed-inner-radius, var(--al-radius-0, 0px));
      --_background: var(--al-connected-segment-surface, var(--al-button-connected-background, white));
      --_hover: var(--al-color-surface-raised, #d9dce5);
    }
    button[data-position]:focus-visible { outline-offset: -2px; }
    button[data-position="first"], button[data-position="single"] { border-start-start-radius: var(--al-segment-outer-radius, var(--al-radius-24, 24px)); border-end-start-radius: var(--al-segment-outer-radius, var(--al-radius-24, 24px)); }
    button[data-position="last"], button[data-position="single"] { border-start-end-radius: var(--al-segment-outer-radius, var(--al-radius-24, 24px)); border-end-end-radius: var(--al-segment-outer-radius, var(--al-radius-24, 24px)); }
    button[data-position="first"]:active, button[data-position="single"]:active { border-start-start-radius: var(--al-segment-pressed-outer-radius, var(--al-radius-8, 8px)); border-end-start-radius: var(--al-segment-pressed-outer-radius, var(--al-radius-8, 8px)); }
    button[data-position="last"]:active, button[data-position="single"]:active { border-start-end-radius: var(--al-segment-pressed-outer-radius, var(--al-radius-8, 8px)); border-end-end-radius: var(--al-segment-pressed-outer-radius, var(--al-radius-8, 8px)); }
  `]; }
    activate() {
        if (this.parentElement?.localName === 'al-segment-group')
            return;
        this.selected = !this.selected;
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    render() {
        return html `<button type="button" part="control" data-position=${ifDefined(this.position)}
      role=${ifDefined(this.radio ? 'radio' : undefined)} aria-checked=${ifDefined(this.radio ? this.selected : undefined)}
      aria-pressed=${ifDefined(this.radio ? undefined : this.selected)} ?disabled=${this.disabled}
      tabindex=${ifDefined(this.tabStop)} aria-label=${ifDefined(this.controlLabel)} @click=${this.activate}><slot></slot></button>`;
    }
}
/** @customElement al-segment-group
 * @slot - Segments
 * @csspart group - Continuous surface behind the segments
 * @cssproperty --al-segment-group-background - Connected surface background
 * @cssproperty --al-segment-outer-radius - Resting outside corners
 * @cssproperty --al-segment-inner-radius - Resting inside corners
 * @fires change - User selection changed
 */
export class AlSegmentGroup extends LitElement {
    constructor() {
        super(...arguments);
        this.mode = 'single';
        this.label = '';
    }
    static { this.properties = { mode: { reflect: true }, value: {}, values: { attribute: false }, label: { attribute: 'aria-label' } }; }
    static { this.styles = css `
    :host { display: inline-block; max-inline-size: 100%; }
    [part=group] { display: inline-flex; max-inline-size: 100%; gap: var(--al-space-4, 4px);
      padding: 2px; border-radius: var(--al-segment-outer-radius, var(--al-radius-24, 24px));
      background: var(--al-segment-group-background,
        color-mix(in srgb, var(--al-color-outline, #777b89) 17%, var(--al-color-surface, white)));
      --al-connected-segment-surface: var(--al-button-connected-background, white);
    }
    ::slotted(al-segment) { min-inline-size: 0; display: flex; }
    @media (forced-colors: active) { [part=group] { outline: 1px solid ButtonText; } }
  `; }
    get items() { return Array.from(this.children).filter((item) => item instanceof AlSegment); }
    sync() {
        const items = this.items;
        if (!items.length)
            return;
        this.value ??= items.find(item => item.selected)?.value ?? '';
        this.values ??= items.filter(item => item.selected).map(item => item.value);
        const single = this.mode !== 'multiple';
        const focusItem = items.find(item => item.value === this.value && !item.disabled) ?? items.find(item => !item.disabled);
        items.forEach((item, index) => {
            item.selected = single ? this.value === item.value : this.values.includes(item.value);
            item.radio = single;
            item.tabStop = single ? (item === focusItem ? 0 : -1) : undefined;
            item.position = items.length === 1 ? 'single' : index === 0 ? 'first' : index === items.length - 1 ? 'last' : 'middle';
        });
    }
    updated() { this.sync(); }
    select(item) {
        if (item.disabled)
            return;
        if (this.mode === 'multiple') {
            this.values = item.selected ? this.values.filter(value => value !== item.value) : [...this.values, item.value];
        }
        else {
            if (this.value === item.value)
                return;
            this.value = item.value;
        }
        this.sync();
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    onClick(event) {
        const item = this.items.find(item => event.composedPath().includes(item));
        if (item)
            this.select(item);
    }
    onKey(event) {
        if (this.mode === 'multiple')
            return;
        const next = nextItem(event, this.items.filter(item => !item.disabled), false);
        if (next) {
            event.preventDefault();
            this.select(next);
            next.focus();
        }
    }
    render() {
        return html `<div part="group" role=${this.mode === 'multiple' ? 'group' : 'radiogroup'} aria-label=${ifDefined(this.label || undefined)}
      @click=${this.onClick} @keydown=${this.onKey}><slot @slotchange=${this.sync}></slot></div>`;
    }
}
/** @customElement al-radio-group
 * @slot - Radio controls
 * @fires change - User selection changed
 */
export class AlRadioGroup extends AlFormControl {
    constructor() {
        super(...arguments);
        this.label = '';
        this.observer = new MutationObserver(records => {
            if (records.some(record => record.target instanceof AlRadio && record.target.parentElement === this))
                this.sync();
        });
    }
    static { this.properties = { ...AlFormControl.properties, value: {}, label: {} }; }
    static { this.styles = [foundation, css `div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }`]; }
    connectedCallback() {
        super.connectedCallback();
        this.observer.observe(this, { subtree: true, attributes: true, attributeFilter: ['disabled', 'value'] });
        this.requestUpdate();
    }
    disconnectedCallback() {
        this.observer.disconnect();
        super.disconnectedCallback();
    }
    get radios() { return Array.from(this.children).filter((item) => item instanceof AlRadio); }
    sync() {
        const radios = this.radios;
        if (radios.length) {
            this.defaultValue ??= this.getAttribute('value') ?? radios.find(radio => radio.checked)?.value ?? '';
            this.value ??= this.defaultValue;
        }
        const selected = radios.find(item => item.value === this.value);
        const focusItem = selected && !selected.disabled ? selected : radios.find(radio => !radio.disabled);
        for (const radio of radios)
            radio.configure(radio === selected, radio === focusItem ? 0 : -1, this.effectivelyDisabled);
        const validSelection = selected && !selected.disabled;
        this.internals.setFormValue(!this.effectivelyDisabled && validSelection ? selected.value : null);
        const missing = this.required && !validSelection && !this.effectivelyDisabled;
        this.internals.setValidity(missing ? { valueMissing: true } : {}, missing ? 'Choose an option.' : '');
    }
    updated() { this.sync(); }
    focus(options) {
        (this.radios.find(radio => radio.checked && !radio.disabled) ?? this.radios.find(radio => !radio.disabled))?.focus(options);
    }
    formResetCallback() { this.value = this.defaultValue; this.sync(); }
    formStateRestoreCallback(state) {
        if (typeof state === 'string') {
            this.value = state;
            this.sync();
        }
    }
    onInput(event) {
        const radio = this.radios.find(radio => event.composedPath().includes(radio));
        if (radio) {
            this.value = radio.value;
            this.sync();
        }
    }
    onKey(event) {
        const radios = this.radios.filter(radio => !radio.disabled && !this.effectivelyDisabled);
        const radio = nextItem(event, radios, false) ?? nextItem(event, radios, true);
        if (radio) {
            event.preventDefault();
            radio.focus();
            radio.click();
        }
    }
    render() {
        return html `<div role="radiogroup" aria-required=${this.required} aria-label=${ifDefined(this.formLabel || this.label || undefined)}
      @keydown=${this.onKey} @input=${this.onInput}><slot @slotchange=${this.sync}></slot></div>`;
    }
}
/** @customElement al-tab
 * @slot - Tab label
 * @csspart control - Tab button
 * @csspart indicator - Selection underline
 */
export class AlTab extends AlControl {
    constructor() {
        super(...arguments);
        this.value = '';
        this.selected = false;
    }
    static { this.properties = { ...AlControl.properties, value: { reflect: true }, selected: { type: Boolean, reflect: true } }; }
    static { this.styles = [foundation, actionStyle, selectionStyle, focus, css `
    :host { display: inline-block; cursor: pointer; border-radius: 12px; }
    [part=control] { display: flex; flex-direction: column; align-items: center; justify-content: center;
      min-block-size: 44px; gap: 4px; padding: 4px 12px; border-radius: inherit; font-weight: 500; }
    :host([selected]) [part=control] { background: var(--al-color-selected, #e0e7ff); color: var(--al-color-on-selected, #19274a); }
    :host(:hover:not([disabled]):not([selected])) [part=control] { background: var(--al-color-surface-raised, #d9dce5); }
    :host([disabled]) [part=control] { color: var(--al-color-on-disabled, #777b89); background: var(--al-color-disabled-container, #d9dce5); }
    :host([selected]) [part=indicator] { background: var(--al-color-primary, #344b80); }
    [part=indicator] { inline-size: 32px; block-size: 3px; border-radius: 999px; }
  `]; }
    render() {
        return html `<span part="control">
      <slot></slot><span part="indicator"></span></span>`;
    }
    click() { if (!this.disabled)
        HTMLElement.prototype.click.call(this); }
    focus(options) { HTMLElement.prototype.focus.call(this, options); }
    static { this.shadowRootOptions = { mode: 'open' }; }
}
/**
 * @customElement al-tabs
 * @slot tabs - Tab elements
 * @slot - Panel elements with data-al-panel matching tab values
 * @fires change - User selected a tab
 */
export class AlTabs extends LitElement {
    constructor() {
        super(...arguments);
        this.orientation = 'horizontal';
        this.label = '';
        this.idPrefix = `al-tabs-${++AlTabs.serial}`;
        this.nextId = 0;
        this.observer = new MutationObserver(records => {
            if (records.some(record => record.target instanceof HTMLElement && record.target.parentElement === this))
                this.sync();
        });
    }
    static { this.properties = { value: {}, orientation: { reflect: true }, label: { attribute: 'aria-label' } }; }
    static { this.styles = [focus, css `
    [role=tablist] { display: flex; gap: 4px; flex-wrap: wrap; }
    :host([orientation=vertical]) [role=tablist] { flex-direction: column; align-items: start; }
    ::slotted(al-tab:focus-visible) { outline: 2px solid var(--al-color-focus, #344b80); outline-offset: 2px; border-radius: 12px; }
    ::slotted([hidden]) { display: none !important; }
  `]; }
    static { this.serial = 0; }
    connectedCallback() {
        super.connectedCallback();
        this.observer.observe(this, { subtree: true, attributes: true, attributeFilter: ['disabled', 'value', 'data-al-panel'] });
        this.requestUpdate();
    }
    disconnectedCallback() {
        this.observer.disconnect();
        super.disconnectedCallback();
    }
    get tabs() { return Array.from(this.children).filter((item) => item instanceof AlTab && item.slot === 'tabs'); }
    sync() {
        const tabs = this.tabs;
        const active = tabs.find(tab => !tab.disabled && tab.value === this.value) ??
            tabs.find(tab => !tab.disabled && tab.selected) ?? tabs.find(tab => !tab.disabled);
        this.value = active?.value;
        const panels = Array.from(this.querySelectorAll(':scope > [data-al-panel]'));
        for (const tab of tabs) {
            const panel = panels.find(panel => panel.dataset.alPanel === tab.value);
            tab.id ||= `${this.idPrefix}-tab-${++this.nextId}`;
            tab.selected = tab === active;
            tab.setAttribute('role', 'tab');
            tab.tabIndex = tab.selected ? 0 : -1;
            tab.setAttribute('aria-selected', String(tab.selected));
            tab.setAttribute('aria-disabled', String(tab.disabled));
            if (panel) {
                panel.id ||= `${this.idPrefix}-panel-${++this.nextId}`;
                panel.setAttribute('role', 'tabpanel');
                panel.setAttribute('aria-labelledby', tab.id);
                panel.hidden = !tab.selected;
                panel.tabIndex = 0;
                tab.setAttribute('aria-controls', panel.id);
            }
            else
                tab.removeAttribute('aria-controls');
        }
        for (const panel of panels)
            if (!tabs.some(tab => tab.value === panel.dataset.alPanel))
                panel.hidden = true;
    }
    updated() { this.sync(); }
    select(tab) {
        if (tab.disabled || tab.value === this.value)
            return;
        this.value = tab.value;
        this.sync();
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
    onClick(event) {
        const tab = this.tabs.find(tab => event.composedPath().includes(tab));
        if (tab && !tab.disabled) {
            this.select(tab);
            tab.focus();
        }
    }
    onKey(event) {
        const next = nextItem(event, this.tabs.filter(tab => !tab.disabled), this.orientation === 'vertical');
        if (next) {
            event.preventDefault();
            this.select(next);
            next.focus();
        }
    }
    render() {
        return html `<div role="tablist" aria-orientation=${this.orientation} aria-label=${ifDefined(this.label || undefined)}
      @click=${this.onClick} @keydown=${this.onKey}><slot name="tabs" @slotchange=${this.sync}></slot></div>
      <slot @slotchange=${this.sync}></slot>`;
    }
}
