import "../src/ui/calendar/index.ts";
import type { TalonCalendar } from "../src/ui/calendar/index.ts";
import type { Assignment, Block } from "../src/core/records/index.ts";

const block = (id: string, start: string, end: string, locked = false): Block => ({
  id,
  kind: "homework",
  assignmentId: id,
  start,
  end,
  locked,
  state: "planned",
});
const assignment = (id: string, dueAt: string): Assignment => ({
  id,
  title: id,
  course: "Science",
  type: "homework",
  dueAt,
  instructions: "",
  schoolStatus: "open",
  source: "sample",
});
const calendar = document.querySelector("talon-calendar") as TalonCalendar;
calendar.opening = "2026-12-20T22:00:00Z";
calendar.stopTime = "2026-12-21T02:00:00Z";
calendar.assignments = [
  assignment("Chemistry", "2026-12-21T00:30:00Z"),
  assignment("Math", "2026-12-21T02:00:00Z"),
  assignment("Locked", "2026-12-21T02:00:00Z"),
];
calendar.blocks = [
  block("Math", "2026-12-20T23:00:00Z", "2026-12-20T23:30:00Z"),
  block("Locked", "2026-12-21T01:00:00Z", "2026-12-21T01:30:00Z", true),
];
calendar.unplaced = [
  { block: block("Chemistry", "2026-12-20T22:00:00Z", "2026-12-20T22:30:00Z"), minutes: 30 },
];
calendar.fixedEvents = [
  { id: "dinner", title: "Dinner", start: "2026-12-21T00:00:00Z", end: "2026-12-21T00:30:00Z" },
];
