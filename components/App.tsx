"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DURHAM } from "@/lib/cassette";
import { IDEAS, type Idea, ideaGenome } from "@/lib/ideas";
import { hashStr } from "@/lib/rng";
import { type Searched, buildPopulation, crowdStates, launchCohort, searchIdea } from "@/lib/sim";
import Compare from "./Compare";
import Home from "./Home";
import { About } from "./parts";
import Run from "./Run";

type View = { name: "home" } | { name: "compare" } | { name: "run"; idea: Idea; step: number };

const POPULATION = 2000;

function readUrl(): View {
  const q = new URLSearchParams(window.location.search);
  const idea = IDEAS.find((i) => i.id === q.get("idea"));
  if (idea) return { name: "run", idea, step: Math.max(0, Number(q.get("step") ?? 1) - 1) };
  return q.get("view") === "compare" ? { name: "compare" } : { name: "home" };
}

const urlOf = (v: View) => (v.name === "run" ? `?idea=${v.idea.id}&step=${v.step + 1}` : v.name === "compare" ? "?view=compare" : window.location.pathname);

export default function App() {
  const frame = DURHAM;
  const [mounted, setMounted] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [preview, setPreview] = useState<Uint8Array | null>(null);
  const cache = useRef(new Map<string, Searched>());

  const people = useMemo(() => buildPopulation(frame, POPULATION, hashStr(frame.id)), [frame]);
  const cohort = useMemo(() => launchCohort(people), [people]);

  const getSearch = useCallback(
    (idea: Idea) => {
      let found = cache.current.get(idea.id);
      if (!found) {
        found = searchIdea(frame, people, ideaGenome(frame, idea));
        cache.current.set(idea.id, found);
      }
      return found;
    },
    [frame, people],
  );

  useEffect(() => {
    setView(readUrl());
    setMounted(true);
    const onPop = () => setView(readUrl());
    window.addEventListener("popstate", onPop);
    // Once the page is on screen, work out the opening picture, then test the
    // other ideas one at a time in the gaps so that opening any of them is instant.
    let n = 0;
    let t = setTimeout(function warm() {
      const found = getSearch(IDEAS[n]);
      if (n === 0) setPreview(crowdStates(frame, people, found.best.g));
      if (++n < IDEAS.length) t = setTimeout(warm, 350);
    }, 300);
    return () => {
      window.removeEventListener("popstate", onPop);
      clearTimeout(t);
    };
  }, [frame, people, getSearch]);

  const open = useCallback((v: View) => {
    window.history.pushState(null, "", urlOf(v));
    setView(v);
  }, []);

  const runIdea = view.name === "run" ? view.idea : null;
  const onStep = useCallback(
    (step: number) => {
      if (runIdea) window.history.replaceState(null, "", `?idea=${runIdea.id}&step=${step + 1}`);
    },
    [runIdea],
  );

  if (!mounted) return <div className="shell" aria-busy="true" />;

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
          Cambrian
        </button>
        <span className="spacer" />
        <span className="tag">Customers are simulated</span>
        <About />
      </header>
      <main className="view">
        {view.name === "home" ? (
          <Home frame={frame} people={people} ideas={IDEAS} preview={preview} onRun={(idea) => open({ name: "run", idea, step: 0 })} onCompare={() => open({ name: "compare" })} />
        ) : (
          <Compare frame={frame} people={people} ideas={IDEAS} getSearch={getSearch} onOpen={(idea, step) => open({ name: "run", idea, step })} onHome={() => open({ name: "home" })} />
        )}
      </main>
    </div>
  );
}
