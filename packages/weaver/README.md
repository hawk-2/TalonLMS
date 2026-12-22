# @hawk2/weaver

A deterministic day planner that places tasks of known length around pinned blocks, protected time, and calendar events.

```ts
import { planDay, initialPlannerState } from '@hawk2/weaver';

const plan = planDay({
  date: '2026-12-15', now: '15:00',
  tasks: [{ assignmentId: 'a', title: 'Prepare', remainingMinutes: 90 }],
  pinned: [], state: initialPlannerState, workedMinutesToday: 0,
});
console.log(plan.blocks, plan.unplaced);
```

The public exports are `planDay`, `splitTask`, `applyPlanEvent`, `busySpans`, `dayStart`, `DEFAULT_PLAN_SETTINGS`, `initialPlannerState`, and the types `PlanInput`, `PartProgress`, `CalendarEventLike`, `CalendarSpan`, `Due`, `TaskPart`, `PlanTask`, `StudyBlock`, `ProtectedBlock`, `PlanSettings`, `PlannerState`, `PlanEvent`, `PlannedBlock`, `UnplacedTask`, and `DayPlan`. `splitTask` divides supplied minutes among parts and accepts a callback for each part's logged minutes and completion. `applyPlanEvent` returns a new state after a break, protected block, skip, or cap change. `busySpans` converts calendar events into local-day spans, leaving out all-day, free, and cancelled events.

Use local dates in YYYY-MM-DD and times in HH:MM. The input supplies the current date and time; no clock is read. Set `eveningDate` to the prior date when continuing a plan after midnight. Bedtimes from 00:00 through 08:00 refer to the following morning. The same `workStart` applies every day. Use finite, nonnegative whole-minute settings, with positive minimum and maximum lengths and minimum no greater than maximum. Tasks should have finite, nonnegative lengths. Task minutes remaining after pin credit are rounded up to whole minutes. A task or remaining cap shorter than the minimum may produce a shorter block; otherwise gaps too short for the minimum are skipped. `splitTask` rounds each part separately after subtracting logged minutes.

Pinned blocks occupy time but are not included in `blocks`; matching assignment pins also credit task minutes, with labeled parts credited first. Pins and previously worked minutes are separate: pass already worked minutes in `workedMinutesToday`. The daily cap applies to newly planned work. `unplaced` identifies each remaining task or part and its minutes, including deliberately skipped tasks; `atRisk` identifies due work that could not fit or is overdue. Overlapping fixed inputs all remain busy, but the returned protected and calendar blocks are clipped to show non-overlapping portions. Cross-midnight displayed fixed blocks are split at midnight and the first portion ends at 23:59, as HH:MM has no same-day 24:00 representation. Work also never crosses midnight.

Optional `hourQuality` weights use clock hours 0 through 23. The planner tries a weighted placement in task order and keeps it only if it preserves every task's allocated minutes and does not extend the original planned stretch. Travel, places, task estimation, difficulty, scoring, and other product-specific behavior are not included.

## Development

Run `bun install` and `bun run test` from this repository. The entry point is `src/index.ts`.
