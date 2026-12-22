import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import type { Assignment, Block, FixedEvent } from "../../core/records/index.ts";
import {
  MIN_BLOCK_PX,
  PX_PER_MINUTE,
  courseColor,
  courseOrder,
  findSpanOverlaps,
  layoutLanes,
  linesThatFit,
  overlapRanges,
  shownEnd,
  type Span,
} from "./layout.ts";
import { calendarStyles } from "./styles.ts";

const STEP = 5 * 60_000;
const snap = (value: number) => Math.round(value / STEP) * STEP;
const stamp = (value: number) => new Date(value).toISOString();
const time = (value: number) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    new Date(value),
  );

/** Clock face without AM or PM, for the grid labels and the current-time chip. */
const clock = (value: number) =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" })
    .formatToParts(new Date(value))
    .filter((part) => part.type !== "dayPeriod")
    .map((part) => part.value)
    .join("")
    .trim();
/** Each character in its own equal-width cell so changing numbers do not jitter. */
const cells = (text: string) =>
  [...text].map(
    (char) =>
      html`<span class="digit ${/\d/.test(char) ? "" : "colon"}" aria-hidden="true">${char}</span>`,
  );

const lockIcon = html`<svg
  class="lock"
  role="img"
  aria-label="Locked"
  width="13"
  height="15"
  viewBox="0 0 13.4 15.4"
  fill="none"
  stroke="currentColor"
  stroke-width="1.4"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path
    d="M2.7 6.7V4.7C2.7 3.64 3.12 2.62 3.87 1.87C4.62 1.12 5.64.7 6.7.7C7.76.7 8.78 1.12 9.53 1.87C10.28 2.62 10.7 3.64 10.7 4.7V6.7M.7 6.7H12.7V14.7H.7V6.7Z"
  />
</svg>`;
const warningIcon = html`<svg
  width="16"
  height="16"
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d="M8 2.2L14.6 13.6H1.4L8 2.2Z" />
  <path d="M8 6.6V9.8" />
  <path d="M8 11.8V11.9" />
</svg>`;
const minusIcon = html`<svg
  width="18"
  height="18"
  viewBox="0 0 18 18"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  aria-hidden="true"
>
  <path d="M4 9H14" />
</svg>`;
const plusIcon = html`<svg
  width="18"
  height="18"
  viewBox="0 0 18 18"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  aria-hidden="true"
>
  <path d="M4 9H14M9 4V14" />
</svg>`;

export interface UnplacedBlock {
  block: Block;
  minutes: number;
}
export interface CalendarChange {
  blocks: Block[];
  unplaced: UnplacedBlock[];
}
/** One side of an overlap: a block the student placed, or a fixed event. */
export interface OverlapParty {
  id: string;
  title: string;
  fixed: boolean;
}
/** Two items that share time. `first` starts earlier; `start` and `end` are ISO timestamps. */
export interface CalendarOverlap {
  first: OverlapParty;
  second: OverlapParty;
  start: string;
  end: string;
  minutes: number;
}
interface Layout {
  spans: Span[];
  lanes: Map<string, { lane: number; lanes: number }>;
  order: string[];
}
type Mode = "move" | "resize";
interface Edit {
  id: string;
  mode: Mode;
  before: CalendarChange;
  startY: number;
  pointerId?: number;
  active: boolean;
  fromList: boolean;
  offset: number;
  startX: number;
  /** When a finger that has to hold first touched down, on the event clock. */
  heldFrom?: number;
  /** Kept from the start of a pointer drag, so the layout doesn't jump under the finger. */
  shown?: number;
  crowded?: boolean;
  moved?: boolean;
  /** Where the pointer is during a drag, and whether that's over the list. */
  x?: number;
  y?: number;
  overList?: boolean;
}
/** How long a finger rests on a block before it lifts. A shorter touch scrolls or taps. */
const HOLD_MS = 300;
/** Dragging this close to the top or bottom of the screen scrolls the timeline. */
const EDGE_PX = 64;

/** Holding or dragging a block would otherwise select the text around it. */
function selectable(on: boolean) {
  const { style } = document.documentElement;
  for (const name of ["user-select", "-webkit-user-select"])
    if (on) style.removeProperty(name);
    else style.setProperty(name, "none");
}

