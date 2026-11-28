// The market simulator and the evolutionary search.
//
// Two tiers, on purpose. A language model is good at describing a market
// (who is in it, what hurts, how they talk) but far too slow to make the
// hundred thousand buy/don't-buy decisions evolution needs. So the model, or
// the built-in cassette, supplies a Frame; this file turns the Frame into a
// population and runs every decision as a discrete-choice utility model.
// It runs in the browser in a few milliseconds.

import type {
  Decision,
  Evidence,
  Experiment,
  Form,
  Channel,
  Frame,
  GenRecord,
  Genome,
  Headline,
  Outcome,
  Perk,
  Persona,
  PricingModel,
  Quote,
  Reason,
  Run,
  Score,
} from "./types";
import { type Rng, clamp, gauss, hashStr, mulberry32, pick, weighted } from "./rng";

export const PERK_LABEL: Record<Perk, string> = {
  "free-first": "first use free",
  guarantee: "money-back guarantee",
  badge: "expert-checked badge",
  human: "human backup",
};

export const MODEL_LABEL: Record<PricingModel, string> = {
  solo: "one person pays",
  split: "group splits the cost",
  freemium: "free tier, paid upgrade",
  success: "pay only if it works",
};

export const REASON_LABEL: Record<Reason, string> = {
  price: "Too expensive",
  trust: "Don't trust it yet",
  need: "Not their problem",
  effort: "Too much effort",
  rival: "Chose a rival",
};

const ALL_PERKS: Perk[] = ["free-first", "guarantee", "badge", "human"];
const ALL_MODELS: PricingModel[] = ["solo", "split", "freemium", "success"];

// How much each perk calms a sceptic, and what it costs in margin.
const PERK_TRUST: Record<Perk, number> = { "free-first": 0.28, guarantee: 0.2, badge: 0.12, human: 0.2 };
const PERK_MARGIN: Record<Perk, number> = { "free-first": 0.85, guarantee: 0.92, badge: 0.98, human: 0.8 };

// Calibrated so a mid-priced offer is a real decision for a typical persona:
// spending 10% of a week's free money on one thing should hurt.
const PRICE_WEIGHT = 7.8;
const NOISE = 0.18;
// Of the people a channel reaches, the share who stop and look at any one
// concept. Most messages are scrolled past; this is that.
const LOOK_RATE = 0.2;

/**
 * One person's private, lasting taste for one concept. Keyed by concept, not
 * by genome, so a parent and its mutated child face the same crowd in the
 * same mood: the only thing that differs between them is the mutation.
 */
function taste(personId: number, concept: number): number {
  let h = Math.imul(personId + 0x9e3779b9, 0x85ebca6b) ^ concept;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h ^= h >>> 15;
  const u1 = ((h >>> 0) + 1) / 4294967297;
  h = Math.imul(h ^ 0x27d4eb2d, 0x165667b1);
  h ^= h >>> 13;
  const u2 = (h >>> 0) / 4294967296;
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2) * NOISE;
}

const conceptOf = (g: Genome) => hashStr(`${g.name}:${g.pain}`);

/**
 * Whether this person ever stops to look at this concept. Also keyed by
 * concept: a concept keeps the same audience for life, so comparing a child
 * with its parent is a controlled test on the same people.
 */
function looks(personId: number, concept: number): boolean {
  let h = Math.imul(personId ^ 0x51ed270b, 0x2c1b3c6d) ^ Math.imul(concept, 0x297a2d39);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296 < LOOK_RATE;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export function money(frame: Pick<Frame, "currency">, x: number): string {
  const s = frame.currency.symbol;
  if (x >= 100) return s + Math.round(x).toLocaleString("en-GB");
  return s + (Number.isInteger(x) ? String(x) : x.toFixed(2));
}

export function priceLine(frame: Pick<Frame, "currency">, g: Pick<Genome, "price" | "model">): string {
  const p = money(frame, g.price);
  if (g.model === "split") return `${p} a group`;
  if (g.model === "freemium") return `free, then ${p}`;
  if (g.model === "success") return `${p} if it works`;
  return p;
}

export function describe(frame: Frame, g: Genome) {
  return {
    pain: frame.pains[g.pain].name,
    pain2: g.pain2 >= 0 ? frame.pains[g.pain2].name : null,
    form: frame.forms[g.form].name,
    focus: g.focus >= 0 ? frame.segments[g.focus].name : "Everyone",
    channel: frame.channels[g.channel].name,
    price: priceLine(frame, g),
  };
}

// ------------------------------------------------------------- population

/** Greedy circle packing: biggest cluster in the middle, the rest hug it. */
function packCircles(radii: number[]): { x: number; y: number }[] {
  const placed: { x: number; y: number; r: number; i: number }[] = [];
  const order = radii.map((r, i) => ({ r, i })).sort((a, b) => b.r - a.r);
  for (const { r, i } of order) {
    if (!placed.length) {
      placed.push({ x: 0, y: 0, r, i });
      continue;
    }
    let best = { x: 0, y: 0 };
    let bestD = Infinity;
    for (const p of placed) {
      for (let deg = 0; deg < 360; deg += 5) {
        const a = (deg * Math.PI) / 180;
        const x = p.x + Math.cos(a) * (p.r + r) * 1.05;
        const y = p.y + Math.sin(a) * (p.r + r) * 1.05;
        if (!placed.every((q) => Math.hypot(q.x - x, q.y - y) >= (q.r + r) * 1.03)) continue;
        // Squash the distance metric so the layout grows wide, like a plate.
        const d = Math.hypot(x * 0.6, y);
        if (d < bestD) {
          bestD = d;
          best = { x, y };
        }
      }
    }
    placed.push({ ...best, r, i });
  }
  const out: { x: number; y: number }[] = [];
  for (const p of placed) out[p.i] = { x: p.x, y: p.y };
  return out;
}

/**
 * Sample people from the frame. Traits are drawn as numbers first, so the
 * population has real spread instead of collapsing to one agreeable average.
 */
export function buildPopulation(frame: Frame, n: number, seed: number): Persona[] {
  const r = mulberry32(seed);
  const counts = frame.segments.map((s) => Math.max(1, Math.round(s.share * n)));
  const centres = packCircles(counts.map((c) => Math.sqrt(c)));
  const people: Persona[] = [];

  frame.segments.forEach((seg, si) => {
    const c = centres[si];
    const R = Math.sqrt(counts[si]);
    for (let j = 0; j < counts[si]; j++) {
      const ang = j * 2.399963 + si * 1.7;
      const rad = R * Math.sqrt((j + 0.5) / counts[si]) * 0.95;
      const budget = seg.budget[0] + (seg.budget[1] - seg.budget[0]) * Math.pow(r(), 1.4);
      people.push({
        id: 0,
        name: pick(r, frame.names),
        age: Math.round(seg.ages[0] + r() * (seg.ages[1] - seg.ages[0])),
        seg: si,
        budget: round2(budget),
        priceSens: clamp(seg.priceSens + gauss(r) * 0.16, 0.05, 1),
        scepticism: clamp(seg.scepticism + gauss(r) * 0.18, 0.05, 1),
        tech: clamp(seg.tech + gauss(r) * 0.15, 0.05, 1),
        diy: clamp(0.42 + gauss(r) * 0.22, 0, 1),
        group: Math.round(seg.group[0] + r() * (seg.group[1] - seg.group[0])),
        pains: frame.pains.map((p) => {
          const [prevalence, intensity] = p.by[seg.id] ?? [0.1, 0.3];
          if (r() < prevalence) return clamp(intensity + gauss(r) * 0.18, 0.08, 1);
          return r() < 0.25 ? r() * 0.12 : 0;
        }),
        reach: frame.channels.map((ch) => (r() < clamp(ch.reach[seg.id] ?? 0.2, 0.02, 0.98) ? 1 : 0)),
        x: c.x + Math.cos(ang) * rad,
        y: c.y + Math.sin(ang) * rad,
      });
    }
  });

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of people) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  people.forEach((p, i) => {
    p.id = i;
    p.x = (p.x - (minX + maxX) / 2) / span + 0.5;
    p.y = (p.y - (minY + maxY) / 2) / span + 0.5;
  });
  return people;
}

