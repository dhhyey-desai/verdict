"use client";

import { useEffect, useRef, useState } from "react";
import { useSize } from "./bits";

/** One colour per customer group, chosen to stay distinct on the night-blue stage. */
export const GROUP_RGB: [number, number, number][] = [
  [126, 224, 181],
  [255, 184, 120],
  [198, 160, 255],
  [124, 200, 245],
  [255, 150, 170],
  [226, 220, 130],
  [150, 230, 230],
  [240, 170, 230],
];
export const rgba = (c: readonly number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const storefrontUrl = (slug: string, loc?: string) => `/b?s=${encodeURIComponent(slug)}${loc ? `&loc=${encodeURIComponent(loc)}` : ""}`;

/** A working storefront, shown at phone size. */
export function Phone({ src, title }: { src: string; title: string }) {
  const [ref, size] = useSize<HTMLDivElement>();
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const mounted = size.w > 0;

  // Until the page inside has drawn, the screen says what is opening, so it never sits blank.
  useEffect(() => {
    if (!mounted) return;
    setReady(false);
    const done = () => {
      setReady(true);
      clearInterval(check);
    };
    const check = setInterval(() => {
      try {
        if ((frame.current?.contentDocument?.body?.innerText ?? "").length > 40) done();
      } catch {
        done();
      }
    }, 120);
    const giveUp = setTimeout(done, 15000);
    return () => {
      clearInterval(check);
      clearTimeout(giveUp);
    };
  }, [src, mounted]);

  return (
    <div className="phone" ref={ref}>
      {mounted ? <iframe ref={frame} src={src} title={title} style={{ transform: `scale(${size.w / 390})` }} /> : null}
      {ready ? null : (
        <div className="phone-wait">
          <b>{title}</b>
          <span>Opening</span>
        </div>
      )}
    </div>
  );
}

const whole = (n: number) => Math.round(n).toLocaleString("en-GB");

/** A number that rolls to its new value, so a change on screen is seen to happen. */
export function CountUp({ value, from, format = whole }: { value: number; from?: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(from ?? value);
  const last = useRef(from ?? value);
  useEffect(() => {
    const a = last.current;
    if (a === value) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      last.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 800);
      const v = a + (value - a) * (1 - Math.pow(1 - t, 3));
      last.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

/** The honesty button: what on screen is worked out live, and what was prepared. */
export function About() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="ghost small-btn" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        What is real here?
      </button>
      {open ? (
        <div className="about" role="dialog" aria-label="What is real in this demo">
          <b>Worked out live, every time</b>
          <p>Every simulated person, and every decision each of them makes. All 1,820 versions of each idea. The launch-week tests. The re-test in each city.</p>
          <b>Prepared in advance</b>
          <p>
            The estimates behind the Durham crowd. Five problems: a typed idea is matched to one of them by its words. The website words for those five. The example result each product
            returns.
          </p>
          <b>With a language model connected</b>
          <p>Any market, any idea, and each product answers whatever you paste into it.</p>
          <button className="ghost small-btn" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      ) : null}
    </>
  );
}
