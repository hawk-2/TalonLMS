# Talon kickoff

Written Saturday, December 19, 2026, for the ForgeHacks build (AI + Education track). Deadline: **Sunday, December 27, noon ET.**

This is a proposal for the team to review. Nothing has been taken down, deleted or extracted yet.

1. [Answer these first](#1-answer-these-first)
2. [Contest facts](#2-contest-facts)
3. [Problems to solve](#3-problems-to-solve)
4. [What we're building](#4-what-were-building)
5. [Teardown and libraries](#5-teardown-and-libraries)
6. [Hawk and startup screen](#6-hawk-and-startup-screen)
7. [Demo video](#7-demo-video) and [schedule](#schedule)
8. [Product decisions already made](#8-product-decisions-already-made)

## 1. Answer these first

1. **When does event code start to count?** The sources disagree. [forgehacks.dev](https://www.forgehacks.dev/) says "Dec 19, hacking starts." The [Devpost rules](https://forgehacks-december-2026.devpost.com/rules) say the submission period starts December 20 at noon ET. Ask in the ForgeHacks Discord. Until someone answers, write no product code before noon ET on December 20. Libraries, design, the hawk and the video script are safe to do now, and get disclosed.
2. **Who made the hawk model?** It was imported from `birb.stl`, which was downloaded from a Discord link. If a teammate made it, credit them. If it came from somewhere else, check that its license allows this use.
3. **What's the new visual style?** See part 4 for a proposal.
4. **Does "take everything down" include the live site and server?** Recommended: no. Remove the old product code from `main` and leave the live services up until the new app replaces them.
5. **Who does what, and who's away for Christmas?** The build week includes December 24 and 25.
6. **Which AI video tools and what budget?** See part 7.

## 2. Contest facts

These came from search results and forgehacks.dev. Devpost blocks automated reading, so **open the rules page yourself and check anything marked (check).**

- Submissions close December 27, noon ET. Judging runs December 28 to January 2. Winners are announced January 3.
- Teams have 1 to 4 students.
- A submission needs a track, a public demo video and code. The video is **3 minutes or less**, on YouTube, Vimeo or similar, and shows the problem and how the project works. A submission missing the video or code isn't judged. (check)
- Criteria are weighted equally. Three are known: Real-World Impact & Relevance (it must fit the track), Innovation & Creativity, and Execution & Completeness, which includes **how much was built during the event**. There may be more. (check)
- Earlier work is allowed only if the submission says clearly what was added during the event.
- AI + Education is described as "Tools that help people learn, teach or study."
- No rule about AI-generated code or video turned up. (check)

October's AI + Education winner was StudyMate, according to forgehacks.dev. First, second and third overall were Prakira, Aquapulse and PayZen. I couldn't find their videos. Watch them in the October gallery before writing ours, and note the length, the first 20 seconds and how much real product they show.

[A review of 81 judged winners at nine other Devpost hackathons](https://dev.to/arknetdigital/we-read-all-91-winning-projects-from-9-devpost-hackathons-here-is-what-they-had-in-common-4ada) found that 98% embedded a demo video, 75% had a live link and 81% linked a repo. The median write-up was about 1,200 words. It studied winners only, so it can't show what causes a win.

## 3. Problems to solve

### The teaching problems

These are the seven points from the outside review, checked against the code on December 19.

**1. The student can follow the plan passively.** Talon estimates, schedules and suggests. The student never makes an estimate, compares it with what happened, or tries again on similar work. A better schedule shows that Talon adapted, and the pitch has to show that the student learned a skill.

- _Checked:_ true, and the cause of most of the others. Tonight shows "50 min, until 5:50 pm" before the student has thought about it.
- _Fix:_ the guess loop in part 4.

**2. There's no evidence that students improve.** The survey asks whether Talon's estimates were close, which measures the app.

- _Checked:_ true, and there's no pilot data at all, because the December 16 mock was cancelled.
- _Fix:_ record the student's own guesses, made before they see Talon's, and compare early guesses with later ones on similar work.

**3. Morning feedback can feel generic.** The teaching moment connects what I expected, what happened and what I'll do differently.

- _Checked:_ half true. Some suggestions use the student's numbers ("It had 3 of your 4 unlocks"). "Start 20 minutes earlier tonight" could be for anyone.
- _Fix:_ build every report around one of the student's own guesses.

**4. Bad inputs can teach the wrong lesson.** Sparse descriptions give rough estimates, and session time depends on what gets logged.

- _Checked:_ true, and it breaks our own rule. `docs/design.md` says no pattern claims in the first three days or from one session. `suggestions.ts` only asks for two sessions in one night.
- _Fix:_ no pattern claim until there are three finished, comparable assignments. Leave out interrupted and abandoned sessions. When a description is thin, say so.

**5. The leaderboard can pull attention to the score.**

- _Checked:_ overstated. Competition is why students come back, so it stays.
- _Fix:_ measure learning separately. Reward making a guess, never an accurate one, or students will run the timer until it matches.

**6. First-use friction can hide the value.** School sign-in, missing history and simulated preview data all get in the way.

- _Checked:_ true.
- _Fix:_ sample mode (next section). Label sample records as samples.

**7. It could read as another AI planner.** Sync, scheduling and timers are familiar, and they existed before the event.

- _Checked:_ true today.
- _Fix:_ make the guess loop the main event-week feature and the center of the video.

### Problems the review missed

**8. Judges can't get in.** They have no Blackbaud account and no team code, and free Apple signing allows only 3 iPhones. The web link has to open straight into a working sample with no sign-in. This is the most important product requirement after the guess loop.

**9. School is probably out for most of the build week.** Blackbaud may have little or no homework due, so testers would have nothing to time. Talon has no way to add your own task. It needs one, for reading, practice sets, chores or college essays.

**10. The "tried it" check is wrong for "give this class more time."**

- Accepting it adds minutes to the plan (`evening.ts`, `planningMinutes(...) + override.more`).
- The check reads `plannedMinutes`, which is set from the scoring target `t0` and doesn't include those minutes. It also takes the highest value from any class, when the advice was about one.
- So a student can follow the advice and get no credit, or get the 5% bonus because a harder assignment came along.

**11. The report can compare against a number the student never saw.** For the same reason, "over by 12 minutes" is measured against the scoring target, while Tonight shows the planning estimate. The rebuild should store exactly what was on screen when the session started.

**12. The phone and web each have their own copy of the product logic.** `mobile/src/data/focus-store.tsx` (914 lines) and `web/src/focus-store.ts` (884 lines) do much the same job. Every feature gets built twice.

**13. Never tested:** a real Blackbaud sign-in on the new web or desktop app, saving a display name on the live server, and the newest shared drawing code on a phone.

**14. Some error messages are written for developers,** such as "Gateway answered 502."

## 4. What we're building

**One sentence:** Talon teaches students to judge how long their work will take, by having them guess first and showing them what happened.

### The guess loop

1. **Start.** "How long will this take?" with four one-tap choices. Talon's estimate stays hidden everywhere on screen until they answer, including the plan's end time.
2. **Work.** The timer runs as it does now.
3. **Finish.** "You guessed 30. It took 48. Talon thought 45." Then one tap for why: harder than it looked, got distracted, missed a step, or about right.
4. **Next similar assignment.** Before they guess: "Your last three lab guesses were about 40% low."
5. **Proof.** A chart of how far off each guess was, from first to latest.

That's two taps per assignment. The team rejected "the student plans by hand" because of the typing, so keep it to taps.

**Where the AI does the teaching.** It reads the assignment to decide which past work is comparable, and after a big miss it points to the part of the instructions that predicted the extra time ("error analysis" usually means a second pass). Code computes every number. The model only writes the words.

**Rules**

- Store the guess, Talon's estimate, the actual minutes, the reason and the assignment type. Save Talon's estimate at the moment of the guess.
- Error = |guess − actual| ÷ actual. Show the median, and say how many assignments it covers.
- For work split into parts, compare the first guess with the total time.
- A week with a few testers can't prove that students improve. Show each tester's results and the count, and say so in the video.

### Keep, cut, defer

- **Must have:** the guess loop, sample mode on the web with no sign-in, adding your own task, Tonight, the timer, and a morning report built on guesses.
- **Keep if time allows:** Blackbaud import, the leaderboard, the startup animation on the phone.
- **Defer:** desktop, the Chrome extension, travel times, Google Classroom, the survey, study guides.
- **Never:** chat, or anything that writes homework. A tester's first request to the old chat was a 20-line poem.

### New look (proposal)

Let the low-poly hawk set the style: flat facets, hard edges, a few solid colors, real 3D light. The current look is a night gradient with stars, gold pill buttons, and large rounded cards, which are common in AI-made apps. Choose one reference image and a palette of about five colors before building any screen. Then write it down as `design.md` so every page follows it.

Whatever the style is, keep these from user feedback: no more than three water towers or similar props, bottom tabs that run along the edge, full assignment titles, no boxes around Settings groups.

### Architecture

- Put product logic in one shared TypeScript package with no React or Lit in it. The phone and web both use it. This fixes problem 12.
- Sample data goes through the same code as real data. Only the source differs.
- Make the clock replaceable everywhere, so tests and the video can jump to 8 am.

## 5. Teardown and libraries

### Teardown, in this order

1. Tag the current `main` (`9e3ddd1`) as `prototype-final` and push the tag. The existing `prototype` branch is from December 17 and is **not** the latest prototype.
2. Record the prototype's screens now. The footage is useful for the "before" part of the write-up.
3. Extract the libraries below into `packages/`, each with its own tests. The prototype keeps working while this happens.
4. At the confirmed start time, run `git tag -a event-start -m "ForgeHacks build starts"` and push it.
5. Remove the old product code from `main` in one commit. Everything stays recoverable from `prototype-final`.
6. Build the new app.

`main` is shared, so tell the teammates before step 5. Pushing tags and the removal commit needs the user's yes.

**Don't remove or reset:** `mobile/.env.local` and `mobile/ios/` (git ignores both, so git can't restore them), the Fly app, its volume, its secrets, its Postgres and Redis data, the Vercel project, or the Expo project.

### Libraries

Everything here is pre-event work and gets listed on Devpost. Keep it generic: no Talon scoring, prompts or screens. Judges score how much was built during the event, so the teaching loop must not end up in here.

| Package         | Take from                                                                                                                                                          | Cut first                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `lms-client`    | `mobile/src/data/{account,snapshot,web-sign-in,submission,refresh,connection-*}.ts`, `mobile/lmspec/`, `server/gateway/{map,assignment-operations,grpc-proxy}.mjs` | `account.ts` imports the chat files. `snapshot.ts` imports demo data, the old planner and `intelligence.ts`.  |
| `gateway-kit`   | `server/gateway/{handler,http-server,authorization,cloud-storage}.mjs`                                                                                             | Talon's routes are mixed into `handler.mjs`.                                                                  |
| `ai-call`       | The request, retry, limit and cache code in `server/gateway/{ai,focus-ai}.mjs`                                                                                     | Every prompt, and the tutor.                                                                                  |
| `scheduler`     | `mobile/src/data/{plan-engine,calendar-spans,logic}.ts`                                                                                                            | `focus-types.ts`, `intelligence.ts` and `travel.ts`. This is the most borderline one, so describe it plainly. |
| `stats`         | `fitPersonal` and the blend in `mobile/src/data/focus-formulas.ts`                                                                                                 | Scoring constants.                                                                                            |
| `ui-motion`     | `mobile/src/components/motion/*`, `haptics.ts`                                                                                                                     | Color tokens, if the style changes.                                                                           |
| `device`        | `mobile/src/data/{device-calendar,use-calendar,secure}.ts`                                                                                                         | Account types in `secure.ts`.                                                                                 |
| `release-tools` | `tools/*`, `mobile/scripts/publish-update.sh`                                                                                                                      | Nothing.                                                                                                      |

Start with `lms-client`, `gateway-kit` and `ai-call`. Skip any package the new app doesn't need.

**Rewrite during the event:** sessions, scoring, rounds, the leaderboard, suggestions, reports, stores, sample data and every screen.

**Drop for good:** all chat code (`chat*.ts`, `diagram-layout.ts`, `old-chats.ts`, `blocks.ts`, and the server's `class-tools.mjs`, `topic-match.mjs`, `blocks.mjs` and `/api/ai/chat`), the old planner and `intelligence.ts`, and the old web demo `web/src/app.ts`.

When a package lands, add it to `WEB_INPUTS` in `BUILD.bazel`, or CI won't see it.

### Disclosure draft for Devpost

> Before the event we built a prototype to learn what students needed. We then removed its product code and rebuilt the app during ForgeHacks. These libraries came from the prototype: [list]. Everything else, including the guess loop, was built after the `event-start` tag. You can compare the two in the repo.

Use this only if it's still true at the end.

## 6. Hawk and startup screen

**Files:** `~/Personal Projects/Misc/Blender Projects/hawk.blend` and `hawk-wing-fix.blend`. As of December 19 at 1:19 pm they were **byte-for-byte the same**, so the wing fix hadn't been saved yet. Blender 5.0.1 is installed.

**What's in it:** one mesh named `birb`, with 811 points and 1,610 triangles. It's watertight, nearly symmetrical, about 3.1 units across, and light enough for a phone or browser. It has no materials, UVs, bones or animation.

**Fix the shape before rigging.** Changing the mesh afterward means redoing the weights.

- It reads as a songbird. The pointed crest and narrow body look like a cardinal or jay. Remove the crest, shorten the neck, deepen the hooked beak and widen the chest.
- The wing feathers look like fingers. Make the wings longer and broader, with the split feathers only at the tips.
- The tail is a thin spike. Make it a wide fan, since that's what people recognize on a red-tailed hawk.
- The legs hang straight down. Tuck them for flight.

**Rig:** root, body, neck, head, tail, then three bones per wing (shoulder, elbow, tip) and one per leg. Rig one side and mirror it.

**Animations:** perched idle, take off, flap (looping), glide (looping), land.

**Startup, 1.5 seconds at most:** the hawk is perched on a dark screen, looks at you, drops and flaps once, then flies past the camera and the app is there. It must never delay the app. A tap skips it, and reduced motion shows a still frame.

**How to play it:** render it in Blender and ship it as an animated WebP through `expo-image`, which the app already has. That avoids a live 3D engine on the phone. The first frame must match the native splash image. Test this on a real phone early. On the web, export a `.glb` and use three.js if the hawk should react to anything. Otherwise use the same render.

The same renders open the video and cover its transitions. If the rig isn't working by the end of December 22, ship the glide pose with camera movement.

## 7. Demo video

Aim for 2:20 to 2:40, under the 3-minute limit. Show the product doing the job in the first 20 seconds.

| Time | Shot                                                                       | Point                                 |
| ---- | -------------------------------------------------------------------------- | ------------------------------------- |
| 0:00 | A student says "this'll take 30 minutes." The clock shows 48.              | The problem                           |
| 0:12 | Hawk startup, then Tonight                                                 | The name and the one-sentence promise |
| 0:25 | Guess, work, finish, on a real phone                                       | The loop, uncut                       |
| 0:55 | "You guessed 30. It took 48." and the reason tap                           | The teaching moment                   |
| 1:15 | The next similar assignment, with their pattern shown first                | They apply it                         |
| 1:35 | Each tester's guess error, first to latest, with the count on screen       | Evidence                              |
| 1:55 | How it works: what code computes, what the AI reads, what it refuses to do | Trust                                 |
| 2:15 | Leaderboard, and what we built this week                                   | Why they return, and event work       |
| 2:30 | Link, repo, hawk                                                           | Where to try it                       |

### Tools

- **Phone footage:** plug in the iPhone and record with QuickTime. For the simulator, use `xcrun simctl io booted recordVideo file.mov`.
- **Web footage:** Playwright can record a scripted run, so a retake is one command.
- **Editing:** [Remotion](https://www.remotion.dev/docs/license/faq) builds videos from React code, so an AI can edit the cut, captions and charts with you. It's free for individuals and teams of up to 3 people. **Check this if the team has 4.**
- **Hawk shots:** render them in Blender. They'll match the app, and they won't look like stock AI video.
- **AI voice, music or background shots:** optional, and not chosen yet. A student's real voice fits this pitch better than a generated one.
- `ffmpeg` isn't installed. Remotion can export without it, but you'll probably want it for trimming.

**Rules for AI in the video:** never generate or fake product footage, results or testers. Label sample data on screen. Say in the write-up what was AI-generated.

### What the app needs for filming

Build this on day one, since judges use the same thing as sample mode.

- A link that opens the sample with no sign-in
- A clock you can set and speed up, so 48 minutes takes two seconds
- A reset that returns to the same starting point every time
- No real names, school records, team code or notifications on screen

### Schedule

| Day    | Work                                                                                           | Done when                                             |
| ------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Sat 19 | Part 1 answers, tag the prototype, record old screens, extract libraries, fix the hawk's shape | The libraries pass their own tests                    |
| Sun 20 | From noon: `event-start`, teardown, shared logic for the guess loop                            | Guess, finish and compare pass tests                  |
| Mon 21 | The loop on the web, sample mode, adding your own task                                         | **A stranger can finish the loop from a link**        |
| Tue 22 | The phone app, hawk rig and animations, testers start                                          | Testers have logged their first guesses               |
| Wed 23 | Morning report, startup animation, Blackbaud import                                            | One real sign-in works                                |
| Thu 24 | Leaderboard, error states, rough cut of the video                                              | **Features stop here**                                |
| Fri 25 | Off, or catch up                                                                               | Testers keep logging                                  |
| Sat 26 | Final recording, evidence chart, write-up, full test on a phone                                | The video is public and the Devpost draft is complete |
| Sun 27 | Submit by 9 am                                                                                 | Submitted 3 hours early                               |

If time runs short, cut in this order: leaderboard, Blackbaud import, phone startup animation. Never cut the guess loop, sample mode or the video.

## 8. Product decisions already made

- A round runs from 3 pm to 8 am the next day, and from 9 am on weekends. Many students work past midnight.
- A locked or off phone counts as focused. Talon never scores time outside the app as waste.
- Breaks and unlocks are on the honor system. Blocking apps needs the paid Apple account.
- Trying the morning suggestion earns about 5%.
- The report leads with a win and never scolds.
- Full background: `docs/design.md` and `docs/changes.md`. API routes: `docs/focus-api.md`.
