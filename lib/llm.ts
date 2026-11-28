// The live model layer. Server only.
//
// Every caller treats a null return as "no model available" and falls back to
// the cassette, so the product degrades to the offline engine rather than
// failing on stage.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";

export const MODEL = process.env.CAMBRIAN_MODEL || "claude-opus-5-5";

/**
 * True when credentials are present. The SDK can also pick up an `ant auth
 * login` profile with no environment variable set; set CAMBRIAN_LIVE=1 to
 * tell Cambrian to try in that case.
 */
export function llmReady(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.CAMBRIAN_LIVE === "1");
}

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

type Effort = "low" | "medium" | "high";

function report(where: string, error: unknown) {
  if (error instanceof Anthropic.AuthenticationError) console.error(`[cambrian] ${where}: the API key was rejected`);
  else if (error instanceof Anthropic.RateLimitError) console.error(`[cambrian] ${where}: rate limited, falling back to the offline engine`);
  else if (error instanceof Anthropic.APIError) console.error(`[cambrian] ${where}: API error ${error.status}: ${error.message}`);
  else console.error(`[cambrian] ${where}:`, error);
}

const textOf = (content: { type: string }[]) =>
  content
    .filter((b): b is { type: "text"; text: string } => b.type === "text")
    .map((b) => b.text)
    .join("");

/**
 * One request, one schema-valid object back. Uses structured outputs, and
 * opts into server-side fallbacks so a safety decline is retried on another
 * model inside the same call instead of surfacing as an error.
 */
export async function askJSON<T>(where: string, schema: z.ZodType<T>, system: string, user: string, effort: Effort = "low"): Promise<T | null> {
  if (!llmReady()) return null;
  try {
    const res = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [{ role: "user", content: user }],
      output_config: { effort, format: zodOutputFormat(schema) },
    });
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.error(`[cambrian] ${where}: stopped with ${res.stop_reason}`);
      return null;
    }
    return schema.parse(JSON.parse(textOf(res.content)));
  } catch (error) {
    report(where, error);
    return null;
  }
}

export async function askText(
  where: string,
  system: string,
  messages: { role: "user" | "assistant"; content: string }[],
  effort: Effort = "low",
): Promise<string | null> {
  if (!llmReady()) return null;
  try {
    const res = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages,
      output_config: { effort },
    });
    if (res.stop_reason === "refusal") return null;
    return textOf(res.content).trim() || null;
  } catch (error) {
    report(where, error);
    return null;
  }
}
