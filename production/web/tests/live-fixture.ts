// The live helper with pretend school accounts, sign-in windows and model, for the browser test.
import { resolve } from "node:path";
import { startLiveServer, type SessionStore } from "../../server/live/server.ts";

const FACT = "An acid gives away a proton when it reacts with a base.";
const TEXT = `Read this page and take notes on it. ${FACT} ${"The class will go over each example together on the board after everyone has read it. ".repeat(12)}`;
const homework = [
  ["corvus:1", "Acids reading", "Chemistry", "2026-12-22", "08:00", TEXT],
  ["corvus:2", "Map quiz practice", "History", "2026-12-23", "08:00", "Label the rivers."],
  ["corvus:4", "Goggles form", "Chemistry", "2026-12-21", "23:59", "Get it signed."],
  ["corvus:3", "Late worksheet", "Mathematics", "2026-12-20", "08:00", "Finish page 4."],
].map(([id, title, course, date, time, instructions]) => ({
  id: id!,
  title: title!,
  course: course!,
  source: "corvus",
  status: "open",
  due: { date: date!, time: time! },
  instructions: instructions!,
}));

let google = false;
let saved: Awaited<ReturnType<SessionStore["read"]>>;
const server = await startLiveServer({
  port: Number(process.env.PORT),
  gateway: "https://school.test",
  teamCode: "code",
  session: {
    read: async () => saved,
    save: async (v) => void (saved = v),
    clear: async () => void (saved = undefined),
  },
  openSignIn: () => ({
    result: Bun.sleep(300).then(() => ({ kind: "callback", url: "https://callback.test" })),
    close() {},
  }),
  classroom: {
    ready: async () => true,
    linked: async () => google,
    signIn: () => ({ done: Bun.sleep(300).then(() => (google = true)), cancel() {} }),
    read: async () => ({
      assignments: [
        {
          id: "merlin:1",
          title: "Vocabulary list",
          course: "Latin",
          source: "Google Classroom",
          status: "open",
          due: { date: "2026-12-22", time: "08:00" },
        },
      ],
      announcements: [],
      materials: [],
    }),
    signOut: async () => void (google = false),
  },
  fetchFn: async (input) => {
    if (input.endsWith("/start")) return Response.json({ url: "https://login.test", attempt: "a" });
    if (input.endsWith("/finish"))
      return Response.json({ session: "session", renewal: "renewal", instance: "school" });
    return Response.json({
      sources: [{ id: "corvus", name: "Blackbaud", ok: true }],
      assignments: homework,
      announcements: [],
      materials: [{ id: "m1", course: "Studio Art", title: "Color wheel" }],
    });
  },
  ai: {
    rater: async () => null,
    propose: async () => [],
    generate: async ({ source }) => [
      {
        id: "q1",
        topic: "acids",
        sourceId: source.id,
        sourceSentence: FACT,
        question: "What leaves an acid in this kind of reaction?",
        choices: ["A proton", "A neutron", "A crystal", "A magnet"],
        rightChoice: 0,
        explanation: "The acid is the proton donor.",
      },
    ],
  },
  webRoot: resolve(import.meta.dirname, "../dist"),
});
console.log(server.url);
