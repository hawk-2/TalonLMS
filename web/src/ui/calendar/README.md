# Calendar

Import `./index.ts` to register `<talon-calendar>`. Set its `opening` and `stopTime` properties to ISO timestamps and pass `blocks`, `unplaced`, `assignments`, and `fixedEvents` as properties. An unplaced item contains a `block` and its duration as `minutes`; its block timestamps are placeholders until placement.

The timeline draws eight hours from `opening`. It grows by the hour to keep an hour free after the latest block or fixed event, up to `stopTime`. Blocks can still be placed anywhere up to `stopTime`: use the arrow keys, or drag a block to the bottom and the timeline extends when you drop it.

The page scrolls the timeline. The list of blocks to place stays in view beside it and scrolls separately when it is taller than the screen. A bar fixed over the bottom of the page can say how tall it is with `--action-bar-height` and `--bottom-nav-height`.

The component updates its own draft and emits a bubbling, composed `calendar-change` event after a completed edit. The event detail has `blocks` and `unplaced` arrays for the parent to save. No event is emitted when an edit is cancelled. The parent should supply a round and durations aligned to five minutes, with the opening and stop in chronological order. Conflicts are warnings, not automatic rescheduling. The component does not modify a confirmed Flight snapshot.

Select an editable block with Enter or Space, then use Up and Down to place or move it in five-minute steps. Press R to toggle resizing, Delete to return it to the unplaced list, Enter to save, or Escape to cancel. Pointer dragging uses the same steps. On touch, a short hold lifts the block, and moving before that scrolls. The page scrolls by itself while a dragged block is held near the top or bottom of the screen. Locked blocks and fixed events cannot be edited.

## Look and length sheet

The grid is 96 px per hour with a 15-minute minimum block height. Colors come from the app's custom properties (`--ink`, `--ink-muted`, `--line`, `--fixed`, `--gold`, `--on-gold`, `--ember`, `--ember-ink`, `--page`), each with the design value as its fallback. Class colors follow the sorted course names. Blocks that share time sit in equal lanes and the shared minutes are shaded ember.

Tapping or clicking a block, or pressing L while editing it with the keyboard, opens the Block length sheet. Minus and plus change the draft in 5-minute steps; Save length emits `calendar-change`, Cancel, Escape or the backdrop restores the draft. A tap that moves nothing emits no event.

Optional `now` property (ISO string or epoch ms) sets the current-time line; without it the line follows the real clock. The read-only `overlaps` getter lists each overlapping pair with its `first` and `second` party, the ISO `start` and `end` of the shared time and its `minutes`. A parent can use it for a warning card.
