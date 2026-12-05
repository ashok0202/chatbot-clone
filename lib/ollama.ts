import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export const ollama = createOpenAICompatible({
  name: "ollama",
  baseURL: process.env.OLLAMA_BASE_URL!,
});