export type PainStat = { pain: number; affected: number; intensity: number; spend: number; score: number };

export function painStats(frame: Frame, people: Persona[]): PainStat[] {
  return frame.pains
    .map((p, pi) => {
      let hit = 0;
      let sum = 0;
      for (const person of people) {
        if (person.pains[pi] > 0.2) {
          hit++;
          sum += person.pains[pi];
        }
      }
      const affected = hit / people.length;
      const intensity = hit ? sum / hit : 0;
      return { pain: pi, affected, intensity, spend: p.spend, score: affected * intensity * (1 + p.spend / 12) };
    })
    .sort((a, b) => b.score - a.score);
}

// --------------------------------------------------------------- decisions

export type Appraisal = {
  need: number;
  price: number;
  trust: number;
  effort: number;
  /** utility of buying, before noise */
  u: number;
  /** utility of carrying on as they are */
  stay: number;
  /** what this one person would actually pay */
  pays: number;
};

/** One person looks at one offer. */
export function appraise(frame: Frame, p: Persona, g: Genome): Appraisal {
  const form = frame.forms[g.form];
  let need = p.pains[g.pain] * (form.fit[frame.pains[g.pain].id] ?? 0.3);
  if (g.pain2 >= 0) need += 0.3 * p.pains[g.pain2] * (form.fit[frame.pains[g.pain2].id] ?? 0.3);
  // A pitch written for you lands harder; one written for someone else, less.
  if (g.focus >= 0) need *= g.focus === p.seg ? 1.22 : 0.72;

  const pays = g.model === "split" ? g.price / Math.max(1, p.group) : g.price;
  let felt = pays;
  if (g.model === "freemium") felt = pays * 0.55;
  if (g.model === "success") felt = pays * 0.5;
  const price = (0.5 + p.priceSens) * (felt / p.budget) * PRICE_WEIGHT;

  let confidence = 0.3 + (g.model === "success" ? 0.15 : 0) + (g.model === "freemium" ? 0.12 : 0);
  for (const k of g.perks) confidence += PERK_TRUST[k];
  const trust = p.scepticism * (1 - Math.min(1, confidence)) * 1.1;

  const effort = form.effort * (1 - p.tech) * 0.8;
  // Doing nothing is the real competitor, and it is free.
  return { need, price, trust, effort, u: 3 * need - price - trust - effort, stay: 0.95 + 0.55 * p.diy, pays };
}

function realised(g: Genome, pays: number): number {
  let x = pays;
  if (g.model === "freemium") x *= 0.3; // most stay on the free tier
  if (g.model === "success") x *= 0.5; // it does not always work
  for (const k of g.perks) x *= PERK_MARGIN[k];
  return x;
}

const retentionOf = (a: Appraisal) => clamp(0.3 + 0.75 * a.need - 0.2 * a.price, 0.08, 0.96);

const whyRoll = (personId: number) => (Math.imul(personId + 1, 0x9e3779b1) >>> 0) / 4294967296;

/**
 * Why someone said no. People rarely have one reason, so each cause is
 * blamed in proportion to how heavily it weighed on that person; `roll` is
 * the person's own fixed draw, so the same person gives the same answer.
 */
function reasonFor(a: Appraisal, u: number, roll = 0.5): Reason {
  if (a.need < 0.22) return "need";
  if (u > a.stay) return "rival";
  const wp = a.price * a.price;
  const wt = a.trust * a.trust;
  const we = a.effort * a.effort * 2;
  const total = wp + wt + we;
  if (total < 0.06) return "need";
  const x = roll * total;
  return x < wp ? "price" : x < wp + wt ? "trust" : "effort";
}

/**
 * THE FITNESS RULE: what "survival" means for a business idea.
 *
 * This is the most opinionated function in the system and the one worth
 * rewriting yourselves. Today it rewards weekly revenue from the whole
 * market, weighted up when buyers stay and down when Forge cannot build the
 * idea well, minus what it costs to reach people. Change the weights and a
 * different species wins: favour retention and you breed subscriptions;
 * drop the acquisition term and paid ads take over.
 */
export function fitness(
  m: { revenuePer1000: number; retention: number; reachedShare: number },
  form: Form,
  channel: Channel,
): number {
  const lifetime = 0.4 + 1.2 * m.retention;
  const buildable = 0.55 + 0.45 * form.build;
  const acquisition = channel.cost * m.reachedShare * 1000 * 0.2;
  return m.revenuePer1000 * lifetime * buildable - acquisition;
}

type Tally = {
  shown: number;
  reached: number;
  buyers: number;
  revenue: number;
  ret: number;
  bySeg: number[];
  reasons: Record<Reason, number>;
};

const newTally = (frame: Frame): Tally => ({
  shown: 0,
  reached: 0,
  buyers: 0,
  revenue: 0,
  ret: 0,
  bySeg: frame.segments.map(() => 0),
  reasons: { price: 0, trust: 0, need: 0, effort: 0, rival: 0 },
});

