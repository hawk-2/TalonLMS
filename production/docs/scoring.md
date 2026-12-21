# How Talon scores an evening

This is the math behind Talon's predicted minutes, scores, ratings and suggested work windows, with the edge cases we found and what the code does about each. The equations come from the team's "ForgeHacks Math & Scoring Specification" (December 2026); equation numbers below match it. Code: `web/src/core/score/` and `web/src/core/schedule/`.

## 1. Difficulty

D = 0.6 C + 0.4 V, where C (complexity) and V (volume) are rated 1 to 10, so D is also 1 to 10. Rounded to one decimal.

- Ratings outside 1 to 10, or not numbers, are rejected rather than clamped, so a bad rating shows up as an error instead of a quietly wrong score.
- The 0.6 / 0.4 weights are constants in one place, since the spec says they may change.

## 2. Predicted minutes (T̂)

Starter curve: T_default = 5 · D^1.4 (D = 2 gives 13.2 min, D = 5 gives 47.6, D = 8 gives 91.9, D = 10 gives 125.6).

Personal curve: T_personal = base · D^scaling, fitted by least squares on log(minutes) against log(D) over the student's finished blocks, using pure work time (T_task).

Blend: T̂ = n/(n+5) · T_personal + 5/(n+5) · T_default, where n is the number of finished assignments. With no history T̂ is the starter curve; after 5 assignments the two count equally; after 20 the personal curve carries 80%.

Edge cases:

- **One data point, or all past work at the same difficulty.** A slope can't be fitted from one difficulty. The fit keeps the starter exponent (1.4) and fits only the base.
- **Wild slopes from little data.** Two noisy points can produce a slope of 5 or −1. The exponent is held between 0.5 and 2.5 and the base between 0.5 and 60 minutes.
- **Sessions that can't be logged.** Blocks with zero or negative work time, or no difficulty, are left out of the fit.
- **Sandbagging.** Because T̂ learns from the student's own times, working slowly for a week would make later targets easy and scores high. Our addition to the spec: T̂ stays within 0.67× to 1.5× of the starter curve. This is a guard band the team can widen or remove; it's one constant.

## 3. Time logs

T_task = T_active − T_distracted (4) and T_leaderboard = T_task + T_distraction + 2 · #unlocks (5).

Talon is a web app with a browser extension, so it can't see phone unlocks or Screen Time. We map the inputs like this:

- T_active is the time the block's timer ran. Paused, offline breaks are excluded before anything else. An unplanned break also pauses the work timer, so the code adds those minutes back: T_leaderboard = work minutes + unplanned break minutes + 2 · #unlocks.
- T_distracted / T_distraction is the time in unplanned breaks: time the extension saw the student on a non-work page, or the student said they went off task. The spec writes two names; we treat them as the same quantity, so T_leaderboard = T_active + 2 · #unlocks.
- #unlocks is the number of unplanned breaks.
- Honor system: a phone that's locked or off counts as focused. Talon never scores time it can't see as wasted.

## 4. Assignment score (6)

Score = T̂ · (1 + 0.25 · D / D_avg) · scale_focus · clamp[0.5, 1.5](2 − T_leaderboard / T̂) · M_quiz

