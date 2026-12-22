// Starts the estimate server for development. Settings come from the environment:
// MODEL_KEY for the model (optional: without it every estimate is the fixed one) and
// ESTIMATE_MODEL for the model's name.
import { createRater, DEFAULT_ESTIMATE_MODEL } from "./rate.ts";
import { startEstimateServer } from "./server.ts";

const port = Number(process.env.PORT) || 4187;
const server = await startEstimateServer({
  rater: createRater({
    apiKey: process.env.MODEL_KEY,
    model: process.env.ESTIMATE_MODEL ?? DEFAULT_ESTIMATE_MODEL,
  }),
});
// The address only. Never a key, a request or a reply.
console.log(`Estimates listening on ${server.url}`);
