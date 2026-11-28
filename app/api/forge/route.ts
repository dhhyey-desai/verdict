import { geneOf, specFromCassette } from "@/lib/forge";
import { liveSpec } from "@/lib/live";
import { PERK_LABEL, REASON_LABEL, priceLine } from "@/lib/sim";
import { putBusiness } from "@/lib/store";
import type { Business, Frame, Genome, Reason } from "@/lib/types";

export const maxDuration = 60;

/** Turn a surviving genome into a stored, runnable business. */
export async function POST(req: Request) {
  const { frame, genome, objections } = (await req.json()) as { frame: Frame; genome: Genome; objections?: Reason[] };
  const pain = frame.pains[genome.pain];
  const form = frame.forms[genome.form];

  // The Durham cassette has hand-written copy; anything else is written live when a model is connected.
  const banked = frame.source === "cassette" ? specFromCassette(frame, genome) : null;
  const live = banked
    ? null
    : await liveSpec({
        name: genome.name,
        market: frame.market,
        pain: pain.name,
        painLine: pain.line,
        form: form.name,
        formDoes: form.does,
        focus: genome.focus >= 0 ? frame.segments[genome.focus].name : "everyone in this market",
        price: priceLine(frame, genome),
        perks: genome.perks.map((k) => PERK_LABEL[k]),
        objections: (objections ?? []).map((r) => REASON_LABEL[r]),
      });
  const spec = live ?? banked ?? specFromCassette(frame, genome);

  const business: Business = {
    slug: spec.slug,
    spec,
    market: frame.market,
    currency: frame.currency,
    gene: geneOf(frame, genome),
    locales: {},
    source: live ? "live" : "cassette",
    createdAt: Date.now(),
  };
  return Response.json({ business: await putBusiness(business) });
}