/** A controlled calendar: listen for calendar-change and persist its detail. */
export class TalonCalendar extends LitElement {
  static styles = [
    calendarStyles,
    css`
      :host {
        display: block;
      }
    `,
  ];
  static properties = {
    opening: { attribute: false },
    stopTime: { attribute: false },
    blocks: { attribute: false },
    unplaced: { attribute: false },
    assignments: { attribute: false },
    fixedEvents: { attribute: false },
    now: { attribute: false },
    announcement: { state: true },
    sheet: { state: true },
    clock: { state: true },
  };
  declare opening: string;
  declare stopTime: string;
  declare blocks: Block[];
  declare unplaced: UnplacedBlock[];
  declare assignments: Assignment[];
  declare fixedEvents: FixedEvent[];
  /** Time shown by the current-time line (ISO string or epoch ms). Defaults to the real clock. */
  declare now: string | number | undefined;
  declare private announcement: string;
  declare private sheet: string | undefined;
  declare private clock: number;

  constructor() {
    super();
    this.opening = "";
    this.stopTime = "";
    this.blocks = [];
    this.unplaced = [];
    this.assignments = [];
    this.fixedEvents = [];
    this.announcement = "";
    this.sheet = undefined;
    this.now = undefined;
    this.clock = Date.now();
  }
  private edit?: Edit;
  private pressTimer?: ReturnType<typeof setTimeout>;
  private ticker?: ReturnType<typeof setInterval>;
  private scroller?: number;
  private sheetReturn?: string;