function toScore(frame: Frame, g: Genome, t: Tally): Score {
  const revenue = t.shown ? (t.revenue / t.shown) * 1000 : 0;
  const retention = t.buyers ? t.ret / t.buyers : 0;
  const reachedShare = t.shown ? t.reached / t.shown : 0;
  return {
    fitness: fitness({ revenuePer1000: revenue, retention, reachedShare }, frame.forms[g.form], frame.channels[g.channel]),
    shown: t.shown,
    reached: t.reached,
    buyers: t.buyers,
    conv: t.reached ? t.buyers / t.reached : 0,
    revenue,
    retention,
    bySeg: t.bySeg,
    reasons: t.reasons,
  };
}

/**
 * A tournament. Every person weighs the offers they stopped to look at, with
 * a limited budget, and may buy at most two. Rating offers one at a time makes
 * every idea look good; forcing a choice is what creates selection pressure.
 */
export function evaluate(
  frame: Frame,
  people: Persona[],
  genomes: Genome[],
  r: Rng,
  opts: { record?: number } = {},
): { scores: Record<string, Score>; decisions: Decision[]; evals: number } {
  const tallies = genomes.map(() => newTally(frame));
  const concepts = genomes.map(conceptOf);
  const keep = opts.record ?? 18;
  const decisions: Decision[] = [];
  let evals = 0;

  const note = (d: Decision) => {
    // reservoir sampling keeps a fair handful of decisions to show as quotes
    evals++;
    if (decisions.length < keep) decisions.push(d);
    else {
      const j = Math.floor(r() * evals);
      if (j < keep) decisions[j] = d;
    }
  };

  for (const p of people) {
    const seen: { i: number; a: Appraisal; u: number }[] = [];
    // the strongest offer this person has seen from each concept
    const bestOf = new Map<number, number>();
    for (let i = 0; i < genomes.length; i++) {
      const g = genomes[i];
      tallies[i].shown++;
      if (!p.reach[g.channel]) continue;
      tallies[i].reached++;
      if (!looks(p.id, concepts[i])) continue;
      const a = appraise(frame, p, g);
      const u = a.u + taste(p.id, concepts[i]);
      seen.push({ i, a, u });
      if (u > a.stay && u > (bestOf.get(concepts[i]) ?? -Infinity)) bestOf.set(concepts[i], u);
    }
    for (const s of seen) {
      const t = tallies[s.i];
      const g = genomes[s.i];
      // Variants of one concept never meet in the real world, so each is
      // judged as its concept's only entry. Rivals are other concepts.
      let ahead = 0;
      let rival = -1;
      for (const o of seen) {
        if (concepts[o.i] === concepts[s.i] || o.u <= s.u || o.u <= o.a.stay) continue;
        if (bestOf.get(concepts[o.i]) !== o.u) continue;
        ahead++;
        if (rival < 0 || o.u > seen[rival].u) rival = seen.indexOf(o);
      }
      const bar = s.a.stay + (ahead === 1 ? 0.35 : 0);
      if (ahead < 2 && s.u > bar && s.a.pays <= p.budget * 0.4) {
        t.buyers++;
        t.revenue += realised(g, s.a.pays);
        t.ret += retentionOf(s.a);
        t.bySeg[p.seg]++;
        note({ persona: p.id, genome: g.id, outcome: "buy" });
      } else {
        const why = ahead >= 1 && s.u > s.a.stay ? "rival" : reasonFor(s.a, Math.min(s.u, s.a.stay), whyRoll(p.id));
        t.reasons[why]++;
        note({ persona: p.id, genome: g.id, outcome: why, rival: rival >= 0 ? genomes[seen[rival].i].id : undefined });
      }
    }
  }

  const scores: Record<string, Score> = {};
  genomes.forEach((g, i) => (scores[g.id] = toScore(frame, g, tallies[i])));
  return { scores, decisions, evals };
}

/**
 * One offer against the whole population, no rivals. Deterministic: the same
 * people in the same mood every time, so two variants compare fairly.
 */
export function soloScore(frame: Frame, people: Persona[], g: Genome): { score: Score; decisions: Decision[] } {
  const t = newTally(frame);
  const concept = conceptOf(g);
  const decisions: Decision[] = [];
  for (const p of people) {
    t.shown++;
    if (!p.reach[g.channel]) continue;
    t.reached++;
    if (!looks(p.id, concept)) continue;
    const a = appraise(frame, p, g);
    const u = a.u + taste(p.id, concept);
    if (u > a.stay && a.pays <= p.budget * 0.4) {
      t.buyers++;
      t.revenue += realised(g, a.pays);
      t.ret += retentionOf(a);
      t.bySeg[p.seg]++;
      decisions.push({ persona: p.id, genome: g.id, outcome: "buy" });
    } else {
      // with no rival in the room, "chose a rival" reads as "almost"
      const why = reasonFor(a, Math.min(u, a.stay), whyRoll(p.id));
      t.reasons[why]++;
      decisions.push({ persona: p.id, genome: g.id, outcome: why });
    }
  }
  return { score: toScore(frame, g, t), decisions };
}

export function voiceLine(frame: Frame, d: Decision, p: Persona, g: Genome, rivalName?: string): string {
  const bank = frame.voices[d.outcome === "buy" ? "yes" : d.outcome];
  const line = bank[hashStr(`${d.persona}:${d.genome}:${d.outcome}`) % bank.length];
  const each = g.model === "split" ? g.price / Math.max(1, p.group) : g.price;
  return line
    .replaceAll("{price}", money(frame, g.price))
    .replaceAll("{each}", money(frame, round2(each)))
    .replaceAll("{name}", g.name)
    .replaceAll("{rival}", rivalName ?? "the other one")
    .replaceAll("{group}", String(p.group));
}

// --------------------------------------------------------------- evolution

/** Splitting a cost only makes sense for something a household shares. */
const modelsFor = (pain: { shared?: boolean }): PricingModel[] => (pain.shared ? ALL_MODELS : ALL_MODELS.filter((m) => m !== "split"));

function nearestIndex(xs: number[], x: number): number {
  let best = 0;
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
  return best;
}

type Lock = { pain: number; form: number; name: string };

function randomGenome(frame: Frame, r: Rng, id: string, gen: number, over: Partial<Genome> = {}): Genome {
  const L = frame.ladder;
  const pain = over.pain ?? Math.floor(r() * frame.pains.length);
  const painDef = frame.pains[pain];
  const forms = frame.forms.map((f, i) => ({ i, fit: f.fit[painDef.id] ?? 0.2 })).sort((a, b) => b.fit - a.fit);
  return {
    id,
    gen,
    parents: [],
    pain,
    pain2: -1,
    form: over.form ?? pick(r, forms.slice(0, 3)).i,
    focus: r() < 0.7 ? -1 : Math.floor(r() * frame.segments.length),
    // first guesses skew expensive, as founders' first guesses do
    price: L[Math.min(L.length - 1, Math.floor(L.length * (0.35 + r() * 0.65)))],
    model: r() < 0.7 ? "solo" : pick(r, modelsFor(painDef)),
    channel: Math.floor(r() * frame.channels.length),
    perks: r() < 0.65 ? [] : [pick(r, ALL_PERKS)],
    name: over.name ?? pick(r, painDef.names),
    ...over,
  };
}

