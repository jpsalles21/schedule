import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { NextRequest } from "next/server";

/**
 * The API has no public address: the browser reaches it through this route, on
 * the admin's own host, so the session cookie stays on that host and no CORS is
 * involved. `next dev` has no bindings and uses the local Worker instead.
 */
async function forward(request: NextRequest): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const path = pathname.replace(/^\/api/, "") + search;
  const headers = new Headers(request.headers);
  for (const name of ["host", "connection", "content-length"]) headers.delete(name);
  const init: RequestInit = {
    method: request.method,
    headers,
    body: request.method === "GET" ? undefined : await request.arrayBuffer(),
  };
  if (process.env.NODE_ENV === "development")
    return fetch(`http://localhost:8791${path}`, init);
  const { env } = await getCloudflareContext({ async: true });
  return env.API.fetch(`https://api.internal${path}`, init);
}

export { forward as GET, forward as POST };