  connectedCallback() {
    super.connectedCallback();
    this.ticker = setInterval(() => (this.clock = Date.now()), 30_000);
    // Safari only lets a page stop a touch from scrolling if this was here before the touch began.
    this.addEventListener("touchmove", this.touchMove, { passive: false });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this.ticker);
    this.removeEventListener("touchmove", this.touchMove);
    this.cancel();
    this.sheet = undefined;
    this.detach();
  }
  protected updated(changed: PropertyValues) {
    if (!changed.has("sheet")) return;
    if (this.sheet) this.renderRoot.querySelector<HTMLElement>(".sheet")?.focus();
    else if (this.sheetReturn) {
      const id = CSS.escape(this.sheetReturn);
      this.sheetReturn = undefined;
      this.renderRoot.querySelector<HTMLElement>(`[data-block="${id}"] .block-button`)?.focus();
    }
  }
  /** Pairs of items that share time, for a parent that shows an overlap card. */
  get overlaps(): CalendarOverlap[] {
    const party = (span: Span): OverlapParty => {
      const fixed = span.key.startsWith("f:");
      const id = span.key.slice(2);
      const title = fixed
        ? (this.fixedEvents.find((e) => e.id === id)?.title ?? "Event")
        : (() => {
            const block = this.blocks.find((b) => b.id === id);
            return block ? this.blockTitle(block) : "Work";
          })();
      return { id, title, fixed };
    };
    return findSpanOverlaps(this.spans()).map(({ a, b, start, end, minutes }) => {
      const [first, second] = a.start <= b.start ? [a, b] : [b, a];
      return {
        first: party(first),
        second: party(second),
        start: stamp(start),
        end: stamp(end),
        minutes,
      };
    });
  }
  private spans(): Span[] {
    return [
      ...this.blocks.map((b) => ({
        key: `b:${b.id}`,
        start: Date.parse(b.start),
        end: Date.parse(b.end),
      })),
      ...this.fixedEvents.map((e) => ({
        key: `f:${e.id}`,
        start: Date.parse(e.start),
        end: Date.parse(e.end),
        fixed: true,
      })),
    ];
  }
  private get nowMs() {
    const given = typeof this.now === "string" ? Date.parse(this.now) : this.now;
    return typeof given === "number" && Number.isFinite(given) ? given : this.clock;
  }
  private get start() {
    return Date.parse(this.opening);
  }
  private get stop() {
    return Date.parse(this.stopTime);
  }
  /** End of the drawn timeline. A pointer drag keeps the end it started with. */
  private get shown() {
    if (this.edit?.shown !== undefined) return this.edit.shown;
    const now = this.nowMs;
    return shownEnd(this.start, this.stop, [
      ...this.blocks.map((b) => Date.parse(b.end)),
      ...this.fixedEvents
        .filter((e) => Date.parse(e.start) < this.stop)
        .map((e) => Date.parse(e.end)),
      ...this.unplaced.map((u) => this.start + u.minutes * 60_000),
      ...(now < this.stop ? [now] : []),
    ]);
  }
  /** Length of the drawn timeline. */
  private get duration() {
    return this.shown - this.start;
  }
  private blockTitle(block: Block) {
    return (
      this.assignments.find((a) => a.id === block.assignmentId)?.title ?? block.topic ?? "Work"
    );
  }
  private snapshot(): CalendarChange {
    return {
      blocks: this.blocks.map((b) => ({ ...b })),
      unplaced: this.unplaced.map((u) => ({ ...u, block: { ...u.block } })),
    };
  }
  private announce(block: Block, prefix: string) {
    const warnings = this.warnings(block);
    this.announcement = `${prefix} ${this.blockTitle(block)}, ${time(Date.parse(block.start))} to ${time(Date.parse(block.end))}${warnings.length ? `. ${warnings.join(". ")}` : ""}.`;
  }
  private warnings(block: Block): string[] {
    const start = Date.parse(block.start),
      end = Date.parse(block.end);
    const overlap = [...this.blocks.filter((b) => b.id !== block.id), ...this.fixedEvents].some(
      (other) => start < Date.parse(other.end) && end > Date.parse(other.start),
    );
    const assignment = this.assignments.find((a) => a.id === block.assignmentId);
    return [
      ...(overlap ? ["Overlaps another event"] : []),
      ...(assignment && end > Date.parse(assignment.dueAt) ? ["Past deadline"] : []),
    ];
  }
  private begin(id: string, mode: Mode, startY: number, pointerId?: number, startX = 0) {
    const block =
      this.blocks.find((b) => b.id === id) ?? this.unplaced.find((u) => u.block.id === id)?.block;
    if (!block || block.locked || this.edit) return;
    const fromList = !this.blocks.some((b) => b.id === id);
    const rect = this.renderRoot.querySelector<HTMLElement>(".track")?.getBoundingClientRect();
    this.edit = {
      id,
      mode,
      shown: pointerId === undefined ? undefined : this.shown,
      crowded: pointerId === undefined ? undefined : this.crowded(),
      before: this.snapshot(),
      startX,
      startY,
      pointerId,
      active: pointerId === undefined,
      fromList,
      offset:
        rect && !fromList
          ? startY -
            (rect.top + ((Date.parse(block.start) - this.start) / this.duration) * rect.height)
          : 0,
    };
    if (pointerId === undefined)
      this.announcement = `${this.blockTitle(block)} selected. Use arrow keys to move, R to resize, Delete to remove, Enter to save, Escape to cancel.`;
  }
  private setPosition(start: number, end: number) {
    const edit = this.edit;
    if (!edit) return;
    let block = this.blocks.find((b) => b.id === edit.id);
    const item = this.unplaced.find((u) => u.block.id === edit.id);
    if (!block && item) {
      block = { ...item.block };
      this.unplaced = this.unplaced.filter((u) => u.block.id !== edit.id);
      this.blocks = [...this.blocks, block];
    }
    if (!block) return;
    const next = { ...block, start: stamp(start), end: stamp(end) };
    this.blocks = this.blocks.map((b) => (b.id === edit.id ? next : b));
    if (item && edit.pointerId === undefined)
      void this.updateComplete.then(() =>
        this.renderRoot
          .querySelector<HTMLButtonElement>(
            `.placed[data-block="${CSS.escape(edit.id)}"] .block-button`,
          )
          ?.focus(),
      );
    this.announce(next, edit.mode === "resize" ? "Resized" : "Moved");
  }
  private unplace() {
    const block = this.blocks.find((b) => b.id === this.edit?.id);
    if (!block) return;
    this.blocks = this.blocks.filter((b) => b.id !== block.id);
    this.unplaced = [
      ...this.unplaced,
      { block, minutes: (Date.parse(block.end) - Date.parse(block.start)) / 60_000 },
    ];
    this.announcement = `${this.blockTitle(block)} returned to unplaced blocks.`;
  }
  private commit() {
    if (!this.edit) return;
    this.edit = undefined;
    this.requestUpdate(); // The timeline may grow now that the drag no longer holds its length.
    this.dispatchEvent(
      new CustomEvent<CalendarChange>("calendar-change", {
        detail: this.snapshot(),
        bubbles: true,
        composed: true,
      }),
    );
  }
  private cancel() {
    if (!this.edit) return;
    const before = this.edit.before;
    this.blocks = before.blocks;
    this.unplaced = before.unplaced;
    this.edit = undefined;
    this.announcement = "Change cancelled.";
  }
  private crowded() {
    return (
      !this.unplaced.length &&
      [...layoutLanes(this.spans()).values()].some((lane) => lane.lanes > 1)
    );
  }
  private get dragging() {
    return this.edit?.pointerId !== undefined && this.edit.active && !this.sheet;
  }
  private touchMove = (event: TouchEvent) => {
    if (this.dragging && event.cancelable) event.preventDefault();
  };
  private pointerDown(event: PointerEvent, block: Block, mode: Mode) {
    if (event.button !== 0 || block.locked) return;
    this.begin(block.id, mode, event.clientY, event.pointerId, event.clientX);
    if (!this.edit) return;
    selectable(false);
    const activate = () => {
      if (this.edit?.pointerId === event.pointerId) {
        this.edit.active = true;
        this.announcement = `${this.blockTitle(block)} ready to move.`;
        this.requestUpdate();
      }
    };
    // The resize handle is only for dragging, so it needs no hold.
    if (event.pointerType === "touch" && mode === "move") {
      this.edit.heldFrom = event.timeStamp;
      this.pressTimer = setTimeout(activate, HOLD_MS);
    } else activate();
    if (event.pointerType !== "touch") event.preventDefault();
    window.addEventListener("pointermove", this.pointerMove, { passive: false });
    window.addEventListener("pointerup", this.pointerUp);
    window.addEventListener("pointercancel", this.pointerCancel);
    window.addEventListener("keydown", this.pointerKey);
  }
  private pointerMove = (event: PointerEvent) => {
    const edit = this.edit;
    if (!edit || edit.pointerId !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - edit.startX, event.clientY - edit.startY);
    // On a slow phone the hold can be over before its timer gets to run.
    if (edit.heldFrom !== undefined && event.timeStamp - edit.heldFrom >= HOLD_MS)
      edit.active = true;
    if (!edit.active) {
      // Moving before the block lifts is a scroll, which the browser handles.
      if (distance > 8) {
        this.edit = undefined;
        this.detach();
      }
      return;
    }
    event.preventDefault();
    if (!edit.moved && distance <= 4) return;
    edit.moved = true;
    edit.x = event.clientX;
    edit.y = event.clientY;
    this.dragTo();
    this.scroller ??= requestAnimationFrame(this.edgeScroll);
  };
  /** Shows the block where the pointer is: snapped to the timeline, or loose over the list. */
  private dragTo() {
    const edit = this.edit;
    if (!edit || edit.x === undefined || edit.y === undefined) return;
    edit.overList = edit.mode === "move" && this.inList(edit.x, edit.y);
    if (edit.overList) {
      this.blocks = edit.before.blocks;
      this.unplaced = edit.before.unplaced;
      this.requestUpdate();
      return;
    }
    const track = this.renderRoot.querySelector<HTMLElement>(".track")?.getBoundingClientRect();
    if (!track) return;
    const at = (y: number) => snap(this.start + ((y - track.top) / track.height) * this.duration);
    const initial = edit.before.blocks.find((b) => b.id === edit.id);
    const item = edit.before.unplaced.find((u) => u.block.id === edit.id);
    const length = initial
      ? Date.parse(initial.end) - Date.parse(initial.start)
      : (item?.minutes ?? 5) * 60_000;
    if (edit.mode === "resize" && initial) {
      const start = Date.parse(initial.start);
      this.setPosition(start, Math.min(this.shown, Math.max(start + STEP, at(edit.y))));
    } else if (length <= this.duration) {
      const start = Math.min(this.shown - length, Math.max(this.start, at(edit.y - edit.offset)));
      this.setPosition(start, start + length);
    }
  }
  /** Keeps scrolling while a dragged block is held near the top or bottom of the screen. */
  private edgeScroll = () => {
    this.scroller = undefined;
    const edit = this.edit;
    if (!this.dragging || !edit?.moved || edit.y === undefined) return;
    if (!edit.overList) {
      // The app's bars cover the bottom of the screen.
      const style = getComputedStyle(this);
      const bars = ["--action-bar-height", "--bottom-nav-height"].reduce(
        (sum, name) => sum + (Number.parseFloat(style.getPropertyValue(name)) || 0),
        0,
      );
      const above = EDGE_PX - edit.y;
      const below = edit.y - (window.innerHeight - bars - EDGE_PX);
      const by = above > 0 ? -above : below > 0 ? below : 0;
      const from = window.scrollY;
      if (by) window.scrollBy(0, Math.max(-12, Math.min(12, by / 4)));
      if (window.scrollY !== from) this.dragTo();
    }
    this.scroller = requestAnimationFrame(this.edgeScroll);
  };
  private inList(x: number, y: number) {
    const list = this.renderRoot.querySelector<HTMLElement>(".unplaced")?.getBoundingClientRect();
    return !!list && x >= list.left && x <= list.right && y >= list.top && y <= list.bottom;
  }
  private pointerUp = (event: PointerEvent) => {
    const edit = this.edit;
    if (!edit || event.pointerId !== edit.pointerId) return;
    if (this.isTap(edit)) {
      this.edit = undefined;
      this.detach();
      this.openSheet(edit.id);
      return;
    }
    if (!edit.active || (edit.overList && edit.fromList)) this.cancel();
    else {
      if (edit.overList) this.unplace();
      this.commit();
    }
    this.detach();
  };
  private pointerKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && this.edit?.pointerId !== undefined) {
      event.preventDefault();
      this.cancel();
      this.detach();
    }
  };
  private pointerCancel = (event: PointerEvent) => {
    if (this.edit?.pointerId === event.pointerId) {
      if (this.edit?.active) this.cancel();
      else this.edit = undefined;
      this.detach();
    }
  };
  private detach() {
    clearTimeout(this.pressTimer);
    if (this.scroller !== undefined) cancelAnimationFrame(this.scroller);
    this.scroller = undefined;
    selectable(true);
    window.removeEventListener("pointermove", this.pointerMove);
    window.removeEventListener("pointerup", this.pointerUp);
    window.removeEventListener("pointercancel", this.pointerCancel);
    window.removeEventListener("keydown", this.pointerKey);
  }
  private keyDown(event: KeyboardEvent, block: Block) {
    if (block.locked) return;
    if (event.key === "Escape" && this.edit) {
      event.preventDefault();
      this.cancel();
      this.detach();
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && !this.edit) {
      event.preventDefault();
      this.begin(block.id, "move", 0);
      return;
    }
    if (!this.edit || this.edit.id !== block.id || this.edit.pointerId !== undefined) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.commit();
      return;
    }
    if (event.key.toLowerCase() === "l") {
      event.preventDefault();
      this.openSheet(block.id);
      return;
    }
    if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      this.edit.mode = this.edit.mode === "move" ? "resize" : "move";
      this.announcement = `${this.edit.mode} mode. Use arrow keys.`;
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      this.unplace();
      this.commit();
      return;
    }
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const delta = event.key === "ArrowUp" ? -STEP : STEP;
    const current = this.blocks.find((b) => b.id === block.id);
    const item = this.unplaced.find((u) => u.block.id === block.id);
    if (!current && item) {
      const length = item.minutes * 60_000;
      if (length <= this.stop - this.start) this.setPosition(this.start, this.start + length);
      return;
    }
    if (!current) return;
    const start = Date.parse(current.start),
      end = Date.parse(current.end);
    if (this.edit.mode === "resize")
      this.setPosition(start, Math.min(this.stop, Math.max(start + STEP, end + delta)));
    else {
      const next = Math.min(this.stop - (end - start), Math.max(this.start, start + delta));
      this.setPosition(next, next + end - start);
    }
  }
  /** A press that didn't move the block opens the length sheet. */
  private isTap(edit: Edit) {
    if (edit.moved) return false;
    return JSON.stringify(this.snapshot()) === JSON.stringify(edit.before);
  }
  private openSheet(id: string) {
    if (!this.edit) this.begin(id, "resize", 0);
    if (!this.edit || this.edit.id !== id) return;
    const block =
      this.blocks.find((b) => b.id === id) ?? this.unplaced.find((u) => u.block.id === id)?.block;
    if (!block) return;
    this.edit.mode = "resize";
    this.sheetReturn = id;
    this.sheet = id;
    this.announcement = `${this.blockTitle(block)} length. Use the minus and plus buttons, then save.`;
  }
  /** Length in minutes of the block in the sheet, with the most and least it may have. */
  private sheetState() {
    const id = this.sheet;
    if (!id) return undefined;
    const block = this.blocks.find((b) => b.id === id);
    if (block) {
      const start = Date.parse(block.start);
      return {
        block,
        placed: true,
        minutes: (Date.parse(block.end) - start) / 60_000,
        max: Math.floor((this.stop - start) / STEP) * 5,
      };
    }
    const item = this.unplaced.find((u) => u.block.id === id);
    if (!item) return undefined;
    return {
      block: item.block,
      placed: false,
      minutes: item.minutes,
      max: Math.floor((this.stop - this.start) / STEP) * 5,
    };
  }
  private stepSheet(direction: 1 | -1) {
    const state = this.sheetState();
    if (!state || !this.edit) return;
    const minutes = Math.min(state.max, Math.max(5, state.minutes + direction * 5));
    if (minutes === state.minutes) return;
    if (state.placed) {
      const start = Date.parse(state.block.start);
      this.setPosition(start, start + minutes * 60_000);
    } else {
      this.unplaced = this.unplaced.map((u) =>
        u.block.id === state.block.id ? { ...u, minutes } : u,
      );
      this.announcement = `${this.blockTitle(state.block)} length ${minutes} minutes.`;
    }
  }
  private saveSheet() {
    const edit = this.edit;
    this.sheet = undefined;
    if (!edit) return;
    if (JSON.stringify(this.snapshot()) === JSON.stringify(edit.before)) this.edit = undefined;
    else this.commit();
  }
  private dismissSheet() {
    this.sheet = undefined;
    this.cancel();
  }
  private sheetKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.dismissSheet();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      this.stepSheet(-1);
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      this.stepSheet(1);
    } else if (event.key === "Tab") {
      const focusable = [
        ...this.renderRoot.querySelectorAll<HTMLElement>(".sheet button:not(:disabled)"),
      ];
      const first = focusable[0],
        last = focusable.at(-1);
      const active = (this.renderRoot as ShadowRoot).activeElement;
      if (!first || !last) return;
      if (event.shiftKey && (active === first || active?.classList.contains("sheet"))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }
  private sheetTemplate() {
    const state = this.sheetState();
    if (!state) return nothing;
    const warnings = state.placed ? this.warnings(state.block) : [];
    const title = this.blockTitle(state.block);
    return html`<div class="scrim" @click=${() => this.dismissSheet()}></div>
      <div
        class="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        tabindex="-1"
        @keydown=${(e: KeyboardEvent) => this.sheetKey(e)}
      >
        <span class="grip" aria-hidden="true"></span>
        <h2 id="sheet-title">Block length</h2>
        <p class="sub">${title}</p>
        <div class="stepper">
          <button
            class="step"
            aria-label="Shorten by 5 minutes"
            ?disabled=${state.minutes <= 5}
            @click=${() => this.stepSheet(-1)}
          >
            ${minusIcon}
          </button>
          <div class="number" role="status" aria-label=${`${state.minutes} minutes`}>
            ${cells(String(state.minutes))}<span class="unit" aria-hidden="true">min</span>
          </div>
          <button
            class="step"
            aria-label="Lengthen by 5 minutes"
            ?disabled=${state.minutes >= state.max}
            @click=${() => this.stepSheet(1)}
          >
            ${plusIcon}
          </button>
        </div>
        ${
          warnings.length
            ? html`<ul class="notes">
                ${warnings.map((w) => html`<li>${warningIcon}${w}</li>`)}
              </ul>`
            : nothing
        }
        <button class="primary" @click=${() => this.saveSheet()}>Save length</button>
        <button class="quiet" @click=${() => this.dismissSheet()}>Cancel</button>
      </div>`;
  }
  private blockTemplate(block: Block, placed: boolean, layout?: Layout) {
    const warnings = placed ? this.warnings(block) : [];
    const title = this.blockTitle(block);
    const tone = courseColor(this.courseOf(block), layout?.order ?? []);
    if (!placed) {
      const minutes = this.listed().find((u) => u.block.id === block.id)?.minutes ?? 0;
      const lifted = this.dragging && this.edit?.id === block.id;
      return html`<div
        class="block ${lifted ? "lifted" : ""}"
        style=${`--tone:${tone}`}
        data-block=${block.id}
      >
        <button
          class="block-button"
          aria-label=${`${title}${block.locked ? ", locked" : ", editable"}, unplaced`}
          ?disabled=${block.locked}
          @pointerdown=${(e: PointerEvent) => this.pointerDown(e, block, "move")}
          @keydown=${(e: KeyboardEvent) => this.keyDown(e, block)}
        >
          <span class="title">${title}</span>
          <span class="amount">${cells(String(minutes))}<span class="unit">min</span></span>
        </button>
      </div>`;
    }
    const start = Date.parse(block.start),
      end = Date.parse(block.end);
    const minutes = (end - start) / 60_000;
    const lane = layout?.lanes.get(`b:${block.id}`) ?? { lane: 0, lanes: 1 };
    const heightPx = Math.max(MIN_BLOCK_PX, minutes * PX_PER_MINUTE) - 2;
    const compact = minutes < 45;
    const lines = linesThatFit(heightPx - (compact ? 0 : 16), 18, 8);
    const self: Span = { key: `b:${block.id}`, start, end };
    const shades = overlapRanges(self, layout?.spans ?? []);
    const style = [
      `--top:${((start - this.start) / this.duration) * 100}%`,
      `--height:${((end - start) / this.duration) * 100}%`,
      `--left:${(lane.lane / lane.lanes) * 100}%`,
      `--width:${100 / lane.lanes}%`,
      `--tone:${tone}`,
      `--lines:${lines}`,
    ].join(";");
    return html`<div
      class="block placed ${block.locked ? "locked" : "editable"} ${
        compact ? "compact" : ""
      } ${warnings.length ? "warning" : ""} ${
        this.edit?.id === block.id && this.edit.active
          ? this.edit.overList
            ? "lifted"
            : "editing"
          : ""
      }"
      style=${style}
      data-block=${block.id}
    >
      ${shades.map(
        (range) =>
          html`<span
            class="shade"
            style=${`top:${((range.start - start) / (end - start)) * 100}%;height:${((range.end - range.start) / (end - start)) * 100}%`}
          ></span>`,
      )}
      <button
        class="block-button"
        aria-label=${`${title}${block.locked ? ", locked" : ", editable"}, ${time(start)} to ${time(end)}`}
        ?disabled=${block.locked}
        @pointerdown=${(e: PointerEvent) => this.pointerDown(e, block, "move")}
        @keydown=${(e: KeyboardEvent) => this.keyDown(e, block)}
      >
        <span class="title">${title}</span>
        <span class="when">${clock(start)}–${clock(end)}</span>
      </button>
      ${block.locked ? lockIcon : nothing}
      ${warnings.map(
        (warning) =>
          html`<span class="warning-text"
            >${warningIcon}<span class="label">${warning}</span></span
          >`,
      )}
      ${
        !block.locked
          ? html`<button
              class="resize"
              aria-label=${`Resize ${title}`}
              @pointerdown=${(e: PointerEvent) => this.pointerDown(e, block, "resize")}
              @keydown=${(e: KeyboardEvent) => this.keyDown(e, block)}
            ></button>`
          : nothing
      }
    </div>`;
  }
  /**
   * The list as drawn. A block dragged out of it keeps its place there until it's dropped, because
   * a phone stops sending a touch's moves once the thing it started on is gone.
   */
  private listed() {
    const edit = this.edit;
    return edit?.fromList && this.dragging ? edit.before.unplaced : this.unplaced;
  }
  /** The block under the pointer while it isn't over the timeline. */
  private ghostTemplate(layout: Layout) {
    const edit = this.edit;
    if (!this.dragging || !edit?.overList) return nothing;
    const block = [...edit.before.blocks, ...edit.before.unplaced.map((u) => u.block)].find(
      (b) => b.id === edit.id,
    );
    if (!block) return nothing;
    const tone = courseColor(this.courseOf(block), layout.order);
    return html`<div
      class="ghost"
      aria-hidden="true"
      style=${`--tone:${tone};left:${edit.x}px;top:${edit.y}px`}
    >
      ${this.blockTitle(block)}
    </div>`;
  }
  private courseOf(block: Block) {
    return (
      this.assignments.find((a) => a.id === block.assignmentId)?.course ?? block.topic ?? "Review"
    );
  }
  private fixedTemplate(event: FixedEvent, layout: Layout) {
    const start = Date.parse(event.start),
      end = Date.parse(event.end);
    const lane = layout.lanes.get(`f:${event.id}`) ?? { lane: 0, lanes: 1 };
    const heightPx = Math.max(MIN_BLOCK_PX, ((end - start) / 60_000) * PX_PER_MINUTE) - 2;
    const self: Span = { key: `f:${event.id}`, start, end, fixed: true };
    const shades = overlapRanges(self, layout.spans);
    const style = [
      `--top:${((start - this.start) / this.duration) * 100}%`,
      `--height:${((end - start) / this.duration) * 100}%`,
      `--left:${(lane.lane / lane.lanes) * 100}%`,
      `--width:${100 / lane.lanes}%`,
      `--lines:${linesThatFit(heightPx, 18, 8)}`,
    ].join(";");
    return html`<div class="fixed" style=${style} data-fixed=${event.id}>
      ${shades.map(
        (range) =>
          html`<span
            class="shade"
            style=${`top:${((range.start - start) / (end - start)) * 100}%;height:${((range.end - range.start) / (end - start)) * 100}%`}
          ></span>`,
      )}
      ${lockIcon}
      ${shades.length ? html`<span class="fixed-warning">${warningIcon}</span>` : nothing}
      <span class="name">${event.title}</span>
    </div>`;
  }
  render() {
    if (!Number.isFinite(this.start) || !Number.isFinite(this.stop) || this.stop <= this.start)
      return html`<p>Choose a valid opening and stop time.</p>`;
    const hour = 60 * 60_000;
    const ticks: { at: number; half: boolean; unlabeled?: boolean }[] = [];
    for (let t = this.start; t <= this.shown; t += hour) {
      ticks.push({ at: t, half: false });
      if (t + hour / 2 < this.shown) ticks.push({ at: t + hour / 2, half: true });
    }
    const lastHour = ticks.filter((t) => !t.half).at(-1)!.at;
    if (lastHour !== this.shown)
      ticks.push({ at: this.shown, half: false, unlabeled: this.shown - lastHour < hour / 2 });
    const spans = this.spans();
    const layout: Layout = {
      spans,
      lanes: layoutLanes(spans),
      order: courseOrder(this.assignments.map((a) => a.course)),
    };
    const crowded = this.edit?.crowded ?? this.crowded();
    const listed = this.listed();
    const now = this.nowMs;
    const showNow = now >= this.start && now <= this.shown;
    return html`${
        listed.length
          ? html`<p class="hint">
              <span class="for-touch"
                >Hold a block, then drag it onto the timeline. Tap it to change its length.</span
              ><span class="for-mouse"
                >Drag a block onto the timeline. Click it to change its length.</span
              >
            </p>`
          : nothing
      }
      <div
        class="calendar ${crowded ? "crowded" : ""}"
        @contextmenu=${(e: Event) => this.dragging && e.preventDefault()}
      >
        <section class="timeline" aria-label="Evening timeline">
          <h2>Timeline</h2>
          <div class="track-wrap">
            <div class="track" data-testid="timeline" style=${`--hours:${this.duration / hour}`}>
              ${ticks.map(
                (t) =>
                  html`<div
                    class="tick ${t.half ? "half" : ""}"
                    style=${`top:${((t.at - this.start) / this.duration) * 100}%`}
                  >
                    ${t.half || t.unlabeled ? nothing : html`<span>${clock(t.at)}</span>`}
                  </div>`,
              )}
              ${this.fixedEvents.map((event) => this.fixedTemplate(event, layout))}
              ${this.blocks.map((block) => this.blockTemplate(block, true, layout))}
              ${
                showNow
                  ? html`<div
                      class="now"
                      role="img"
                      aria-label=${`Current time ${time(now)}`}
                      style=${`--top:${((now - this.start) / this.duration) * 100}%`}
                    >
                      <span class="rule"></span>
                      <span class="chip">${cells(clock(now))}</span>
                    </div>`
                  : nothing
              }
            </div>
          </div>
        </section>
        <section class="unplaced" aria-label="Unplaced blocks">
          <h2>To place</h2>
          ${
            listed.length
              ? listed.map((item) => this.blockTemplate(item.block, false, layout))
              : html`<p class="empty">Everything is placed.</p>`
          }
        </section>
      </div>
      <p class="instructions">
        Select a block and use arrow keys to move it. Press R to resize, L to set its length, Delete
        to remove, Enter to save, or Escape to cancel.
      </p>
      ${this.ghostTemplate(layout)} ${this.sheetTemplate()}
      <div class="sr-only" aria-live="polite" aria-atomic="true">${this.announcement}</div>`;
  }
}
if (!customElements.get("talon-calendar")) customElements.define("talon-calendar", TalonCalendar);
