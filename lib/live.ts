// What Cambrian asks a language model for, and the shapes it must answer in.
// Server only. The model writes descriptions; the simulator in sim.ts makes
// every decision, so nothing here needs to be fast.

import { z } from "zod";
import { DURHAM } from "./cassette";
import { askJSON } from "./llm";
import { slugify } from "./forge";
import type { City, Frame, LocalePack, Spec } from "./types";

const FORM_IDS = DURHAM.forms.map((f) => f.id);

const FrameSchema = z.object({
  place: z.string(),
  size: z.number(),
  currency: z.object({ code: z.string(), symbol: z.string() }),
  ladder: z.array(z.number()),
  names: z.array(z.string()),
  segments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      share: z.number(),
      budgetLow: z.number(),
      budgetHigh: z.number(),
      priceSens: z.number(),
      scepticism: z.number(),
      tech: z.number(),
      groupLow: z.number(),
      groupHigh: z.number(),
      ageLow: z.number(),
      ageHigh: z.number(),
      blurb: z.string(),
    }),
  ),
  pains: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      line: z.string(),
      workaround: z.string(),
      spend: z.number(),
      shared: z.boolean(),
      names: z.array(z.string()),
      by: z.array(z.object({ segment: z.string(), prevalence: z.number(), intensity: z.number() })),
    }),
  ),
  channels: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      cost: z.number(),
      reach: z.array(z.object({ segment: z.string(), share: z.number() })),
    }),
  ),
  formFit: z.array(z.object({ form: z.string(), pain: z.string(), fit: z.number() })),
  voices: z.object({
    price: z.array(z.string()),
    trust: z.array(z.string()),
    need: z.array(z.string()),
    effort: z.array(z.string()),
    rival: z.array(z.string()),
    yes: z.array(z.string()),
  }),
});

const FRAME_SYSTEM = `You describe a market so that an agent-based simulator can populate it and test business ideas against it. Be specific to the place and the people; generic personas are useless. Use British spelling.

Return:
- place, size (real-world headcount of this market), currency.
- ladder: 10 to 13 ascending price points, in local currency, that a low-cost digital service could plausibly charge per purchase or per month here.
- names: 30 first names typical of this population.
- segments: 4 to 6, shares summing to 1. budgetLow/budgetHigh are weekly money a person can choose how to spend, in local currency. priceSens, scepticism and tech are 0 to 1 segment averages. groupLow/groupHigh is how many people would share a household cost. Give each a short lowercase id.
- pains: 6 to 8 recurring, specific frustrations. "name" is a short gerund phrase ("Splitting bills and chasing housemates"). "line" is the complaint in a person's own voice. "spend" is weekly money already spent coping, local currency. "shared" is true when a household or team would split the cost of fixing it. "names" are 4 plausible brand names for a business that solves it. "by" lists, for every segment id, prevalence (share affected, 0 to 1) and intensity (how badly, 0 to 1).
- channels: 4 or 5 ways to reach these people. "cost" is local-currency cost to put one message in front of one person: near zero for organic channels, about 1.5% of a mid ladder price for paid social. "reach" lists, for every segment id, the share one push reaches.
- formFit: for every pain and each of these service formats, how well the format relieves the pain (0 to 1). Formats: ${FORM_IDS.join(", ")} (check = instant document check; draft = writes a first version; plan = personal planner; match = matches you to the right option; split = fair-split calculator and chaser; autopilot = runs recurring admin).
- voices: 4 or 5 short spoken reactions for each of: price (too expensive), trust (not convinced it is legitimate), need (not my problem), effort (too much hassle), rival (chose a competitor), yes (buying). Write them as this population would say them. You may use the tokens {price}, {each} (per-person price), {rival} and {name}.`;

