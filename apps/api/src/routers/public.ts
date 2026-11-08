import { readAgenda } from "../services/agenda";
import { publicProcedure, router } from "../trpc";

/**
 * What the public site reads. Everything here is open to anyone with the link, so
 * these procedures return an explicit list of fields: when each busy block starts
 * and ends and, when set, its type (flight, airport, transit). Free is what is left.
 */
export const publicRouter = router({
  health: publicProcedure.query(() => ({ status: "ok" as const })),
  agenda: publicProcedure.query(({ ctx }) => readAgenda(ctx.env.DB)),
});