function seedGenomes(frame: Frame, r: Rng, n: number, nextId: () => string, lock?: Lock): Genome[] {
  const out: Genome[] = [];
  if (lock) {
    while (out.length < n) {
      out.push({
        ...randomGenome(frame, r, nextId(), 0, { pain: lock.pain, form: lock.form, name: lock.name }),
        price: pick(r, frame.ladder),
        model: pick(r, modelsFor(frame.pains[lock.pain])),
      });
    }
    return out;
  }
  const perPain = Math.max(2, Math.floor(n / frame.pains.length));
  frame.pains.forEach((pain, pi) => {
    const forms = frame.forms.map((f, i) => ({ i, fit: f.fit[pain.id] ?? 0.2 })).sort((a, b) => b.fit - a.fit);
    for (let k = 0; k < perPain && out.length < n; k++) {
      const form = k < 2 ? forms[k].i : pick(r, forms.slice(0, 4)).i;
      out.push(randomGenome(frame, r, nextId(), 0, { pain: pi, form, name: pain.names[k % pain.names.length] }));
    }
  });
  while (out.length < n) out.push(randomGenome(frame, r, nextId(), 0));
  return out;
}

/**
 * Mutation steered by rejection reasons. Biology mutates blindly; here every
 * "no" came with a why, so the child is more likely to fix the named flaw.
 */
function mutate(frame: Frame, parent: Genome, score: Score | undefined, r: Rng, gen: number, id: string, lock?: Lock): Genome {
  const reasons = score?.reasons ?? { price: 1, trust: 1, need: 1, effort: 1, rival: 1 };
  const total = reasons.price + reasons.trust + reasons.need + reasons.effort + reasons.rival || 1;
  const share = (k: Reason) => reasons[k] / total;
  const L = frame.ladder;
  const at = nearestIndex(L, parent.price);
  const child: Genome = { ...parent, id, gen, parents: [parent.id], perks: [...parent.perks] };

  const ops: [string, number][] = [];
  if (at > 0) ops.push(["down", 1 + 6 * share("price")]);
  if (at < L.length - 1) ops.push(["up", 0.9]);
  ops.push(["model", 0.6 + 4 * share("price")]);
  if (parent.perks.length < ALL_PERKS.length) ops.push(["perk+", 0.6 + 6 * share("trust")]);
  if (parent.perks.length) ops.push(["perk-", 0.35]);
  ops.push(["channel", 1]);
  ops.push(["focus", 0.6 + 3 * share("need")]);
  if (!lock) {
    ops.push(["form", 0.4 + 3 * share("effort") + 1.5 * share("need")]);
    ops.push(["pain2", 0.45]);
    ops.push(["pivot", 0.12]);
  }
  const op = weighted(r, ops.map((o) => o[0]), ops.map((o) => o[1]));

  switch (op) {
    case "down": {
      const to = Math.max(0, at - 1 - Math.floor(r() * Math.min(3, at)));
      child.price = L[to];
      child.change = `price ${money(frame, parent.price)} to ${money(frame, child.price)}`;
      break;
    }
    case "up": {
      const to = Math.min(L.length - 1, at + 1 + Math.floor(r() * 2));
      child.price = L[to];
      child.change = `price ${money(frame, parent.price)} to ${money(frame, child.price)}`;
      break;
    }
    case "model": {
      const others = modelsFor(frame.pains[parent.pain]).filter((m) => m !== parent.model);
      const w: Record<PricingModel, number> = { split: 3, freemium: 2, success: 1.5, solo: 1 };
      child.model = weighted(r, others, others.map((m) => w[m]));
      child.change = `pricing: ${MODEL_LABEL[parent.model]} to ${MODEL_LABEL[child.model]}`;
      break;
    }
    case "perk+": {
      const missing = ALL_PERKS.filter((k) => !parent.perks.includes(k));
      const w: Record<Perk, number> = { "free-first": 3, guarantee: 2, badge: 1.5, human: 1.2 };
      const k = weighted(r, missing, missing.map((m) => w[m]));
      child.perks.push(k);
      child.change = `added ${PERK_LABEL[k]}`;
      break;
    }
    case "perk-": {
      const k = pick(r, parent.perks);
      child.perks = parent.perks.filter((x) => x !== k);
      child.change = `dropped ${PERK_LABEL[k]}`;
      break;
    }
    case "channel": {
      const others = frame.channels.map((_, i) => i).filter((i) => i !== parent.channel);
      const reachOf = (i: number) => {
        const ch = frame.channels[i];
        if (parent.focus >= 0) return ch.reach[frame.segments[parent.focus].id] ?? 0.2;
        return frame.segments.reduce((s, seg) => s + seg.share * (ch.reach[seg.id] ?? 0.2), 0);
      };
      child.channel = weighted(r, others, others.map((i) => reachOf(i) / Math.pow(0.02 + frame.channels[i].cost, 0.3)));
      child.change = `channel: ${frame.channels[parent.channel].name} to ${frame.channels[child.channel].name}`;
      break;
    }
    case "focus": {
      let best = -1;
      let bestLift = 0;
      if (score && score.buyers > 0) {
        frame.segments.forEach((seg, i) => {
          const lift = score.bySeg[i] / score.buyers / seg.share;
          if (lift > bestLift) {
            bestLift = lift;
            best = i;
          }
        });
      } else best = Math.floor(r() * frame.segments.length);
      child.focus = best === parent.focus ? -1 : best;
      const nameOf = (i: number) => (i < 0 ? "everyone" : frame.segments[i].name.toLowerCase());
      child.change = `pitch: ${nameOf(parent.focus)} to ${nameOf(child.focus)}`;
      break;
    }
    case "form": {
      const painId = frame.pains[parent.pain].id;
      const others = frame.forms.map((_, i) => i).filter((i) => i !== parent.form);
      child.form = weighted(r, others, others.map((i) => Math.pow(frame.forms[i].fit[painId] ?? 0.2, 2)));
      child.change = `format: ${frame.forms[parent.form].name.toLowerCase()} to ${frame.forms[child.form].name.toLowerCase()}`;
      break;
    }
    case "pain2": {
      if (parent.pain2 >= 0) {
        child.pain2 = -1;
        child.change = "narrowed to one job";
      } else {
        const form = frame.forms[parent.form];
        const others = frame.pains.map((_, i) => i).filter((i) => i !== parent.pain);
        child.pain2 = weighted(r, others, others.map((i) => Math.pow(form.fit[frame.pains[i].id] ?? 0.1, 2)));
        child.change = `also covers ${frame.pains[child.pain2].name.toLowerCase()}`;
      }
      break;
    }
    default: {
      const form = frame.forms[parent.form];
      const others = frame.pains.map((_, i) => i).filter((i) => i !== parent.pain);
      child.pain = weighted(r, others, others.map((i) => form.fit[frame.pains[i].id] ?? 0.1));
      child.pain2 = -1;
      if (child.model === "split" && !frame.pains[child.pain].shared) child.model = "solo";
      child.name = pick(r, frame.pains[child.pain].names);
      child.change = `pivot to ${frame.pains[child.pain].name.toLowerCase()}`;
    }
  }
  return child;
}

