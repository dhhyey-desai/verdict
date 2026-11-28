import { DURHAM } from "@/lib/cassette";
import { liveFrame } from "@/lib/live";

export const maxDuration = 60;

/** Describe a market. A model writes the frame when one is connected; otherwise the cassette answers. */
export async function POST(req: Request) {
  const { market } = (await req.json()) as { market?: string };
  const wanted = (market ?? "").trim();
  const isHome = !wanted || /durham/i.test(wanted);
  if (!isHome) {
    const frame = await liveFrame(wanted);
    if (frame) return Response.json({ frame });
  }
  return Response.json({
    frame: DURHAM,
    fallback: isHome ? null : `No model is connected, so "${wanted}" could not be built. Showing the built-in Durham market instead.`,
  });
}
