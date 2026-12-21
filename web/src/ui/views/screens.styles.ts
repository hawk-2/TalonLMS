import { css } from "lit";

/* Day screens: goal, estimate, quiz, results. Tokens come from styles.ts. */
export const screenStyles = css`
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .goal,
  .estimate,
  .quiz,
  .results {
    --accent-blue: #3a4a9f;
    --field-width: 726px;
  }
  .goal .lead {
    margin: 0 0 32px;
    font: 700 var(--heading-size) / 1.25 var(--font-body);
    font-size: calc(var(--heading-size) * 1.3);
  }
  .goal-form {
    max-width: var(--field-width);
  }
  .goal-form label {
    margin: 0 0 14px;
    font-size: 15px;
    font-weight: 600;
    color: var(--fg-muted);
  }
  .goal-form input {
    width: 100%;
    height: 56px;
    margin-top: 6px;
    font: 600 20px var(--font-body);
    color: var(--fg);
  }

  /* Estimate */
  .estimate {
    display: grid;
    grid-template-columns: minmax(0, var(--field-width)) 320px;
    justify-content: space-between;
    gap: 40px;
  }
  .estimate-main {
    min-width: 0;
  }
  .assignment-title {
    margin: 0;
    font: 700 calc(var(--heading-size) * 1.3) / 1.2 var(--font-body);
  }
  .due {
    margin: 4px 0 8px;
    font-weight: 600;
    color: var(--fg-muted);
    font-size: 16px;
  }
  .details {
    margin-bottom: 8px;
    font-size: 15px;
    color: var(--fg-muted);
  }
  .instructions {
    margin: 0 0 24px;
    max-width: 34em;
    color: var(--fg-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }
  .step {
    margin: 20px 0 8px;
    font: 600 18px var(--font-body);
    color: var(--fg-muted);
  }
  .minute-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
  }
  .minute-row button {
    display: flex;
    align-items: baseline;
    gap: 6px;
    height: 56px;
    margin: 0;
    padding: 0 16px;
    align-items: center;
  }
  .minute-row .num {
    font-size: 20px;
  }
  .unit {
    font-size: 14px;
    font-weight: 600;
    color: var(--fg-muted);
  }
  .custom {
    display: block;
    width: 100%;
    margin: 12px 0 0;
  }
  .custom label {
    margin: 0;
    font-size: 15px;
  }
  .custom input {
    width: 100%;
    height: 56px;
    font: 600 20px var(--font-display);
    font-variant-numeric: tabular-nums;
  }
  .planned {
    margin-top: 0;
  }
  .planned input {
    margin-top: 0;
  }
  .reveal {
    margin-top: 24px;
    padding: 14px 16px;
    background: var(--fixed);
    border-radius: 4px;
  }
  .reveal-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
  }
  .reveal-label {
    display: block;
    font: 600 17px var(--font-body);
    color: var(--ink-muted);
  }
  .reveal-value {
    display: inline-block;
    margin-top: 2px;
  }
  .reveal-value .num {
    font-size: 28px;
  }
  .tag {
    margin-left: 8px;
    padding: 2px 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink-muted);
    background: var(--page);
    border-radius: 999px;
    vertical-align: middle;
  }
  .reason {
    margin: 8px 0 4px;
  }
  .range {
    margin: 0;
    font-size: 15px;
    color: var(--ink-muted);
  }
  .assignments {
    align-self: start;
    padding: 18px 16px;
    background: var(--fixed);
    border-radius: 12px;
  }
  .assignments h3 {
    margin: 0 0 12px 4px;
    font: 700 22px var(--font-body);
  }
  .assignments ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .assignments li {
    padding: 10px 12px;
    font-size: 16px;
    border-radius: 4px;
  }
  .assignments li[aria-current="step"] {
    font-weight: 700;
    background: var(--band);
  }

  /* Quiz */
  .progress {
    margin: 0 0 12px;
    font-size: 18px;
    color: var(--accent-blue);
  }
  .question {
    max-width: 22em;
    margin: 0 0 28px;
    font: 700 var(--quiz-question-size) / 1.2 var(--font-body);
  }
  .choices {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 750px;
  }
  .choice {
    display: flex;
    align-items: center;
    gap: 18px;
    width: 100%;
    min-height: 50px;
    margin: 0;
    padding: 10px 16px;
    font: 700 var(--quiz-answer-size) / 1.3 var(--font-body);
    text-align: left;
    overflow-wrap: anywhere;
  }
  .choice .letter {
    flex: none;
    width: 1.2em;
    font: 700 18px var(--font-body);
    color: var(--accent-blue);
  }
  @media (prefers-reduced-motion: no-preference) {
    .choice {
      transition:
        background-color 0.15s,
        border-color 0.15s;
    }
  }
  .choice:hover {
    background: var(--fixed);
  }
  .choice:active {
    background: var(--band);
  }

  /* Results */
  .result-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px 48px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .result {
    padding-bottom: 20px;
    border-top: 1px solid var(--line);
  }
  .result-head {
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding-top: 8px;
  }
  .idx {
    font-size: 16px;
    color: var(--accent-blue);
  }
  .topic {
    font: 700 20px var(--font-body);
  }
  .status {
    margin-left: auto;
    font-size: 15px;
    font-weight: 700;
  }
  .status.right {
    color: var(--accent-blue);
  }
  .status.review {
    color: var(--ember-ink);
  }
  .result h3 {
    margin: 6px 0 4px;
    font: 600 18px / 1.3 var(--font-body);
  }
  .result p {
    margin-bottom: 6px;
  }
  .explain {
    font-size: 18px;
  }
  .answers,
  .source {
    font-size: 15px;
    color: var(--ink-muted);
  }
  .dispute {
    margin: 4px 0 0;
    padding: 6px 10px;
    font-size: 14px;
  }

  @media (max-width: 699.98px) {
    .estimate {
      display: block;
    }
    .assignments {
      display: none;
    }
    .goal .lead {
      margin-bottom: 20px;
    }
    .result-list {
      grid-template-columns: 1fr;
    }
    .minute-row button {
      padding: 0 8px;
      gap: 4px;
      justify-content: center;
    }
    .reveal-pair {
      gap: 8px;
    }
    .tag {
      display: block;
      margin: 4px 0 0;
      width: max-content;
    }
  }
`;
