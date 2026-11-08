import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createTRPCClient, httpLink } from "@trpc/client";
import type { AppRouter } from "@schedule/api";

const INTERNAL_ORIGIN = "https://api.internal";

/**
 * Server-side client. The public site reads the API from its own server, through
 * the service binding, so the browser never talks to it. `next dev` has no
 * bindings and uses the local Worker instead.
 */
export const api = createTRPCClient<AppRouter>({
  links: [
    httpLink({
      url: `${INTERNAL_ORIGIN}/trpc`,
      fetch: async (input, init) => {
        const url = String(input);
        if (process.env.NODE_ENV === "development")
          return fetch(url.replace(INTERNAL_ORIGIN, "http://localhost:8791"), init);
        const { env } = await getCloudflareContext({ async: true });
        return env.API.fetch(url, init as RequestInit);
      },
    }),
  ],
});
