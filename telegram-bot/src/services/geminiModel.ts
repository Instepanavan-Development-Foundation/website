import { GenerateContentResponse, ThinkingLevel } from "@google/genai";
import { logger } from "../logger";

// The model HRAT's assistant uses
export const GEMINI_MODEL = "gemini-3.8-flash";

// Thinking is billed as output. The default is medium; short posts and
// transcripts don't need it. This model rejects "minimal", so low is the least.
export const THINKING_CONFIG = { thinkingLevel: ThinkingLevel.LOW };

export function logUsage(purpose: "draft" | "transcript", response: GenerateContentResponse): void {
  const u = response.usageMetadata;
  logger.info(
    {
      purpose,
      model: GEMINI_MODEL,
      input: u?.promptTokenCount ?? 0,
      output: u?.candidatesTokenCount ?? 0,
      thinking: u?.thoughtsTokenCount ?? 0,
    },
    "gemini usage"
  );
}
