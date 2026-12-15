import { html } from "lit";
export type Block = { day: number; start: number; end: number; title: string };
export const days = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export const suggestion = {
  day: 0,
  start: 1020,
  end: 1060,
  title: "Chapter 6 problem set",
};
const routine = [
  { day: 0, start: 960, end: 1005, title: "Physics review" },
  { day: 1, start: 960, end: 990, title: "History reading" },
  { day: 3, start: 1020, end: 1065, title: "Project outline" },
];
const key = "talon.blocks.v1";
export function loadBlocks(): Block[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data)
      ? data.filter(
          (b) =>
            b &&
            typeof b.title === "string" &&
            days[b.day] &&
            Number.isInteger(b.start) &&
            Number.isInteger(b.end) &&
            b.start >= 0 &&
            b.start < b.end &&
            b.end <= 1440,
        )
      : [];
  } catch {
    return [];
  }
}
export function storeBlocks(blocks: Block[]) {
  localStorage.setItem(key, JSON.stringify(blocks));
}
export function schedule(extra: Block[], planned: boolean) {
  return [...routine, ...extra, ...(planned ? [suggestion] : [])].sort(
    (a, b) => a.day - b.day || a.start - b.start,
  );
}
export function conflict(block: Block, all: Block[]) {
  if (block.end <= block.start) return "End must be after start.";
  const overlap = all.find(
    (b) => b.day === block.day && b.start < block.end && block.start < b.end,
  );
  return overlap ? "Overlaps " + overlap.title + ". Choose another time." : "";
}
export function clock(n: number) {
  const hour = Math.floor(n / 60);
  return (
    (hour % 12 || 12) +
    ":" +
    String(n % 60).padStart(2, "0") +
    (hour < 12 ? " AM" : " PM")
  );
}
export function calendar(
  blocks: Block[],
  extra: Block[],
  list: boolean,
  remove: (b: Block) => void,
) {
  const due = [
    "Lab report · Algebra II",
    "Source analysis",
    "Act II",
    "",
    "Project outline",
    "",
    "",
  ];
  return html`<div class=${list ? "agenda" : "calendar"}>
    ${days.map(
      (name, i) =>
        html`<article>
          <header>${name.slice(0, 3)} <b>${14 + i}</b></header>
          <div class="deadline">
            ${due[i] ? html`<small>${i === 0 ? "11:59 PM" : "Due time unknown"}</small>${due[i]}` : ""}
          </div>
          ${blocks
            .filter((b) => b.day === i)
            .map(
              (b) =>
                html`<div class="block">
                  <small>${clock(b.start)} – ${clock(b.end)}</small>${b.title}
                  ${extra.includes(b) ? html`<button aria-label=${"Remove " + b.title} @click=${() => remove(b)}>Remove</button>` : ""}
                </div>`,
            )}
        </article>`,
    )}
  </div>`;
}
export function editor(
  names: string[],
  draft: Block,
  error: string,
  change: (b: Block) => void,
  save: () => void,
  cancel: () => void,
) {
  const select = (
    label: string,
    value: string,
    labels: string[],
    set: (i: number) => void,
  ) =>
    html`<al-select
      label=${label}
      .value=${value}
      @change=${(e: Event) => set(labels.indexOf((e.target as HTMLSelectElement).value))}
      >${labels.map((l) => html`<option value=${l}>${l}</option>`)}</al-select
    >`;
  const dates = days.map((d, i) => d + ", December " + (14 + i) + ", 2026");
  const times = Array.from({ length: 288 }, (_, i) => clock(i * 5));
  return html`<div class="editor">
    Reserve a time for an assignment in your local planner.
    ${select("Assignment", draft.title, names, (i) => change({ ...draft, title: names[i] }))}
    ${select("Date", dates[draft.day], dates, (i) => change({ ...draft, day: i }))}
    <div class="pair">
      ${select("Start", clock(draft.start), times, (i) => change({ ...draft, start: i * 5 }))}
      ${select("End", clock(draft.end), times, (i) => change({ ...draft, end: i * 5 }))}
    </div>
    <div aria-live="polite" class=${error ? "urgent" : ""}>
      ${error || "No overlap with existing study blocks."}
    </div>
    <div>
      <al-button ?disabled=${!!error} @click=${save}
        >Save study block</al-button
      >
      <al-button variant="outline" @click=${cancel}>Cancel</al-button>
    </div>
  </div>`;
}
