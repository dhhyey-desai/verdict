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

// The crowd is painted straight into a pixel buffer, one small stamp per
// person, and handed to the canvas once per frame. Twenty thousand separate
// canvas draw calls cost wildly different amounts on different machines; a
// loop over an array costs the same everywhere.

type Stamp = { size: number; half: number; cover: Uint8Array };

/** A soft-edged disc of the given radius, as coverage from 0 to 255. Radii are kept to quarter pixels. */
const discs = new Map<number, Stamp>();
function disc(radius: number): Stamp {
  const q = Math.max(3, Math.round(radius * 4));
  let s = discs.get(q);
  if (!s) {
    const r = q / 4;
    const half = Math.ceil(r + 0.5);
    const size = half * 2 + 1;
    const cover = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) cover[y * size + x] = Math.round(255 * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(x - half, y - half))));
    }
    s = { size, half, cover };
    discs.set(q, s);
  }
  return s;
}

/** The lamp-light halo around a customer who pays: bright at the centre, gone by the edge. */
const halos = new Map<number, Stamp>();
function halo(radius: number): Stamp {
  const R = Math.max(4, Math.round(radius));
  let s = halos.get(R);
  if (!s) {
    const size = R * 2 + 1;
    const cover = new Uint8Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const t = Math.hypot(x - R, y - R) / R;
        const a = t >= 1 ? 0 : t < 0.18 ? 0.95 - (t / 0.18) * 0.45 : t < 0.5 ? 0.5 - ((t - 0.18) / 0.32) * 0.36 : 0.14 * (1 - (t - 0.5) / 0.5);
        cover[y * size + x] = Math.round(255 * a);
      }
    }
    s = { size, half: R, cover };
    halos.set(R, s);
  }
  return s;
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
  const frame = useRef<{ image: ImageData; pixels: Uint32Array } | null>(null);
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
      // dots shrink as the crowd grows, so a town of 20,000 packs as neatly as a room of 2,000
      dot: Math.max(1.05, Math.min(4.6, scale * 0.0061 * Math.sqrt(2000 / Math.max(1, people.length)))),
    };
  }, [people, size.w, size.h, tight]);

  const labels = useMemo(() => {
    if (!groups) return [];
    const sum = groups.map(() => 0);
    const top = groups.map(() => Infinity);
    const count = groups.map(() => 0);
    for (const p of people) {
      if (p.seg >= groups.length) continue;
      sum[p.seg] += p.x;
      count[p.seg]++;
      if (p.y < top[p.seg]) top[p.seg] = p.y;
    }
    return groups.map((g, seg) => ({ ...g, x: fit.ox + (sum[seg] / Math.max(1, count[seg])) * fit.scale, y: fit.oy + top[seg] * fit.scale - 10 }));
  }, [groups, people, fit]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size.w || !size.h) return;
    const n = people.length;
    // Render a little above screen pixels where the display allows; the browser scales the rest.
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(size.w * k);
    const H = Math.round(size.h * k);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
      frame.current = null;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!frame.current) {
      const image = ctx.createImageData(W, H);
      frame.current = { image, pixels: new Uint32Array(image.data.buffer) };
    }
    const { image, pixels } = frame.current;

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

    const glowR = Math.max(9, fit.dot * 7) * k;

    const draw = () => {
      pixels.fill(0);
      // Each person: a small disc. Pixels are 0xAABBGGRR; where two dots touch, the stronger one keeps the pixel.
      for (let i = 0; i < n; i++) {
        const o = i * FIELDS;
        const a = C[o + 5];
        if (a < 0.012) continue;
        const s = disc(fit.dot * C[o + 6] * k);
        const x0 = Math.round(C[o] * k) - s.half;
        const y0 = Math.round(C[o + 1] * k) - s.half;
        if (x0 < 0 || y0 < 0 || x0 + s.size > W || y0 + s.size > H) continue;
        const rgb = ((C[o + 4] & 255) << 16) | ((C[o + 3] & 255) << 8) | (C[o + 2] & 255);
        for (let sy = 0; sy < s.size; sy++) {
          let at = (y0 + sy) * W + x0;
          const row = sy * s.size;
          for (let sx = 0; sx < s.size; sx++, at++) {
            const alpha = (s.cover[row + sx] * a) | 0;
            if (alpha > pixels[at] >>> 24) pixels[at] = ((alpha << 24) | rgb) >>> 0;
          }
        }
      }
      // Each paying customer: lamp light added on top, the way light adds.
      for (let i = 0; i < n; i++) {
        const o = i * FIELDS;
        const g = C[o + 7];
        if (g < 0.03) continue;
        const s = halo(glowR);
        const x0 = Math.round(C[o] * k) - s.half;
        const y0 = Math.round(C[o + 1] * k) - s.half;
        if (x0 < 0 || y0 < 0 || x0 + s.size > W || y0 + s.size > H) continue;
        const gain = Math.min(1, g);
        for (let sy = 0; sy < s.size; sy++) {
          let at = (y0 + sy) * W + x0;
          const row = sy * s.size;
          for (let sx = 0; sx < s.size; sx++, at++) {
            const ga = (s.cover[row + sx] * gain) | 0;
            if (!ga) continue;
            const d = pixels[at];
            const da = d >>> 24;
            const na = Math.min(255, da + ga);
            const r = Math.min(255, (((d & 255) * da + 255 * ga) / na) | 0);
            const gr = Math.min(255, ((((d >>> 8) & 255) * da + 198 * ga) / na) | 0);
            const b = Math.min(255, ((((d >>> 16) & 255) * da + 88 * ga) / na) | 0);
            pixels[at] = ((na << 24) | (b << 16) | (gr << 8) | r) >>> 0;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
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
      // A slow frame takes a bigger step, so the sweep lasts the same time on any machine.
      const dt = Math.min(250, t - clock.current.last);
      clock.current.last = t;
      const ease = 1 - Math.exp(-dt / 170);
      const since = t - clock.current.t0;
      for (let i = 0; i < n; i++) {
        if (since < D[i]) continue;
        const o = i * FIELDS;
        for (let j = 0; j < FIELDS; j++) C[o + j] += (T[o + j] - C[o + j]) * ease;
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
