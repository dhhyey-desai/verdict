// Forge: turn a surviving genome into a business spec.
//
// A business is data, not code. One runtime (app/b) renders any spec, so
// creating a business takes as long as writing a JSON object.

import { LOCALE_BANK, SPEC_BANK } from "./cassette";
import { money, MODEL_LABEL } from "./sim";
import type { Business, City, Frame, Genome, LocalePack, Perk, PricingModel, Spec } from "./types";

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "business";

export function geneOf(frame: Frame, g: Genome): Business["gene"] {
  return {
    price: g.price,
    model: g.model,
    perks: [...g.perks],
    channel: frame.channels[g.channel].name,
    focus: g.focus >= 0 ? frame.segments[g.focus].name : "Everyone",
    pain: frame.pains[g.pain].name,
    form: frame.forms[g.form].name,
  };
}

/** A serviceable business for any genome, written from the frame's own words. */
function genericSpec(frame: Frame, g: Genome): Spec {
  const pain = frame.pains[g.pain];
  const form = frame.forms[g.form];
  const who = g.focus >= 0 ? frame.segments[g.focus].name.toLowerCase() : frame.market;
  return {
    slug: slugify(g.name),
    name: g.name,
    kind: `${form.name} for ${pain.name.toLowerCase()}`,
    tagline: `${pain.name}, handled.`,
    palette: { bg: "#F1F4EC", ink: "#1B2620", accent: "#4F7A2E", soft: "#DCE7CF" },
    hero: {
      title: `${pain.name}, handled.`,
      sub: `"${pain.line}" ${g.name} ${form.does}. Made for ${who}.`,
      cta: "Try it now",
    },
    points: [
      { title: form.name, body: `${g.name} ${form.does}.` },
      { title: "Better than the workaround", body: `Most people cope like this: ${pain.workaround.toLowerCase()}. This replaces that.` },
      { title: "Priced by its customers", body: "The price and terms were chosen by testing them on two thousand simulated customers before launch." },
    ],
    faq: [
      { q: "What does it actually do?", a: `It ${form.does}. You describe your situation and get something you can use straight away.` },
      { q: "Why would I trust it?", a: "Try it on a real example first. If the result isn't useful, don't pay." },
      { q: "How long does it take?", a: "About a minute for the first result." },
    ],
    service: {
      title: `Try ${g.name}`,
      intro: "Describe your situation in your own words.",
      fields: [{ id: "situation", label: "What's going on?", type: "textarea", placeholder: pain.line, sample: pain.line }],
      button: "Try it now",
      system: `You are ${g.name}, a service for ${who}. The customer's problem: ${pain.name}. In their words: "${pain.line}". Your job: ${form.does}. Give a concrete, useful result for the situation they describe, in plain language, using '## ' headings and '- ' bullets. Be specific; do not pad.`,
      resultTitle: "Your result",
      sample: `## This business has no model connected\nCambrian generated ${g.name} from the simulation: its customer, its problem, its price and its pitch are all real outputs of the run.\n\nThe service itself needs a language model to answer. Add an API key and this box will return a live result for whatever you type above.`,
    },
    staff: {
      name: "Alex",
      greeting: `Hi, I'm Alex from ${g.name}. Ask me how it works.`,
      persona: "Friendly, brief and honest about what the service can and can't do.",
    },
    pricing: { unit: "month", group: "group", note: "Cancel any time." },
    disclaimer: "Information to help you decide, not professional advice.",
  };
}

export function specFromCassette(frame: Frame, g: Genome): Spec {
  const banked = frame.id === "durham" ? SPEC_BANK[frame.pains[g.pain].id] : undefined;
  if (!banked) return genericSpec(frame, g);
  return { slug: slugify(g.name), name: g.name, ...structuredClone(banked) };
}

const PERK_COPY: Record<Perk, string> = {
  "free-first": "First use free",
  guarantee: "Money back if it isn't useful",
  badge: "Checked against the current rules",
  human: "A person on hand if you get stuck",
};

export const perkCopy = (perks: Perk[]) => perks.map((k) => PERK_COPY[k]);

/** How a price reads on the storefront, for each pricing model. */
export function priceCopy(
  spec: Pick<Spec, "pricing">,
  currency: { symbol: string; code: string },
  price: number,
  model: PricingModel,
): { headline: string; sub: string } {
  const p = money({ currency }, price);
  const { unit, group } = spec.pricing;
  if (model === "split") return { headline: `${p} per ${unit}`, sub: `One price for the whole ${group}. Split it however you like.` };
  if (model === "freemium") return { headline: "Free to start", sub: `${p} per ${unit} for the full version.` };
  if (model === "success") return { headline: `${p}, only if it works`, sub: "No useful result, no charge." };
  return { headline: `${p} per ${unit}`, sub: spec.pricing.note };
}

export { MODEL_LABEL };

/** Local copy for a relaunch. Hand-written where the cassette has it, plain English otherwise. */
export function localePackFor(
  spec: Spec,
  painId: string | undefined,
  city: City,
  result: { price: number; model: PricingModel; channel: string; conv: number; naivePrice: number },
): LocalePack {
  const banked = painId ? LOCALE_BANK[painId]?.[city.id] : undefined;
  return {
    id: city.id,
    city: city.city,
    country: city.country,
    lang: city.lang,
    currency: city.currency,
    price: result.price,
    model: result.model,
    channel: result.channel,
    naivePrice: result.naivePrice,
    conv: result.conv,
    hero: banked?.hero ?? spec.hero,
    tagline: banked?.tagline ?? spec.tagline,
    localPain: banked?.localPain ?? "Price and advertising were tested again for this market. With a language model connected, the words are rewritten for local habits too.",
    greeting: banked?.greeting ?? spec.staff.greeting,
  };
}
