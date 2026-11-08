import { AgendaSite } from "@/components/agenda-site";
import { api } from "@/lib/api";

// Reads the API on each request; the binding doesn't exist at build time.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const agenda = await api.public.agenda.query().catch(() => null);
  return <AgendaSite initial={agenda} />;
}
