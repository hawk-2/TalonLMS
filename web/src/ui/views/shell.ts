import { html, svg, type TemplateResult } from "lit";
import type { Screen, TalonApp } from "../main.ts";

export type NavItem = "plan" | "topics" | "report";

/** Night screens use the dark theme; every other screen is a day screen. */
export const isNight = (screen: Screen) =>
  screen === "flight" || screen === "end" || screen === "next-day";

const navFor = (screen: Screen): NavItem =>
  screen === "quiz" || screen === "results" || screen === "review"
    ? "topics"
    : screen === "next-day"
      ? "report"
      : "plan";

/** "<Course> quiz"; a quiz that mixes courses uses the goal course, else just "Quiz". */
function quizTitle(app: TalonApp): string {
  const courses = new Set<string>();
  for (const q of app.attempt?.questions ?? []) {
    const course = app.state.topics.find((t) => t.name === q.topic)?.course;
    if (course) courses.add(course);
  }
  const course = courses.size === 1 ? [...courses][0] : app.state.goal?.course;
  return course ? `${course} quiz` : "Quiz";
}

/** The page title shown in the header band. */
export function pageTitle(app: TalonApp): string {
  switch (app.screen) {
    case "goal":
      return "Choose a class to improve";
    case "estimate":
      return "How long will this take?";
    case "planning":
      return "Plan your Flight";
    case "flight":
      return "Flight in progress";
    case "end":
      return "End of Flight";
    case "quiz":
      return quizTitle(app);
    case "results":
      return "Quiz review";
    case "next-day":
      return "Next-day report";
    case "review": {
      const topic = app.state.topics.find((t) => t.name === "titration") ?? app.state.topics[0];
      return `Review ${topic?.name ?? ""}`.trim();
    }
  }
}

const icon = (name: NavItem) =>
  svg`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${
    name === "plan"
      ? svg`<rect x="4" y="5" width="16" height="15" rx="2"></rect><path d="M4 10h16M8 3v4M16 3v4"></path>`
      : name === "topics"
        ? svg`<path d="M3 5.5c3-1 6-1 9 1v13c-3-2-6-2-9-1zM21 5.5c-3-1-6-1-9 1v13c3-2 6-2 9-1z"></path>`
        : svg`<path d="M4 20h16M7 20v-6M12 20V8M17 20v-9"></path>`
  }</svg>`;

const ITEMS: { id: NavItem; label: string }[] = [
  { id: "plan", label: "Plan" },
  { id: "topics", label: "Topics" },
  { id: "report", label: "Report" },
];

/** Labels only: the app has no free navigation between these areas yet. */
function navList(app: TalonApp): TemplateResult {
  const current = navFor(app.screen);
  return html`<ul>
    ${ITEMS.map(
      (item) =>
        html`<li class="nav-item" aria-current=${item.id === current ? "page" : "false"}>
          ${icon(item.id)}<span>${item.label}</span>
        </li>`,
    )}
  </ul>`;
}

export function topBar(app: TalonApp): TemplateResult {
  return html`<header class="topbar">
    <h1 class="wordmark">talon</h1>
    <nav class="top-nav" aria-label="Sections">${navList(app)}</nav>
    <p class="who">Sample student · America/New_York</p>
  </header>`;
}

export function band(app: TalonApp): TemplateResult {
  const text = pageTitle(app);
  const size = text.length > 30 ? "xlong" : text.length > 16 ? "long" : "";
  return html`<div class="band"><h2 class="page-title ${size}">${text}</h2></div>`;
}

export function bottomNav(app: TalonApp): TemplateResult {
  return html`<nav class="bottom-nav" aria-label="Sections">${navList(app)}</nav>`;
}