function crossover(a: Genome, b: Genome, r: Rng, gen: number, id: string): Genome {
  const perks = Array.from(new Set([...a.perks, ...b.perks])).filter(() => r() < 0.7);
  return {
    ...a,
    id,
    gen,
    parents: [a.id, b.id],
    price: r() < 0.5 ? a.price : b.price,
    model: r() < 0.5 || b.model === "split" ? a.model : b.model,
    channel: r() < 0.5 ? a.channel : b.channel,
    focus: r() < 0.5 ? a.focus : b.focus,
    perks,
    change: `cross of ${a.name} and ${b.name}`,
  };
}

export type EvolveOptions = { seed: number; generations?: number; size?: number; lock?: Lock };

/**
 * The whole evolutionary run, computed in one go and returned as a record the
 * UI replays generation by generation. Computing first and animating second
 * keeps the range chart's layout stable while it plays.
 */
export function runEvolution(frame: Frame, people: Persona[], opts: EvolveOptions): Run {
  const r = mulberry32(opts.seed);
  const G = opts.generations ?? 10;
  const P = opts.size ?? 36;
  let counter = 0;
  const nextId = () => "g" + (++counter).toString(36).padStart(3, "0");

  let pop = seedGenomes(frame, r, P, nextId, opts.lock);
  const genomes: Record<string, Genome> = {};
  const lastSeen: Record<string, number> = {};
  const gens: GenRecord[] = [];
  let prev: Record<string, Score> = {};
  let totalDecisions = 0;

  for (let gen = 0; gen <= G; gen++) {
    for (const g of pop) {
      genomes[g.id] = g;
      lastSeen[g.id] = gen;
    }
    const { scores, decisions, evals } = evaluate(frame, people, pop, r);
    totalDecisions += evals;
    const ranked = [...pop].sort((a, b) => scores[b.id].fitness - scores[a.id].fitness);

    let headline: Headline | undefined;
    for (const g of pop) {
      if (g.gen !== gen || g.parents.length !== 1 || !g.change) continue;
      const before = prev[g.parents[0]];
      if (!before) continue;
      const gain = scores[g.id].fitness - before.fitness;
      if (scores[g.id].fitness > 0 && gain > (headline ? headline.to - headline.from : 0)) {
        headline = { child: g.id, parent: g.parents[0], label: g.change, from: before.fitness, to: scores[g.id].fitness };
      }
    }

    // Keep the overall best, plus the best idea in each niche so variety survives.
    const keep: Genome[] = ranked.slice(0, Math.round(P * 0.25));
    const seenPain = new Set(keep.map((g) => g.pain));
    for (const g of ranked) {
      if (keep.length >= Math.round(P * 0.5)) break;
      if (seenPain.has(g.pain)) continue;
      seenPain.add(g.pain);
      keep.push(g);
    }
    const last = gen === G;
    const keepIds = new Set(keep.map((g) => g.id));
    const fits = pop.map((g) => scores[g.id].fitness);

    gens.push({
      gen,
      alive: pop.map((g) => g.id),
      born: pop.filter((g) => g.gen === gen).map((g) => g.id),
      culled: last ? [] : pop.filter((g) => !keepIds.has(g.id)).map((g) => g.id),
      scores,
      best: ranked[0].id,
      bestFit: scores[ranked[0].id].fitness,
      meanFit: fits.reduce((s, x) => s + x, 0) / fits.length,
      decisions,
      headline,
      evals,
    });
    if (last) break;

    const next = [...keep];
    const weights = keep.map((g) => Math.pow(Math.max(1, scores[g.id].fitness), 1.3));
    while (next.length < P) {
      const roll = r();
      if (!opts.lock && roll < (gen < 5 ? 0.12 : 0.04)) {
        next.push(randomGenome(frame, r, nextId(), gen + 1));
      } else if (roll < 0.34 && keep.length > 1) {
        const a = weighted(r, keep, weights);
        const b = weighted(r, keep.filter((g) => g.id !== a.id), keep.filter((g) => g.id !== a.id).map((g) => Math.max(1, scores[g.id].fitness)));
        const [hi, lo] = scores[a.id].fitness >= scores[b.id].fitness ? [a, b] : [b, a];
        next.push(crossover(hi, lo, r, gen + 1, nextId()));
      } else {
        const parent = weighted(r, keep, weights);
        next.push(mutate(frame, parent, scores[parent.id], r, gen + 1, nextId(), opts.lock));
      }
    }
    prev = scores;
    pop = next;
  }

  // Row order for the range chart: a depth-first walk of the family forest,
  // so every child sits directly under its parent.
  const kids: Record<string, string[]> = {};
  const roots: string[] = [];
  for (const g of Object.values(genomes)) {
    if (g.parents.length) (kids[g.parents[0]] ??= []).push(g.id);
    else roots.push(g.id);
  }
  roots.sort((a, b) => genomes[a].pain - genomes[b].pain || genomes[a].gen - genomes[b].gen || a.localeCompare(b));
  const order: string[] = [];
  const walk = (id: string) => {
    order.push(id);
    for (const k of (kids[id] ?? []).sort((a, b) => genomes[a].gen - genomes[b].gen || a.localeCompare(b))) walk(k);
  };
  roots.forEach(walk);

  const final = gens[gens.length - 1];
  const finalRank = [...final.alive].sort((a, b) => final.scores[b].fitness - final.scores[a].fitness);
  const survivors: string[] = [];
  const taken = new Set<number>();
  for (const id of finalRank) {
    if (survivors.length >= 3) break;
    if (taken.has(genomes[id].pain) || final.scores[id].fitness <= 0) continue;
    taken.add(genomes[id].pain);
    survivors.push(id);
  }
  for (const id of finalRank) {
    if (survivors.length >= 3) break;
    if (!survivors.includes(id)) survivors.push(id);
  }

  return { seed: opts.seed, genomes, gens, lastSeen, order, survivors, totalDecisions, ideasTested: Object.keys(genomes).length };
}

