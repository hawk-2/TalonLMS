# Talon design for the event rebuild

Draft for team review, December 16, 2026. Decisions made today are marked as decided. Everything else is a proposal or an open question.

## What Talon is for

Talon helps high school students learn how they work and plan their evenings better. It turns homework time into a daily competition with friends. It entered the AI + Education track, so the AI has to teach something, and it must never do the homework.

## Why it looks like this

- Blackbaud already lists what's due. If Talon asks for more effort than Blackbaud, students won't come back. Talon has to pay off the same night, for almost no typing.
- The smart chat is removed (decided). A tester's first move was asking it to write a 20-line poem. Prompt rules like "hints only for graded work" don't hold: students rephrase until the model gives in.
- An AI that only plans the student's day teaches nothing. A loop where students plan by hand and the AI critiques it was tried on paper and rejected as too tedious.

## Goals

- Students open Talon every school day, because of the competition.
- Over two weeks, students learn concrete things about how they work: when they focus best, which work they underestimate, what breaks their focus.
- Judges can see the learning in the data: suggestions tried, and their measured effect.

## Non-goals

- Answering homework questions or writing anything a student could hand in.
- Replacing Blackbaud as the place to read or submit assignments.
- Blocking apps (Screen Time needs the paid Apple account and native work; still undecided).

## Anti-goals

These would count as failure even if everything technically works:

- Talon becomes a chore students do before they can start homework.
- The daily report reads like generic advice ("minimize distractions") and gets skipped.
- The AI states a number or a pattern that isn't true.

## Approaches considered

1. **Hints-first AI tutor (chat).** Rejected: it leaks answers, and judges will ask whether it does the homework.
2. **Student plans, AI critiques.** Rejected: too much typing, and it loses to just using Blackbaud.
3. **AI runs the schedule in the background and teaches through a daily report.** Chosen. The student barely interacts with the AI directly. The teaching happens in a short report built on the student's own numbers, ending in one small experiment for tonight.

## The daily loop

**Competition window (decided).** On weekdays a round runs from 3 pm, or the student's first open after 3 pm, until 8 am the next day. On weekends it starts at 9 am. Results are final at 8 am.

**Kickoff (first open of the round).** The student sees yesterday's results and the daily report. Today's round starts, and the Now/Next card shows what to work on first.

**During the evening.**

- Focus sessions work as in the prototype: timer, pause for offline breaks, the unlock allowance, laptop unlocks from the extension, and auto-finish when the LMS shows the assignment submitted.
- The planner rebuilds the day by itself whenever something changes: a session runs long, a new assignment appears, a calendar event is added. None of this needs the AI.
- A "change plans" button takes a typed request ("practice ran late", "add an hour for the chem test"). The AI turns it into a schedule change. This already exists as the plan-event route.
- The planner's day runs to midnight by default, with a later end available in Settings (decided: students work to midnight and later). Planned time can run past midnight up to the end of the window.

## The daily report (AI role 1)

**What it says, in order:**

1. One thing that went well yesterday.
2. If yesterday had a suggestion: whether the student tried it, and what happened.
3. One concrete thing to try tonight.

**Rules:**

- Code computes every number: focus minutes, estimate vs. actual, best hour, unlocks, sessions finished. The model only writes the sentences. (The current model claimed 1.11 > 1.9.)
- With too little data (the first three days, or a single session), the report says so instead of inventing a pattern.
- Suggestions cover things the student controls: when to start, how often to unlock, splitting a big assignment, when to stop for the night, doing a practice set before a test. If a suggestion changes the schedule, the student accepts it with one tap and the planner applies it.
- Trying the suggestion earns a bonus of about 5% of the day's score, whether or not it works (decided).
- Tone: lead with the win, and never scold.

**Cost and privacy.** One model call per student per day. It receives only the computed numbers, with no assignment text and no calendar event titles.

## Scheduling and difficulty (AI role 2)

- The planner is deterministic code. It orders work by due date and slack, puts hard work in the student's best focus hours, protects meals and sleep, and works around calendar events.
- The AI rates each assignment's difficulty once (D = 0.6 × complexity + 0.4 × volume, per the formulas sheet) and the result is cached. It also handles typed change requests. Nothing else calls the model.

## Competition and scoring

- Keep the teammate's formulas (`mobile/src/data/focus-formulas.ts` and the formulas PDF): predicted time T̂, the focus penalty, per-session scores, and the daily rating adjusted for difficulty. Add the suggestion bonus.
- Everyone is in one group for the mock. In the pitch, groups would be randomized daily.
- Honor system: a locked or off phone counts as focused time. Talon can't see phone use outside the app, so it never scores that time as wasted.

## Calendar

Talon reads busy time from the phone's calendar (Apple Calendar, including Google and Outlook accounts added to it) and never plans over it. Events stay on the phone. This is built on the prototype but needs a new native build on each phone.

## Constraints

- **Event rules:** product code is rebuilt from December 20 to 27. Generic libraries extracted before then (LMS client, AI call helper, server plumbing, stats helpers, scheduling engine, UI kit, test tools) are disclosed as pre-existing.
- **API cost:** the team pays per token. Budget about one report per student per day, plus change requests and one difficulty rating per assignment.
- **Devices:** free Apple signing allows 3 iPhones. Wider testing needs the paid developer account (planned) or the web build.
- **Model reliability:** the model never does arithmetic that reaches the student.

## Open questions

1. **Study guides:** keep them as practice sets the daily report suggests before a test, or drop them?
2. **Weekday work before 3 pm** (study hall, free periods): does it count for the round?
3. **Score exploit:** T̂ comes partly from the student's own history, so working slowly early makes later targets easier. Watch for it in the mock.
4. **Screen Time blocking:** depends on the paid Apple account.

## Left to the builders

- UI design (starting December 17).
- The report prompt's wording, and the exact list of computed numbers it receives.
- How the kickoff screen shows yesterday's results and the report.
