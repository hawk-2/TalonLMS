import { css } from "lit";

/* Linking a school, and settings. Tokens come from styles.ts. */
export const connectStyles = css`
  .connect {
    /* This screen has no phone nav, so its action bar sits at the very bottom. */
    --bottom-nav-height: 0px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    align-items: start;
    gap: 32px 64px;
  }
  .connect .lead {
    max-width: 34em;
    margin: 0 0 16px;
  }
  .settings {
    max-width: 760px;
  }
  .settings h2:not(:first-child) {
    margin-top: 40px;
  }
  .connect .note,
  .settings .note,
  .account-state {
    color: var(--fg-muted);
  }
  .accounts {
    margin: 0 0 16px;
    padding: 0;
    list-style: none;
  }
  .account {
    padding: 20px 0;
    border-top: 1px solid var(--rule);
  }
  .account:last-child {
    border-bottom: 1px solid var(--rule);
  }
  .account h3 {
    margin: 0 0 6px;
    font-size: var(--heading-size);
  }
  .account p {
    margin: 0;
  }
  .account p + button {
    margin-top: 12px;
  }
  .account .warning {
    margin: 8px 0 12px;
  }
  .account form {
    display: grid;
    gap: 12px;
    max-width: 420px;
    justify-items: start;
  }
  .account label,
  .account input {
    width: 100%;
  }
  .account input,
  .account button,
  .settings button,
  .connect-side button {
    min-height: 48px;
  }
  .account-row {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .account-row > div {
    flex: 1;
    min-width: 0;
  }
  .connect-side h3 {
    margin: 0 0 8px;
  }
  button.link {
    border: 0;
    padding-inline: 0;
    background: none;
    text-decoration: underline;
  }
  .settings-button {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    margin: 0 -10px 0 0;
    padding: 0;
    color: var(--night-muted);
    background: none;
    border: 0;
  }
  @media (hover: hover) {
    .settings-button:hover {
      color: var(--night-text);
    }
  }
  .settings-button[aria-pressed="true"] {
    color: var(--gold);
  }
  .topbar .who + .settings-button {
    margin-left: -52px;
  }
  @media (max-width: 899.98px) {
    .connect {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 699.98px) {
    .topbar .who + .settings-button {
      margin-left: 0;
    }
  }
`;
