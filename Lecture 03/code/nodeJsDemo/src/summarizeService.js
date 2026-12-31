import OpenAI from "openai";

const DEFAULT_MODEL = "gpt-5.6-luna";

export function createSummarizeService({
  client = new OpenAI(),
  model = process.env.OPENAI_MODEL || DEFAULT_MODEL,
} = {}) {
  return {
    async summarize(ticket) {
      const response = await client.chat.completions.create({
        model,
        messages: [
          {
            role: "user",
            content: `Summarize this support ticket in 2 lines : \n\n${ticket}`,
          },
        ],
      });

      const summary = response.choices?.[0]?.message?.content?.trim();
      if (!summary) {
        throw new Error("Model returned an empty summary");
      }

      return summary;
    },
  };
}