/** The line of ancestors from a genome back to its seed, oldest first. */
export function lineage(run: Run, id: string): string[] {
  const out: string[] = [];
  let cur: string | undefined = id;
  while (cur) {
    out.unshift(cur);
    cur = run.genomes[cur]?.parents[0];
  }
  return out;
}

// ------------------------------------------------------ evidence and board

export function evidenceFor(frame: Frame, people: Persona[], g: Genome): Evidence {
  const { score, decisions } = soloScore(frame, people, g);
  const sweep = frame.ladder.map((price) => {
    const s = soloScore(frame, people, { ...g, price }).score;
    return { price, conv: s.conv, revenue: s.revenue, fitness: s.fitness };
  });
  const bestPrice = sweep.reduce((a, b) => (b.fitness > a.fitness ? b : a)).price;

  const wanted: Outcome[] = ["buy", "buy", "price", "trust", "need", "effort"];
  const quotes: Quote[] = [];
  const used = new Set<number>();
  for (const outcome of wanted) {
    const d = decisions.find((x) => x.outcome === outcome && !used.has(x.persona));
    if (!d) continue;
    used.add(d.persona);
    quotes.push({ persona: d.persona, outcome, text: voiceLine(frame, d, people[d.persona], g) });
  }

  return { score, sweep, bestPrice, quotes, week: launchWeek(frame, score) };
}

/** A first week at real market size: three in ten reachable people see it once. */
export function launchWeek(frame: Frame, score: Score): { seen: number; visitors: number; paying: number; revenue: number } {
  const reachedShare = score.shown ? score.reached / score.shown : 0;
  const seen = frame.size * reachedShare * 0.3;
  return {
    seen: Math.round(seen),
    visitors: Math.round(seen * LOOK_RATE),
    paying: Math.round(seen * score.conv),
    revenue: Math.round((frame.size / 1000) * score.revenue * 0.3),
  };
}

/**
 * A brand nobody has heard of meets more doubt than the tournament assumed.
 * The board plans against that harsher cohort.
 */
export function launchCohort(people: Persona[]): Persona[] {
  return people.map((p) => ({ ...p, scepticism: clamp(p.scepticism * 1.25, 0, 1) }));
}

export function proposeExperiments(frame: Frame, cohort: Persona[], g: Genome): { base: Score; experiments: Experiment[] } {
  const base = soloScore(frame, cohort, g).score;
  const L = frame.ladder;
  const at = nearestIndex(L, g.price);
  const cands: Omit<Experiment, "before" | "after" | "uplift">[] = [];

  if (at > 0) cands.push({ id: "down", label: `Drop the price to ${money(frame, L[at - 1])}`, detail: "More people say yes; each pays less.", patch: { price: L[at - 1] } });
  if (at < L.length - 1) cands.push({ id: "up", label: `Raise the price to ${money(frame, L[at + 1])}`, detail: "Fewer people say yes; each pays more.", patch: { price: L[at + 1] } });
  for (const k of ALL_PERKS) {
    if (g.perks.includes(k)) continue;
    cands.push({ id: `perk-${k}`, label: `Add ${PERK_LABEL[k]}`, detail: "Answers doubt at the cost of some margin.", patch: { perks: [...g.perks, k] } });
  }
  for (const m of ["split", "freemium"] as PricingModel[]) {
    if (g.model === m) continue;
    cands.push({ id: `model-${m}`, label: `Switch pricing to "${MODEL_LABEL[m]}"`, detail: "Changes who pays and how much it feels like.", patch: { model: m } });
  }
  frame.channels.forEach((ch, i) => {
    if (i === g.channel) return;
    cands.push({ id: `ch-${ch.id}`, label: `Move marketing to ${ch.name.toLowerCase()}`, detail: "Different reach, different cost per person.", patch: { channel: i } });
  });

  const experiments = cands
    .map((c) => {
      const s = soloScore(frame, cohort, { ...g, ...c.patch }).score;
      return { ...c, before: base.revenue, after: s.revenue, uplift: (s.fitness - base.fitness) / Math.max(1, Math.abs(base.fitness)) };
    })
    .sort((a, b) => b.uplift - a.uplift)
    .slice(0, 3);
  return { base, experiments };
}

export function topReason(score: Score): Reason {
  const entries = Object.entries(score.reasons) as [Reason, number][];
  // "not their problem" and "chose a rival" are true but give the board nothing to fix
  return entries.filter(([k]) => k !== "rival" && k !== "need").sort((a, b) => b[1] - a[1])[0][0];
}

// ------------------------------------- one idea, from first guess to best version
//
// The demo path. Take one idea exactly as a founder described it, show it to
// the whole crowd, then test every version of it and keep the one customers
// actually choose.

/** What one person did with one offer. */
export const SAW = { never: 0, scrolled: 1, need: 2, effort: 3, trust: 4, price: 5, bought: 6 } as const;

/** The same rule as soloScore, kept per person so the crowd can be drawn. */
export function crowdStates(frame: Frame, people: Persona[], g: Genome): Uint8Array {
  const out = new Uint8Array(people.length);
  const concept = conceptOf(g);
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p.reach[g.channel]) continue;
    if (!looks(p.id, concept)) {
      out[i] = SAW.scrolled;
      continue;
    }
    const a = appraise(frame, p, g);
    const u = a.u + taste(p.id, concept);
    if (u > a.stay) {
      out[i] = a.pays <= p.budget * 0.4 ? SAW.bought : SAW.price;
      continue;
    }
    const why = reasonFor(a, u, whyRoll(p.id));
    out[i] = why === "price" ? SAW.price : why === "trust" ? SAW.trust : why === "effort" ? SAW.effort : SAW.need;
  }
  return out;
}

export type Funnel = { total: number; reached: number; looked: number; bought: number; price: number; trust: number; need: number; effort: number };

export function funnelOf(states: Uint8Array): Funnel {
  const f: Funnel = { total: states.length, reached: 0, looked: 0, bought: 0, price: 0, trust: 0, need: 0, effort: 0 };
  for (let i = 0; i < states.length; i++) {
    const s = states[i];
    if (s === SAW.never) continue;
    f.reached++;
    if (s === SAW.scrolled) continue;
    f.looked++;
    if (s === SAW.bought) f.bought++;
    else if (s === SAW.price) f.price++;
    else if (s === SAW.trust) f.trust++;
    else if (s === SAW.effort) f.effort++;
    else f.need++;
  }
  return f;
}

export const outcomeOf = (state: number): Outcome | null =>
  state === SAW.bought ? "buy" : state === SAW.price ? "price" : state === SAW.trust ? "trust" : state === SAW.effort ? "effort" : state === SAW.need ? "need" : null;

/** Sales per 1,000 people, after the cost of reaching them. The number the search maximises. */
export function netSales(frame: Frame, g: Genome, s: Score): number {
  const reachedShare = s.shown ? s.reached / s.shown : 0;
  return s.revenue - frame.channels[g.channel].cost * reachedShare * 1000 * 0.2;
}

