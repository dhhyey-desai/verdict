"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DURHAM } from "@/lib/cassette";
import { IDEAS, type Idea, ideaGenome } from "@/lib/ideas";
import { hashStr } from "@/lib/rng";
import { type Searched, buildPopulation, crowdStates, launchCohort, searchIdea } from "@/lib/sim";
import type { Frame, Persona } from "@/lib/types";
import Compare from "./Compare";
import Home from "./Home";
import { About } from "./parts";
import Run from "./Run";

type View = { name: "home" } | { name: "compare" } | { name: "run"; idea: Idea; step: number; sentence?: string };

// Crowds are built once and kept outside React, so nothing ever builds one twice.
const crowds = new Map<string, { people: Persona[]; cohort: Persona[] }>();
function crowdFor(frame: Frame, size: number) {
  const key = `${frame.id}:${size}`;
  let crowd = crowds.get(key);
  if (!crowd) {
    const people = buildPopulation(frame, size, hashStr(frame.id));
    crowd = { people, cohort: launchCohort(people) };
    crowds.set(key, crowd);
  }
  return crowd;
}

function readUrl(): View {
  const q = new URLSearchParams(window.location.search);
  const idea = IDEAS.find((i) => i.id === q.get("idea"));
  if (idea) return { name: "run", idea, step: Math.max(0, Number(q.get("step") ?? 1) - 1) };
  return q.get("view") === "compare" ? { name: "compare" } : { name: "home" };
}

export default function App() {
  const frame = DURHAM;
  const [view, setView] = useState<View>({ name: "home" });
  // One simulated person for every person in the market, so no result has to be scaled up.
  // `?crowd=5000` in the link runs a smaller crowd, for a slow laptop.
  const [size, setSize] = useState(0);
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const cache = useRef(new Map<string, Searched>());

  const { people, cohort } = useMemo(() => (size ? crowdFor(frame, size) : { people: [], cohort: [] }), [frame, size]);

  const getSearch = useCallback(
    (idea: Idea) => {
      const key = `${idea.id}:${people.length}`;
      let found = cache.current.get(key);
      if (!found) {
        found = searchIdea(frame, people, ideaGenome(frame, idea));
        cache.current.set(key, found);
      }
      return found;
    },
    [frame, people],
  );

  useEffect(() => {
    const asked = Number(new URLSearchParams(window.location.search).get("crowd"));
    setSize(asked >= 500 && asked <= frame.size ? Math.round(asked) : frame.size);
    setView(readUrl());
    const onPop = () => setView(readUrl());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [frame]);

  // Once the page is on screen, work out the opening picture, then test the
  // other ideas one at a time in the gaps so that opening any of them is instant.
  useEffect(() => {
    if (!people.length) return;
    let n = 0;
    let t = setTimeout(function warm() {
      const found = getSearch(IDEAS[n]);
      if (n === 0) setPreview(crowdStates(frame, people, found.best.g));
      if (++n < IDEAS.length) t = setTimeout(warm, 250);
    }, 200);
    return () => clearTimeout(t);
  }, [frame, people, getSearch]);

  // Links keep the crowd size and the clicker setting, so a refresh mid-demo changes nothing.
  const urlOf = useCallback((v: View) => {
    const keep = new URLSearchParams(window.location.search);
    const q = new URLSearchParams();
    if (v.name === "run") {
      q.set("idea", v.idea.id);
      q.set("step", String(v.step + 1));
    } else if (v.name === "compare") q.set("view", "compare");
    for (const k of ["crowd", "manual"]) if (keep.has(k)) q.set(k, keep.get(k) ?? "");
    const text = q.toString();
    return text ? `?${text}` : window.location.pathname;
  }, []);

  const open = useCallback(
    (v: View) => {
      window.history.pushState(null, "", urlOf(v));
      setView(v);
    },
    [urlOf],
  );

  const runIdea = view.name === "run" ? view.idea : null;
  const onStep = useCallback(
    (step: number) => {
      if (runIdea) window.history.replaceState(null, "", urlOf({ name: "run", idea: runIdea, step }));
    },
    [runIdea, urlOf],
  );

  // The crowd takes a moment to build; say so instead of showing a blank screen.
  if (!people.length) {
    return (
      <div className="shell loading" aria-busy="true">
        <div className="wordmark">Verdict</div>
        <p>Building {frame.size.toLocaleString("en-GB")} simulated customers</p>
      </div>
    );
  }

  // A run carries its own bar, with the steps in it, so there is only ever one strip of chrome.
  if (view.name === "run") {
    return (
      <div className="shell">
        <Run
          key={view.idea.id}
          frame={frame}
          people={people}
          cohort={cohort}
          idea={view.idea}
          sentence={view.sentence ?? view.idea.line}
          searched={getSearch(view.idea)}
          startStep={view.step}
          onStep={onStep}
          onHome={() => open({ name: "home" })}
          onCompare={() => open({ name: "compare" })}
        />
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="bar">
        <button className="wordmark" onClick={() => open({ name: "home" })}>
          Verdict
        </button>
        <span className="spacer" />
        <span className="tag">Customers are simulated</span>
        <About />
      </header>
      <main className="view">
        {view.name === "home" ? (
          <Home frame={frame} people={people} ideas={IDEAS} preview={preview} onRun={(idea, sentence) => open({ name: "run", idea, step: 0, sentence })} onCompare={() => open({ name: "compare" })} />
        ) : (
          <Compare frame={frame} people={people} ideas={IDEAS} getSearch={getSearch} onOpen={(idea, step) => open({ name: "run", idea, step })} onHome={() => open({ name: "home" })} />
        )}
      </main>
    </div>
  );
}
