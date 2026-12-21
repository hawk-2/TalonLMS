import { css } from "lit";

/* Day screens: goal, time for each, quiz, results. Tokens come from styles.ts. */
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

  /* Time for each assignment */
  .estimate {
    max-width: 760px;
  }
  .estimate .note {
    color: var(--fg-muted);
  }
  .time-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .time-item {
    border-bottom: 1px solid var(--line);
  }
  .time-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    width: 100%;
    min-height: 64px;
    margin: 0;
    padding: 10px 0;
    font-size: var(--body-size);
    line-height: 1.4;
    text-align: left;
    background: none;
    border: 0;
    border-radius: 0;
  }
  .time-row .work-text {
    overflow-wrap: anywhere;
  }
  .time-value {
    display: grid;
    flex: none;
    justify-items: end;
  }
  .time-value .num {
    font-size: 22px;
  }
  .time-note {
    font-size: 13px;
    font-weight: 500;
    color: var(--fg-muted);
  }
  .time-edit {
    padding-bottom: 14px;
  }
  .time-edit input[type="range"] {
    width: 100%;
    height: 44px;
    margin: 0 0 6px;
    padding: 0;
    accent-color: var(--ink);
    background: none;
    border: 0;
  }
  .reason {
    margin: 0 0 6px;
    font-size: 15px;
  }
  .instructions {
    margin: 0 0 8px;
    max-width: 34em;
    font-size: 15px;
    color: var(--fg-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }
  .unit {
    font-size: 14px;
    font-weight: 600;
    color: var(--fg-muted);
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
    .goal .lead {
      margin-bottom: 20px;
    }
    .result-list {
      grid-template-columns: 1fr;
    }
  }
`;
