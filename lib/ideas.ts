// The ready-made ideas. Each one is written the way a founder would first
// describe it, including the things founders usually get wrong: the price,
// who pays, and where they plan to advertise.

import { type Searched, acrossMarket, crowdStates, funnelOf, money } from "./sim";
import type { Frame, Genome, Perk, Persona, PricingModel } from "./types";

export type Idea = {
  id: string;
  name: string;
  /** what it is about, in two or three words */
  topic: string;
  /** the idea in one sentence */
  line: string;
  /** what one price buys, as it reads after the number */
  unit: string;
  /** four prices a founder might plausibly guess, all on the market's price ladder */
  prices: [number, number, number, number];
  /** ids into the market frame */
  pain: string;
  form: string;
  guess: { price: number; model: PricingModel; channel: string; focus: string | null; perks: Perk[] };
  /** the founder's reasoning for that first guess */
  thinking: string;
};

export const IDEAS: Idea[] = [
  {
    id: "fineprint",
    name: "Fine Print",
    topic: "Tenancy contracts",
    unit: "per check",
    prices: [2.99, 5.99, 9.99, 14.99],
    line: "An AI that reads your tenancy contract and tells you what not to sign.",
    pain: "tenancy",
    form: "check",
    guess: { price: 9.99, model: "solo", channel: "posters", focus: null, perks: [] },
    thinking: "A solicitor charges £150 to read a contract, so £9.99 feels cheap. Posters in every college should do it.",
  },
  {
    id: "squarely",
    name: "Squarely",
    topic: "House bills",
    unit: "a month, per house",
    prices: [1.99, 4.99, 9.99, 14.99],
    line: "An app that splits the house bills fairly and chases your housemates for you.",
    pain: "bills",
    form: "split",
    guess: { price: 9.99, model: "solo", channel: "social", focus: null, perks: [] },
    thinking: "Bills packages add £10 a month each, so £9.99 for the whole house is a bargain. Instagram ads will find them.",
  },
  {
    id: "shortlist",
    name: "Shortlist",
    topic: "Job applications",
    unit: "a month",
    prices: [3.99, 6.99, 11.99, 14.99],
    line: "An AI that rewrites your CV and cover letter for every job you apply to.",
    pain: "jobs",
    form: "draft",
    guess: { price: 11.99, model: "solo", channel: "posters", focus: null, perks: [] },
    thinking: "CV writers charge £100 or more. £11.99 a month is nothing next to a graduate salary.",
  },
  {
    id: "batch",
    name: "Batch",
    topic: "Cheap dinners",
    unit: "a month",
    prices: [1.99, 3.99, 7.99, 11.99],
    line: "A week of cheap dinners planned around your budget and what's in the cupboard.",
    pain: "food",
    form: "plan",
    guess: { price: 7.99, model: "solo", channel: "social", focus: null, perks: [] },
    thinking: "Students spend £12 a week on meal deals. £7.99 a month to stop that is an easy yes.",
  },
  {
    id: "quorum",
    name: "Quorum",
    topic: "Society admin",
    unit: "a month, per society",
    prices: [2.49, 5.99, 11.99, 14.99],
    line: "Autopilot for student societies: sign-ups, budgets and reminders with no spreadsheet.",
    pain: "socadmin",
    form: "autopilot",
    guess: { price: 11.99, model: "solo", channel: "soc", focus: null, perks: [] },
    thinking: "Every society treasurer hates their spreadsheet. £11.99 a month from each society adds up.",
  },
];

/** An idea's first guess, as the simulator understands it. */
export function ideaGenome(frame: Frame, idea: Idea): Genome {
  const index = (xs: { id: string }[], id: string | null) => (id === null ? -1 : xs.findIndex((x) => x.id === id));
  return {
    id: "v0",
    gen: 0,
    parents: [],
    pain: index(frame.pains, idea.pain),
    pain2: -1,
    form: index(frame.forms, idea.form),
    focus: index(frame.segments, idea.guess.focus),
    price: idea.guess.price,
    model: idea.guess.model,
    channel: index(frame.channels, idea.guess.channel),
    perks: [...idea.guess.perks],
    name: idea.name,
  };
}

export type Verdict = { call: "build" | "drop"; title: string; reason: string; short: string; buyers: number; sales: number };

/** Students in UK higher education, for "if it sold the same everywhere" sums. HESA, 2022/23, rounded. */
export const UK_STUDENTS = 2_900_000;

/**
 * Is the best version of this idea worth building? One rule, deliberately
 * simple: at least 1,000 in sales across the market from a single push.
 */
export function verdictOf(frame: Frame, people: Persona[], idea: Idea, found: Searched): Verdict {
  const f = funnelOf(crowdStates(frame, people, found.best.g));
  const buyers = Math.round((f.bought / f.total) * frame.size);
  const sales = Math.max(0, acrossMarket(frame, found.best.value));
  const symbol = frame.currency.symbol;
  if (sales >= 1000) {
    // With one simulated person per real one, these are counts, not estimates scaled up.
    const about = people.length === frame.size ? "" : "About ";
    const reason = `${about}${buyers.toLocaleString("en-GB")} customers and ${money(frame, sales)} in sales across ${frame.place.split(",")[0]} from one push.`;
    return { call: "build", title: "Worth building", reason, short: reason, buyers, sales };
  }
  const pain = frame.pains.findIndex((p) => p.id === idea.pain);
  const affected = people.filter((p) => p.pains[pain] > 0.2).length / people.length;
  const walked = Math.max(1, f.looked - f.bought);
  const reason =
    affected < 0.2
      ? `Only ${Math.round(affected * 100)}% of people here have this problem at all, so even the best version finds ${buyers} customers.`
      : `${Math.round((f.need / walked) * 100)}% of the people who looked said this is not a problem they would pay to fix. The best version still makes under ${symbol}1,000.`;
  const short = affected < 0.2 ? `Only ${Math.round(affected * 100)}% of people have this problem.` : `${Math.round((f.need / walked) * 100)}% of those who looked would not pay to fix it.`;
  return { call: "drop", title: "Not worth building here", reason, short, buyers, sales };
}