export async function liveFrame(market: string): Promise<Frame | null> {
  const raw = await askJSON("frame", FrameSchema, FRAME_SYSTEM, `Market: ${market}`, "medium");
  if (!raw || raw.segments.length < 2 || raw.pains.length < 3 || raw.channels.length < 2) return null;
  const total = raw.segments.reduce((s, x) => s + x.share, 0) || 1;
  return {
    id: slugify(market),
    market,
    place: raw.place,
    size: Math.round(raw.size),
    currency: raw.currency,
    ladder: [...raw.ladder].sort((a, b) => a - b),
    names: raw.names.length ? raw.names : DURHAM.names,
    source: "live",
    segments: raw.segments.map((s) => ({
      id: s.id,
      name: s.name,
      share: s.share / total,
      budget: [s.budgetLow, Math.max(s.budgetLow + 1, s.budgetHigh)],
      priceSens: s.priceSens,
      scepticism: s.scepticism,
      tech: s.tech,
      group: [Math.max(1, Math.round(s.groupLow)), Math.max(1, Math.round(s.groupHigh))],
      ages: [Math.round(s.ageLow), Math.round(s.ageHigh)],
      blurb: s.blurb,
    })),
    pains: raw.pains.map((p) => ({
      id: p.id,
      name: p.name,
      line: p.line,
      workaround: p.workaround,
      spend: p.spend,
      shared: p.shared,
      names: p.names.length ? p.names : [p.name],
      by: Object.fromEntries(p.by.map((b) => [b.segment, [b.prevalence, b.intensity] as [number, number]])),
    })),
    channels: raw.channels.map((c) => ({
      id: c.id,
      name: c.name,
      cost: c.cost,
      reach: Object.fromEntries(c.reach.map((r) => [r.segment, r.share])),
    })),
    forms: DURHAM.forms.map((f) => ({
      ...f,
      fit: Object.fromEntries(raw.formFit.filter((x) => x.form === f.id).map((x) => [x.pain, x.fit])),
    })),
    voices: raw.voices,
  };
}

const SpecSchema = z.object({
  kind: z.string(),
  tagline: z.string(),
  palette: z.object({ bg: z.string(), ink: z.string(), accent: z.string(), soft: z.string() }),
  hero: z.object({ title: z.string(), sub: z.string(), cta: z.string() }),
  points: z.array(z.object({ title: z.string(), body: z.string() })),
  faq: z.array(z.object({ q: z.string(), a: z.string() })),
  service: z.object({
    title: z.string(),
    intro: z.string(),
    fields: z.array(z.object({ id: z.string(), label: z.string(), type: z.enum(["textarea", "text"]), placeholder: z.string(), sample: z.string() })),
    button: z.string(),
    system: z.string(),
    resultTitle: z.string(),
    sample: z.string(),
  }),
  staff: z.object({ name: z.string(), greeting: z.string(), persona: z.string() }),
  pricing: z.object({ unit: z.string(), group: z.string(), note: z.string() }),
  disclaimer: z.string(),
});

const SPEC_SYSTEM = `You write the complete specification for a small AI-service business that has just survived a simulated market test. A fixed runtime renders your answer as a working storefront, so every field is shown to real customers. Write plain, specific, honest copy in sentence case. No hype, no exclamation marks, no claims the service cannot keep.

- kind: what it is in five words. tagline and hero.title: one sentence a customer would repeat. hero.sub: what you paste in and what you get back. hero.cta: a verb phrase naming the action.
- palette: four hex colours giving this brand its own identity: bg (a very pale tint, not cream), ink (near-black with the brand hue), accent (strong, passes contrast on bg), soft (a light tint of the accent).
- points: exactly 3 reasons to believe, each a short title and one sentence.
- faq: exactly 4. Answer the objections the simulation found, honestly.
- service: the working product. 1 or 2 input fields with a realistic "sample" the customer could submit as-is. "system" is the full instruction for the model that performs the service: name the sections to return and require '## ' headings, '- ' bullets, '**bold**' and '> ' for wording the customer can copy. "sample" is the complete result for the sample input, in that same format, about 200 words.
- staff: a named front-of-house voice with a one-sentence greeting and a persona.
- pricing.unit is what one purchase buys in one word ("check", "month"); pricing.group is who would share it ("house", "team"); pricing.note is one reassuring sentence.
- disclaimer: one sentence on what this is not.`;

