import { askText } from "@/lib/llm";
import { getBusiness } from "@/lib/store";

export const maxDuration = 60;

/** Run a business's actual service on a customer's input. */
export async function POST(req: Request) {
  const { slug, inputs } = (await req.json()) as { slug: string; inputs: Record<string, string> };
  const business = await getBusiness(slug);
  if (!business) return Response.json({ error: "That business no longer exists on this server." }, { status: 404 });
  const { service } = business.spec;
  const filled = service.fields.map((f) => `${f.label}:\n${(inputs[f.id] ?? "").trim() || "(left blank)"}`).join("\n\n");
  const output = await askText("service", service.system, [{ role: "user", content: filled }], "medium");
  if (output) return Response.json({ output, mode: "live" });
  return Response.json({ output: service.sample, mode: "sample" });
}
