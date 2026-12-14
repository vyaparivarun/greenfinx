import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

// Picks the AI that reads PIs and pages, in this order:
// 1. ANTHROPIC_API_KEY set: Claude directly from Anthropic.
// 2. GOOGLE_GENERATIVE_AI_API_KEY set: Gemini directly from Google (has a free tier).
// 3. Otherwise: Vercel AI Gateway.
export function pickModel(kind: "pi" | "page"): { model: LanguageModel; name: string } {
  if (process.env.ANTHROPIC_API_KEY) {
    const id = kind === "pi" ? process.env.ANTHROPIC_PI_MODEL || "claude-sonnet-5-5" : process.env.ANTHROPIC_PAGE_MODEL || "claude-haiku-5-5";
    return { model: anthropic(id), name: `anthropic/${id}` };
  }
  if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    const id = process.env.GEMINI_MODEL || "gemini-flash-latest";
    return { model: google(id), name: `google/${id}` };
  }
  const id = kind === "pi" ? process.env.PI_MODEL || "anthropic/claude-sonnet-5.5" : process.env.PAGE_MODEL || "anthropic/claude-haiku-5.5";
  return { model: id, name: id };
}
