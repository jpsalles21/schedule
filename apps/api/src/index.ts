import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createContext, type Env } from "./context";
import { appRouter } from "./root";

function allowedOrigins(env: Env): string[] {
  return (env.APP_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function refused(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}

export default {
  /** Daily housekeeping: expired sessions and old attempt counters. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const now = new Date();
    const dayAgo = new Date(now.getTime() - 86_400_000).toISOString();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(
        now.toISOString(),
      ),
      env.DB.prepare(
        "DELETE FROM rate_limits WHERE window_start < ? AND (blocked_until IS NULL OR blocked_until < ?)",
      ).bind(dayAgo, now.toISOString()),
    ]);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ status: "ok" });
    if (!url.pathname.startsWith("/trpc/")) return refused("Route not found.", 404);

    // State-changing calls must come from an allowed page (CSRF defense on top
    // of SameSite cookies) and carry JSON. Reads have neither requirement: the
    // public site calls them from its server.
    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (!origin || !allowedOrigins(env).includes(origin))
        return refused("Origin not allowed.", 403);
      if (!(request.headers.get("content-type") ?? "").includes("application/json"))
        return refused("Unsupported format.", 415);
    }

    const response = await fetchRequestHandler({
      endpoint: "/trpc",
      req: request,
      router: appRouter,
      createContext: ({ resHeaders }) =>
        createContext({ req: request, env, resHeaders }),
    });
    const headers = new Headers(response.headers);
    // Answers are private JSON: never cached, never sniffed.
    headers.set("cache-control", "no-store");
    headers.set("x-content-type-options", "nosniff");
    return new Response(response.body, { status: response.status, headers });
  },
};