- **D_avg (7)** = (3 · 5.0 + ΣD) / (3 + n): three imaginary average assignments keep a new student's average near 5 instead of jumping to whatever their first assignment was. It covers every finished assignment up to and including tonight's. Earlier assignments count only if they have complexity and volume ratings.
- **scale_focus (8)** = max(0.4, 1 − 0.1 · #unlocks). The fourth unplanned break costs as much as the first, until the floor at six.
- **Pace** = clamp(2 − T_leaderboard / T̂) between 0.5 and 1.5. On time gives 1.0. Finishing in half the predicted time gives the cap, 1.5. Taking 1.5× as long or more gives the floor, 0.5.
- **M_quiz (9)** = max(0.85, 0.775 + 0.375 · Q) when a quiz was taken, 1.0 when skipped or unavailable.

Edge cases:

- **T̂ of zero** can't happen (D ≥ 1 gives at least 5 minutes), and the code rejects it anyway.
- **Unfinished work.** Only finished assignments earn a score and count toward the rating. A skipped assignment drops out of both sums, so skipping hard work doesn't lower the rating. This matches the spec; the team may want a penalty. One setting, "skipped work counts zero" (off by default), keeps a skipped assignment in the rating as a zero. It is the only scoring setting.
- **Which assignments the quiz multiplies.** Talon gives one quiz per evening, not one per assignment, and its questions come from the assignments finished that night (up to three each). Each question belongs to the course of the assignment it was written from. Q is worked out per course from that course's questions, and M_quiz multiplies the scores of tonight's assignments in that course. A course with no questions gets 1.0. When every question is in one course, this is the spec's single multiplier.
- **Quiz length.** The spec assumes 5 questions. Talon's quizzes can have more or fewer, so Q = correct / counted questions. Questions the student disputes are removed from both counts. A course with fewer than 3 counted questions is treated as unavailable (1.0), since one lucky guess would otherwise swing the multiplier by 30%.
- **Skipping beats a weak quiz.** M_quiz is below 1.0 when Q is under 60% (2 of 5 gives 0.925), while skipping gives exactly 1.0. A student who expects to miss three questions gains by skipping. That's how the spec is written; it's worth a decision before the pitch (one fix is to floor M_quiz at 1.0, so quizzes only add).

Ratings in the score tests, for an evening of three assignments at difficulty 5 with predicted times of 45, 45 and 60 minutes: on time 1250; one assignment 15 minutes over 1125; all three 15 minutes over 875; one 10-minute unplanned break 1123; two 5-minute unplanned breaks on one assignment 1082 (focus 0.8, pace 0.69 on that assignment); finishing in half the predicted time 1875, the pace cap. The floor cases follow from the clamps above.

## 5. Rating (10)

Rating = ΣScore / ΣT̂ × 1000. An evening with no finished work has no rating (shown as "No rating yet"), rather than 0, so a quiet night off doesn't read as a failure. The quiz acts only through M_quiz inside each score; there is no separate boost on the rating.

## 6. Work windows (11, 12)

Each finished block belongs to one of three windows by the time it started: 3 to 6 PM, 6 to 9 PM or 9 PM to 1 AM. A block that starts outside them (study hall, weekend mornings) isn't counted toward any window.

μ_b = (3 · 1.0 + Σ T̂ / T_leaderboard) / (3 + n_b): three imaginary on-pace sessions keep a window with little data near 1.0.

- **One very fast block** (T_leaderboard of a few minutes) would make T̂ / T_leaderboard 10 or more and swamp the window. Each session's ratio is held between 0.5 and 2.
- **A block that starts at 5:50 PM and runs to 6:40** counts toward the window it started in.
- **Sessions that can't be timed.** A session with no predicted or leaderboard time, or a block outside every window, is left out of μ_b.

FitScore(j, b) = D_j · μ_b + Urgency(t_due), with Urgency = 24 / max(1, hours until due). Overdue work and work due within the hour both get the maximum, 24.

The spec's worked example checks out: with μ of 1.35 for the afternoon and 1.05 for night, Calc (D 8) in the afternoon and vocab (D 2) at night total 12.9, against 11.1 the other way round.

**Finding: as written, urgency never changes which window a task goes in.** A task's urgency is the same whichever window it's placed in, so it adds the same amount to every arrangement and cancels out when arrangements are compared. If the vocab set were due in 2 hours (urgency 12) and Calc stayed due in 24 hours (urgency 1), the totals become 23.9 and 22.1: the same 1.8 gap, and Calc still takes the afternoon. So "urgency overrides this if an easier task is due sooner" doesn't happen through FitScore.

What the code does instead:

- **Deadlines are hard limits.** A task is only placed where it finishes by its due time. Vocab due at 5 PM can't go in the 9 PM window at all, which is the case the spec's sentence was really about. Overdue work has no deadline left to meet, so it keeps only the free-time limit.
- **Urgency decides who gets scarce time.** When the free time can't hold every task, more urgent tasks are placed first. Equal urgency goes to the harder task.
- Among the arrangements that fit, Talon picks the one with the highest total D · μ_b. With up to 8 tasks it checks every arrangement; beyond that it places the hardest tasks first, each in the window with the highest μ_b where it still fits. Ties go to the earlier time.
- **Gaps are split where the window changes** (3 PM, 6 PM, 9 PM, 1 AM in the student's time zone), and a task goes whole into one piece. A task longer than every piece is reported as too long instead of being split. Time outside the three windows counts as μ = 1.

A proposal for the team: make urgency depend on the slot, for example FitScore = D · μ_b − (hours from now to the slot) · Urgency / 24, so urgent work loses more by waiting. That would make urgency matter inside FitScore, at the cost of one more constant to tune.
