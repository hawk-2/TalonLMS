import { css } from "lit";

/* Planning warnings, topic review and the next-day report. Tokens come from styles.ts. */
export const dayStyles = css`
  .app {
    overflow-x: clip;
  }
  .progress.num {
    font-weight: 400;
  }

  /* Planning: overlap warning cards under the calendar */
  .planning .hint {
    color: var(--fg-muted);
  }
  talon-planning-overlaps {
    display: block;
  }
  .overlap-cards {
    display: grid;
    gap: 10px;
    margin: 16px 0 8px;
  }
  .overlap-card {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 14px;
    padding: 14px 18px;
    color: var(--ember-ink);
    background: var(--ember-card);
    border-radius: var(--radius);
  }
  .overlap-icon {
    display: flex;
  }
  .overlap-body h3 {
    margin: 0;
    font: 700 calc(var(--heading-size) * 0.85) / 1.3 var(--font-body);
    color: var(--ink);
  }
  .overlap-body p {
    margin: 2px 0 0;
    font-size: 16px;
  }
  .overlap-min {
    margin: 0;
    font-weight: 600;
    font-size: 16px;
    white-space: nowrap;
  }
  .overlap-min .num {
    font-size: 20px;
  }
  .problems {
    margin: 0 0 12px;
    padding-left: 20px;
  }
  @media (max-width: 699.98px) {
    .overlap-card {
      grid-template-columns: auto minmax(0, 1fr);
    }
    .overlap-min {
      grid-column: 2;
    }
  }

  /* Topic review */
  .review {
    --accent-blue: #3a4a9f;
  }
  .course-name {
    margin: 0 0 8px;
    font: 700 var(--heading-size) / 1.25 var(--font-body);
  }
  .topic-rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .topic-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: 16px;
    padding: 12px 0;
    border-top: 1px solid var(--line);
  }
  .topic-name {
    grid-row: span 2;
    font: 700 20px / 1.3 var(--font-body);
    text-transform: capitalize;
    overflow-wrap: anywhere;
  }
  .topic-status {
    font-weight: 700;
    text-align: right;
  }
  .topic-status.review {
    color: var(--ember-ink);
  }
  .topic-status.known {
    color: var(--accent-blue);
  }
  .topic-due {
    font-size: 16px;
    color: var(--ink-muted);
    text-align: right;
  }
  .review-card {
    margin-top: 24px;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: 12px;
  }
  .review-instruction {
    color: var(--ink-muted);
  }
  .review .question {
    margin: 0 0 16px;
    font-size: calc(var(--heading-size) * 1.2);
  }
  .review .explain {
    font-size: 18px;
  }
  .review .source {
    font-size: 15px;
    color: var(--ink-muted);
  }
  .date-card {
    margin-top: 24px;
    padding: 16px 20px;
    background: var(--fixed);
    border-radius: 12px;
  }
  .date-card h3 {
    margin: 0;
    font: 700 var(--heading-size) / 1.25 var(--font-body);
  }
  .date-where {
    margin: 4px 0 8px;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink-muted);
  }
  .date-quote {
    margin: 0;
    font-size: 18px;
    color: var(--ink-muted);
  }

  /* Next-day report: dawn sky, then cards on the night page */
  .next-day {
    --digit: 0.82em;
  }
  .dawn {
    position: relative;
    height: 300px;
    margin: -24px calc(50% - 50vw) 16px;
    overflow: hidden;
    background: linear-gradient(180deg, #7ea8d3 0%, #b4c6d4 48%, #f6d8b0 100%);
  }
  .dawn-sun {
    position: absolute;
    left: 42%;
    bottom: 40px;
    width: 64px;
    height: 64px;
    background: var(--gold);
    border-radius: 50%;
  }
  .skyline {
    position: absolute;
    inset: auto 0 -1px 0;
    width: 100%;
    height: 72px;
    fill: var(--night-bg);
  }
  .rating-card {
    position: absolute;
    top: 0;
    left: max(var(--gutter), calc((100vw - var(--content-width)) / 2));
    padding: 12px 24px 16px;
    background: var(--night-surface);
    border-radius: 0 0 var(--radius) var(--radius);
  }
  .rating {
    display: flex;
    align-items: baseline;
    gap: 14px;
    margin: 0;
    color: var(--night-muted);
    font-weight: 600;
  }
  .rating-digits {
    order: -1;
    font-size: 72px;
    line-height: 1.1;
    color: var(--gold);
  }
  .rating-label {
    order: 1;
    font-size: 16px;
  }
  .digit {
    display: inline-block;
    width: var(--digit);
    text-align: center;
  }
  .flock {
    position: absolute;
    inset: auto max(var(--gutter), calc((100vw - var(--content-width)) / 2)) 64px;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .flock li {
    padding: 6px 14px;
    font-size: 15px;
    font-weight: 600;
    color: var(--night-text);
    background: color-mix(in srgb, var(--night-bg) 78%, transparent);
    border-radius: 999px;
  }
  .flock li.you {
    color: var(--on-gold);
    background: var(--gold);
  }
  .next-day .standing,
  .next-day .stats,
  .next-day .card {
    background: var(--night-surface);
    border-radius: var(--radius);
  }
  .standing {
    margin: 0 0 12px;
    padding: 14px 18px;
    font-weight: 600;
  }
  .standing .num {
    font-size: 28px;
    color: var(--gold);
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px;
    margin: 0 0 12px;
    padding: 18px 20px;
  }
  .stat h3 {
    margin: 0;
    font: 600 16px / 1.3 var(--font-body);
    color: var(--night-muted);
  }
  .stat-num {
    margin: 0;
    font-size: 40px;
    line-height: 1.2;
  }
  .stat-topics {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
    font-size: 14px;
    color: var(--night-muted);
  }
  .summary {
    margin: 0 0 12px;
    color: var(--night-muted);
  }
  .next-day .card {
    margin: 0 0 12px;
    padding: 16px 20px;
  }
  .next-day .card h3,
  .section-title {
    margin: 0 0 8px;
    font: 600 calc(var(--heading-size) * 0.85) / 1.3 var(--font-body);
  }
  .section-title {
    margin-top: 20px;
  }
  .plain {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .plain li + li {
    margin-top: 4px;
  }
  .review-line {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin: 0;
    font-weight: 600;
  }
  .review-line .num {
    font-size: 24px;
    color: var(--gold);
  }
  .date-line {
    margin: 0 0 4px;
    font-weight: 600;
  }
  .date-detail {
    margin: 0 0 8px;
    color: var(--night-muted);
    font-size: 16px;
  }
  .date-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;
  }
  .date-actions form {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px;
  }
  .date-actions label,
  .date-actions input,
  .date-actions button {
    margin: 0;
  }
  @media (max-width: 699.98px) {
    .dawn {
      height: 290px;
    }
    .rating-card {
      padding: 8px 18px 12px;
    }
    .rating-digits {
      font-size: 52px;
    }
    .flock {
      justify-content: center;
      bottom: 56px;
    }
    .dawn-sun {
      left: auto;
      right: 8%;
      bottom: 138px;
    }
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .stat-num {
      font-size: 32px;
    }
  }
  @media (prefers-reduced-motion: no-preference) {
    .digit {
      transition: opacity 0.3s;
    }
  }
`;
