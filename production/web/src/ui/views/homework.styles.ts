import { css } from "lit";

export const homeworkStyles = css`
  .homework {
    max-width: 760px;
  }
  .homework .note {
    color: var(--fg-muted);
  }
  .homework .card {
    margin: 0 0 16px;
  }
  .homework summary {
    min-height: 44px;
    display: list-item;
    align-content: center;
    font-weight: 600;
    cursor: pointer;
  }
  .homework .stack input,
  .homework .stack select,
  .homework .stack textarea,
  .notes textarea {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-height: 48px;
    margin-top: 6px;
    font: 500 17px/1.4 var(--font-body);
  }
  .homework .stack {
    display: grid;
    gap: 14px;
    margin-top: 12px;
    justify-items: start;
  }
  .homework .stack label {
    width: 100%;
    margin: 0;
  }
  .school-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }
  .school-line p {
    flex: 1 1 260px;
    margin: 0;
    color: var(--fg-muted);
  }
  .work-list {
    margin: 0 0 24px;
    padding: 0;
    list-style: none;
  }
  .work-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  .work-row > label,
  .work-row > span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .work-row > label {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 44px;
    margin: 0;
    cursor: pointer;
  }
  .work-row input[type="checkbox"] {
    flex: none;
    width: 24px;
    height: 24px;
    min-height: 0;
    margin: 0;
    accent-color: var(--ink);
  }
  .work-text {
    display: grid;
    gap: 2px;
    min-width: 0;
  }
  .work-due {
    font-size: 15px;
    font-weight: 400;
    color: var(--fg-muted);
  }
  .class-choice {
    min-width: 0;
    margin: 0 0 28px;
    padding: 0;
    border: 0;
  }
  .class-choice legend {
    padding: 0;
  }
  .goal-form label.class-option {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 52px;
    margin: 0;
    font-size: var(--body-size);
    color: var(--fg);
    border-bottom: 1px solid var(--line);
    cursor: pointer;
  }
  .class-option span {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .goal-form .class-option input {
    flex: none;
    width: 22px;
    height: 22px;
    margin: 0;
    padding: 0;
    accent-color: var(--ink);
  }
  .late {
    color: var(--ember-ink);
  }
  .homework button.link {
    min-height: 0;
    padding: 4px;
    border: 0;
    background: none;
    text-decoration: underline;
  }
`;
