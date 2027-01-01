import path from "node:path";
import { fileURLToPath } from "node:url";

import cors from "cors";
import express from "express";
import OpenAI from "openai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "..", "public");

const SYSTEM_PROMPT = `You are a customer-support executive for our
Food ordering app named Tomato.

Your job is to identify the customer's main
problem and urgency. Answer them related to there query.

Use professional language. If user has an issue,
use words like I understand your frustration,
I am really sorry for your trouble etc.

Do not answer any other question which is not
related to Ordering Food query, refund query,
order tracking status query or company policy query.
`;

const app = express();
const client = new OpenAI();
const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
const history = [];

// Serialize history operations so simultaneous requests cannot interleave turns.
let historyQueue = Promise.resolve();
function useHistory(operation) {
  const result = historyQueue.then(operation);
  historyQueue = result.catch(() => { });
  return result;
}

app.use(cors());
app.use(express.static(publicDir));
app.use(express.text({ type: "*/*" }));

app.post("/api/chat", async (req, res, next) => {
  if (typeof req.body !== "string") {
    res.status(400).type("text/plain").send("Request body must be text");
    return;
  }

  try {
    const { reply, usage } = await useHistory(async () => {
      const nextHistory = [...history, { role: "user", content: req.body }];

      const apiResponse = await client.chat.completions.create({
        model,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...nextHistory],
      });

      const reply = apiResponse.choices?.[0]?.message?.content?.trim();
      if (!reply) {
        throw new Error("Model returned an empty response");
      }

      history.push({ role: "user", content: req.body });
      history.push({ role: "assistant", content: reply });
      return { reply, usage: apiResponse.usage ?? null };
    });

    if (usage) {
      const promptTokens = usage.prompt_tokens ?? 0;
      const completionTokens = usage.completion_tokens ?? 0;
      const totalTokens = usage.total_tokens ?? promptTokens + completionTokens;
      console.log(
        `[tokens] prompt=${promptTokens} completion=${completionTokens} total=${totalTokens}`,
      );
      res.set({
        "Access-Control-Expose-Headers":
          "X-Prompt-Tokens, X-Completion-Tokens, X-Total-Tokens",
        "X-Prompt-Tokens": String(promptTokens),
        "X-Completion-Tokens": String(completionTokens),
        "X-Total-Tokens": String(totalTokens),
      });
    }

    res.type("text/plain").send(reply);
  } catch (error) {
    next(error);
  }
});

app.delete("/api", async (_req, res, next) => {
  try {
    await useHistory(async () => {
      history.length = 0;
    });
    res.status(200).send();
  } catch (error) {
    next(error);
  }
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).type("text/plain").send("Unable to process the chat request");
});

export default app;
