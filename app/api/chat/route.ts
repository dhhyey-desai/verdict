import { perkCopy, priceCopy } from "@/lib/forge";
import { askText } from "@/lib/llm";
import { getBusiness } from "@/lib/store";
import type { Business } from "@/lib/types";

export const maxDuration = 60;

type Turn = { role: "user" | "assistant"; content: string };

const words = (s: string) => s.toLowerCase().match(/[a-z']{3,}/g) ?? [];

/** With no model, answer from the business's own FAQ: honest, if narrow. */
function fromFaq(b: Business, question: string): string {
  const price = priceCopy(b.spec, b.currency, b.gene.price, b.gene.model);
  if (/\b(price|cost|much|pay|free|charge)\b/i.test(question)) {
    const perks = perkCopy(b.gene.perks);
    return `${price.headline}. ${price.sub}${perks.length ? ` ${perks.join(". ")}.` : ""}`;
  }
  const asked = new Set(words(question));
  let best = { score: 0, answer: "" };
  for (const item of b.spec.faq) {
    const score = words(`${item.q} ${item.a}`).filter((w) => asked.has(w)).length;
    if (score > best.score) best = { score, answer: item.a };
  }
  if (best.score >= 2) return best.answer;
  return `${b.spec.hero.sub} Ask me what it costs, how your data is handled, or whether you can trust it.`;
}

/** The business's front-of-house voice. */
export async function POST(req: Request) {
  const { slug, messages } = (await req.json()) as { slug: string; messages: Turn[] };
  const b = await getBusiness(slug);
  if (!b) return Response.json({ error: "That business no longer exists on this server." }, { status: 404 });
  const price = priceCopy(b.spec, b.currency, b.gene.price, b.gene.model);
  const system = `You are ${b.spec.staff.name}, who answers customers for ${b.spec.name} (${b.spec.kind}). ${b.spec.staff.persona}
What it does: ${b.spec.hero.sub}
Price: ${price.headline}. ${price.sub} ${perkCopy(b.gene.perks).join(". ")}
Known answers:
${b.spec.faq.map((f) => `- ${f.q} ${f.a}`).join("\n")}
${b.spec.disclaimer}
You are speaking aloud, so answer in one to three short sentences with no lists or formatting. Never invent features, prices or guarantees beyond what is written here.`;
  const reply = await askText("chat", system, messages.slice(-12));
  if (reply) return Response.json({ reply, mode: "live" });
  const last = [...messages].reverse().find((m) => m.role === "user");
  return Response.json({ reply: fromFaq(b, last?.content ?? ""), mode: "sample" });
}
