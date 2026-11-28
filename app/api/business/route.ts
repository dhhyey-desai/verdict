import { getBusiness, putBusiness } from "@/lib/store";
import type { Business } from "@/lib/types";

/** Read a business, or apply a board decision to it. */
export async function POST(req: Request) {
  const { slug, patch } = (await req.json()) as { slug: string; patch?: Partial<Business["gene"]> };
  const business = await getBusiness(slug);
  if (!business) return Response.json({ error: `No business called "${slug}" has been forged on this server.` }, { status: 404 });
  if (!patch) return Response.json({ business });
  return Response.json({ business: await putBusiness({ ...business, gene: { ...business.gene, ...patch } }) });
}
