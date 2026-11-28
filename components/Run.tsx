"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CITIES } from "@/lib/cassette";
import { priceCopy } from "@/lib/forge";
import { localise } from "@/lib/global";
import { type Idea, UK_STUDENTS, verdictOf } from "@/lib/ideas";
import { hashStr } from "@/lib/rng";
import {
  type Choice,
  LEVER_NAME,
  PAY_PLAIN,
  SAW,
  type Searched,
  acrossMarket,
  audienceFor,
  choicesFor,
  crowdStates,
  explainChange,
  funnelOf,
  launchWeek,
  measureVersion,
  money,
  outcomeOf,
  pathBetween,
  proposeExperiments,
  voiceLine,
} from "@/lib/sim";
import type { Business, City, Experiment, Frame, Genome, LocalePack, Persona } from "@/lib/types";
import { post } from "./bits";
import Crowd, { type Look } from "./Crowd";
import { About, CountUp, GROUP_RGB, Phone, storefrontUrl, wait } from "./parts";
import { canListen, listen, speak, stopSpeaking } from "./voice";
import WorldMap, { type CityStatus } from "./WorldMap";

// Every step is one decision. The names are what you do, not what you watch.
export const STEPS = ["The idea", "Test and fix", "The verdict", "Build it", "Run it", "Go global"] as const;

const LOOKS: Record<number, Look> = {
  [SAW.never]: [112, 124, 184, 0.13, 0.75, 0],
  [SAW.scrolled]: [150, 165, 228, 0.3, 0.82, 0],
  [SAW.need]: [164, 178, 238, 0.6, 0.92, 0],
  [SAW.effort]: [164, 178, 238, 0.6, 0.92, 0],
  [SAW.trust]: [178, 140, 255, 0.96, 1.08, 0],
  [SAW.price]: [255, 112, 112, 0.96, 1.08, 0],
  [SAW.bought]: [255, 205, 96, 1, 1.65, 1],
};

const ANSWER: Record<number, string> = {
  [SAW.never]: "Never saw it",
  [SAW.scrolled]: "Saw it and scrolled past",
  [SAW.need]: "Looked. Not a problem they have",
  [SAW.effort]: "Looked. Too much effort to try",
  [SAW.trust]: "Looked. Didn't trust a new name",
  [SAW.price]: "Looked. Too expensive",
  [SAW.bought]: "Bought it",
};

const LEGEND: [string, string][] = [
  ["rgb(255,205,96)", "Would pay"],
  ["rgb(255,112,112)", "Too expensive"],
  ["rgb(178,140,255)", "Didn't trust it"],
  ["rgba(150,165,228,0.45)", "Not interested, or never saw it"],
];

const HEAT_NAME: Record<string, string> = { solo: "One person pays", split: "Group splits it", freemium: "Free, then pay", success: "Pay if it works" };

