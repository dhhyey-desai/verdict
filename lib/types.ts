// Shared vocabulary for the whole system. One file so the simulation, the
// API routes and the UI cannot drift apart.

/** A slice of the market. Trait values are segment means in 0..1. */
export type Segment = {
  id: string;
  name: string;
  /** share of the population, all shares sum to 1 */
  share: number;
  /** weekly money they can choose how to spend, in the frame's currency */
  budget: [number, number];
  priceSens: number;
  scepticism: number;
  /** comfort with trying a new app */
  tech: number;
  /** how many people would share a cost (a household, a team) */
  group: [number, number];
  ages: [number, number];
  blurb: string;
};

/** A recurring frustration. `by` maps segment id to [share affected, how badly]. */
export type Pain = {
  id: string;
  name: string;
  /** the complaint in the customer's own words */
  line: string;
  workaround: string;
  /** weekly money already spent coping with it */
  spend: number;
  by: Record<string, [number, number]>;
  /** names a business solving this might carry */
  names: string[];
  /** true when a household or team would share the cost of fixing it */
  shared?: boolean;
};

export type Channel = {
  id: string;
  name: string;
  /** segment id to probability that one push reaches a person */
  reach: Record<string, number>;
  /** cost to put the offer in front of one person */
  cost: number;
};

/** A kind of AI service Forge knows how to build. */
export type Form = {
  id: string;
  name: string;
  does: string;
  /** how completely Forge can build it today, 0..1 */
  build: number;
  /** setup friction for the customer, 0..1 */
  effort: number;
  /** pain id to how well this form relieves it, 0..1 */
  fit: Record<string, number>;
};

export type Reason = "price" | "trust" | "need" | "effort" | "rival";
export type Outcome = "buy" | Reason;

export type Voices = Record<Reason | "yes", string[]>;

export type Frame = {
  id: string;
  market: string;
  place: string;
  /** real-world headcount the sample stands for */
  size: number;
  currency: { code: string; symbol: string };
  /** price points evolution may choose from, low to high */
  ladder: number[];
  segments: Segment[];
  pains: Pain[];
  channels: Channel[];
  forms: Form[];
  names: string[];
  voices: Voices;
  source: "cassette" | "live";
  note?: string;
};

export type Persona = {
  id: number;
  name: string;
  age: number;
  seg: number;
  budget: number;
  priceSens: number;
  scepticism: number;
  tech: number;
  /** tendency to cope with a free workaround */
  diy: number;
  group: number;
  /** intensity per pain, 0 when unaffected */
  pains: number[];
  /** per channel: 1 if a push through it reaches this person, else 0 */
  reach: number[];
  /** plate position, 0..1 */
  x: number;
  y: number;
};

export type PricingModel = "solo" | "split" | "freemium" | "success";
export type Perk = "free-first" | "guarantee" | "badge" | "human";

/** The DNA of a business idea. Indexes point into the frame's arrays. */
export type Genome = {
  id: string;
  gen: number;
  parents: string[];
  pain: number;
  /** secondary pain, -1 for none */
  pain2: number;
  form: number;
  /** segment the pitch is written for, -1 for everyone */
  focus: number;
  price: number;
  model: PricingModel;
  channel: number;
  perks: Perk[];
  name: string;
  /** what changed relative to the parent */
  change?: string;
};

export type Score = {
  fitness: number;
  shown: number;
  reached: number;
  buyers: number;
  /** buyers as a share of people reached */
  conv: number;
  /** weekly revenue per 1,000 people in the market */
  revenue: number;
  retention: number;
  bySeg: number[];
  reasons: Record<Reason, number>;
};

export type Decision = {
  persona: number;
  genome: string;
  outcome: Outcome;
  rival?: string;
};

export type Headline = {
  child: string;
  parent: string;
  label: string;
  from: number;
  to: number;
};

export type GenRecord = {
  gen: number;
  alive: string[];
  born: string[];
  culled: string[];
  scores: Record<string, Score>;
  best: string;
  bestFit: number;
  meanFit: number;
  decisions: Decision[];
  headline?: Headline;
  /** customer decisions simulated in this generation */
  evals: number;
};

export type Run = {
  seed: number;
  genomes: Record<string, Genome>;
  gens: GenRecord[];
  /** last generation each genome was alive in */
  lastSeen: Record<string, number>;
  /** row order for the range chart */
  order: string[];
  survivors: string[];
  totalDecisions: number;
  ideasTested: number;
};

export type Quote = { persona: number; outcome: Outcome; text: string };

export type Evidence = {
  score: Score;
  sweep: { price: number; conv: number; revenue: number; fitness: number }[];
  bestPrice: number;
  quotes: Quote[];
  /** simulated launch week at real market size */
  week: { seen: number; visitors: number; paying: number; revenue: number };
};

export type Experiment = {
  id: string;
  label: string;
  detail: string;
  patch: Partial<Pick<Genome, "price" | "model" | "channel" | "perks" | "focus">>;
  before: number;
  after: number;
  /** relative change in weekly revenue */
  uplift: number;
};

// ---------------------------------------------------------------- businesses

export type ServiceField = {
  id: string;
  label: string;
  type: "textarea" | "text";
  placeholder?: string;
  /** example input, used by "Fill with an example" */
  sample?: string;
};

export type Spec = {
  slug: string;
  name: string;
  kind: string;
  tagline: string;
  palette: { bg: string; ink: string; accent: string; soft: string };
  hero: { title: string; sub: string; cta: string };
  points: { title: string; body: string }[];
  faq: { q: string; a: string }[];
  service: {
    title: string;
    intro: string;
    fields: ServiceField[];
    button: string;
    /** instructions for the model that performs the service */
    system: string;
    resultTitle: string;
    /** worked example shown when no model is connected */
    sample: string;
  };
  staff: { name: string; greeting: string; persona: string };
  /** `unit` is what one purchase buys ("check", "month"); `group` is who splits it ("house") */
  pricing: { unit: string; group: string; note: string };
  disclaimer: string;
};

/** A place Go Global can relaunch a business in. */
export type City = {
  id: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  lang: string;
  currency: { code: string; symbol: string };
  /** local currency per pound, illustrative */
  fx: number;
  ladder: number[];
  /** local currency of weekly free money per pound of the home budget */
  budgetMul: number;
  priceSensShift: number;
  scepticismShift: number;
  size: number;
  market: string;
  channels: string[];
};

export type LocalePack = {
  id: string;
  city: string;
  country: string;
  lang: string;
  currency: { code: string; symbol: string };
  price: number;
  model: PricingModel;
  channel: string;
  hero: { title: string; sub: string; cta: string };
  tagline: string;
  localPain: string;
  greeting: string;
  /** what a straight currency conversion would have charged */
  naivePrice: number;
  conv: number;
};

export type Business = {
  slug: string;
  spec: Spec;
  market: string;
  currency: { code: string; symbol: string };
  gene: {
    price: number;
    model: PricingModel;
    perks: Perk[];
    channel: string;
    focus: string;
    pain: string;
    form: string;
  };
  locales: Record<string, LocalePack>;
  source: "cassette" | "live";
  createdAt: number;
};

export type Status = { llm: boolean; model: string; voice: boolean };
