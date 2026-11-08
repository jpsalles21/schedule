import { api } from "@/lib/api";

export const dynamic = "force-dynamic";

/** The agenda again, for pages already open. The API itself has no public address. */
export async function GET() {
  const agenda = await api.public.agenda.query().catch(() => null);
  return Response.json(agenda, {
    status: agenda ? 200 : 502,
    headers: { "cache-control": "no-store" },
  });
}
