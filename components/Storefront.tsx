"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { perkCopy, priceCopy } from "@/lib/forge";
import type { Business } from "@/lib/types";
import { Rich, post } from "./bits";
import { canListen, listen, speak, stopSpeaking } from "./voice";

type Turn = { role: "user" | "assistant"; content: string };

/**
 * The runtime for every business Cambrian forges. It knows nothing about any
 * particular business: the spec says what to show, what to ask the customer,
 * and how the service should answer.
 */
export default function Storefront() {
  const [business, setBusiness] = useState<Business | null>(null);
  const [loc, setLoc] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ output: string; mode: "live" | "sample" } | null>(null);
  const [bought, setBought] = useState<"no" | "confirm" | "yes">("no");
  const [staffOpen, setStaffOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [hearing, setHearing] = useState(false);
  const serviceRef = useRef<HTMLDivElement | null>(null);
  const logEnd = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const slug = q.get("s");
    setLoc(q.get("loc"));
    if (!slug) return setError("No business was named in this link.");
    post<{ business: Business }>("/api/business", { slug })
      .then((r) => setBusiness(r.business))
      .catch((e: Error) => setError(e.message));
    return () => stopSpeaking();
  }, []);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [turns, thinking]);

  if (error) {
    return (
      <main className="shop">
        <div className="shop-wrap">
          <h1>This storefront isn&rsquo;t open.</h1>
          <p className="shop-sub">{error} Forge the business again from Cambrian to reopen it.</p>
        </div>
      </main>
    );
  }
  if (!business) return <main className="shop" aria-busy="true" />;

  const { spec, gene } = business;
  const pack = loc ? business.locales[loc] : undefined;
  const hero = pack?.hero ?? spec.hero;
  const currency = pack?.currency ?? business.currency;
  const price = priceCopy(spec, currency, pack?.price ?? gene.price, pack?.model ?? gene.model);
  const lang = pack?.lang ?? "en-GB";
  const greeting = pack?.greeting ?? spec.staff.greeting;
  const style = { "--bg": spec.palette.bg, "--shop-ink": spec.palette.ink, "--accent": spec.palette.accent, "--soft": spec.palette.soft } as CSSProperties;

  const runService = async () => {
    setRunning(true);
    setResult(null);
    try {
      setResult(await post<{ output: string; mode: "live" | "sample" }>("/api/service", { slug: business.slug, inputs }));
    } catch (e) {
      setResult({ output: `## That didn't work\n${e instanceof Error ? e.message : "Try again in a moment."}`, mode: "sample" });
    } finally {
      setRunning(false);
    }
  };

  const fillExample = () => setInputs(Object.fromEntries(spec.service.fields.map((f) => [f.id, f.sample ?? ""])));

  const openStaff = () => {
    setStaffOpen(true);
    if (!turns.length) {
      setTurns([{ role: "assistant", content: greeting }]);
      void speak(greeting, lang);
    }
  };

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || thinking) return;
    // the greeting is ours, not the model's: a conversation must open with the customer
    const history: Turn[] = [...turns.slice(1), { role: "user", content: question }];
    setTurns((t) => [...t, { role: "user", content: question }]);
    setDraft("");
    setThinking(true);
    try {
      const { reply } = await post<{ reply: string }>("/api/chat", { slug: business.slug, messages: history });
      setTurns((t) => [...t, { role: "assistant", content: reply }]);
      void speak(reply, lang);
    } catch {
      setTurns((t) => [...t, { role: "assistant", content: "I couldn't reach the office just then. Try again?" }]);
    } finally {
      setThinking(false);
    }
  };

  const askAloud = async () => {
    stopSpeaking();
    setHearing(true);
    const heard = await listen(lang);
    setHearing(false);
    if (heard) void ask(heard);
  };

  return (
    <main className="shop" style={style} lang={lang}>
      {pack ? (
        <div className="shop-banner">
          {spec.name} in {pack.city}, {pack.country}
        </div>
      ) : null}
      <div className="shop-wrap">
        <nav className="shop-nav">
          <span className="shop-name">{spec.name}</span>
          <button className="shop-btn shop-btn-ghost shop-btn-sm" onClick={openStaff}>
            Talk to {spec.staff.name}
          </button>
        </nav>

        <h1>{hero.title}</h1>
        <p className="shop-sub">{hero.sub}</p>
        <div className="shop-price">
          <button className="shop-btn" onClick={() => serviceRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
            {hero.cta}
          </button>
          <span className="shop-pill">{price.headline}</span>
          {perkCopy(gene.perks).map((p) => (
            <span key={p} className="shop-pill">
              {p}
            </span>
          ))}
        </div>

        {/* The reasons to believe are written for the home market, so a local page leaves them out. */}
        {pack ? null : (
          <div className="shop-points">
            {spec.points.map((p) => (
              <div key={p.title} className="shop-point">
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </div>
            ))}
          </div>
        )}

        <section className="shop-section" ref={serviceRef}>
          <h2>{spec.service.title}</h2>
          <div className="shop-card">
            <p>
              {spec.service.intro}{" "}
              <button type="button" className="shop-link" onClick={fillExample}>
                Fill in an example
              </button>
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runService();
              }}
            >
              {spec.service.fields.map((f) => (
                <label key={f.id}>
                  <span className="shop-label">{f.label}</span>
                  {f.type === "textarea" ? (
                    <textarea className="shop-input" placeholder={f.placeholder} value={inputs[f.id] ?? ""} onChange={(e) => setInputs((v) => ({ ...v, [f.id]: e.target.value }))} />
                  ) : (
                    <input className="shop-input" placeholder={f.placeholder} value={inputs[f.id] ?? ""} onChange={(e) => setInputs((v) => ({ ...v, [f.id]: e.target.value }))} />
                  )}
                </label>
              ))}
              <div style={{ marginTop: 18 }}>
                <button className="shop-btn" type="submit" disabled={running}>
                  {running ? "Working" : spec.service.button}
                </button>
              </div>
            </form>
          </div>

          {result ? (
            <div className="shop-card" aria-live="polite">
              <h2 style={{ fontSize: 21, marginBottom: 12 }}>{spec.service.resultTitle}</h2>
              <Rich text={result.output} />
              {result.mode === "sample" ? (
                <p className="shop-note" style={{ marginTop: 16 }}>
                  This is the worked example for the sample input. No language model is connected, so your own text was not analysed.
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="shop-section">
          <h2>{price.headline}</h2>
          <p className="shop-sub" style={{ marginTop: 8 }}>
            {price.sub}
          </p>
          <div className="shop-card">
            {bought === "yes" ? (
              <p>
                <strong>You&rsquo;re in.</strong> That was a test purchase, so nothing was charged.
              </p>
            ) : bought === "confirm" ? (
              <>
                <p>
                  <strong>Test checkout.</strong> No card is asked for and no money moves.
                </p>
                <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
                  <button className="shop-btn" onClick={() => setBought("yes")}>
                    Confirm test purchase
                  </button>
                  <button className="shop-btn shop-btn-ghost" onClick={() => setBought("no")}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>{spec.pricing.note}</p>
                <div style={{ marginTop: 14 }}>
                  <button className="shop-btn" onClick={() => setBought("confirm")}>
                    Buy {spec.name}
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        <section className="shop-section">
          <h2>Questions people ask</h2>
          <div style={{ marginTop: 14 }}>
            {spec.faq.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <footer>
          <p>{spec.disclaimer}</p>
          <p style={{ marginTop: 6 }}>
            {spec.name} was built by Cambrian. Its price and pitch were chosen by testing them on simulated customers. This is a prototype.
          </p>
        </footer>
      </div>

      <div className="staff">
        {staffOpen ? (
          <div className="staff-sheet" role="dialog" aria-label={`Conversation with ${spec.staff.name}`}>
            <div className="staff-head">
              <strong style={{ flex: 1 }}>
                {spec.staff.name}, {spec.name}
              </strong>
              <button className="shop-btn shop-btn-sm" style={{ background: "transparent", borderColor: "currentColor", color: "inherit" }} onClick={() => (stopSpeaking(), setStaffOpen(false))}>
                Close
              </button>
            </div>
            <div className="staff-log" aria-live="polite">
              {turns.map((t, i) => (
                <div key={i} className="staff-msg" data-me={t.role === "user"}>
                  {t.content}
                </div>
              ))}
              {thinking ? <div className="staff-msg">…</div> : null}
              <div ref={logEnd} />
            </div>
            <form
              className="staff-form"
              onSubmit={(e) => {
                e.preventDefault();
                void ask(draft);
              }}
            >
              <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={hearing ? "Listening" : "Ask a question"} aria-label="Your question" />
              {canListen() ? (
                <button type="button" className="shop-btn shop-btn-sm" onClick={() => void askAloud()} disabled={hearing || thinking}>
                  {hearing ? "Listening" : "Speak"}
                </button>
              ) : null}
              <button type="submit" className="shop-btn shop-btn-sm" disabled={thinking || !draft.trim()}>
                Send
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </main>
  );
}
