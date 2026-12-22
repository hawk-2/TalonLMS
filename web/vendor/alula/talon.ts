import { css } from "lit";

/*
 * Tokens live on :host so they inherit into the calendar's shadow root.
 * Fonts are declared once in index.html (shadow DOM cannot declare them).
 */
export const talonTheme = css`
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
    --al-font-interface: var(--font-body);
    --al-font-display: var(--font-display);
    --al-color-surface: var(--bg);
    --al-color-surface-raised: var(--card);
    --al-color-on-surface: var(--fg);
    --al-color-on-surface-muted: var(--fg-muted);
    --al-color-outline: var(--btn-border);
    --al-color-focus: var(--gold);
    --al-color-selected: var(--gold);
    --al-color-on-selected: var(--on-gold);
    --al-button-filled-background: var(--gold);
    --al-button-filled-background-hover: var(--gold-pressed);
    --al-button-filled-background-pressed: var(--gold-pressed);
    --al-button-filled-foreground: var(--on-gold);
    --al-button-outline-foreground: var(--fg);
    --al-button-outline-border: var(--btn-border);
    --al-button-tonal-background: var(--card);
    --al-button-tonal-foreground: var(--fg);
    --al-action-radius: var(--radius);
    --al-action-pressed-radius: var(--radius);
    --al-field-radius: var(--radius);
    --al-field-foreground: var(--fg);
    --al-field-background: var(--field-bg);
    --al-field-outline: var(--field-border);
    --al-field-placeholder: var(--fg-muted);
    --al-card-radius: var(--radius);
    --al-surface-card-background: var(--bg);
    --al-surface-card-background-raised: var(--card);
    --al-control-height: 46px;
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

  .app al-button::part(control) {
    font: 600 16px/1.2 var(--font-body);
    padding: 12px 18px;
  }
`;

/** Optional native controls for forms in the same shadow root. */
export const talonControls = css`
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
`;
