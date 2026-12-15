import { LitElement, css } from 'lit';
export const focus = css `
  :focus-visible { outline: 2px solid var(--al-color-focus, #344b80); outline-offset: 2px; }
  @media (forced-colors: active) { :focus-visible { outline-color: Highlight; } }
`;
export const foundation = css `
  :host { color: var(--al-color-on-surface, #141519); font: 400 .875rem/1.4286 var(--al-font-interface, system-ui, sans-serif); }
  *, *::before, *::after { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button, input, select, textarea { font: inherit; }
  button { cursor: pointer; }
  :disabled { cursor: default; }
`;
const labelObservers = new WeakMap();
function watchLabels(root, listener) {
    let entry = labelObservers.get(root);
    if (!entry) {
        const listeners = new Set();
        const observer = new MutationObserver(records => {
            const mayAffectLabel = records.some(record => {
                if (record.type === 'attributes')
                    return true;
                const target = record.target instanceof Element ? record.target : record.target.parentElement;
                if (target?.closest('label,[id]'))
                    return true;
                return [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches('label,[id]') || !!node.querySelector('label,[id]')));
            });
            if (mayAffectLabel)
                for (const notify of listeners)
                    notify();
        });
        observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['id', 'for'] });
        entry = { observer, listeners };
        labelObservers.set(root, entry);
    }
    const { observer, listeners } = entry;
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (!listeners.size) {
            observer.disconnect();
            labelObservers.delete(root);
        }
    };
}
export class AlControl extends LitElement {
    constructor() {
        super(...arguments);
        this.disabled = false;
        this.accessibleLabel = '';
        this.labelledBy = '';
    }
    static { this.shadowRootOptions = { mode: 'open', delegatesFocus: true }; }
    static { this.properties = {
        disabled: { type: Boolean, reflect: true },
        accessibleLabel: { attribute: 'aria-label' },
        labelledBy: { attribute: 'aria-labelledby' },
    }; }
    get control() { return this.renderRoot?.querySelector('[part~="control"]') ?? null; }
    get controlLabel() {
        const root = this.getRootNode();
        const text = this.labelledBy.split(/\s+/).filter(Boolean)
            .map(id => root.getElementById?.(id)?.textContent?.trim()).filter(Boolean).join(' ');
        return text || this.accessibleLabel || undefined;
    }
    focus(options) { this.control?.focus(options); }
    click() { this.control?.click(); }
}
export class AlFormControl extends AlControl {
    constructor() {
        super(...arguments);
        this.internals = this.attachInternals();
        this.fieldsetDisabled = false;
        this.name = '';
        this.required = false;
        this.onLabelClick = (event) => {
            if (event.composedPath()[0] !== this || this.effectivelyDisabled)
                return;
            this.focus();
            if (this.control?.matches('[type=checkbox],[type=radio],button'))
                this.control.click();
        };
    }
    static { this.formAssociated = true; }
    static { this.properties = {
        ...AlControl.properties,
        name: { reflect: true },
        required: { type: Boolean, reflect: true },
        fieldsetDisabled: { state: true },
    }; }
    get form() { return this.internals.form; }
    get labels() { return this.internals.labels; }
    get validity() { return this.internals.validity; }
    get validationMessage() { return this.internals.validationMessage; }
    get willValidate() { return this.internals.willValidate; }
    checkValidity() { return this.internals.checkValidity(); }
    reportValidity() { return this.internals.reportValidity(); }
    get effectivelyDisabled() { return this.disabled || this.fieldsetDisabled; }
    formDisabledCallback(disabled) { this.fieldsetDisabled = disabled; }
    get formLabel() {
        return this.controlLabel || Array.from(this.labels ?? [])
            .map(label => Array.from(label.childNodes)
            .filter(node => node !== this).map(node => node.textContent).join('').trim())
            .filter(Boolean).join(' ') || undefined;
    }
    connectedCallback() {
        super.connectedCallback();
        this.addEventListener('click', this.onLabelClick);
        this.previousLabel = this.formLabel;
        this.stopWatchingLabels = watchLabels(this.getRootNode(), () => {
            const label = this.formLabel;
            if (label === this.previousLabel)
                return;
            this.previousLabel = label;
            this.requestUpdate();
        });
        this.requestUpdate();
    }
    disconnectedCallback() {
        this.removeEventListener('click', this.onLabelClick);
        this.stopWatchingLabels?.();
        this.stopWatchingLabels = undefined;
        super.disconnectedCallback();
    }
    relayChange(event) {
        event.stopPropagation();
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    }
}
