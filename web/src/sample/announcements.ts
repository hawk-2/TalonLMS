import type { DateSource } from "../core/test-dates/index.ts";

export const sampleAnnouncements: DateSource[] = [
  {
    id: "chem-test",
    course: "Chemistry",
    postedAt: "2026-12-20T12:00:00-05:00",
    where: "Sample chemistry announcement",
    text: "The chemistry test is this Thursday.",
  },
  {
    id: "history-reminder",
    course: "History",
    postedAt: "2026-12-20T12:00:00-05:00",
    where: "Sample history announcement",
    text: "Please bring your notes to class on Monday.",
  },
  {
    id: "math-vague",
    course: "Mathematics",
    postedAt: "2026-12-20T12:00:00-05:00",
    where: "Sample mathematics announcement",
    text: "A quiz will happen next week.",
  },
];
