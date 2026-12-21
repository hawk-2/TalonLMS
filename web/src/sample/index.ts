import { readState, type Assignment, type Question, type State } from "../core/records/index.ts";
import { SettableClock, type Clock } from "../core/clock/index.ts";

const chemistry = `A titration is a way to find the concentration of a solution by reacting it with another solution whose concentration is known. The solution with the known concentration is called the titrant, and it is added gradually from a burette. The solution being tested sits in a flask beneath the burette. Before adding titrant, a student records the initial burette reading at eye level to reduce reading errors. The flask can be swirled throughout the experiment so that each drop mixes with the sample.

In an acid-base titration, the acid and base react in a predictable ratio. The equivalence point occurs when the reacting amounts match that ratio. An indicator changes color over a small range of conditions, giving a visible endpoint. The endpoint is an observation, while the equivalence point describes the chemical relationship. A well-chosen indicator changes color close to the equivalence point. Near the endpoint, titrant should be added drop by drop because one extra drop can change the result.

The volume delivered equals the final burette reading minus the initial reading. Concentration and delivered volume can be used to calculate the amount of titrant added. The balanced reaction then relates that amount to the amount in the sample. For a one-to-one reaction, equal amounts of acid and base react at equivalence. For other reactions, the coefficients in the balanced equation give the appropriate ratio.

Students often repeat a titration until their measured volumes are close to one another. A rough first trial can show where the endpoint is likely to occur. Later trials can proceed quickly at first and slowly near that point. Rinsing the burette with the titrant avoids diluting it with leftover water. A clean flask matters too, but a little distilled water in the flask does not change the amount of sample already measured. Careful records make it possible to compare trials and explain an unexpected result.`;
const history = `In the invented port city of Marrowick, the river was the main route for moving grain and cloth. During the early years of the council, merchants paid fees at a single riverside gate. Those fees funded repairs to the wooden docks and the road leading to the market. Farmers from nearby villages argued that the fees fell most heavily on people bringing small loads. Merchants replied that a maintained dock benefited everyone who traded there.

A series of floods damaged the old gate and made the dispute harder to ignore. The council proposed replacing it with two smaller collection points upstream. Supporters said that spreading traffic across the river would reduce crowding. Opponents worried that two gates would give officials more chances to charge unfairly. The council invited village representatives to a public meeting before making a final decision.

At the meeting, a boat builder suggested a different approach: charge according to the size of each load. A written schedule would show the fee for each category. The proposal also called for a public ledger recording the money collected and the repairs paid for. Village representatives supported the ledger because anyone could compare the promises with the spending. Some merchants objected that weighing every load would slow trade.

The council adopted the schedule for a trial season and appointed a clerk to keep the ledger. At the end of the season, the clerk reported that dock repairs had continued and waiting times had increased on market days. The council responded by adding another weighing station rather than returning to a single flat fee. The surviving minutes describe the compromise but do not record every trader's opinion.

This example shows how a public policy can change through argument, evidence, and revision. It also illustrates the limits of a council record as historical evidence. The minutes reveal what officials chose to write down, not everything that people thought or experienced.`;
const stamp = (day: string, time: string) => `${day}T${time}:00-05:00`;
const today = "2026-12-20";
const assignments: Assignment[] = [
  {
    id: "chem-reading",
    title: "Titration reading",
    course: "Chemistry",
    type: "reading",
    dueAt: stamp("2026-12-21", "09:00"),
    instructions: chemistry,
    schoolStatus: "assigned",
    source: "sample",
  },
  {
    id: "history-reading",
    title: "The Marrowick river fees",
    course: "History",
    type: "reading",
    dueAt: stamp("2026-12-21", "10:00"),
    instructions: history,
    schoolStatus: "assigned",
    source: "sample",
  },
  {
    id: "algebra",
    title: "Quadratic methods",
    course: "Mathematics",
    type: "practice",
    dueAt: stamp("2026-12-21", "11:00"),
    instructions:
      "Work through six quadratic equations using factoring or the quadratic formula. Show each step and check two solutions by substitution. Explain which method you chose for the final problem and why.",
    schoolStatus: "assigned",
    source: "sample",
  },
  {
    id: "literature",
    title: "Character and setting",
    course: "Literature",
    type: "writing",
    dueAt: stamp("2026-12-22", "09:00"),
    instructions:
      "Choose a scene from the class story and write a short response about how its setting shapes a character’s decision. Include two details from the scene and explain how each supports your interpretation.",
    schoolStatus: "assigned",
    source: "sample",
  },
  {
    id: "spanish",
    title: "A weekend account",
    course: "Spanish",
    type: "writing",
    dueAt: stamp("2026-12-21", "13:00"),
    instructions:
      "Write eight sentences describing an invented weekend using the past tense. Include at least three different verbs, a time expression, and one sentence explaining how the speaker felt.",
    schoolStatus: "assigned",
    source: "sample",
  },
];
const makeQuestion = (
  id: string,
  topic: string,
  sourceId: string,
  sourceSentence: string,
  question: string,
  choices: Question["choices"],
  rightChoice: number,
  explanation: string,
): Question => ({
  id,
  topic,
  sourceId,
  sourceSentence,
  question,
  choices,
  rightChoice,
  explanation,
});
const questions: Question[] = [
  makeQuestion(
    "chem-q1",
    "titration",
    "source-chem",
    "The equivalence point occurs when the reacting amounts match that ratio.",
    "What defines the equivalence point?",
    [
      "Reacting amounts match the required ratio",
      "The flask becomes empty",
      "The burette starts at zero",
      "The indicator is added",
    ],
    0,
    "Equivalence depends on the reaction ratio.",
  ),
  makeQuestion(
    "chem-q2",
    "titration",
    "source-chem",
    "The volume delivered equals the final burette reading minus the initial reading.",
    "How is delivered volume found?",
    [
      "Add the readings",
      "Subtract the initial reading from the final reading",
      "Divide the initial reading by two",
      "Use the flask volume alone",
    ],
    1,
    "The difference gives the volume delivered.",
  ),
  makeQuestion(
    "chem-q3",
    "titration",
    "source-chem",
    "Near the endpoint, titrant should be added drop by drop because one extra drop can change the result.",
    "Why add drops slowly near the endpoint?",
    [
      "To warm the sample",
      "To prevent evaporation",
      "An extra drop can change the result",
      "To change the reaction ratio",
    ],
    2,
    "A single extra drop can affect the result.",
  ),
  makeQuestion(
    "history-q1",
    "river fees",
    "source-history",
    "Those fees funded repairs to the wooden docks and the road leading to the market.",
    "What did the original fees fund?",
    ["A new palace", "Dock and road repairs", "A school library", "A city wall"],
    1,
    "The fees paid for repairs to trade infrastructure.",
  ),
  makeQuestion(
    "history-q2",
    "public records",
    "source-history",
    "The proposal also called for a public ledger recording the money collected and the repairs paid for.",
    "What would the proposed ledger record?",
    [
      "Rainfall and harvests",
      "Names of every traveler",
      "Collections and repair spending",
      "Only the merchants’ objections",
    ],
    2,
    "The ledger connected collections with repair spending.",
  ),
  makeQuestion(
    "history-q3",
    "historical evidence",
    "source-history",
    "The minutes reveal what officials chose to write down, not everything that people thought or experienced.",
    "What is one limit of the council minutes?",
    [
      "They contain every private opinion",
      "They cannot show any council decision",
      "They only describe weather",
      "They omit thoughts and experiences officials did not record",
    ],
    3,
    "Official records do not capture every person’s experience.",
  ),
];
const earlier = [
  "2026-11-22",
  "2026-11-29",
  "2026-12-06",
  "2026-11-25",
  "2026-12-02",
  "2026-12-09",
].map((day, i) => {
  const course = i < 3 ? "Chemistry" : ["History", "Mathematics", "Literature"][i - 3]!;
  const assignment: Assignment = {
    id: `past-${i + 1}`,
    title:
      i < 3
        ? ["Atoms and bonds", "Reaction rates", "Acids and bases"][i]!
        : ["Trade routes", "Linear equations", "Narrator and setting"][i - 3]!,
    course,
    type: i < 3 ? "reading" : ["reading", "practice", "writing"][i - 3]!,
    dueAt: stamp(day, "20:00"),
    instructions:
      "Read the class material carefully, identify the main ideas, and explain how the examples support them.",
    schoolStatus: "submitted",
    source: "sample",
  };
  return {
    assignmentId: assignment.id,
    assignment,
    reportedMinutes: [35, 40, 45, 30, 35, 40][i]!,
    doneAt: stamp(day, "19:00"),
    schoolSubmittedAt: stamp(day, "19:30"),
  };
});
export type Scene = "planning" | "block-ending" | "quiz" | "next-day";
export const SCENES: Readonly<Record<Scene, string>> = Object.freeze({
  planning: stamp(today, "15:00"),
  "block-ending": stamp(today, "16:44"),
  quiz: stamp(today, "19:30"),
  "next-day": stamp("2026-12-21", "15:00"),
});
export function sceneLink(scene: Scene): string {
  return `?scene=${encodeURIComponent(scene)}`;
}
export function sceneFromLink(url: string): Scene | null {
  const scene = new URL(url, "https://sample.invalid").searchParams.get("scene");
  return scene !== null && Object.hasOwn(SCENES, scene) ? (scene as Scene) : null;
}
/** Each call creates an independent, validated sample. */
export function sampleState(scene: Scene = "planning"): State {
  const state = readState({
    assignments,
    estimates: [],
    fixedEvents: [
      { id: "dinner", title: "Dinner", start: stamp(today, "18:00"), end: stamp(today, "18:30") },
      {
        id: "music",
        title: "Music practice",
        start: stamp(today, "17:30"),
        end: stamp(today, "18:00"),
      },
    ],
    goal: {
      course: "Chemistry",
      difficulty: "I have trouble connecting the steps of a lab to what the results mean.",
    },
    sources: [
      { id: "source-chem", assignmentId: "chem-reading", kind: "assignment", text: chemistry },
      { id: "source-history", assignmentId: "history-reading", kind: "assignment", text: history },
    ],
    questions,
    finishedWork: earlier,
  });
  if (scene !== "planning") {
    state.estimates = assignments.map((a, i) => ({
      assignmentId: a.id,
      guessMinutes: 40,
      guessSetAt: stamp(today, "15:05"),
      talonMinutes: 45,
      reason: "A reading or practice session with time to check the work.",
      talonSetAt: stamp(today, "15:06"),
      finalMinutes: 45,
      finalSetAt: stamp(today, "15:07"),
    }));
    const blocks = [
      {
        id: "block-chem",
        kind: "homework" as const,
        assignmentId: "chem-reading",
        start: stamp(today, "16:00"),
        end: stamp(today, "16:45"),
        locked: false,
        state: scene === "block-ending" ? ("running" as const) : ("done" as const),
      },
      {
        id: "block-history",
        kind: "homework" as const,
        assignmentId: "history-reading",
        start: stamp(today, "16:45"),
        end: stamp(today, "17:30"),
        locked: false,
        state: scene === "block-ending" ? ("planned" as const) : ("done" as const),
      },
    ];
    state.flights = [
      {
        roundId: "sample-round",
        stopTime: stamp("2026-12-21", "08:00"),
        blocks,
        breaks: [],
        confirmedAt: stamp(today, "15:30"),
        confirmedPlan: {
          blocks: structuredClone(blocks.map((b) => ({ ...b, state: "planned" as const }))),
          breaks: [],
        },
      },
    ];
  }
  if (scene === "next-day") {
    state.quizAttempts = [
      {
        flightId: "sample-round",
        questions: structuredClone(questions),
        answers: [1, 1, 2, 1, 2, 3],
        takenAt: stamp(today, "19:30"),
        skipped: false,
      },
    ];
    state.topics = [
      {
        course: "Chemistry",
        name: "titration",
        history: [{ askedAt: stamp(today, "19:30"), correct: false }],
      },
    ];
    state.flights.push({
      roundId: "sample-next-round",
      stopTime: stamp("2026-12-22", "08:00"),
      blocks: [
        {
          id: "review-titration",
          kind: "review",
          topic: "titration",
          start: stamp("2026-12-21", "15:30"),
          end: stamp("2026-12-21", "15:40"),
          locked: false,
          state: "planned",
        },
      ],
      breaks: [],
    });
  }
  return readState(state);
}
export function openScene(scene: Scene, source?: Clock): { state: State; clock: SettableClock } {
  return { state: sampleState(scene), clock: new SettableClock(SCENES[scene], source) };
}
