import { css } from "lit";

/*
 * Tokens live on :host so they inherit into the calendar's shadow root.
 * Fonts are declared once in index.html (shadow DOM cannot declare them).
 */
export const styles = css`
  :host {
    /* Night */
    --night-bg: #0b1428;
    --night-surface: #121d38;
    --night-raised: #1a2848;
    --night-divider: #2a3960;
    --night-text: #f5efe3;
    --night-muted: #aebad4;
    --night-outline: #4f669c;
    /* Day, "Blue Wash" */
    --page: #fcfdff;
    --band: #dce6fa;
    --ink: #202b3b;
    --ink-muted: #4b5970;
    --line: #e3e8f0;
    --fixed: #eef2f7;
    /* Accent and warning */
    --gold: #f2bd6b;
    --on-gold: #1a1830;
    --gold-pressed: #d9a253;
    --ember: #f08a5d;
    --ember-card: #fae8df;
    --ember-ink: #a64d1f;
    /* Class colors, assigned per course in a stable order */
    --class-teal: #cdebea;
    --class-blue: #d1dafb;
    --class-green: #dde8d1;
    --class-light-blue: #e8f5f9;
    --class-lavender: #e3e2f6;
    /* Type */
    --font-display: "Krona One", "Figtree", system-ui, sans-serif;
    --font-body: "Figtree", system-ui, sans-serif;
    --title-size: 54px;
    --title-size-long: 40px;
    --heading-size: 24px;
    --body-size: 18px;
    --quiz-question-size: 36px;
    --quiz-answer-size: 20px;
    --timer-size: 96px;
    /* Shape and layout */
    --radius: 10px;
    --focus-width: 3px;
    --topbar-height: 64px;
    --band-height: 94px;
    --action-bar-height: 80px;
    --bottom-nav-height: 0px;
    --gutter: 48px;
    --content-width: 1184px;
    display: block;
    font-family: var(--font-body);
    font-size: var(--body-size);
    min-height: 100vh;
  }
  @media (max-width: 699.98px) {
    :host {
      --title-size: 34px;
      --title-size-long: 23px;
      --heading-size: 17px;
      --body-size: 16px;
      --quiz-question-size: 24px;
      --quiz-answer-size: 17px;
      --timer-size: 72px;
      --topbar-height: 60px;
      --band-height: 70px;
      --action-bar-height: 69px;
      --bottom-nav-height: 70px;
      --gutter: 18px;
    }
  }

  /* Theme aliases. The day theme is the default. */
  .app {
    --bg: var(--page);
    --fg: var(--ink);
    --fg-muted: var(--ink-muted);
    --rule: var(--line);
    --card: var(--fixed);
    --btn-bg: var(--page);
    --btn-border: var(--line);
    --field-bg: var(--page);
    --field-border: var(--line);
    --title-color: var(--ink);
    --band-bg: var(--band);
    display: flex;
    flex-direction: column;
    min-height: 100vh;
    box-sizing: border-box;
    background: var(--bg);
    color: var(--fg);
    font-family: var(--font-body);
    font-size: var(--body-size);
    line-height: 1.45;
  }
  .app[data-theme="night"] {
    --bg: var(--night-bg);
    --fg: var(--night-text);
    --fg-muted: var(--night-muted);
    --rule: var(--night-divider);
    --card: var(--night-surface);
    --btn-bg: var(--night-surface);
    --btn-border: var(--night-outline);
    --field-bg: var(--night-surface);
    --field-border: var(--night-outline);
    --title-color: var(--night-text);
    --band-bg: transparent;
  }

  /* Top bar */
  .topbar {
    display: flex;
    align-items: center;
    gap: 64px;
    box-sizing: border-box;
    height: var(--topbar-height);
    padding-inline: max(var(--gutter), calc((100% - var(--content-width)) / 2));
    background: var(--night-bg);
    color: var(--night-muted);
    flex: none;
  }
  .wordmark {
    margin: 0;
    font: 400 28px/1 var(--font-display);
    color: var(--gold);
    text-transform: lowercase;
  }
  .who {
    margin: 0 0 0 auto;
    font-size: 13px;
    font-weight: 600;
    color: var(--night-muted);
    overflow-wrap: anywhere;
    text-align: right;
  }
  nav ul {
    display: flex;
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .top-nav ul {
    gap: 56px;
  }
  .nav-item {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
    font-weight: 600;
    color: var(--night-muted);
  }
  .nav-item[aria-current="page"] {
    color: var(--gold);
  }
  .nav-item svg {
    flex: none;
  }

  /* Header band */
  .band {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    min-height: var(--band-height);
    padding: 8px max(var(--gutter), calc((100% - var(--content-width)) / 2));
    background: var(--band-bg);
    flex: none;
  }
  .page-title {
    margin: 0;
    font: 400 var(--title-size) / 1.1 var(--font-display);
    color: var(--title-color);
    overflow-wrap: anywhere;
  }
  .page-title.xlong {
    font-size: var(--title-size-long);
  }
  @media (max-width: 699.98px) {
    .page-title.long,
    .page-title.xlong {
      font-size: var(--title-size-long);
    }
  }

  /* Content */
  main {
    flex: 1;
    box-sizing: border-box;
    width: 100%;
    max-width: calc(var(--content-width) + var(--gutter) * 2);
    margin-inline: auto;
    padding: 24px var(--gutter) calc(var(--action-bar-height) + var(--bottom-nav-height) + 32px);
  }
  section {
    margin: 0;
  }
  h2,
  h3 {
    font-family: var(--font-body);
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  h2 {
    font-size: var(--heading-size);
    margin: 0 0 8px;
  }
  h3 {
    font-size: calc(var(--heading-size) * 0.85);
    margin: 20px 0 6px;
  }
  p {
    margin-block: 0 12px;
    overflow-wrap: anywhere;
  }
  ul,
  ol {
    padding-left: calc(var(--gutter) / 2 + 12px);
  }
  label {
    display: block;
    margin-block: 8px;
    font-weight: 600;
    color: var(--fg-muted);
  }
  input,
  select {
    box-sizing: border-box;
    display: block;
    max-width: 100%;
    margin-top: 6px;
    padding: 12px 14px;
    font: 500 16px var(--font-body);
    color: var(--fg);
    background: var(--field-bg);
    border: 1px solid var(--field-border);
    border-radius: var(--radius);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  /* Buttons: secondary by default, gold for the one primary action */
  button {
    box-sizing: border-box;
    max-width: 100%;
    margin: 4px 4px 4px 0;
    padding: 12px 18px;
    font: 600 16px/1.2 var(--font-body);
    color: var(--fg);
    background: var(--btn-bg);
    border: 1px solid var(--btn-border);
    border-radius: var(--radius);
    cursor: pointer;
  }
  button.primary {
    color: var(--on-gold);
    background: var(--gold);
    border-color: var(--gold);
  }
  button.primary:active {
    background: var(--gold-pressed);
    border-color: var(--gold-pressed);
  }
  button:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  button:focus-visible,
  input:focus-visible,
  select:focus-visible,
  summary:focus-visible {
    outline: var(--focus-width) solid var(--gold);
    outline-offset: 2px;
  }
  @media (prefers-reduced-motion: no-preference) {
    button {
      transition: background-color 0.15s;
    }
  }

  /* Action bar: fixed at the bottom, above the phone nav */
  .action-bar {
    position: fixed;
    inset: auto 0 var(--bottom-nav-height) 0;
    z-index: 5;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 16px;
    box-sizing: border-box;
    height: var(--action-bar-height);
    padding: 0 max(var(--gutter), calc((100% - var(--content-width)) / 2));
    background: var(--bg);
    border-top: 1px solid var(--rule);
  }
  .action-bar button {
    min-width: 225px;
    height: 54px;
    margin: 0;
    padding: 0 18px;
  }
  .app[data-theme="night"] .action-bar {
    background: var(--night-bg);
  }
  @media (max-width: 699.98px) {
    .action-bar {
      gap: 10px;
    }
    .action-bar button {
      flex: 1;
      min-width: 0;
      height: 49px;
    }
    .action-bar .back {
      flex: 0 0 96px;
    }
  }

  /* Bottom nav: phone only */
  .bottom-nav {
    display: none;
  }
  @media (max-width: 699.98px) {
    .top-nav {
      display: none;
    }
    .topbar {
      gap: 12px;
    }
    .wordmark {
      font-size: 26px;
    }
    .who {
      font-size: 12px;
    }
    .bottom-nav {
      position: fixed;
      inset: auto 0 0 0;
      z-index: 6;
      display: block;
      box-sizing: border-box;
      height: var(--bottom-nav-height);
      background: var(--night-bg);
    }
    .bottom-nav ul {
      height: 100%;
    }
    .bottom-nav .nav-item {
      flex: 1;
      flex-direction: column;
      justify-content: center;
      gap: 4px;
      font-size: 13px;
    }
  }

  /* Messages */
  .banner {
    margin: 0 0 16px;
    padding: 12px 16px;
    background: var(--card);
    border-radius: var(--radius);
    font-weight: 500;
  }
  .warning {
    margin: 0 0 16px;
    padding: 12px 16px;
    color: var(--ember-ink);
    background: var(--ember-card);
    border-radius: var(--radius);
    font-weight: 600;
  }

  /* Sample controls: a small collapsed panel, not product UI */
  .sample-controls {
    margin-top: 40px;
    padding: 6px 12px;
    font-size: 13px;
    color: var(--fg-muted);
    border: 1px dashed var(--rule);
    border-radius: var(--radius);
  }
  .sample-controls summary {
    cursor: pointer;
    font-weight: 600;
  }
  .sample-controls[open],
  .sample-controls details[open] {
    padding-bottom: 8px;
  }
  .sample-controls label {
    font-size: 13px;
  }
  .sample-controls button {
    padding: 6px 10px;
    font-size: 13px;
  }
  fieldset {
    border: 1px solid var(--rule);
  }

  .num {
    font-family: var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .hawk-slot {
    width: 220px;
    height: 200px;
    margin-inline: auto;
  }
`;
