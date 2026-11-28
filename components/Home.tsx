"use client";

import { useCallback, useEffect, useState } from "react";
import type { Idea } from "@/lib/ideas";
import { SAW } from "@/lib/sim";
import type { Frame, Persona } from "@/lib/types";
import Crowd, { type Look } from "./Crowd";
import { GROUP_RGB } from "./parts";

type Props = {
  frame: Frame;
  people: Persona[];
  ideas: Idea[];
  /** what the crowd does with the first idea's best version, for the opening picture */
  preview: Uint8Array | null;
  onRun: (idea: Idea) => void;
  onCompare: () => void;
};

const STEPS = ["Meet the customers", "Test the idea", "Fix it", "Build it", "Launch it", "Take it abroad"];

export default function Home({ frame, people, ideas, preview, onRun, onCompare }: Props) {
  const [lit, setLit] = useState(false);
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

  return (
    <section className="home">
      <div className="hero">
        <div className="hero-text">
          <h1 className="display">One sentence in. A running business out.</h1>
          <p className="lede wide">
            Cambrian tests your idea on {people.length.toLocaleString("en-GB")} simulated customers, one for every student in {place}. It fixes what puts them off, then builds the
            business, launches it and runs it.
          </p>
          <ol className="how">
            {STEPS.map((name, i) => (
              <li key={name}>
                <span className="n">{i + 1}</span>
                {name}
              </li>
            ))}
          </ol>
        </div>
        <div className="hero-crowd" aria-hidden="true">
          <Crowd people={people} look={look} stamp={lit ? "lit" : "plain"} gathered tight label="A crowd of simulated customers" />
          <p className="hero-caption">{lit ? "Each light is a customer who would pay." : `${people.length.toLocaleString("en-GB")} simulated students in ${place}.`}</p>
        </div>
      </div>

      <div className="ideas-head">
        <h2 className="h2">Pick an idea to test</h2>
        <button className="ghost" onClick={onCompare}>
          Test all five at once
        </button>
      </div>
      <div className="ideas">
        {ideas.map((idea) => (
          <button key={idea.id} className="idea" onClick={() => onRun(idea)}>
            <b>{idea.name}</b>
            <span>{idea.line}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
