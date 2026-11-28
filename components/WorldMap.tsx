"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { HOME } from "@/lib/cassette";
import type { City } from "@/lib/types";
import { useSize } from "./bits";

// The land of the world on a 60 by 30 grid of six-degree cells, as column
// ranges per row from 84N southwards. Coarse on purpose: it is drawn as dots.
const LAND: [number, number][][] = [
  [],
  [[15, 19], [20, 26], [32, 34]],
  [[10, 17], [19, 26], [39, 40], [45, 48]],
  [[2, 18], [20, 26], [32, 59]],
  [[2, 14], [17, 19], [21, 23], [26, 27], [30, 59]],
  [[3, 4], [7, 13], [17, 20], [29, 29], [31, 56]],
  [[8, 20], [28, 53]],
  [[9, 19], [28, 34], [37, 54]],
  [[9, 17], [28, 30], [32, 32], [34, 53]],
  [[10, 17], [28, 50], [51, 52]],
  [[10, 13], [16, 16], [27, 50]],
  [[12, 13], [15, 18], [27, 39], [41, 43], [45, 49]],
  [[13, 16], [27, 36], [37, 38], [42, 43], [45, 48], [50, 50]],
  [[15, 20], [27, 38], [42, 43], [46, 47], [50, 51]],
  [[17, 21], [28, 37], [46, 49]],
  [[16, 24], [31, 36], [46, 50], [51, 53]],
  [[16, 24], [32, 36], [47, 48], [53, 54]],
  [[17, 23], [32, 36], [37, 38], [50, 54]],
  [[18, 23], [32, 35], [37, 38], [49, 55]],
  [[18, 22], [32, 35], [49, 55]],
  [[18, 21], [33, 34], [49, 55]],
  [[17, 19], [54, 54], [58, 59]],
  [[17, 19], [57, 58]],
  [[17, 18]],
  [[18, 18]],
];
const COLS = 60;
const ROWS = LAND.length;

export type CityStatus = "idle" | "running" | "live";

/** The world as dots, with an arc from home to each city a business has reached. */
export default function WorldMap({ cities, status, focus }: { cities: City[]; status: Record<string, CityStatus>; focus: string | null }) {
  const [boxRef, size] = useSize<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pulse, setPulse] = useState(0);
  const running = cities.some((c) => status[c.id] === "running");

  const at = useMemo(() => {
    const cell = Math.min(size.w / COLS, (size.h - 40) / ROWS);
    const ox = (size.w - cell * COLS) / 2;
    const oy = (size.h - cell * ROWS) / 2;
    return { cell, of: (lon: number, lat: number) => ({ x: ox + ((lon + 180) / 6) * cell, y: oy + ((90 - lat) / 6) * cell }) };
  }, [size]);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      setPulse((p) => (p + 0.02) % 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  useEffect(() => {
    const canvas = canvasRef.current;
    // Wait for a real size: a stage a few pixels tall would give the dots a negative radius.
    if (!canvas || !size.w || !size.h || at.cell <= 1) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size.w, size.h);
    const font = getComputedStyle(document.body).fontFamily;

    ctx.fillStyle = "rgba(120,134,200,0.32)";
    LAND.forEach((ranges, row) => {
      for (const [a, b] of ranges) {
        for (let c = a; c <= b; c++) {
          const p = at.of(c * 6 - 180 + 3, 90 - row * 6 - 3);
          ctx.beginPath();
          ctx.arc(p.x, p.y, at.cell * 0.27, 0, 6.2832);
          ctx.fill();
        }
      }
    });

    const home = at.of(HOME.lon, HOME.lat);
    for (const c of cities) {
      const s = status[c.id] ?? "idle";
      const to = at.of(c.lon, c.lat);
      if (s !== "idle") {
        const mx = (home.x + to.x) / 2;
        const my = Math.min(home.y, to.y) - Math.abs(to.x - home.x) * 0.24 - 20;
        ctx.beginPath();
        ctx.moveTo(home.x, home.y);
        ctx.quadraticCurveTo(mx, my, to.x, to.y);
        ctx.strokeStyle = s === "live" ? "#ffcd60" : "rgba(170,179,220,0.7)";
        ctx.lineWidth = s === "live" ? 2 : 1.3;
        ctx.setLineDash(s === "live" ? [] : [5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (s === "running") {
          const t = pulse;
          ctx.beginPath();
          ctx.fillStyle = "#ffcd60";
          ctx.arc((1 - t) * (1 - t) * home.x + 2 * (1 - t) * t * mx + t * t * to.x, (1 - t) * (1 - t) * home.y + 2 * (1 - t) * t * my + t * t * to.y, 4.5, 0, 6.2832);
          ctx.fill();
        }
      }
      ctx.beginPath();
      ctx.fillStyle = s === "live" ? "#ffcd60" : "#0f1533";
      ctx.strokeStyle = s === "live" ? "#ffcd60" : "#aab3dc";
      ctx.lineWidth = focus === c.id ? 2.6 : 1.6;
      ctx.arc(to.x, to.y, focus === c.id ? 7.5 : 6, 0, 6.2832);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f1f3ff";
      ctx.font = `600 14px ${font}`;
      ctx.fillText(c.city, to.x + 12, to.y + 5);
    }
    ctx.beginPath();
    ctx.fillStyle = "#f1f3ff";
    ctx.arc(home.x, home.y, 6, 0, 6.2832);
    ctx.fill();
    ctx.font = `700 14px ${font}`;
    ctx.fillText(HOME.city, home.x + 12, home.y - 8);
  }, [size, at, cities, status, focus, pulse]);

  return (
    <div className="map" ref={boxRef}>
      <canvas ref={canvasRef} role="img" aria-label="World map with the cities this business has launched in" />
    </div>
  );
}
