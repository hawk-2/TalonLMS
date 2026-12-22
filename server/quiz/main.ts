import { createQuestionGenerator, DEFAULT_QUIZ_MODEL } from "./generate.ts";
import { startQuizServer } from "./server.ts";

const server = await startQuizServer({
  port: Number(process.env.PORT) || 4188,
  generate: createQuestionGenerator({
    apiKey: process.env.MODEL_KEY,
    model: process.env.QUIZ_MODEL ?? DEFAULT_QUIZ_MODEL,
  }),
});
console.log(`Quiz listening on ${server.url}`);
