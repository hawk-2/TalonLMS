import { css } from "lit";

export const styles = css`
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