/** A per-1,000 figure scaled to the whole market. */
export const acrossMarket = (frame: Frame, per1000: number) => Math.round((per1000 * frame.size) / 1000);

export const PAY_PLAIN: Record<PricingModel, string> = {
  solo: "one person pays",
  split: "the group splits the cost",
  freemium: "free to start, pay for more",
  success: "pay only if it works",
};

export const PERK_PLAIN: Record<Perk, string> = {
  "free-first": "first use free",
  guarantee: "a money-back guarantee",
  badge: "an expert-checked badge",
  human: "a real person to fall back on",
};

const PAY_BECAUSE: Record<PricingModel, string> = {
  solo: "A plain price sold better than a clever one.",
  split: "Nobody wanted to pay for the whole group. Most would happily pay their share.",
  freemium: "People wanted to try it before paying anything.",
  success: "People would not risk money on a name they had never heard of.",
};

const pc = (x: number) => `${Math.round(x * 100)}%`;

export type ChangeNote = { title: string; because: string };

/** Every difference between two versions, with the reason the crowd gave for it. */
export function explainChange(frame: Frame, people: Persona[], a: Genome, b: Genome): ChangeNote[] {
  const fa = funnelOf(crowdStates(frame, people, a));
  // of the people who have the problem and still walked away
  const left = Math.max(1, fa.price + fa.trust + fa.effort);
  const notes: ChangeNote[] = [];
  if (a.model !== b.model) notes.push({ title: `New way to pay: ${PAY_PLAIN[b.model]}`, because: PAY_BECAUSE[b.model] });
  if (a.price !== b.price) {
    notes.push(
      b.price < a.price
        ? { title: `Price cut from ${money(frame, a.price)} to ${money(frame, b.price)}`, because: `${pc(fa.price / left)} of the people who wanted it but walked away said it cost too much.` }
        : { title: `Price raised from ${money(frame, a.price)} to ${money(frame, b.price)}`, because: "Hardly anyone was leaving over price, so there was room to charge more." },
    );
  }
  for (const k of b.perks) {
    if (!a.perks.includes(k)) notes.push({ title: `Added ${PERK_PLAIN[k]}`, because: `${pc(fa.trust / left)} of the people who wanted it but walked away did not trust a new name.` });
  }
  for (const k of a.perks) {
    if (!b.perks.includes(k)) notes.push({ title: `Dropped ${PERK_PLAIN[k]}`, because: "It cost more than the extra customers it won." });
  }
  if (a.channel !== b.channel) {
    const fb = funnelOf(crowdStates(frame, people, b));
    notes.push({
      title: `Advertising moved to ${frame.channels[b.channel].name.toLowerCase()}`,
      because:
        fb.reached >= fa.reached
          ? `Only ${pc(fa.reached / fa.total)} of people ever saw it. Now ${pc(fb.reached / fb.total)} do.`
          : `It reaches fewer people (${pc(fb.reached / fb.total)}) but costs far less for each one.`,
    });
  }
  if (a.focus !== b.focus) {
    notes.push(
      b.focus >= 0
        ? { title: `Pitch rewritten for ${frame.segments[b.focus].name.toLowerCase()}`, because: "They feel this problem most. A message written for one group lands harder than one written for everyone." }
        : { title: "Pitch widened to everyone", because: "Other groups wanted it too, so a narrow pitch was losing sales." },
    );
  }
  return notes;
}

export type Version = { g: Genome; score: Score; value: number; buyers: number };
export type PathStep = { version: Version; notes: ChangeNote[] };
export type Searched = {
  start: Version;
  best: Version;
  /** how many versions were shown to the crowd */
  tested: number;
  /** best sales for each way to pay (rows) at each price (columns), per 1,000 people */
  grid: { model: PricingModel; cells: { price: number; value: number }[] }[];
  /** from the first guess to the best version, one change at a time */
  path: PathStep[];
};

/**
 * One idea's whole audience, laid out flat. Who stops to look at a concept,
 * and how each of them feels about it, never changes between versions, so it
 * is worked out once. That is what makes it affordable to test every version
 * on every person: the inner loop is arithmetic over a few thousand numbers.
 */
type Audience = {
  n: number;
  need: Float64Array;
  effort: Float64Array;
  stay: Float64Array;
  budget: Float64Array;
  priceW: Float64Array;
  scep: Float64Array;
  group: Float64Array;
  mood: Float64Array;
  seg: Int16Array;
  /** one bit per channel that reaches this person */
  reach: Uint8Array;
  /** how many people in the whole crowd each channel reaches */
  reached: number[];
};

function prepareAudience(frame: Frame, people: Persona[], first: Genome): Audience {
  const concept = conceptOf(first);
  const form = frame.forms[first.form];
  const fit = form.fit[frame.pains[first.pain].id] ?? 0.3;
  const fit2 = first.pain2 >= 0 ? (form.fit[frame.pains[first.pain2].id] ?? 0.3) : 0;
  const who: number[] = [];
  const reached = frame.channels.map(() => 0);
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    for (let c = 0; c < reached.length; c++) if (p.reach[c]) reached[c]++;
    if (looks(p.id, concept)) who.push(i);
  }
  const n = who.length;
  const a: Audience = {
    n,
    need: new Float64Array(n),
    effort: new Float64Array(n),
    stay: new Float64Array(n),
    budget: new Float64Array(n),
    priceW: new Float64Array(n),
    scep: new Float64Array(n),
    group: new Float64Array(n),
    mood: new Float64Array(n),
    seg: new Int16Array(n),
    reach: new Uint8Array(n),
    reached,
  };
  for (let j = 0; j < n; j++) {
    const p = people[who[j]];
    let need = p.pains[first.pain] * fit;
    if (first.pain2 >= 0) need += 0.3 * p.pains[first.pain2] * fit2;
    a.need[j] = need;
    a.effort[j] = form.effort * (1 - p.tech) * 0.8;
    a.stay[j] = 0.95 + 0.55 * p.diy;
    a.budget[j] = p.budget;
    a.priceW[j] = 0.5 + p.priceSens;
    a.scep[j] = p.scepticism;
    a.group[j] = Math.max(1, p.group);
    a.mood[j] = taste(p.id, concept);
    a.seg[j] = p.seg;
    let bits = 0;
    for (let c = 0; c < reached.length; c++) if (p.reach[c]) bits |= 1 << c;
    a.reach[j] = bits;
  }
  return a;
}

