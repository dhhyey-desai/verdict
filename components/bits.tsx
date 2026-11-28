"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Category colours, taken from the International Chronostratigraphic Chart:
 * Ordovician, Devonian, Triassic, Jurassic, Permian, Paleogene,
 * Carboniferous, Cretaceous. Used for segments and for idea niches.
 */
export const PERIODS = ["#009270", "#CB8C37", "#812B92", "#34B2C9", "#F04028", "#FD9A52", "#67A599", "#7FC64E"];
export const periodColour = (i: number) => PERIODS[((i % PERIODS.length) + PERIODS.length) % PERIODS.length];

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

export async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `${url} answered ${res.status}`);
  return data as T;
}

/** Track an element's size, for canvases and SVG charts that draw in pixels. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
  );
}

/**
 * The small text format every business service answers in: '## ' headings,
 * '- ' bullets, '> ' wording to copy, '**bold**'. Deliberately not Markdown:
 * four rules are enough and nothing unexpected can render.
 */
export function Rich({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={blocks.length}>
        {list.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) flush();
    else if (line.startsWith("## ")) {
      flush();
      blocks.push(<h3 key={blocks.length}>{line.slice(3)}</h3>);
    } else if (line.startsWith("- ")) list.push(line.slice(2));
    else if (line.startsWith("> ")) {
      flush();
      blocks.push(<blockquote key={blocks.length}>{inline(line.slice(2))}</blockquote>);
    } else if (list.length && raw.startsWith("  ")) list[list.length - 1] += ` ${line}`;
    else {
      flush();
      blocks.push(<p key={blocks.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="rich">{blocks}</div>;
}

export function Chip({ children, colour, strong, sim }: { children: ReactNode; colour?: string; strong?: boolean; sim?: boolean }) {
  return (
    <span className={`chip${strong ? " chip-strong" : ""}${sim ? " chip-sim" : ""}`}>
      {colour ? <span className="swatch" style={{ background: colour }} /> : null}
      {children}
    </span>
  );
}
