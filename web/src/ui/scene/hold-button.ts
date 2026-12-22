import { LitElement, css, html } from "lit";

/** How long the student holds, in milliseconds. */
export const HOLD_MS = 1200;

/**
 * A gold button that only counts after it is held. The fill (the pressed gold)
 * grows left to right while the student holds with a pointer, Enter or Space,
 * and springs back if they let go early. When the fill is full it fires a
 * `finish` event once. The fill is a timer, so Reduce Motion keeps it; only the
 * spring-back becomes instant.
 *
 * A click that comes with no pointer or key hold (detail 0, which is how a
 * screen reader activates a button) finishes right away so the action stays
 * reachable for people who cannot hold.
 */
export class HoldButton extends LitElement {
  static properties = {
    label: { type: String },
    duration: { type: Number },
  };
  declare label: string;
  declare duration: number;
  private holding = false;
  private timer?: ReturnType<typeof setTimeout>;
  private pointerId: number | null = null;

  constructor() {
    super();
    this.label = "Hold to finish";
    this.duration = HOLD_MS;
  }

  static styles = css`
    :host {
      display: block;
    }
    button {
      position: relative;
      overflow: hidden;
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      min-height: 49px;
      margin: 0;
      padding: 0 18px;
      font: 600 16px/1.2 var(--font-body, "Figtree", system-ui, sans-serif);
      color: var(--on-gold, #1a1830);
      background: var(--gold, #f2bd6b);
      border: 1px solid var(--gold, #f2bd6b);
      border-radius: var(--radius, 10px);
      cursor: pointer;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      touch-action: manipulation;
    }
    button:focus-visible {
      outline: var(--focus-width, 3px) solid var(--gold, #f2bd6b);
      outline-offset: 3px;
    }
    .fill {
      position: absolute;
      inset: 0;
      background: var(--gold-pressed, #d9a253);
      transform: scaleX(0);
      transform-origin: left center;
      /* Early release: a short spring back to empty. */
      transition: transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    :host([holding]) .fill {
      transform: scaleX(1);
      transition: transform var(--hold-ms, 1200ms) linear;
    }
    .text {
      position: relative;
    }
    @media (prefers-reduced-motion: reduce) {
      .fill {
        transition: none;
      }
    }
    .hint {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `;

  private start() {
    if (this.holding) return;
    this.holding = true;
    this.toggleAttribute("holding", true);
    this.style.setProperty("--hold-ms", `${this.duration}ms`);
    this.timer = setTimeout(() => this.complete(), this.duration);
  }

  private cancel() {
    if (!this.holding) return;
    clearTimeout(this.timer);
    this.holding = false;
    this.toggleAttribute("holding", false);
  }

  private complete() {
    this.cancel();
    this.dispatchEvent(new CustomEvent("finish", { bubbles: true, composed: true }));
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.timer);
  }

  private down = (e: PointerEvent) => {
    if (e.button !== 0 || this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    this.start();
  };
  private up = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.cancel();
  };
  private keydown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    // Stop the browser's own click from a key press: only a full hold counts.
    e.preventDefault();
    if (!e.repeat) this.start();
  };
  private keyup = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    this.cancel();
  };
  private activate = (e: MouseEvent) => {
    // Pointer clicks (detail 1 or more) are covered by the hold. A click with no
    // detail is an assistive technology activating the button.
    if (e.detail === 0) this.complete();
  };

  render() {
    return html`<button
        type="button"
        aria-describedby="hint"
        @pointerdown=${this.down}
        @pointerup=${this.up}
        @pointercancel=${this.up}
        @lostpointercapture=${this.up}
        @keydown=${this.keydown}
        @keyup=${this.keyup}
        @blur=${() => this.cancel()}
        @contextmenu=${(e: Event) => e.preventDefault()}
        @click=${this.activate}
      >
        <span class="fill" aria-hidden="true"></span>
        <span class="text">${this.label}</span>
      </button>
      <span class="hint" id="hint"
        >Press and hold Enter, Space or the button until it fills.</span
      >`;
  }
}
customElements.define("hold-button", HoldButton);
