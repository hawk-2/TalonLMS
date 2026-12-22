import { createProposer } from "./propose.ts";
import { startTestDatesServer } from "./server.ts";
const server = await startTestDatesServer({
  propose: createProposer({ apiKey: process.env.MODEL_KEY, model: process.env.TEST_DATE_MODEL }),
  port: Number(process.env.PORT) || 4188,
});
console.log(`Test dates listening on ${server.url}`);