export async function liveSpec(brief: {
  name: string;
  market: string;
  pain: string;
  painLine: string;
  form: string;
  formDoes: string;
  focus: string;
  price: string;
  perks: string[];
  objections: string[];
}): Promise<Spec | null> {
  const raw = await askJSON("forge", SpecSchema, SPEC_SYSTEM, `Business name: ${brief.name}
Market: ${brief.market}
Customer it is pitched to: ${brief.focus}
Problem: ${brief.pain}. In their words: "${brief.painLine}"
Format: ${brief.form}, which ${brief.formDoes}
Price that won the simulation: ${brief.price}
Trust perks that survived: ${brief.perks.join(", ") || "none"}
Most common objections in the simulation: ${brief.objections.join("; ")}`, "medium");
  if (!raw || !raw.service.fields.length) return null;
  return { slug: slugify(brief.name), name: brief.name, ...raw };
}

const CitySchema = z.object({
  city: z.string(),
  country: z.string(),
  lat: z.number(),
  lon: z.number(),
  lang: z.string(),
  currency: z.object({ code: z.string(), symbol: z.string() }),
  fx: z.number(),
  ladder: z.array(z.number()),
  budgetMul: z.number(),
  priceSensShift: z.number(),
  scepticismShift: z.number(),
  size: z.number(),
  market: z.string(),
  channels: z.array(z.string()),
});

export async function liveCity(place: string, home: { market: string; channels: string[] }): Promise<City | null> {
  const raw = await askJSON(
    "city",
    CitySchema,
    `You adapt a market simulation built for "${home.market}" (prices in pounds sterling) to the equivalent population in another city. Return: the city and country; latitude and longitude; a BCP 47 language tag for the main language marketing would use; the local currency; fx, the approximate local currency units per pound; ladder, 9 or 10 ascending local price points a low-cost digital service could charge; budgetMul, the local-currency amount of weekly free money that corresponds to one pound of a UK student's, adjusted for purchasing power, not just the exchange rate; priceSensShift and scepticismShift, between -0.2 and 0.2, for how much more price-sensitive and sceptical this population is; size, the headcount of the equivalent population; market, a phrase naming that population; and channels, the local equivalent of each of these, in order and in the local language: ${home.channels.join("; ")}.`,
    `City: ${place}`,
  );
  if (!raw || raw.ladder.length < 4) return null;
  return { id: slugify(raw.city), ...raw, ladder: [...raw.ladder].sort((a, b) => a - b) };
}

const LocaleSchema = z.object({
  hero: z.object({ title: z.string(), sub: z.string(), cta: z.string() }),
  tagline: z.string(),
  localPain: z.string(),
  greeting: z.string(),
});

export async function liveLocale(spec: Spec, city: City): Promise<Pick<LocalePack, "hero" | "tagline" | "localPain" | "greeting"> | null> {
  return askJSON(
    "locale",
    LocaleSchema,
    `You relaunch a small business in another country. Rewrite its front-page copy for ${city.city}, ${city.country}, in the language tagged ${city.lang}, the way a local founder would write it. Do not translate word for word: the problem shows up differently there, so name the local version of it. Return hero (title, sub, cta), tagline, localPain (one English sentence, for the founders, on how this problem differs locally) and greeting (the staff member ${spec.staff.name}'s spoken hello, in the local language).`,
    `Business: ${spec.name}, ${spec.kind}\nTagline: ${spec.tagline}\nHero: ${spec.hero.title} ${spec.hero.sub}\nCall to action: ${spec.hero.cta}`,
  );
}
