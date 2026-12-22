import { css } from "lit";

/*
 * Night scenes: the running block and the end of a Flight. The sky and city sit
 * fixed behind the whole page, so the top bar and header band are made to float
 * over them. Everything here is scoped to a page that holds a `.night-scene`.
 * Nothing moves except the hold-to-finish fill, which is a timer.
 */
export const nightStyles = css`
  .app:has(.night-scene) {
    isolation: isolate;
  }
  .app:has(.night-scene) .topbar {
    background: rgb(11 20 40 / 0.6);
  }
  /* The header band keeps its heading (screen readers and tests rely on it) but becomes a quiet label. */
  .app:has(.night-scene) .band {
    min-height: 0;
    padding-top: 14px;
    padding-bottom: 0;
  }
  .app:has(.night-scene) .band .page-title {
    font: 600 13px/1.2 var(--font-body);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--night-muted);
  }

  /* Backdrop */
  .sky-backdrop {
    --city-h: 200px;
    --ground: 163px;
    position: fixed;
    inset: 0;
    z-index: -1;
    overflow: hidden;
    pointer-events: none;
    background: var(--night-bg);
  }
  .end-scene .sky-backdrop {
    --ground: calc(var(--action-bar-height) + var(--bottom-nav-height));
  }
  @media (max-width: 699.98px) {
    .sky-backdrop {
      --city-h: 150px;
      --ground: 204px;
    }
  }
  .sky-backdrop .sky,
  .sky-backdrop .veil,
  .sky-backdrop .stars {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .sky-backdrop .veil {
    background: var(--night-bg);
  }
  .sky-backdrop .disc {
    position: absolute;
    left: 78%;
    width: 64px;
    height: 64px;
    margin: -32px 0 0 -32px;
  }
  .sky-backdrop .city {
    position: absolute;
    inset: auto 0 0 0;
    display: flex;
    flex-direction: column;
  }
  .sky-backdrop .skyline {
    position: relative;
    height: var(--city-h);
  }
  .sky-backdrop .skyline svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .sky-backdrop .ground {
    height: var(--ground);
    background: var(--night-bg);
  }

  /* Stage: title, time, hawk slot */
  /* The dock is taller than the page's own bottom padding; keep the sample controls clear of it. */
  .app:has(.flight-scene) .sample-controls {
    margin-bottom: 60px;
  }
  .night-scene {
    --hold-h: 51px;
    --dock-h: calc(var(--hold-h) + 10px + var(--action-bar-height) + var(--bottom-nav-height));
  }
  .night-scene.end-scene {
    --hold-h: 0px;
    --dock-h: calc(var(--action-bar-height) + var(--bottom-nav-height));
  }
  .night-scene .stage {
    position: relative;
    min-height: 260px;
    padding-bottom: 24px;
  }
  /* While a block runs, the stage fills the screen above the actions so the city shows under it. */
  .night-scene.tall .stage {
    min-height: calc(100svh - var(--topbar-height) - 60px - var(--dock-h));
  }
  /* What follows the stage sits on a solid panel, full width, so it never fights the skyline. */
  .night-scene.tall .after {
    padding-top: calc(var(--hold-h) + 26px);
  }
  .night-scene .after {
    position: relative;
    padding: 12px 0 16px;
    background: var(--night-bg);
    box-shadow: 0 0 0 100vmax var(--night-bg);
    clip-path: inset(0 -100vmax);
  }
  .night-scene .block-title {
    margin: 0;
    font: 400 21px/1.2 var(--font-display);
    color: var(--night-text);
    overflow-wrap: anywhere;
  }
  .night-scene .time-label {
    margin: 6px 0 0;
    font-size: 14px;
    font-weight: 600;
    color: var(--night-muted);
  }
  .night-scene .digits {
    display: flex;
    margin: 18px 0 0;
    font: 400 var(--timer-size) / 1 var(--font-display);
    color: var(--night-text);
  }
  .night-scene .digits .cell {
    display: inline-block;
    width: 0.86em;
    text-align: center;
  }
  .night-scene .digits .colon {
    display: inline-block;
    width: 0.4em;
    text-align: center;
  }
  .night-scene .planned {
    margin: 12px 0 0;
    font-size: 16px;
    color: var(--night-muted);
  }
  .night-scene .planned .num {
    font-size: 20px;
    font-weight: 400;
    margin-right: 4px;
  }
  .night-scene .hawk-slot {
    margin-top: 28px;
  }
  .night-scene [data-pose="dip"] .hawk-slot {
    margin-top: 150px;
  }
  .night-scene .stage-links {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 8px;
  }
  .night-scene .ghost {
    margin: 0;
    padding: 8px 12px;
    font-size: 14px;
    color: var(--night-muted);
    background: rgb(18 29 56 / 0.7);
    border-color: var(--night-divider);
  }
  @media (min-width: 700px) {
    .night-scene .block-title {
      font-size: 44px;
    }
    .night-scene .time-label {
      margin-top: 8px;
      font-size: 18px;
    }
    .night-scene .digits {
      margin-top: 24px;
    }
    .night-scene .planned {
      font-size: 18px;
    }
    .night-scene .hawk-slot {
      position: absolute;
      top: 90px;
      right: 8%;
      margin: 0;
    }
    .night-scene [data-pose="dip"] .hawk-slot {
      top: 190px;
      margin: 0;
    }
  }

  /* Cards: blocks that ended, the minutes form */
  .night-scene .card {
    margin: 0 0 12px;
    padding: 16px 18px;
    background: var(--night-surface);
    border: 1px solid var(--night-divider);
    border-radius: var(--radius);
  }
  .night-scene .card h3 {
    margin: 0 0 12px;
    font: 400 20px/1.25 var(--font-display);
    color: var(--night-text);
  }
  .night-scene .card p {
    margin: 0 0 10px;
    color: var(--night-muted);
  }
  .night-scene .card .actions button {
    margin: 0;
  }
  .night-scene .sheet label {
    margin: 0 0 8px;
    color: var(--night-muted);
  }
  .night-scene .sheet input {
    width: 100%;
    margin: 6px 0 0;
  }
  .night-scene .chips {
    display: flex;
    gap: 8px;
    margin: 8px 0 12px;
  }
  .night-scene .chips button {
    flex: 1;
    margin: 0;
    height: 48px;
    padding: 0 12px;
  }
  .night-scene .chips .num {
    font-size: 18px;
    margin-right: 4px;
  }
  .night-scene .sheet .actions {
    margin-top: 12px;
  }
  .night-scene .sheet .actions button {
    margin: 0;
  }

  /* Schedule */
  .night-scene .schedule-title {
    margin: 24px 0 6px;
  }
  .night-scene ul.schedule {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .night-scene ul.schedule li {
    padding: 12px 0;
    font-size: 15px;
    font-weight: 500;
    color: var(--night-text);
    border-top: 1px solid var(--night-divider);
    overflow-wrap: anywhere;
  }
  .night-scene .quiet {
    margin: 12px 0;
    color: var(--night-muted);
  }

  /* Dock: hold to finish above a bar with the two secondary actions */
  .night-scene .dock {
    position: fixed;
    inset: auto 0 var(--bottom-nav-height) 0;
    z-index: 5;
  }
  .night-scene .dock-primary,
  .night-scene .dock-bar {
    box-sizing: border-box;
    display: flex;
    justify-content: flex-end;
    padding-inline: max(var(--gutter), calc((100% - var(--content-width)) / 2));
  }
  .night-scene .dock-primary {
    padding-bottom: 10px;
  }
  .night-scene .dock-primary hold-button {
    width: 330px;
    height: var(--hold-h);
  }
  .night-scene .dock-bar {
    align-items: center;
    gap: 10px;
    height: var(--action-bar-height);
    background: var(--night-bg);
    border-top: 1px solid var(--night-divider);
  }
  .night-scene .dock-bar button {
    min-width: 225px;
    height: 54px;
    margin: 0;
    padding: 0 18px;
  }
  @media (max-width: 699.98px) {
    .night-scene {
      --hold-h: 77px;
    }
    .night-scene .dock-primary hold-button {
      width: 100%;
    }
    .night-scene .dock-bar button {
      flex: 1;
      min-width: 0;
      height: 49px;
    }
  }
`;
