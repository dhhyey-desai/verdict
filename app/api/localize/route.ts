import { CITIES } from "@/lib/cassette";
import { localePackFor } from "@/lib/forge";
import { liveCity, liveLocale } from "@/lib/live";
import { getBusiness, putBusiness } from "@/lib/store";
import type { City, PricingModel } from "@/lib/types";

export const maxDuration = 60;

type Body =
  | { step: "city"; place: string; home: { market: string; channels: string[] } }
  | { step: "launch"; slug: string; painId?: string; city: City; result: { price: number; model: PricingModel; channel: string; conv: number; naivePrice: number } };

/**
 * Go Global, in two steps. "city" describes a place the simulator can
 * re-base to. "launch" stores the locally evolved version of a business.
 * The evolution in between runs in the browser.
 */
export async function POST(req: Request) {
  const body = (await req.json()) as Body;

  if (body.step === "city") {
    const known = CITIES.find((c) => c.city.toLowerCase() === body.place.trim().toLowerCase() || c.id === body.place);
    if (known) return Response.json({ city: known });
    const city = await liveCity(body.place, body.home);
    if (city) return Response.json({ city });
    return Response.json({ error: `No model is connected, so only ${CITIES.map((c) => c.city).join(", ")} are available.` }, { status: 422 });
  }

  const business = await getBusiness(body.slug);
  if (!business) return Response.json({ error: "That business no longer exists on this server." }, { status: 404 });
  const pack = localePackFor(business.spec, body.painId, body.city, body.result);
  const hasHandWritten = pack.hero !== business.spec.hero;
  if (!hasHandWritten) {
    const written = await liveLocale(business.spec, body.city);
    if (written) Object.assign(pack, written);
  }
  business.locales[pack.id] = pack;
  await putBusiness(business);
  return Response.json({ pack });
}
