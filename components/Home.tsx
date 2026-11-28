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

// The opening slide shows once per page load, not every time you come back to this screen.
let introSeen = false;

export default function Home({ frame, people, ideas, preview, onRun, onCompare }: Props) {
  const [intro, setIntro] = useState(() => !introSeen);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Idea | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [lit, setLit] = useState(false);
  const typing = useRef<ReturnType<typeof setInterval> | null>(null);
  const touched = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const place = frame.place.split(",")[0];

  // The opening picture: the crowd, with the lights coming on and going off.
  useEffect(() => {
    if (!preview) return;
    setLit(false);
    const first = setTimeout(() => setLit(true), intro ? 1100 : 1600);
    // On the slide the lights come on and stay on.
    const loop = intro ? null : setInterval(() => setLit((l) => !l), 5200);
    return () => {
      clearTimeout(first);
      if (loop) clearInterval(loop);
    };
  }, [preview, intro]);

  const leaveIntro = useCallback(() => {
    introSeen = true;
    setIntro(false);
  }, []);

  useEffect(() => {
    if (!intro) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        leaveIntro();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [intro, leaveIntro]);



  const stopTyping = () => {
    if (typing.current) clearInterval(typing.current);
    typing.current = null;
  };

  /** An idea written into the box, the way a founder would type it. */
  const typeIn = (idea: Idea) => {
    stopTyping();
    setPicked(idea);
    setHint(null);
    box.current?.focus();
    let n = 0;
    typing.current = setInterval(() => {
      n = Math.min(idea.line.length, n + 2);
      setText(idea.line.slice(0, n));
      if (n >= idea.line.length) stopTyping();
    }, 16);
  };

  // Nobody should face an empty box: the page opens with an idea already being written.
  useEffect(() => {
    if (intro) return;
    const start = setTimeout(() => {
      if (!touched.current) typeIn(ideas[0]);
    }, 450);
    return () => {
      clearTimeout(start);
      stopTyping();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intro]);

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

  const submit = () => {
    // An example goes as written, even if it is still being typed out.
    if (picked) return onRun(picked, picked.line);
    const sentence = text.trim();
    if (!sentence) return;
    // Typed by hand: find the problem it is about among the ones this crowd has.
    const asked = new Set(words(sentence));
    let best: Idea | null = null;
    let bestScore = 0;
    for (const idea of ideas) {
      const pain = frame.pains.find((p) => p.id === idea.pain);
      const score = new Set(words(`${idea.name} ${idea.topic} ${idea.line} ${pain?.name ?? ""} ${pain?.line ?? ""}`).filter((w) => asked.has(w))).size;
      if (score > bestScore) {
        best = idea;
        bestScore = score;
      }
    }
    if (best) return onRun(best, sentence);
    setHint(`This demo covers five problems ${place} students have. With a language model connected, Verdict reads any idea. Pick one below.`);
  };

  if (intro) {
    return (
      <section className="intro" onClick={leaveIntro}>
        <div className="intro-crowd">
          <Crowd people={people} look={look} stamp={lit ? "lit" : "plain"} gathered tight label="A crowd of simulated customers, with the ones who would pay lit up" />
        </div>
        <div className="intro-text">
          <div className="wordmark">Verdict</div>
          <h1>
            One sentence in.
            <em>A running business out.</em>
          </h1>
          <p>
            Describe a business idea. Verdict tests it on every customer in the market, tells you whether to build it, then builds it, launches it and runs it.
          </p>
          <dl className="intro-stats">
            <div>
              <dd>{people.length.toLocaleString("en-GB")}</dd>
              <dt>simulated customers, one for every student in {place}</dt>
            </div>
            <div>
              <dd>1,820</dd>
              <dt>versions of each idea, tested on all of them</dt>
            </div>
            <div>
              <dd>6</dd>
              <dt>steps from a sentence to a business abroad</dt>
            </div>
          </dl>
        </div>
        <div className="intro-foot">
          Start <kbd>↵</kbd>
        </div>
      </section>
    );
  }

  return (
    <section className="home">
      <div className="hero">
        <div className="hero-text">
          <h1 className="display">What&rsquo;s your idea?</h1>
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
            <label className="ask-label" htmlFor="idea">
              Your idea, in one sentence
            </label>
            <div className="ask-box">
              <textarea
                id="idea"
                ref={box}
                rows={2}
                value={text}
                autoFocus
                spellCheck={false}
                placeholder="Describe a business idea"
                onChange={(e) => {
                  touched.current = true;
                  stopTyping();
                  setText(e.target.value);
                  setPicked(null);
                  setHint(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <div className="ask-foot">
                <button className="go" type="submit" disabled={!text.trim() && !picked}>
                  Get the verdict <kbd>↵</kbd>
                </button>
              </div>
            </div>
          </form>
          {hint ? <p className="problem">{hint}</p> : null}
          <div className="examples">
            <span>Or test another idea:</span>
            {ideas.map((idea) => (
              <button
                key={idea.id}
                className="example"
                aria-pressed={picked?.id === idea.id}
                onClick={() => {
                  touched.current = true;
                  typeIn(idea);
                }}
              >
                {idea.topic}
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
