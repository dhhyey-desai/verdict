"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Idea } from "@/lib/ideas";
import { SAW } from "@/lib/sim";
import type { Frame, Persona } from "@/lib/types";
import Crowd, { type Look } from "./Crowd";
import { GROUP_RGB } from "./parts";
import { STEPS } from "./Run";

type Props = {
  frame: Frame;
  people: Persona[];
  ideas: Idea[];
  /** what the crowd does with the first idea's best version, for the opening picture */
  preview: Uint8Array | null;
  onRun: (idea: Idea, sentence: string) => void;
  onCompare: () => void;
};

// Match on the first five letters of longer words, so "contracts" finds "contract".
const COMMON = new Set(["stude", "busin", "durha", "peopl", "every", "their", "about", "would", "which", "there", "other", "money", "thing", "helps", "makes"]);
const words = (s: string) => (s.toLowerCase().match(/[a-z]{5,}/g) ?? []).map((w) => w.slice(0, 5)).filter((w) => !COMMON.has(w));

export default function Home({ frame, people, ideas, preview, onRun, onCompare }: Props) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Idea | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [lit, setLit] = useState(false);
  const typing = useRef<ReturnType<typeof setInterval> | null>(null);
  const place = frame.place.split(",")[0];

  // The opening picture: the crowd, with the lights coming on and going off.
  useEffect(() => {
    if (!preview) return;
    const first = setTimeout(() => setLit(true), 1600);
    const loop = setInterval(() => setLit((l) => !l), 5200);
    return () => {
      clearTimeout(first);
      clearInterval(loop);
    };
  }, [preview]);

  useEffect(() => () => void (typing.current && clearInterval(typing.current)), []);

  const look = useCallback(
    (i: number): Look => {
      const c = GROUP_RGB[people[i].seg % GROUP_RGB.length];
      if (lit && preview) {
        const s = preview[i];
        if (s === SAW.bought) return [255, 205, 96, 1, 1.7, 1];
        return [c[0], c[1], c[2], s === SAW.never ? 0.14 : 0.34, 0.85, 0];
      }
      return [c[0], c[1], c[2], 0.55, 0.95, 0];
    },
    [people, preview, lit],
  );

  /** An example idea, typed into the box the way a founder would type it. */
  const typeIn = (idea: Idea) => {
    if (typing.current) clearInterval(typing.current);
    setPicked(idea);
    setHint(null);
    let n = 0;
    typing.current = setInterval(() => {
      n = Math.min(idea.line.length, n + 2);
      setText(idea.line.slice(0, n));
      if (n >= idea.line.length && typing.current) clearInterval(typing.current);
    }, 14);
  };

  const submit = () => {
    const sentence = text.trim();
    if (!sentence) return;
    if (picked && picked.line === sentence) return onRun(picked, sentence);
    // Typed by hand: find the problem it is about among the ones this crowd has.
    const asked = new Set(words(sentence));
    let best: Idea | null = null;
    let bestScore = 0;
    for (const idea of ideas) {
      const pain = frame.pains.find((p) => p.id === idea.pain);
      const score = new Set(words(`${idea.name} ${idea.line} ${pain?.name ?? ""} ${pain?.line ?? ""}`).filter((w) => asked.has(w))).size;
      if (score > bestScore) {
        best = idea;
        bestScore = score;
      }
    }
    if (best) return onRun(best, sentence);
    setHint(`This demo knows five problems ${place} students have. With a language model connected, Verdict reads any idea. Try an example below.`);
  };

  return (
    <section className="home">
      <div className="hero">
        <div className="hero-text">
          <h1 className="display">One sentence in. A running business out.</h1>
          <p className="lede wide">
            Verdict tests your idea on {people.length.toLocaleString("en-GB")} simulated customers, tells you whether to build it, then builds it, launches it and runs it.
          </p>
          <form
            className="ask"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <input value={text} onChange={(e) => (setText(e.target.value), setPicked(null), setHint(null))} placeholder="Describe a business idea in one sentence" aria-label="Your business idea" autoFocus />
            <button className="go" type="submit" disabled={!text.trim()}>
              Get the verdict
            </button>
          </form>
          {hint ? <p className="problem">{hint}</p> : null}
          <div className="examples">
            <span>Try an example:</span>
            {ideas.map((idea) => (
              <button key={idea.id} className="example" aria-pressed={picked?.id === idea.id} onClick={() => typeIn(idea)}>
                {idea.name}
              </button>
            ))}
            <button className="example all" onClick={onCompare}>
              All five at once
            </button>
          </div>
        </div>
        <div className="hero-crowd" aria-hidden="true">
          <Crowd people={people} look={look} stamp={lit ? "lit" : "plain"} gathered tight label="A crowd of simulated customers" />
          <p className="hero-caption">{lit ? "Each light is a customer who would pay." : `${people.length.toLocaleString("en-GB")} simulated students, one for every student in ${place}.`}</p>
        </div>
      </div>

      <ol className="how">
        {STEPS.map((name, i) => (
          <li key={name}>
            <span className="n">{i + 1}</span>
            {name}
          </li>
        ))}
      </ol>
    </section>
  );
}
