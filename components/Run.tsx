"use client";

import QRCode from "qrcode";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CITIES } from "@/lib/cassette";
import { priceCopy } from "@/lib/forge";
import { localise } from "@/lib/global";
import { type Idea, UK_STUDENTS, verdictOf } from "@/lib/ideas";
import { hashStr } from "@/lib/rng";
import { PAY_PLAIN, SAW, type Searched, acrossMarket, crowdStates, funnelOf, launchWeek, money, outcomeOf, proposeExperiments, voiceLine } from "@/lib/sim";
import type { Business, City, Experiment, Frame, Genome, LocalePack, Persona } from "@/lib/types";
import { post } from "./bits";
import Crowd, { type Look } from "./Crowd";
import { About, CountUp, GROUP_RGB, Phone, storefrontUrl, wait } from "./parts";
import { canListen, listen, speak, stopSpeaking } from "./voice";
import WorldMap, { type CityStatus } from "./WorldMap";

export const STEPS = ["The idea", "The customers", "First test", "Improve", "Build", "Launch", "Go global"] as const;
const NEXT = ["Meet the customers", "Show them the idea", "Fix it", "Build it", "Launch it", "Take it abroad"];
// How long a finished step stays on screen before auto-play moves on.
const DWELL = [5500, 5500, 7500, 6500, 7500, 10000];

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
const buyersWord = (n: number) => (n === 1 ? "buyer" : "buyers");
const YES = /\b(yes|yeah|yep|approve|approved|ship|do it|go ahead|go for it|sure|okay|ok)\b/i;
const NO = /\b(no|nope|not yet|hold|wait|don't|do not|leave it)\b/i;

type Props = {
  frame: Frame;
  people: Persona[];
  /** the same people, a quarter more sceptical: how a brand-new name is received */
  cohort: Persona[];
  idea: Idea;
  searched: Searched;
  startStep: number;
  onStep: (step: number) => void;
  onHome: () => void;
  onCompare: () => void;
};

type CityState = { status: CityStatus; pack?: LocalePack; tested?: number; sample?: number; error?: string };

/** The method, one click away, so the screen stays quiet until someone asks. */
function Hood({ children }: { children: ReactNode }) {
  return (
    <details className="hood">
      <summary>How does it know?</summary>
      <p>{children}</p>
    </details>
  );
}

/** One idea, taken from a sentence to a running business, one step at a time. */
export default function Run({ frame, people, cohort, idea, searched, startStep, onStep, onHome, onCompare }: Props) {
  const last = STEPS.length - 1;
  const initial = Math.max(0, Math.min(last, startStep));
  const first = searched.start.g;
  const path = searched.path;
  const painIndex = first.pain;
  const pain = frame.pains[painIndex];
  const place = frame.place.split(",")[0];

  const [step, setStep] = useState(initial);
  const [auto, setAuto] = useState(() => !new URLSearchParams(window.location.search).has("manual"));
  const [phase, setPhase] = useState(0);
  const [reveal, setReveal] = useState(initial > 3 ? 1 : 0);
  const [applied, setApplied] = useState(initial > 3 ? path.length : 0);
  const [business, setBusiness] = useState<Business | null>(null);
  const [forging, setForging] = useState(false);
  const [buildTick, setBuildTick] = useState(0);
  const [rev, setRev] = useState(0);
  const [qr, setQr] = useState<string | null>(null);
  const [liveG, setLiveG] = useState<Genome>(searched.best.g);
  const [approved, setApproved] = useState<string[]>([]);
  const [log, setLog] = useState<{ me: boolean; text: string }[]>([]);
  const [call, setCall] = useState<"idle" | "speaking" | "listening" | "deciding">("idle");
  const [cityState, setCityState] = useState<Record<string, CityState>>({});
  const [focusCity, setFocusCity] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);
  const logEnd = useRef<HTMLDivElement | null>(null);
  const newest = useRef<HTMLElement | null>(null);

  const tested = reveal >= 1;
  const improved = tested && applied >= path.length;
  const verdict = useMemo(() => verdictOf(frame, people, idea, searched), [frame, people, idea, searched]);

  // ------------------------------------------------------------ what the crowd shows

  const shownG = step <= 2 ? first : step === 3 ? (applied > 0 ? path[applied - 1].version.g : first) : liveG;
  const crowdPeople = step === 5 ? cohort : people;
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

  const look = useCallback(
    (i: number): Look => {
      const p = people[i];
      const c = GROUP_RGB[p.seg % GROUP_RGB.length];
      if (step === 0) return [150, 162, 222, 0.2, 0.8, 0];
      if (step === 1) {
        if (phase === 0) return [c[0], c[1], c[2], 0.9, 1, 0];
        const hurt = p.pains[painIndex];
        return hurt > 0.2 ? [c[0], c[1], c[2], 0.5 + 0.5 * hurt, 0.9 + 0.55 * hurt, 0] : [c[0], c[1], c[2], 0.12, 0.8, 0];
      }
      return LOOKS[states[i]];
    },
    [people, step, phase, painIndex, states],
  );
  const stamp = step === 0 ? "idea" : step === 1 ? `crowd${phase}` : `${step === 5 ? "launch" : "test"}:${sig(shownG)}`;

  // A group's label only carries a number when the number says something.
  const groups = frame.segments.map((s, i) => ({
    name: s.name,
    note:
      step === 1
        ? phase
          ? `${groupCounts.hurt[i].toLocaleString("en-GB")} of ${groupCounts.total[i].toLocaleString("en-GB")}`
          : undefined
        : step >= 2 && boughtByGroup[i] > 0
          ? `${boughtByGroup[i].toLocaleString("en-GB")} would pay`
          : undefined,
  }));

  const card = (i: number) => {
    const p = crowdPeople[i];
    const s = states[i];
    const out = step >= 2 ? outcomeOf(s) : null;
    const quote = out ? voiceLine(frame, { persona: i, genome: shownG.id, outcome: out }, p, shownG) : step === 1 && p.pains[painIndex] > 0.2 ? pain.line : null;
    return (
      <>
        <div className="person-name">
          {p.name}, {p.age}
        </div>
        <div className="person-seg">{frame.segments[p.seg].name}</div>
        {step >= 2 ? (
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
    if (step > 3) {
      setReveal(1);
      setApplied(path.length);
    }
    if (step !== 5) {
      stopSpeaking();
      setCall("idle");
    }
  }, [step, onStep, path.length]);

  // The customers gather first, then the ones with this problem light up.
  useEffect(() => {
    setPhase(0);
    if (step !== 1) return;
    const t = setTimeout(() => setPhase(1), 2600);
    return () => clearTimeout(t);
  }, [step]);

  // Improve: every version is tested, then the winning changes land one by one.
  useEffect(() => {
    if (step !== 3 || improved) return;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setApplied(0);
    const t0 = performance.now();
    const land = () => {
      setApplied((a) => {
        if (a + 1 < path.length) timer = setTimeout(land, 2100);
        return Math.min(path.length, a + 1);
      });
    };
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 3200);
      setReveal(t);
      if (t < 1) raf = requestAnimationFrame(tick);
      else if (path.length) timer = setTimeout(land, 900);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  // Keep the newest change, and then the verdict, in view as they land.
  useEffect(() => {
    if (step === 3 && applied > 0) newest.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step, applied, improved]);

  // Build: one real request, with the checklist ticking while it is in flight.
  const forge = useCallback(async () => {
    setForging(true);
    setProblem(null);
    setBuildTick(0);
    const ticker = setInterval(() => setBuildTick((t) => Math.min(3, t + 1)), 620);
    try {
      const [res] = await Promise.all([post<{ business: Business }>("/api/forge", { frame, genome: searched.best.g, objections: ["price", "trust"] }), wait(2700)]);
      if (alive.current) setBusiness(res.business);
    } catch (e) {
      if (alive.current) setProblem(e instanceof Error ? e.message : "The build failed.");
    } finally {
      clearInterval(ticker);
      if (alive.current) {
        setBuildTick(4);
        setForging(false);
      }
    }
  }, [frame, searched]);

  useEffect(() => {
    if (step >= 4 && !business && !forging && !problem) void forge();
  }, [step, business, forging, problem, forge]);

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

  const ready = step === 0 || step === 2 || (step === 1 && phase === 1) || (step === 3 && improved) || (step === 4 && Boolean(business)) || step === 5;
  const holds = (step === 3 && verdict.call === "drop") || (step === 5 && call !== "idle") || step >= last;
  const ticking = auto && ready && !holds;

  useEffect(() => {
    if (!ticking) return;
    const t = setTimeout(() => go(step + 1), DWELL[step]);
    return () => clearTimeout(t);
  }, [ticking, step, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === "ArrowRight") go(step + 1);
      else if (e.key === "ArrowLeft") go(step - 1);
      else if (e.key === " ") {
        e.preventDefault();
        setAuto((a) => !a);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, go]);

  // ------------------------------------------------------------------- launch week

  // The launch-week tests are only worked out once the business exists.
  const launching = step >= 4;
  const { base, experiments } = useMemo(
    () => (launching ? proposeExperiments(frame, cohort, liveG) : { base: searched.best.score, experiments: [] as Experiment[] }),
    [launching, frame, cohort, liveG, searched],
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

  const decide = async (yes: boolean, heard?: string) => {
    if (!bestExp) return;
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
    stopSpeaking();
    setLog([]);
    await say(`${idea.name} here. Week one: ${week.paying.toLocaleString("en-GB")} people paid, ${money(frame, week.revenue)} in sales. When people walk away, the usual reason is that ${objection}.`);
    if (!alive.current) return;
    if (!bestExp) {
      await say("I tried every change I could make this week and none beats what we have. My advice is to leave it alone.");
      if (alive.current) setCall("idle");
      return;
    }
    await say(`I tested changes on the crowd before touching the site. The best one: ${bestExp.label.toLowerCase()}. It should lift sales by about ${pct((bestExp.after - bestExp.before) / Math.max(1, bestExp.before))}. Shall I do it?`);
    if (!alive.current) return;
    if (!canListen()) return setCall("deciding");
    setCall("listening");
    const heard = await listen();
    if (!alive.current) return;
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
        if (alive.current) setCityState((s) => ({ ...s, [city.id]: { status: "live", pack: res.pack, tested: loc.tested, sample: loc.sample } }));
      } catch (e) {
        if (alive.current) setCityState((s) => ({ ...s, [city.id]: { status: "idle", error: e instanceof Error ? e.message : "The launch failed." } }));
      }
    },
    [business, frame, liveG, idea],
  );

  const cityBusy = CITIES.some((c) => cityState[c.id]?.status === "running");
  useEffect(() => {
    if (step !== last || !auto || !business || cityBusy) return;
    const next = CITIES.find((c) => !cityState[c.id]);
    if (!next) return;
    const t = setTimeout(() => void launchCity(next), 700);
    return () => clearTimeout(t);
  }, [step, last, auto, business, cityBusy, cityState, launchCity]);

  const mapStatus = Object.fromEntries(CITIES.map((c) => [c.id, cityState[c.id]?.status ?? "idle"])) as Record<string, CityStatus>;
  const liveCities = CITIES.filter((c) => cityState[c.id]?.status === "live");
  const focusPack = focusCity ? cityState[focusCity]?.pack : undefined;

  // ------------------------------------------------------------------------ panels

  // Of the people who have the problem and still walked away, what stopped them?
  const walked = Math.max(1, funnel.price + funnel.trust + funnel.effort);
  const whys: [string, number, number][] = [
    ["said it cost too much", funnel.price, SAW.price],
    ["didn't trust a name they had never heard of", funnel.trust, SAW.trust],
    ["said it was too much effort", funnel.effort, SAW.effort],
  ];
  const topWhy = [...whys].sort((a, b) => b[1] - a[1])[0];
  const quoteOf = (state: number) => {
    const i = states.indexOf(state);
    return i < 0 ? null : { text: voiceLine(frame, { persona: i, genome: shownG.id, outcome: outcomeOf(state)! }, crowdPeople[i], shownG), who: `${crowdPeople[i].name}, ${crowdPeople[i].age}` };
  };
  const sales = (value: number) => money(frame, Math.max(0, acrossMarket(frame, value)));
  const shownVersion = applied > 0 ? path[applied - 1].version : searched.start;
  // Brightness is on a shared scale, so a weak idea's map stays dim instead of flattering itself.
  const gridMax = Math.max(50, ...searched.grid.flatMap((r) => r.cells.map((c) => c.value)));
  const gridTotal = searched.grid.length * frame.ladder.length;
  const price = business ? priceCopy(business.spec, business.currency, business.gene.price, business.gene.model) : null;
  const ukSales = Math.round((verdict.sales * UK_STUDENTS) / frame.size / 1000) * 1000;

  let title: ReactNode = null;
  let body: ReactNode = null;

  if (step === 0) {
    title = idea.name;
    body = (
      <>
        <p className="lede">{idea.line}</p>
        <blockquote className="quote">&ldquo;{pain.line}&rdquo;</blockquote>
        <h2 className="h2">The founder&rsquo;s first guess</h2>
        <dl className="facts">
          <dt>Price</dt>
          <dd>
            {money(frame, first.price)}, {PAY_PLAIN[first.model]}
          </dd>
          <dt>Advertised</dt>
          <dd>{frame.channels[first.channel].name}</dd>
          <dt>Aimed at</dt>
          <dd>{first.focus >= 0 ? frame.segments[first.focus].name : "Everyone"}</dd>
        </dl>
        <Hood>
          Every business idea comes down to a few choices: the problem, the product, the price, how people pay, where they hear about it and who it is aimed at. Cambrian first
          tests the idea with those choices exactly as given.
        </Hood>
      </>
    );
  } else if (step === 1) {
    title = "Meet the customers";
    body = (
      <>
        <p className="lede">
          {people.length.toLocaleString("en-GB")} simulated students in {place}. Each dot is one person with their own budget, housemates and worries.
        </p>
        <p className="lede">Hover over anyone to meet them.</p>
        <Hood>
          The crowd is built from estimates of who studies in {place}: year groups, budgets and what worries them. Numbers are drawn first and each person is built to fit them, so
          the crowd has real variety, not one agreeable average.
        </Hood>
      </>
    );
  } else if (step === 2) {
    const q = quoteOf(topWhy[2]) ?? quoteOf(SAW.price);
    title = "The first guess, shown to everyone";
    body = (
      <>
        <div className="funnel">
          {(
            [
              [funnel.total, "students"],
              [funnel.reached, "saw it"],
              [funnel.looked, "stopped to look"],
              [funnel.bought, "would pay"],
            ] as [number, string][]
          ).map(([n, what], i) => (
            <div key={what} className="funnel-row" data-last={i === 3}>
              <b>
                <CountUp value={n} from={0} />
              </b>
              <span>{what}</span>
              <span className="funnel-bar" style={{ width: `${Math.max(1.5, Math.sqrt(n / funnel.total) * 100)}%` }} />
            </div>
          ))}
        </div>
        <p className="lede strong">
          {pct(topWhy[1] / walked)} of the people who wanted it but walked away {topWhy[0]}.
        </p>
        {q ? (
          <blockquote className="quote">
            &ldquo;{q.text}&rdquo;<span>{q.who}</span>
          </blockquote>
        ) : null}
        <Hood>
          Each person weighs how badly they need this against the price, their trust in a name they have never heard of, and the effort of trying it. Doing nothing is free, and
          most people choose it.
        </Hood>
      </>
    );
  } else if (step === 3 && !tested) {
    title = "Testing every version";
    body = (
      <>
        <p className="lede">Same idea, every price, every way to pay, every audience, every place to advertise. Each version is shown to all {people.length.toLocaleString("en-GB")} people.</p>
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
                    data-guess={row.model === first.model && cell.price === first.price}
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
          <p className="small">Each square is a price and a way to pay. Brighter means more sales. The outlined square is the first guess.</p>
        </div>
      </>
    );
  } else if (step === 3) {
    title = "The version customers choose";
    body = (
      <>
        <div className="jump">
          <span className="big">{searched.start.buyers}</span>
          <span className="jump-to">to</span>
          <span className="big lamp">
            <CountUp value={shownVersion.buyers} />
          </span>
          <span className="jump-what">
            buyers out of {people.length.toLocaleString("en-GB")}
            <br />
            {searched.tested.toLocaleString("en-GB")} versions tested
          </span>
        </div>
        <ol className="changes">
          {path.slice(0, applied).map((s, i) => (
            <li key={i} ref={!improved && i === applied - 1 ? (el) => void (newest.current = el) : undefined}>
              {s.notes.map((n) => (
                <div key={n.title}>
                  <b>{n.title}</b>
                  <span>{n.because}</span>
                </div>
              ))}
              <em>
                {s.version.buyers} {buyersWord(s.version.buyers)}
              </em>
            </li>
          ))}
        </ol>
        {improved ? (
          <div className="verdict" data-call={verdict.call} ref={(el) => void (newest.current = el)}>
            <b>{verdict.title}</b>
            <p>{verdict.reason}</p>
            {verdict.call === "build" ? (
              <p className="small">
                Up from {sales(searched.start.value)} for the first guess. At every UK university, at the same rate: about {money(frame, ukSales)}.
              </p>
            ) : null}
          </div>
        ) : null}
        <Hood>
          All {searched.tested.toLocaleString("en-GB")} versions are tested on the same people in the same mood, so the only difference between two results is the change itself.
          The list is the shortest path from the first guess to the winner.
        </Hood>
      </>
    );
  } else if (step === 4) {
    const spec = business?.spec;
    const items: [string, string][] = [
      ["Website", spec ? "written" : ""],
      ["Product", spec ? spec.kind.toLowerCase() : ""],
      ["Price", price ? price.headline.toLowerCase() : ""],
      ["Assistant", spec ? `${spec.staff.name} answers questions` : ""],
    ];
    title = business ? `${idea.name} is open for business` : `Building ${idea.name}`;
    body = (
      <>
        <p className="lede">The winning version becomes a real, working business.</p>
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
        {business && spec ? (
          <>
            <div className="try">
              <b>Try it on the phone</b>
              <p>
                Tap &ldquo;Fill in an example&rdquo;, then &ldquo;{spec.service.button}&rdquo;.
              </p>
            </div>
            <div className="links">
              <a className="ghost" href={storefrontUrl(business.slug)} target="_blank" rel="noreferrer">
                Open it in a new tab
              </a>
              {qr ? <img src={qr} alt={`QR code for ${spec.name}`} width={84} height={84} /> : null}
            </div>
          </>
        ) : null}
        <Hood>
          A business here is a short description: its words, its price, and instructions for the AI that does the work. One engine turns any description into a working site, so
          building takes seconds. For these five examples the words were prepared in advance; with a language model connected they are written on the spot.
        </Hood>
      </>
    );
  } else if (step === 5) {
    title = "Week one";
    body = (
      <>
        <div className="pair">
          <div>
            <div className="big lamp">
              <CountUp value={week.paying} />
            </div>
            <div className="stat-label">paying customers</div>
          </div>
          <div>
            <div className="big">
              <CountUp value={week.revenue} format={(v) => money(frame, Math.round(v))} />
            </div>
            <div className="stat-label">in sales</div>
          </div>
        </div>
        <p className="small">
          Simulated, across all {frame.size.toLocaleString("en-GB")} students in {place}.
        </p>
        <div className="call">
          <div className="call-head">
            <div>
              <b>{call === "idle" ? `${idea.name} is calling you` : `On the line with ${idea.name}`}</b>
              <span>
                {call === "speaking"
                  ? "Speaking"
                  : call === "listening"
                    ? "Listening. Say “approve” or “not yet”."
                    : call === "deciding"
                      ? "Waiting for your decision"
                      : "It reports its week and asks before it changes anything."}
              </span>
            </div>
            <div className="wave" data-live={call === "speaking" || call === "listening"} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>
          {log.length ? (
            <div className="call-log" aria-live="polite">
              {log.map((l, i) => (
                <div key={i} className="said" data-me={l.me}>
                  {l.text}
                </div>
              ))}
            </div>
          ) : null}
          <div className="call-foot">
            {call === "idle" ? (
              <button className="go" onClick={() => void startCall()}>
                {log.length ? "Call again" : "Answer the call"}
              </button>
            ) : (
              <>
                <button className="go" disabled={!bestExp || call === "speaking"} onClick={() => void decide(true)}>
                  Approve
                </button>
                <button className="ghost" disabled={!bestExp || call === "speaking"} onClick={() => void decide(false)}>
                  Not yet
                </button>
                <button className="ghost" onClick={() => (stopSpeaking(), setCall("idle"))}>
                  Hang up
                </button>
              </>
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
          Nobody has heard of a new business, so the launch crowd is a quarter more sceptical than the test crowd. The company keeps testing by itself: before it changes the live
          site it replays each change on the crowd, and only rings you about the winner.
        </Hood>
      </>
    );
  } else {
    title = "Same idea, new city";
    body = (
      <>
        <p className="lede">The idea travels. The price does not, so every version is tested again on a local crowd.</p>
        <div className="cities">
          {CITIES.map((c) => {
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
                    <span className="pill">Testing locally</span>
                  ) : (
                    <button className="ghost small-btn" disabled={cityBusy || !business} onClick={() => void launchCity(c)}>
                      Launch here
                    </button>
                  )}
                </div>
                {s.error ? <p className="problem">{s.error}</p> : null}
                {open && pack && business ? (
                  <>
                    <p className="city-line" lang={pack.lang}>
                      &ldquo;{pack.hero.title}&rdquo;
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
        {liveCities.length ? <p className="small">Crossed out: the {place} price, converted. In gold: the price that won with local customers.</p> : null}
        {liveCities.length === CITIES.length ? (
          <div className="verdict" data-call="build">
            <b>Live in {liveCities.length + 1} cities</b>
            <p>From one sentence to a running business, with every number tested on customers first.</p>
          </div>
        ) : null}
        <Hood>
          Each city&rsquo;s crowd is the {place} crowd re-based to local budgets, price sensitivity and the places people hear about things. These three are illustrative; with a
          language model connected, any city can be described.
        </Hood>
      </>
    );
  }

  // The stage carries one number at a time; the panel explains it.
  const hero =
    step === 1 && phase === 1
      ? { n: groupCounts.allHurt, label: `of ${people.length.toLocaleString("en-GB")} have this problem` }
      : step === 2 || step === 3
        ? { n: funnel.bought, label: `of ${people.length.toLocaleString("en-GB")} would pay` }
        : null;
  const note = step === 0 ? `${people.length.toLocaleString("en-GB")} people, waiting to hear about it.` : step === 1 && phase === 0 ? "Each dot is one person, grouped by who they are." : step === 5 ? "Everyone who would pay once they hear of it. Week one reaches about a third of them." : null;

  return (
    <div className="run">
      <nav className="rail" aria-label="Steps">
        <button className="wordmark" onClick={onHome} title="All ideas">
          Cambrian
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
        <button className="rail-auto" aria-pressed={auto} onClick={() => setAuto((a) => !a)} title="Space bar">
          Auto-play {auto ? "on" : "off"}
        </button>
        <About />
      </nav>

      <div className="run-body">
        <section className="stage" data-step={step}>
          {step < last ? (
            <div className="stage-crowd" data-dim={step === 4}>
              <Crowd
                people={crowdPeople}
                look={look}
                stamp={stamp}
                gathered={step > 0}
                groups={step > 0 && step !== 4 ? groups : undefined}
                card={step > 0 && step !== 4 ? card : undefined}
                label={`${people.length} simulated customers`}
              />
            </div>
          ) : (
            <WorldMap cities={CITIES} status={mapStatus} focus={focusCity} />
          )}
          {hero ? (
            <div className="stage-hero">
              <div className="huge lamp">
                <CountUp key={step} value={hero.n} from={0} />
              </div>
              <div>{hero.label}</div>
            </div>
          ) : null}
          {step < last && step !== 4 ? (
            <div className="stage-foot">
              {note ? <p className="stage-note">{note}</p> : null}
              {step === 2 || step === 3 || step === 5 ? (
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
          {step === 4 ? (
            <div className="device">{business ? <Phone key={rev} src={storefrontUrl(business.slug)} title={`${business.spec.name} storefront`} /> : <div className="device-wait">Building</div>}</div>
          ) : null}
          {step === last && focusPack && business ? (
            <div className="dock">
              <Phone key={focusPack.id} src={storefrontUrl(business.slug, focusPack.id)} title={`${business.spec.name} in ${focusPack.city}`} />
            </div>
          ) : null}
        </section>

        <aside className="panel">
          <div className="panel-scroll" key={`${step}-${step === 3 ? tested : ""}`}>
            <h1 className="h1">{title}</h1>
            {body}
          </div>
          <div className="panel-foot">
            {step > 0 ? (
              <button className="ghost" onClick={() => go(step - 1)}>
                Back
              </button>
            ) : null}
            {step === 3 && improved && verdict.call === "drop" ? (
              <>
                <button className="ghost" onClick={() => go(4)}>
                  Build it anyway
                </button>
                <button className="go" onClick={onHome}>
                  Try another idea
                </button>
              </>
            ) : step < last ? (
              <button className="go" onClick={() => go(step + 1)}>
                {NEXT[step]}
                {ticking ? <span className="timer" key={`${step}-${ready}`} style={{ animationDuration: `${DWELL[step]}ms` }} /> : null}
              </button>
            ) : (
              <>
                <button className="ghost" onClick={onCompare}>
                  Compare all five
                </button>
                <button className="go" onClick={onHome}>
                  Test another idea
                </button>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
