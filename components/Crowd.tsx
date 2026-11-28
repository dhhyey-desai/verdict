"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Persona } from "@/lib/types";
import { useSize } from "./bits";

/** How one person is drawn: red, green, blue, opacity, size, glow. */
export type Look = readonly [number, number, number, number, number, number];

type Props = {
  people: Persona[];
  /** how person i should look now; asked again whenever `stamp` changes */
  look: (i: number) => Look;
  stamp: string;
  /** false: scattered across the stage. true: gathered into their groups */
  gathered: boolean;
  /** a label for each group, drawn above it */
  groups?: { name: string; note?: string }[];
  /** what to show when someone hovers a person */
  card?: (i: number) => ReactNode;
  label: string;
  /** less empty space around the crowd, for small boxes */
  tight?: boolean;
};

const FIELDS = 8; // x, y, r, g, b, alpha, size, glow
const noise = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

let sprite: HTMLCanvasElement | null = null;
function glowSprite(): HTMLCanvasElement {
  if (sprite) return sprite;
  sprite = document.createElement("canvas");
  sprite.width = sprite.height = 96;
  const c = sprite.getContext("2d")!;
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  g.addColorStop(0, "rgba(255,214,120,0.95)");
  g.addColorStop(0.18, "rgba(255,190,80,0.5)");
  g.addColorStop(0.5, "rgba(255,160,50,0.14)");
  g.addColorStop(1, "rgba(255,150,40,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 96);
  return sprite;
}

/**
 * The crowd: one dot per simulated person, the same people on every screen.
 * When their look changes, the change sweeps across the stage from left to
 * right, so the audience watches a result arrive instead of seeing it swap.
 */
export default function Crowd({ people, look, stamp, gathered, groups, card, label, tight }: Props) {
  const [boxRef, size] = useSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cur = useRef(new Float32Array(0));
  const tgt = useRef(new Float32Array(0));
  const delay = useRef(new Float32Array(0));
  const clock = useRef({ t0: 0, last: 0, until: 0, raf: 0, key: "" });
  const lookRef = useRef(look);
  lookRef.current = look;
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);

  // Fit the population's own bounding box into the stage.
  const fit = useMemo(() => {
    const pad = tight ? { l: 8, r: 8, t: 8, b: 34 } : { l: 40, r: 40, t: 138, b: 92 };
    const w = Math.max(10, size.w - pad.l - pad.r);
    const h = Math.max(10, size.h - pad.t - pad.b);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of people) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const scale = Math.min(w / (maxX - minX || 1), h / (maxY - minY || 1));
    return {
      scale,
      ox: pad.l + (w - (maxX - minX) * scale) / 2 - minX * scale,
      oy: pad.t + (h - (maxY - minY) * scale) / 2 - minY * scale,
      dot: Math.max(1.5, Math.min(4.6, scale * 0.0061)),
    };
  }, [people, size.w, size.h, tight]);

  const labels = useMemo(() => {
    if (!groups) return [];
    return groups.map((g, seg) => {
      let sx = 0;
      let top = Infinity;
      let n = 0;
      for (const p of people) {
        if (p.seg !== seg) continue;
        sx += p.x;
        top = Math.min(top, p.y);
        n++;
      }
      return { ...g, x: fit.ox + (sx / Math.max(1, n)) * fit.scale, y: fit.oy + top * fit.scale - 10 };
    });
  }, [groups, people, fit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size.w || !size.h) return;
    const n = people.length;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(size.w * dpr) || canvas.height !== Math.round(size.h * dpr)) {
      canvas.width = Math.round(size.w * dpr);
      canvas.height = Math.round(size.h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const fresh = cur.current.length !== n * FIELDS;
    if (fresh) {
      cur.current = new Float32Array(n * FIELDS);
      tgt.current = new Float32Array(n * FIELDS);
      delay.current = new Float32Array(n);
    }
    const C = cur.current;
    const T = tgt.current;
    const D = delay.current;
    const key = `${stamp}|${gathered}`;
    const resizedOnly = !fresh && clock.current.key === key;

    for (let i = 0; i < n; i++) {
      const p = people[i];
      const L = lookRef.current(i);
      const o = i * FIELDS;
      const x = gathered ? fit.ox + p.x * fit.scale : 28 + noise(i, 1) * (size.w - 56);
      const y = gathered ? fit.oy + p.y * fit.scale : 28 + noise(i, 2) * (size.h - 56);
      T[o] = x;
      T[o + 1] = y;
      for (let j = 0; j < 6; j++) T[o + 2 + j] = L[j];
      D[i] = (x / size.w) * 700 + noise(i, 3) * 320;
      if (fresh) {
        C.set(T.subarray(o, o + FIELDS), o);
        C[o + 5] = 0;
        C[o + 7] = 0;
      } else if (resizedOnly) {
        C[o] = x;
        C[o + 1] = y;
      }
    }

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      for (let i = 0; i < n; i++) {
        const o = i * FIELDS;
        const a = C[o + 5];
        if (a < 0.012) continue;
        ctx.fillStyle = `rgba(${C[o + 2] | 0},${C[o + 3] | 0},${C[o + 4] | 0},${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(C[o], C[o + 1], fit.dot * C[o + 6], 0, 6.2832);
        ctx.fill();
      }
      const glow = glowSprite();
      const R = fit.dot * 7;
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) {
        const o = i * FIELDS;
        const g = C[o + 7];
        if (g < 0.03) continue;
        ctx.globalAlpha = Math.min(1, g);
        ctx.drawImage(glow, C[o] - R, C[o + 1] - R, R * 2, R * 2);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    };

    const now = performance.now();
    clock.current.key = key;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      C.set(T);
      draw();
      return;
    }
    if (!resizedOnly) {
      clock.current.t0 = now;
      clock.current.until = now + 2900;
    }
    cancelAnimationFrame(clock.current.raf);
    clock.current.last = now;
    const step = (t: number) => {
      const dt = Math.min(60, t - clock.current.last);
      clock.current.last = t;
      const k = 1 - Math.exp(-dt / 170);
      const since = t - clock.current.t0;
      for (let i = 0; i < n; i++) {
        if (since < D[i]) continue;
        const o = i * FIELDS;
        for (let j = 0; j < FIELDS; j++) C[o + j] += (T[o + j] - C[o + j]) * k;
      }
      draw();
      if (t < clock.current.until) clock.current.raf = requestAnimationFrame(step);
      else {
        C.set(T);
        draw();
      }
    };
    clock.current.raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(clock.current.raf);
  }, [people, stamp, gathered, fit, size.w, size.h]);

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!card) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const C = cur.current;
    let best = -1;
    let bestD = (fit.dot + 8) ** 2;
    for (let i = 0; i < people.length; i++) {
      const dx = C[i * FIELDS] - mx;
      const dy = C[i * FIELDS + 1] - my;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setHover(best < 0 ? null : { i: best, x: C[best * FIELDS], y: C[best * FIELDS + 1] });
  };

  return (
    <div className="crowd" ref={boxRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <canvas ref={canvasRef} role="img" aria-label={label} />
      {labels.map((l, i) => (
        <div key={i} className="group-label" data-on={gathered} style={{ left: l.x, top: l.y }}>
          {l.name}
          {l.note ? <span>{l.note}</span> : null}
        </div>
      ))}
      {hover && card ? (
        <>
          <div className="ring" style={{ left: hover.x, top: hover.y }} />
          <div className="person" style={{ left: Math.min(Math.max(12, hover.x + 18), Math.max(12, size.w - 292)), top: Math.min(Math.max(12, hover.y + 18), Math.max(12, size.h - 230)) }}>
            {card(hover.i)}
          </div>
        </>
      ) : null}
    </div>
  );
}
