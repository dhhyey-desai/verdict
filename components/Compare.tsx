"use client";

import { useEffect, useMemo, useState } from "react";
import { type Idea, verdictOf } from "@/lib/ideas";
import { PAY_PLAIN, type Searched, acrossMarket, money } from "@/lib/sim";
import type { Frame, Persona } from "@/lib/types";
import { CountUp, wait } from "./parts";

type Props = {
  frame: Frame;
  people: Persona[];
  ideas: Idea[];
  getSearch: (idea: Idea) => Searched;
  onOpen: (idea: Idea, step: number) => void;
  onHome: () => void;
};

/** Every ready-made idea through the same test, side by side. */
export default function Compare({ frame, people, ideas, getSearch, onOpen, onHome }: Props) {
  const [done, setDone] = useState<Record<string, Searched>>({});
  const place = frame.place.split(",")[0];

  useEffect(() => {
    let on = true;
    (async () => {
      for (const idea of ideas) {
        await wait(520);
        if (!on) return;
        const found = getSearch(idea);
        setDone((d) => ({ ...d, [idea.id]: found }));
      }
    })();
    return () => {
      on = false;
    };
  }, [ideas, getSearch]);

  const finished = Object.keys(done).length === ideas.length;
  const rows = useMemo(() => {
    const list = ideas.map((idea) => {
      const found = done[idea.id];
      return { idea, found, verdict: found ? verdictOf(frame, people, idea, found) : null };
    });
    // Rank only once every idea has been tested, so rows do not jump mid-run.
    return finished ? [...list].sort((a, b) => (b.verdict?.sales ?? 0) - (a.verdict?.sales ?? 0)) : list;
  }, [ideas, done, finished, frame, people]);

  const top = Math.max(1, ...rows.map((r) => r.verdict?.sales ?? 0));
  const tested = Object.values(done).reduce((n, f) => n + f.tested, 0);
  const worth = rows.filter((r) => r.verdict?.call === "build").length;

  return (
    <section className="compare">
      <h1 className="display">
        {finished ? (
          <>
            {worth} of {ideas.length} are worth building
          </>
        ) : (
          <>
            Testing {ideas.length} ideas on the same {people.length.toLocaleString("en-GB")} customers
          </>
        )}
      </h1>
      <p className="lede wide">Each idea starts as its founder described it. Cambrian tests every version and keeps the one customers choose. Some ideas should not be built at all, and it is cheaper to find that out here.</p>
      <div className="pair wide-pair">
        <div>
          <div className="big">
            <CountUp value={tested} />
          </div>
          <div className="stat-label">versions tested</div>
        </div>
        <div>
          <div className="big">{people.length.toLocaleString("en-GB")}</div>
          <div className="stat-label">simulated customers judged each one</div>
        </div>
        <div>
          <div className="big lamp">{finished ? worth : "…"}</div>
          <div className="stat-label">worth building</div>
        </div>
      </div>

      <div className="table" role="table">
        <div className="table-head" role="row">
          <span>Idea</span>
          <span>First guess</span>
          <span>Best version</span>
          <span>Sales across {place}</span>
          <span>Verdict</span>
          <span />
        </div>
        {rows.map(({ idea, found, verdict }) => (
          <div key={idea.id} className="table-row" role="row" data-pending={!found} data-call={verdict?.call}>
            <div>
              <b>{idea.name}</b>
              <span>{idea.line}</span>
            </div>
            {found && verdict ? (
              <>
                <div>
                  <b>
                    {found.start.buyers} {found.start.buyers === 1 ? "buyer" : "buyers"}
                  </b>
                  <span>
                    {money(frame, found.start.g.price)}, {PAY_PLAIN[found.start.g.model]}
                  </span>
                </div>
                <div>
                  <b className="lamp">
                    {found.best.buyers} {found.best.buyers === 1 ? "buyer" : "buyers"}
                  </b>
                  <span>
                    {money(frame, found.best.g.price)}, {PAY_PLAIN[found.best.g.model]}
                  </span>
                </div>
                <div>
                  <b>{money(frame, Math.max(0, acrossMarket(frame, found.best.value)))}</b>
                  <span className="track">
                    <span style={{ width: `${Math.max(2, (verdict.sales / top) * 100)}%` }} />
                  </span>
                </div>
                <div>
                  <span className="pill" data-live={verdict.call === "build"}>
                    {verdict.title}
                  </span>
                  <span>{verdict.call === "drop" ? verdict.short : `${verdict.buyers.toLocaleString("en-GB")} customers in ${place} alone.`}</span>
                </div>
                <div>
                  <button className="ghost small-btn" onClick={() => onOpen(idea, 0)}>
                    Watch it run
                  </button>
                </div>
              </>
            ) : (
              <div className="table-wait">Testing 1,820 versions</div>
            )}
          </div>
        ))}
      </div>
      <p className="small">
        Buyers are out of {people.length.toLocaleString("en-GB")} simulated students, one for every student in {place}. Sales are what the best version takes from one push. Simulated numbers rank
        ideas; they do not promise revenue.
      </p>
      <button className="ghost" style={{ marginTop: 18 }} onClick={onHome}>
        Back to the ideas
      </button>
    </section>
  );
}
