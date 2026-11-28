import { MODEL, llmReady } from "@/lib/llm";
import type { Status } from "@/lib/types";

export async function POST() {
  const status: Status = { llm: llmReady(), model: MODEL, voice: Boolean(process.env.ELEVENLABS_API_KEY) };
  return Response.json(status);
}