const sig = (g: Genome) => `${g.price}|${g.model}|${g.channel}|${g.focus}|${g.perks.join("+")}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (n: number) => n.toLocaleString("en-GB");
const YES = /\b(yes|yeah|yep|approve|approved|ship|do it|go ahead|go for it|sure|okay|ok)\b/i;
const NO = /\b(no|nope|not yet|hold|wait|don't|do not|leave it)\b/i;

type Props = {
  frame: Frame;
  people: Persona[];
  /** the same people, a quarter more sceptical: how a brand-new name is received */
  cohort: Persona[];
  idea: Idea;
  /** the idea in the founder's own words, as typed on the first screen */
  sentence: string;
  searched: Searched;
  startStep: number;
  onStep: (step: number) => void;
  onHome: () => void;
  onCompare: () => void;
};

type CityState = { status: CityStatus; pack?: LocalePack; buyers?: number; sample?: number; error?: string };
type Move = { title: string; because: string; from: number; to: number };

/** A sentence that types itself. It keeps its own clock, so only these few letters redraw on each tick. */
function Typed({ text, done, onDone }: { text: string; done: boolean; onDone: () => void }) {
  const [n, setN] = useState(done ? text.length : 0);
  useEffect(() => {
    if (n >= text.length) return onDone();
    const t = setTimeout(() => setN((v) => Math.min(text.length, v + 2)), 18);
    return () => clearTimeout(t);
  }, [n, text, onDone]);
  return (
    <>
      &ldquo;{text.slice(0, n)}
      {n >= text.length ? <>&rdquo;</> : <i className="caret" />}
    </>
  );
}

/** The method, one click away, so the screen stays quiet until someone asks. */
function Hood({ children }: { children: ReactNode }) {
  return (
    <details className="hood">
      <summary>How does it know?</summary>
      <p>{children}</p>
    </details>
  );
}

/**
 * One idea, from a price to a running business. You make the calls; the
 * whole crowd answers each one.
 */
export default function Run({ frame, people, cohort, idea, sentence, searched, startStep, onStep, onHome, onCompare }: Props) {
  const last = STEPS.length - 1;
  const initial = Math.max(0, Math.min(last, startStep));
  const guess = searched.start.g;
  const best = searched.best;
  const painIndex = guess.pain;
  const pain = frame.pains[painIndex];
  const place = frame.place.split(",")[0];
  const crowd = people.length;

  const [step, setStep] = useState(initial);
  // The version the founder is steering, and the moves that got it there.
  const [mine, setMine] = useState<Genome>(guess);
  const [moves, setMoves] = useState<Move[]>([]);
  // Test and fix: 0 the crowd gathers, 1 the people with the problem light up, 2 they have answered.
  const [phase, setPhase] = useState(initial > 1 ? 2 : 0);
  // Try every version: how much of the search has been shown.
  const [reveal, setReveal] = useState(initial > 2 ? 1 : 0);
  // The version that gets built and run.
  const [liveG, setLiveG] = useState<Genome>(best.g);
  const [business, setBusiness] = useState<Business | null>(null);
  const [built, setBuilt] = useState<string | null>(null);
  const [forging, setForging] = useState(false);
  const [buildTick, setBuildTick] = useState(0);
  const [rev, setRev] = useState(0);
  const [qr, setQr] = useState<string | null>(null);
  const [approved, setApproved] = useState<string[]>([]);
  const [log, setLog] = useState<{ me: boolean; text: string }[]>([]);
  const [call, setCall] = useState<"idle" | "speaking" | "listening" | "deciding">("idle");
  const [asked, setAsked] = useState(false);
  const [cityState, setCityState] = useState<Record<string, CityState>>({});
  const [focusCity, setFocusCity] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);
  const callId = useRef(0);
  // The idea step: the sentence is typed out, then Verdict shows how it read it.
  const [read, setRead] = useState(initial > 0);
  const onRead = useCallback(() => setRead(true), []);
  const logEnd = useRef<HTMLDivElement | null>(null);
  const newest = useRef<HTMLElement | null>(null);

  const found = reveal >= 1;
  const audience = useMemo(() => audienceFor(frame, people, guess), [frame, people, guess]);
  const verdict = useMemo(() => verdictOf(frame, people, idea, searched), [frame, people, idea, searched]);
  const mineV = useMemo(() => measureVersion(frame, people, mine), [frame, people, mine]);
  const choices = useMemo(() => choicesFor(frame, people, audience, mine), [frame, people, audience, mine]);
  const beaten = best.value > mineV.value + 1e-6;
  const gap = useMemo(() => (step >= 2 && beaten ? pathBetween(frame, people, mine, best.g) : []), [step, beaten, frame, people, mine, best]);

  // ------------------------------------------------------------ what the crowd shows

  const shownG = step <= 1 ? mine : step === 2 ? (found ? best.g : mine) : liveG;
  const crowdPeople = step === 4 ? cohort : people;
  const states = useMemo(() => crowdStates(frame, crowdPeople, shownG), [frame, crowdPeople, shownG]);
  const funnel = useMemo(() => funnelOf(states), [states]);

  const groupCounts = useMemo(() => {
    const total = frame.segments.map(() => 0);
    const hurt = frame.segments.map(() => 0);
    for (const p of people) {
      total[p.seg]++;
      if (p.pains[painIndex] > 0.2) hurt[p.seg]++;
    }
    return { total, hurt, allHurt: hurt.reduce((a, b) => a + b, 0) };
  }, [frame, people, painIndex]);

  const boughtByGroup = useMemo(() => {
    const out = frame.segments.map(() => 0);
    for (let i = 0; i < states.length; i++) if (states[i] === SAW.bought) out[crowdPeople[i].seg]++;
    return out;
  }, [frame, states, crowdPeople]);

  const answered = step > 1 || (step === 1 && phase === 2);
  const look = useCallback(
    (i: number): Look => {
      const p = people[i];
      const c = GROUP_RGB[p.seg % GROUP_RGB.length];
      if (step === 0) return [150, 162, 222, 0.2, 0.8, 0];
      if (step === 1 && phase === 0) return [c[0], c[1], c[2], 0.9, 1, 0];
      if (step === 1 && phase === 1) {
        const hurt = p.pains[painIndex];
        return hurt > 0.2 ? [c[0], c[1], c[2], 0.5 + 0.5 * hurt, 0.9 + 0.55 * hurt, 0] : [c[0], c[1], c[2], 0.12, 0.8, 0];
      }
      return LOOKS[states[i]];
    },
    [people, step, phase, painIndex, states],
  );
  const stamp = step === 0 ? "idea" : step === 1 && phase < 2 ? `crowd${phase}` : `${step === 4 ? "launch" : "test"}:${sig(shownG)}`;

  // A group's label only carries a number when the number says something.
  const groups = frame.segments.map((s, i) => ({
    name: s.name,
    note: step === 1 && phase === 1 ? `${num(groupCounts.hurt[i])} of ${num(groupCounts.total[i])}` : answered && boughtByGroup[i] > 0 ? `${num(boughtByGroup[i])} would pay` : undefined,
  }));

  const card = (i: number) => {
    const p = crowdPeople[i];
    const s = states[i];
    const out = answered ? outcomeOf(s) : null;
    const quote = out ? voiceLine(frame, { persona: i, genome: shownG.id, outcome: out }, p, shownG) : p.pains[painIndex] > 0.2 ? pain.line : null;
    return (
      <>
        <div className="person-name">
          {p.name}, {p.age}
        </div>
        <div className="person-seg">{frame.segments[p.seg].name}</div>
        {answered ? (
          <div className="person-answer" data-s={s}>
            {ANSWER[s]}
          </div>
        ) : null}
        {quote ? <div className="person-quote">&ldquo;{quote}&rdquo;</div> : null}
        <dl>
          <dt>Spare money a week</dt>
          <dd>{money(frame, Math.round(p.budget))}</dd>
          <dt>Shares costs with</dt>
          <dd>{p.group <= 1 ? "nobody" : `${p.group - 1} others`}</dd>
        </dl>
      </>
    );
  };

  // -------------------------------------------------------------------- moving on

  const go = useCallback((n: number) => setStep(Math.max(0, Math.min(last, n))), [last]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    onStep(step);
    if (step > 1) setPhase(2);
    if (step > 2) setReveal(1);
    if (step !== 4) {
      stopSpeaking();
      setCall("idle");
    }
  }, [step, onStep]);

  // Test and fix opens with the crowd arriving: they gather, the ones with the problem light up, then they answer.
  useEffect(() => {
    if (step !== 1 || phase === 2) return;
    const t = setTimeout(() => setPhase((p) => Math.min(2, p + 1)), phase === 0 ? 2400 : 2600);
    return () => clearTimeout(t);
  }, [step, phase]);

  // Try every version: the map of all of them fills in, then the best one is shown.
  useEffect(() => {
    if (step !== 2 || found) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 3000);
      setReveal(t);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  useEffect(() => {
    newest.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [moves.length, found]);

  /** The founder's opening price. Everything else starts as the first guess. */
  const choosePrice = (price: number) => {
    setMine({ ...guess, id: "m0", price });
    setMoves([]);
    setPhase(0);
    setReveal(0);
    go(1);
  };

  /** One change, answered at once by the whole crowd. */
  const choose = (c: Choice) => {
    const note = explainChange(frame, people, mine, c.genome)[0];
    setMoves((m) => [...m, { title: c.title, because: note?.because ?? "", from: mineV.buyers, to: c.buyers }]);
    setMine({ ...c.genome, id: `m${moves.length + 1}` });
    setReveal(0);
  };

  // Build: one real request, with the checklist ticking while it is in flight.
  const forge = useCallback(
    async (g: Genome) => {
      setForging(true);
      setProblem(null);
      setBusiness(null);
      setBuildTick(0);
      const ticker = setInterval(() => setBuildTick((t) => Math.min(3, t + 1)), 620);
      try {
        const [res] = await Promise.all([post<{ business: Business }>("/api/forge", { frame, genome: g, objections: ["price", "trust"] }), wait(2700)]);
        if (alive.current) {
          setBusiness(res.business);
          setBuilt(sig(g));
        }
      } catch (e) {
        if (alive.current) setProblem(e instanceof Error ? e.message : "The build failed.");
      } finally {
        clearInterval(ticker);
        if (alive.current) {
          setBuildTick(4);
          setForging(false);
        }
      }
    },
    [frame],
  );

  const build = (g: Genome) => {
    setLiveG(g);
    setApproved([]);
    setCityState({});
    setLog([]);
    setAsked(false);
    go(3);
    if (built !== sig(g)) void forge(g);
  };

  useEffect(() => {
    if (step >= 3 && !business && !forging && !problem) void forge(liveG);
  }, [step, business, forging, problem, forge, liveG]);

  useEffect(() => {
    if (!business) return;
    const origin = process.env.NEXT_PUBLIC_BASE_URL || window.location.origin;
    if (/localhost|127\.0\.0\.1/.test(origin)) return;
    let on = true;
    QRCode.toDataURL(origin + storefrontUrl(business.slug), { margin: 1, width: 220, color: { dark: "#f1f3ff", light: "#00000000" } })
      .then((url) => on && setQr(url))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [business]);

  // ------------------------------------------------------------------- launch week

  const launching = step >= 3;
  const { base, experiments } = useMemo(
    () => (launching ? proposeExperiments(frame, cohort, liveG) : { base: best.score, experiments: [] as Experiment[] }),
    [launching, frame, cohort, liveG, best],
  );
  const week = useMemo(() => launchWeek(frame, base), [frame, base]);
  const bestExp: Experiment | undefined = experiments[0] && experiments[0].uplift > 0.005 ? experiments[0] : undefined;
  const cohortFunnel = useMemo(() => (launching ? funnelOf(crowdStates(frame, cohort, liveG)) : null), [launching, frame, cohort, liveG]);
  const objection = !cohortFunnel || cohortFunnel.price >= cohortFunnel.trust ? "it costs too much" : "they don't trust a new name yet";

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [log, call]);

  const say = async (text: string) => {
    setLog((l) => [...l, { me: false, text }]);
    setCall("speaking");
    await speak(text);
  };

  const applyChange = async (exp: Experiment) => {
    const g: Genome = { ...liveG, ...exp.patch };
    setLiveG(g);
    setBuilt(sig(g));
    setApproved((a) => [...a, exp.label]);
    if (!business) return;
    try {
      const patch = { price: g.price, model: g.model, perks: g.perks, channel: frame.channels[g.channel].name, focus: g.focus >= 0 ? frame.segments[g.focus].name : "Everyone" };
      const res = await post<{ business: Business }>("/api/business", { slug: business.slug, patch });
      setBusiness(res.business);
      setRev((r) => r + 1);
    } catch {
      // the numbers still update; the live site keeps its old terms
    }
  };

  // The decision can be made the moment the question is on screen; nobody has to sit through the speech.
  const decide = async (yes: boolean, heard?: string) => {
    if (!bestExp) return;
    callId.current++;
    stopSpeaking();
    setAsked(false);
    setLog((l) => [...l, { me: true, text: heard || (yes ? "Approve." : "Not yet.") }]);
    if (yes) {
      await applyChange(bestExp);
      await say(`Done. ${bestExp.label} is live on the site now. I'll keep testing.`);
    } else {
      await say("Understood. Nothing changes.");
    }
    if (alive.current) setCall("idle");
  };

  const startCall = async () => {
    const id = ++callId.current;
    const current = () => alive.current && id === callId.current;
    stopSpeaking();
    setAsked(false);
    const report = `${idea.name} here. Week one: ${num(week.paying)} people paid, ${money(frame, week.revenue)} in sales. When people walk away, the usual reason is that ${objection}.`;
    const proposal = bestExp
      ? `I tested changes on the crowd before touching the site. The best one: ${bestExp.label.toLowerCase()}. It should lift sales by about ${pct((bestExp.after - bestExp.before) / Math.max(1, bestExp.before))}. Shall I do it?`
      : "I tried every change I could make this week and none beats what we have. My advice is to leave it alone.";
    // Both lines go on screen straight away, so the answer never waits for the voice.
    setLog([{ me: false, text: report }]);
    setCall("speaking");
    await wait(900);
    if (!current()) return;
    setLog((l) => [...l, { me: false, text: proposal }]);
    if (bestExp) setAsked(true);
    await speak(`${report} ${proposal}`);
    if (!current()) return;
    if (!bestExp) return setCall("idle");
    if (!canListen()) return setCall("deciding");
    setCall("listening");
    const heard = await listen();
    if (!current()) return;
    if (YES.test(heard)) return decide(true, heard);
    if (NO.test(heard)) return decide(false, heard);
    setCall("deciding");
  };

  // --------------------------------------------------------------------- go global

  const launchCity = useCallback(
    async (city: City) => {
      if (!business) return;
      setFocusCity(city.id);
      setCityState((s) => ({ ...s, [city.id]: { status: "running" } }));
      try {
        await wait(500);
        const loc = localise(frame, city, liveG, hashStr(city.id + idea.id));
        const result = { price: loc.winner.price, model: loc.winner.model, channel: loc.frame.channels[loc.winner.channel].name, conv: loc.conv, naivePrice: loc.naivePrice };
        const res = await post<{ pack: LocalePack }>("/api/localize", { step: "launch", slug: business.slug, painId: idea.pain, city, result });
        await wait(600);
        if (alive.current) setCityState((s) => ({ ...s, [city.id]: { status: "live", pack: res.pack, buyers: loc.buyers, sample: loc.sample } }));
      } catch (e) {
        if (alive.current) setCityState((s) => ({ ...s, [city.id]: { status: "idle", error: e instanceof Error ? e.message : "The launch failed." } }));
      }
    },
    [business, frame, liveG, idea],
  );

  const cityBusy = CITIES.some((c) => cityState[c.id]?.status === "running");
  const mapStatus = Object.fromEntries(CITIES.map((c) => [c.id, cityState[c.id]?.status ?? "idle"])) as Record<string, CityStatus>;
  const liveCities = CITIES.filter((c) => cityState[c.id]?.status === "live");
  const focusPack = focusCity ? cityState[focusCity]?.pack : undefined;

  // Number keys pick an option; arrows move between steps.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      const n = Number(e.key);
      if (e.key === "Enter") {
        // Enter does whatever the gold button says. A focused button already answers Enter itself.
        if (e.repeat || (el && /^(BUTTON|A)$/.test(el.tagName))) return;
        if (step === 1 && phase < 2) setPhase(2);
        else if (step === 1) go(2);
        else if (step === 2 && found) {
          if (verdict.call === "drop") onHome();
          else build(best.g);
        } else if (step === 3 && business) go(4);
        else if (step === 4) {
          if (asked) void decide(true);
          else if (call === "idle") {
            if (log.length) go(5);
            else void startCall();
          }
        }
      } else if (e.key === "ArrowRight") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
      else if (n >= 1 && n <= 4) {
        if (step === 0 && read) choosePrice(idea.prices[n - 1]);
        else if (step === 1 && phase === 2 && choices[n - 1]) choose(choices[n - 1]);
        else if (step === 5 && CITIES[n - 1] && !cityState[CITIES[n - 1].id] && !cityBusy) void launchCity(CITIES[n - 1]);
      }
    };
    // A mouse click leaves focus on the button it pressed; let go of it so the next Enter means the gold button.
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0 && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick);
    };
  });

  // ------------------------------------------------------------------------ panels

  // Of the people who have the problem and still walked away, what stopped them?
  const walked = Math.max(1, funnel.price + funnel.trust + funnel.effort);
  const whys: [string, number][] = [
    ["said it cost too much", funnel.price],
    ["didn't trust a name they had never heard of", funnel.trust],
    ["said it was too much effort", funnel.effort],
  ];
  const topWhy = [...whys].sort((a, b) => b[1] - a[1])[0];
  const sales = (value: number) => money(frame, Math.max(0, acrossMarket(frame, value)));
  // Brightness is on a shared scale, so a weak idea's map stays dim instead of flattering itself.
  const gridMax = Math.max(50, ...searched.grid.flatMap((r) => r.cells.map((c) => c.value)));
  const gridTotal = searched.grid.length * frame.ladder.length;
  const price = business ? priceCopy(business.spec, business.currency, business.gene.price, business.gene.model) : null;
  const ukSales = Math.round((verdict.sales * UK_STUDENTS) / frame.size / 1000) * 1000;
  const terms = (g: Genome) => `${money(frame, g.price)} ${idea.unit}, ${PAY_PLAIN[g.model]}`;

  let title: ReactNode = null;
  let body: ReactNode = null;
  let foot: ReactNode = null;

  if (step === 0 && !read) {
    title = "Reading your idea";
    body = <p className="lede">Finding the problem it solves, who has it in {place}, and what would have to be built.</p>;
  } else if (step === 0) {
    title = "What would you charge?";
    body = (
      <>
        <p className="lede">
          The sentence gave Verdict the problem, the customer and the product. The price is the one thing it can&rsquo;t read, and the guess founders most often get wrong.
        </p>
        <div className="prices">
          {idea.prices.map((p, i) => (
            <button key={p} className="choice price" onClick={() => choosePrice(p)}>
              <kbd>{i + 1}</kbd>
              <b>{money(frame, p)}</b>
              <span>{idea.unit}</span>
            </button>
          ))}
        </div>
        <dl className="plan">
          <dt>Everything else starts at the obvious choice. You test and change it next.</dt>
          <div>
            <dt>How people pay</dt>
            <dd>{PAY_PLAIN[guess.model]}, up front</dd>
          </div>
          <div>
            <dt>Advertised</dt>
            <dd>{frame.channels[guess.channel].name.toLowerCase()}</dd>
          </div>
          <div>
            <dt>Aimed at</dt>
            <dd>every student in {place}</dd>
          </div>
        </dl>
      </>
    );
  } else if (step === 1 && phase < 2) {
    title = phase === 0 ? `Meet ${num(crowd)} students` : `${num(groupCounts.allHurt)} have this problem`;
    body = (
      <>
        <p className="lede">
          One simulated person for every student in {place}, each with their own budget, housemates and worries. Now they see {idea.name} at {money(frame, mine.price)}.
        </p>
        <Hood>
          The crowd is built from estimates of who studies in {place}: year groups, budgets and what worries them. Numbers are drawn first and each person is built to fit them, so
          the crowd has real variety, not one agreeable average.
        </Hood>
      </>
    );
    foot = (
      <button className="go" onClick={() => setPhase(2)}>
        Show the result <kbd>↵</kbd>
      </button>
    );
  } else if (step === 1) {
    title = choices.length ? "What would you change?" : "Nothing left to fix by hand";
    body = (
      <>
        <p className="lede">
          At {terms(mine)}: <b>{num(mineV.buyers)}</b> of {num(crowd)} would pay.{" "}
          {topWhy[1] > 0 ? (
            <>
              {pct(topWhy[1] / walked)} of the people who wanted it but walked away {topWhy[0]}.
            </>
          ) : null}
        </p>
        <div className="choices">
          {choices.map((c, i) => (
            <button key={c.lever} className="choice" onClick={() => choose(c)}>
              <kbd>{i + 1}</kbd>
              <span>{LEVER_NAME[c.lever]}</span>
              <b>{c.title}</b>
            </button>
          ))}
        </div>
        {moves.length ? (
          <ol className="moves">
            {moves.map((m, i) => (
              <li key={i} ref={i === moves.length - 1 ? (el) => void (newest.current = el) : undefined}>
                <b>{m.title}</b>
                <em data-up={m.to >= m.from}>
                  {num(m.from)} to {num(m.to)}
                </em>
                <span>{m.because}</span>
              </li>
            ))}
          </ol>
        ) : null}
        <Hood>
          Each person weighs how badly they need this against the price, their trust in a name they have never heard of, and the effort of trying it. Doing nothing is free, and
          most people choose it. Each option here is the best single change of its kind, tested on the whole crowd.
        </Hood>
      </>
    );
    foot = (
      <button className="go" onClick={() => go(2)}>
        Get the verdict <kbd>↵</kbd>
      </button>
    );
  } else if (step === 2 && !found) {
    title = "Reaching a verdict";
    body = (
      <>
        <p className="lede">Every price, every way to pay, every audience, every place to advertise. Each one shown to all {num(crowd)} people.</p>
        <div className="stat">
          <div className="big">
            <CountUp value={Math.round(reveal * searched.tested)} />
          </div>
          <div className="stat-label">versions tested</div>
        </div>
        <div className="heat" aria-label="Sales for every price and way to pay">
          {searched.grid.map((row, r) => (
            <div key={row.model} className="heat-row">
              <span className="heat-name">{HEAT_NAME[row.model]}</span>
              {row.cells.map((cell, c) => {
                const on = (c * searched.grid.length + r) / gridTotal < reveal;
                return (
                  <span
                    key={cell.price}
                    className="heat-cell"
                    data-guess={row.model === mine.model && cell.price === mine.price}
                    style={{ background: on ? (cell.value > 0 ? `rgba(255,205,96,${(0.07 + 0.93 * Math.pow(cell.value / gridMax, 1.5)).toFixed(3)})` : "rgba(255,112,112,0.14)") : undefined }}
                  />
                );
              })}
            </div>
          ))}
          <div className="heat-row heat-axis">
            <span className="heat-name" />
            {frame.ladder.map((p, i) => (
              <span key={p}>{i % 4 === 0 ? money(frame, p) : ""}</span>
            ))}
          </div>
          <p className="small">Each square is a price and a way to pay. Brighter means more sales. The outlined square is your version.</p>
        </div>
      </>
    );
  } else if (step === 2) {
    title = verdict.call === "drop" ? "Verdict: don\u2019t build it" : "Verdict: build it";
    body = (
      <>
        {beaten ? (
          <div className="jump money">
            <span className="big">{sales(mineV.value)}</span>
            <span className="jump-to">to</span>
            <span className="big lamp">
              <CountUp value={Math.max(0, acrossMarket(frame, best.value))} from={Math.max(0, acrossMarket(frame, mineV.value))} format={(n) => money(frame, n)} />
            </span>
            <span className="jump-what">
              Sales from one push: your version, then the best of {num(searched.tested)}.
            </span>
          </div>
        ) : (
          <p className="lede">
            All {num(searched.tested)} versions tested on all {num(crowd)} people. None beats yours: {terms(mine)}.
          </p>
        )}
        {beaten ? (
          <p className="jump-money">
            Customers: {num(mineV.buyers)}, then <b>{num(best.buyers)}</b>.
          </p>
        ) : null}
        {gap.length ? (
          <ol className="changes">
            {gap.map((s, i) => (
              <li key={i}>
                {s.notes.map((n) => (
                  <div key={n.title}>
                    <b>{n.title}</b>
                    <span>{n.because}</span>
                  </div>
                ))}
                <em>{sales(s.version.value)}</em>
              </li>
            ))}
          </ol>
        ) : null}
        <div className="verdict" data-call={verdict.call} ref={(el) => void (newest.current = el)}>
          <b>{verdict.call === "drop" ? "Too small to be worth it" : beaten ? "The best version of the idea" : "Your version is the best one"}</b>
          <p>{verdict.reason}</p>
          {verdict.call === "build" ? <p className="small">At every UK university, at the same rate: about {money(frame, ukSales)}.</p> : null}
        </div>
        <Hood>
          All {num(searched.tested)} versions are tested on the same people in the same mood, so the only difference between two results is the change itself. The list is the
          shortest path from your version to the winner.
        </Hood>
      </>
    );
    foot =
      verdict.call === "drop" ? (
        <>
          <button className="ghost" onClick={() => build(best.g)}>
            Build it anyway
          </button>
          <button className="go" onClick={onHome}>
            Try another idea
          </button>
        </>
      ) : (
        <>
          {beaten ? (
            <button className="ghost" onClick={() => build(mine)}>
              Build mine
            </button>
          ) : null}
          <button className="go" onClick={() => build(best.g)}>
            Build it <kbd>↵</kbd>
          </button>
        </>
      );
  } else if (step === 3) {
    const spec = business?.spec;
    const items: [string, string][] = [
      ["Website", spec ? "written" : ""],
      ["Product", spec ? spec.kind.toLowerCase() : ""],
      ["Price", price ? price.headline.toLowerCase() : ""],
      ["Assistant", spec ? `${spec.staff.name} answers questions` : ""],
    ];
    title = business ? `${idea.name} is open. Try it.` : `Building ${idea.name}`;
    body = (
      <>
        {business && spec ? (
          <div className="try">
            <b>On the phone</b>
            <p>
              Tap &ldquo;Fill in an example&rdquo;, then &ldquo;{spec.service.button}&rdquo;.
            </p>
          </div>
        ) : (
          <p className="lede">The winning version becomes a real, working business.</p>
        )}
        <ul className="checks">
          {items.map(([name, detail], i) => (
            <li key={name} data-on={Boolean(business) || buildTick > i}>
              <i />
              <b>{name}</b>
              <span>{detail}</span>
            </li>
          ))}
        </ul>
        {problem ? <p className="problem">{problem}</p> : null}
        {business ? (
          <div className="links">
            <a className="ghost" href={storefrontUrl(business.slug)} target="_blank" rel="noreferrer">
              Open it in a new tab
            </a>
            {qr ? <img src={qr} alt={`QR code for ${idea.name}`} width={84} height={84} /> : null}
          </div>
        ) : null}
        <Hood>
          A business here is a short description: its words, its price, and instructions for the AI that does the work. One engine turns any description into a working site, so
          building takes seconds. For these five examples the words were prepared in advance; with a language model connected they are written on the spot.
        </Hood>
      </>
    );
    foot = (
      <button className="go" disabled={!business} onClick={() => go(4)}>
        Launch it <kbd>↵</kbd>
      </button>
    );
  } else if (step === 4) {
    title = call === "idle" && !log.length ? `${idea.name} is calling you` : "Week one";
    body = (
      <>
        <div className="pair">
          <div>
            <div className="big lamp">
              <CountUp value={week.paying} />
            </div>
            <div className="stat-label">paying customers in week one</div>
          </div>
          <div>
            <div className="big">
              <CountUp value={week.revenue} format={(v) => money(frame, Math.round(v))} />
            </div>
            <div className="stat-label">in sales</div>
          </div>
        </div>
        <div className="call">
          {log.length ? (
            <div className="call-log" aria-live="polite">
              {log.map((l, i) => (
                <div key={i} className="said" data-me={l.me}>
                  {l.text}
                </div>
              ))}
            </div>
          ) : (
            <p className="call-intro">It reports its first week and asks before it changes anything.</p>
          )}
          <div className="call-foot">
            {asked ? (
              <>
                <button className="go" onClick={() => void decide(true)}>
                  Approve <kbd>↵</kbd>
                </button>
                <button className="ghost" onClick={() => void decide(false)}>
                  Not yet
                </button>
              </>
            ) : call === "idle" ? (
              <button className="go" onClick={() => void startCall()}>
                {log.length ? (
                  "Call again"
                ) : (
                  <>
                    Answer the call <kbd>↵</kbd>
                  </>
                )}
              </button>
            ) : (
              <div className="wave" data-live="true" aria-label="Speaking">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
          <div ref={logEnd} />
        </div>
        {approved.length ? (
          <div className="verdict" data-call="build">
            <b>Approved and live</b>
            {approved.map((a, i) => (
              <p key={i}>{a}</p>
            ))}
          </div>
        ) : null}
        <Hood>
          Nobody has heard of a new business, so the launch crowd is a quarter more sceptical than the test crowd, and week one reaches about a third of the people who would
          pay. Before the company changes the live site it replays each change on the crowd, and only rings you about the winner.
        </Hood>
      </>
    );
    foot = (
      <button className="go" onClick={() => go(5)}>
        Take it abroad {log.length && !asked && call === "idle" ? <kbd>↵</kbd> : null}
      </button>
    );
  } else {
    title = "Where next?";
    body = (
      <>
        <p className="lede">Pick a city. The idea travels; the price is tested again on local customers.</p>
        <div className="cities">
          {CITIES.map((c, i) => {
            const s = cityState[c.id] ?? { status: "idle" as CityStatus };
            const pack = s.pack;
            const open = focusCity === c.id && Boolean(pack);
            return (
              <div key={c.id} className="city" data-open={open} onMouseEnter={() => pack && setFocusCity(c.id)}>
                <div className="city-head">
                  <b>{c.city}</b>
                  {pack ? (
                    <span className="city-prices">
                      <s>{money({ currency: pack.currency }, pack.naivePrice)}</s>
                      <strong>{money({ currency: pack.currency }, pack.price)}</strong>
                    </span>
                  ) : s.status === "running" ? (
                    <span className="pill">Testing on local customers</span>
                  ) : (
                    <button className="go small-btn" disabled={cityBusy || !business} onClick={() => void launchCity(c)}>
                      <kbd>{i + 1}</kbd> Launch here
                    </button>
                  )}
                </div>
                {s.error ? <p className="problem">{s.error}</p> : null}
                {open && pack && business ? (
                  <>
                    <p className="city-line" lang={pack.lang}>
                      &ldquo;{pack.hero.title}&rdquo;
                    </p>
                    <p className="small">
                      {num(s.buyers ?? 0)} of {num(s.sample ?? 0)} simulated locals would pay. Crossed out: the {place} price, converted.
                    </p>
                    <div className="links">
                      <a className="ghost small-btn" href={storefrontUrl(business.slug, pack.id)} target="_blank" rel="noreferrer">
                        Open the local site
                      </a>
                      <button className="ghost small-btn" onClick={() => void speak(pack.greeting, pack.lang)}>
                        Hear the greeting
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
        {liveCities.length ? (
          <div className="verdict" data-call="build">
            <b>
              Live in {liveCities.length + 1} {liveCities.length + 1 === 1 ? "city" : "cities"}
            </b>
            <p>From a price to a running business, with every number tested on customers first.</p>
          </div>
        ) : null}
        <Hood>
          Each city gets its own crowd of 6,000 simulated locals: the {place} crowd re-based to local budgets, price sensitivity and the places people hear about things. These
          three are illustrative; with a language model connected, any city can be described.
        </Hood>
      </>
    );
    foot = (
      <>
        <button className="ghost" onClick={onCompare}>
          Compare all five
        </button>
        <button className="go" onClick={onHome}>
          Test another idea
        </button>
      </>
    );
  }

  // The stage carries one number at a time; the panel asks the question.
  const hero =
    step === 1 && phase === 1
      ? { n: groupCounts.allHurt, label: `of ${num(crowd)} have this problem` }
      : (step === 1 && phase === 2) || step === 2
        ? { n: funnel.bought, label: `of ${num(crowd)} would pay` }
        : null;
  const note = step === 1 && phase === 0 ? "Each dot is one person, grouped by who they are." : step === 4 ? "Everyone who would pay once they hear of it. Week one reaches about a third of them." : null;

  return (
    <div className="run">
      <nav className="rail" aria-label="Steps">
        <button className="wordmark" onClick={onHome} title="All ideas">
          Verdict
        </button>
        <span className="rail-idea">{idea.name}</span>
        <ol>
          {STEPS.map((name, i) => (
            <li key={name}>
              <button className="rail-step" data-state={i === step ? "active" : i < step ? "done" : "todo"} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
                <span className="n">{i + 1}</span>
                {name}
              </button>
            </li>
          ))}
        </ol>
        <About />
      </nav>

      <div className="run-body">
        <section className="stage" data-step={step}>
          {step < last ? (
            <div className="stage-crowd" data-dim={step === 3}>
              <Crowd
                people={crowdPeople}
                look={look}
                stamp={stamp}
                gathered={step > 0}
                groups={step > 0 && step !== 3 ? groups : undefined}
                card={step > 0 && step !== 3 ? card : undefined}
                label={`${crowd} simulated customers`}
              />
            </div>
          ) : (
            <WorldMap cities={CITIES} status={mapStatus} focus={focusCity} />
          )}
          {step === 0 ? (
            <div className="stage-idea">
              <p className="stage-kicker">The idea, as typed</p>
              <div className="stage-sentence">
                <Typed text={sentence} done={read} onDone={onRead} />
              </div>
              {read ? (
                <dl className="stage-read">
                  <div>
                    <dt>Problem it solves</dt>
                    <dd>{pain.name}</dd>
                  </div>
                  <div>
                    <dt>Who has it</dt>
                    <dd>
                      {num(groupCounts.allHurt)} of {num(crowd)} students in {place}
                    </dd>
                  </div>
                  <div>
                    <dt>What gets built</dt>
                    <dd>{frame.forms[guess.form].name}</dd>
                  </div>
                  <div>
                    <dt>Working name</dt>
                    <dd>{idea.name}</dd>
                  </div>
                </dl>
              ) : null}
            </div>
          ) : null}
          {hero ? (
            <div className="stage-hero">
              <div className="huge lamp">
                <CountUp key={step === 1 && phase === 1 ? "problem" : "pay"} value={hero.n} from={0} />
              </div>
              <div>{hero.label}</div>
            </div>
          ) : null}
          {step < last && step !== 3 ? (
            <div className="stage-foot">
              {note ? <p className="stage-note">{note}</p> : null}
              {answered ? (
                <div className="legend">
                  {LEGEND.map(([colour, name]) => (
                    <span key={name}>
                      <i style={{ background: colour }} />
                      {name}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          {step === 3 ? (
            <div className="device">{business ? <Phone key={rev} src={storefrontUrl(business.slug)} title={`${business.spec.name} storefront`} /> : <div className="device-wait">Building</div>}</div>
          ) : null}
          {step === last && focusPack && business ? (
            <div className="dock">
              <Phone key={focusPack.id} src={storefrontUrl(business.slug, focusPack.id)} title={`${business.spec.name} in ${focusPack.city}`} />
            </div>
          ) : null}
        </section>

        <aside className="panel">
          <div className="panel-scroll" key={`${step}-${step === 1 ? phase : step === 2 ? found : ""}`}>
            <h1 className="h1">{title}</h1>
            {body}
          </div>
          <div className="panel-foot">
            {step > 0 ? (
              <button className="ghost" onClick={() => go(step - 1)}>
                Back
              </button>
            ) : null}
            {foot}
          </div>
        </aside>
      </div>
    </div>
  );
}
