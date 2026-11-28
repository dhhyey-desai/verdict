// Go Global: relaunch a winning business in another market.
//
// The idea is kept. Everything a new market would change is tested again on
// a local crowd: the price, how people pay, where it is advertised and who
// the pitch is for.

import { clamp } from "./rng";
import { buildPopulation, searchIdea } from "./sim";
import type { City, Frame, Genome } from "./types";

/** The home market, re-based to another city's money, habits and channels. */
export function localFrame(home: Frame, city: City): Frame {
  return {
    ...home,
    id: `${home.id}-${city.id}`,
    market: city.market,
    place: `${city.city}, ${city.country}`,
    size: city.size,
    currency: city.currency,
    ladder: city.ladder,
    segments: home.segments.map((s) => ({
      ...s,
      budget: [Math.round(s.budget[0] * city.budgetMul), Math.round(s.budget[1] * city.budgetMul)] as [number, number],
      priceSens: clamp(s.priceSens + city.priceSensShift, 0.05, 1),
      scepticism: clamp(s.scepticism + city.scepticismShift, 0.05, 1),
    })),
    channels: home.channels.map((c, i) => ({ ...c, name: city.channels[i] ?? c.name, cost: c.cost * city.fx * 0.35 })),
    pains: home.pains.map((p) => ({ ...p, spend: Math.round(p.spend * city.budgetMul * 0.6) })),
  };
}

export type Localisation = {
  frame: Frame;
  winner: Genome;
  /** buyers as a share of the local people it reached */
  conv: number;
  buyers: number;
  sample: number;
  tested: number;
  /** the home price converted at the exchange rate */
  naivePrice: number;
};

export function localise(home: Frame, city: City, concept: Genome, seed: number): Localisation {
  const frame = localFrame(home, city);
  const people = buildPopulation(frame, 6000, seed);
  const converted = concept.price * city.fx;
  const start = city.ladder.reduce((a, b) => (Math.abs(b - converted) < Math.abs(a - converted) ? b : a));
  const found = searchIdea(frame, people, { ...concept, price: start });
  const s = found.best.score;
  return {
    frame,
    winner: found.best.g,
    conv: s.reached ? s.buyers / s.reached : 0,
    buyers: s.buyers,
    sample: people.length,
    tested: found.tested,
    naivePrice: Number(converted.toPrecision(2)),
  };
}
