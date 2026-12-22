// Starts the model service. MODEL_KEY is the provider key; AI_ORIGINS lists the sites that use it.
import { createGatewayServer } from "@hawk/gateway-kit";
import { createRater, DEFAULT_ESTIMATE_MODEL } from "../estimates/rate.ts";
import { createQuestionGenerator, DEFAULT_QUIZ_MODEL } from "../quiz/generate.ts";
import { createProposer } from "../test-dates/propose.ts";
import { aiHandler } from "./service.ts";

const apiKey = process.env.MODEL_KEY;
if (!apiKey) throw new Error("MODEL_KEY is not set.");
const server = createGatewayServer(
  aiHandler(
    {
      rater: createRater({
        apiKey,
        model: process.env.ESTIMATE_MODEL ?? DEFAULT_ESTIMATE_MODEL,
        burst: 60,
      }),
      generate: createQuestionGenerator({
        apiKey,
        model: process.env.QUIZ_MODEL ?? DEFAULT_QUIZ_MODEL,
      }),
      propose: createProposer({ apiKey, model: process.env.TEST_DATE_MODEL }),
    },
    (process.env.AI_ORIGINS ?? "").split(",").filter(Boolean),
  ),
);
const port = Number(process.env.PORT) || 8080;
server.listen(port, "0.0.0.0", () => console.log(`Model service listening on port ${port}`));