/** One version against the whole crowd. The same sums as `appraise` and `soloScore`, without the bookkeeping. */
export function quickTest(frame: Frame, a: Audience, crowd: number, g: Pick<Genome, "model" | "price" | "channel" | "focus" | "perks">): { value: number; buyers: number } {
  const bit = 1 << g.channel;
  let confidence = 0.3 + (g.model === "success" ? 0.15 : 0) + (g.model === "freemium" ? 0.12 : 0);
  for (const k of g.perks) confidence += PERK_TRUST[k];
  const calm = 1 - Math.min(1, confidence);
  const split = g.model === "split";
  let buyers = 0;
  let revenue = 0;
  for (let j = 0; j < a.n; j++) {
    if (!(a.reach[j] & bit)) continue;
    let need = a.need[j];
    if (g.focus >= 0) need *= g.focus === a.seg[j] ? 1.22 : 0.72;
    const pays = split ? g.price / a.group[j] : g.price;
    let felt = pays;
    if (g.model === "freemium") felt = pays * 0.55;
    if (g.model === "success") felt = pays * 0.5;
    const price = a.priceW[j] * (felt / a.budget[j]) * PRICE_WEIGHT;
    const u = 3 * need - price - a.scep[j] * calm * 1.1 - a.effort[j] + a.mood[j];
    if (u > a.stay[j] && pays <= a.budget[j] * 0.4) {
      buyers++;
      revenue += realised(g as Genome, pays);
    }
  }
  const value = (revenue / crowd) * 1000 - frame.channels[g.channel].cost * (a.reached[g.channel] / crowd) * 1000 * 0.2;
  return { value, buyers };
}

export const audienceFor = prepareAudience;

/**
 * Test every version of one idea on every person. The idea itself never
 * changes; what changes is what a founder could change on a Monday morning:
 * the price, how people pay, where it is advertised, and who the pitch is
 * written for. Trust-builders (guarantees, free trials) are left for after
 * launch.
 */
export function searchIdea(frame: Frame, people: Persona[], first: Genome): Searched {
  const models = modelsFor(frame.pains[first.pain]);
  const focuses = [-1, ...frame.segments.map((_, i) => i)];
  const measure = (g: Genome): Version => {
    const score = soloScore(frame, people, g).score;
    return { g, score, value: netSales(frame, g, score), buyers: score.buyers };
  };

  const audience = prepareAudience(frame, people, first);
  const start = measure(first);
  let bestG = first;
  let bestValue = start.value;
  let tested = 0;
  const grid: Searched["grid"] = [];
  for (const model of models) {
    const cells: { price: number; value: number }[] = [];
    for (const price of frame.ladder) {
      let top = -Infinity;
      for (let channel = 0; channel < frame.channels.length; channel++) {
        for (const focus of focuses) {
          tested++;
          const v = quickTest(frame, audience, people.length, { model, price, channel, focus, perks: first.perks }).value;
          if (v > top) top = v;
          if (v > bestValue + 1e-9) {
            bestValue = v;
            bestG = { ...first, id: `v${tested}`, model, price, channel, focus };
          }
        }
      }
      cells.push({ price, value: top });
    }
    grid.push({ model, cells });
  }
  const best = bestG === first ? start : measure(bestG);

  const path = pathBetween(frame, people, first, best.g);
  return { start, best: path.length ? path[path.length - 1].version : start, tested, grid, path };
}

/** One version, measured in full. */
export function measureVersion(frame: Frame, people: Persona[], g: Genome): Version {
  const score = soloScore(frame, people, g).score;
  return { g, score, value: netSales(frame, g, score), buyers: score.buyers };
}

/**
 * Explain the gap between two versions as a walk from one to the other,
 * taking at each step whichever single change helps most.
 */
export function pathBetween(frame: Frame, people: Persona[], from: Genome, to: Genome): PathStep[] {
  const path: PathStep[] = [];
  let here = measureVersion(frame, people, from);
  const todo = new Set((["model", "price", "channel", "focus"] as const).filter((k) => from[k] !== to[k]));
  while (todo.size) {
    let pickKey: "model" | "price" | "channel" | "focus" | null = null;
    let pickVersion: Version | null = null;
    for (const k of todo) {
      const v = measureVersion(frame, people, { ...here.g, id: `p${path.length}${k}`, [k]: to[k] });
      if (!pickVersion || v.value > pickVersion.value) {
        pickVersion = v;
        pickKey = k;
      }
    }
    if (!pickVersion || !pickKey) break;
    path.push({ version: pickVersion, notes: explainChange(frame, people, here.g, pickVersion.g) });
    here = pickVersion;
    todo.delete(pickKey);
  }
  return path;
}

export type Lever = "price" | "model" | "channel" | "focus";
export type Choice = { lever: Lever; genome: Genome; title: string; buyers: number; value: number };
export type { Audience };

const PAY_ACTION: Record<PricingModel, string> = {
  solo: "Charge one person up front",
  split: "Let the group split the cost",
  freemium: "Make it free to start",
  success: "Charge only if it works",
};

export const LEVER_NAME: Record<Lever, string> = { price: "Price", model: "How people pay", channel: "Where it is advertised", focus: "Who it is for" };

/**
 * The founder's next move. For each thing they could change, the single
 * change that would help most, tested on the whole crowd. A lever that is
 * already at its best is left out.
 */
export function choicesFor(frame: Frame, people: Persona[], audience: Audience, g: Genome): Choice[] {
  const crowd = people.length;
  const now = quickTest(frame, audience, crowd, g).value;
  const out: Choice[] = [];
  const consider = (lever: Lever, candidates: Genome[], title: (c: Genome) => string) => {
    let best: Choice | null = null;
    for (const c of candidates) {
      const r = quickTest(frame, audience, crowd, c);
      if (!best || r.value > best.value) best = { lever, genome: c, title: title(c), buyers: r.buyers, value: r.value };
    }
    if (best && best.value > now + 1e-6) out.push(best);
  };
  consider(
    "price",
    frame.ladder.filter((p) => p !== g.price).map((price) => ({ ...g, price })),
    (c) => `${c.price < g.price ? "Cut" : "Raise"} the price to ${money(frame, c.price)}`,
  );
  consider(
    "model",
    modelsFor(frame.pains[g.pain])
      .filter((m) => m !== g.model)
      .map((model) => ({ ...g, model })),
    (c) => PAY_ACTION[c.model],
  );
  consider(
    "channel",
    frame.channels.map((_, i) => i).filter((i) => i !== g.channel).map((channel) => ({ ...g, channel })),
    (c) => `Advertise through ${frame.channels[c.channel].name.toLowerCase()}`,
  );
  consider(
    "focus",
    [-1, ...frame.segments.map((_, i) => i)].filter((f) => f !== g.focus).map((focus) => ({ ...g, focus })),
    (c) => (c.focus >= 0 ? `Aim it at ${frame.segments[c.focus].name.toLowerCase()}` : "Aim it at everyone"),
  );
  return out;
}
