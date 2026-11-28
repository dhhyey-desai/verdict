// Where forged businesses live. Memory first, mirrored to a JSON file so a
// dev-server restart does not lose them.
//
// This is prototype storage. A serverless deploy has no shared memory and a
// read-only disk, so swap this file for a real store (Vercel KV, Upstash,
// Postgres) before relying on businesses created there.

import { promises as fs } from "fs";
import path from "path";
import type { Business } from "./types";

const holder = globalThis as unknown as { __cambrianStore?: Map<string, Business>; __cambrianLoaded?: boolean };
const mem = (holder.__cambrianStore ??= new Map<string, Business>());
const FILE = path.join(process.cwd(), ".cambrian", "businesses.json");

async function load() {
  if (holder.__cambrianLoaded) return;
  holder.__cambrianLoaded = true;
  try {
    const saved = JSON.parse(await fs.readFile(FILE, "utf8")) as Business[];
    for (const b of saved) if (!mem.has(b.slug)) mem.set(b.slug, b);
  } catch {
    // no file yet
  }
}

async function persist() {
  try {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify([...mem.values()], null, 2));
  } catch {
    // read-only disk: memory still holds it for this process
  }
}

export async function getBusiness(slug: string): Promise<Business | null> {
  await load();
  return mem.get(slug) ?? null;
}

export async function putBusiness(b: Business): Promise<Business> {
  await load();
  mem.set(b.slug, b);
  await persist();
  return b;
}
