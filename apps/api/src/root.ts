import { adminAuthRouter } from "./routers/admin-auth";
import { agendaRouter } from "./routers/agenda";
import { publicRouter } from "./routers/public";
import { router } from "./trpc";

export const appRouter = router({
  adminAuth: adminAuthRouter,
  agenda: agendaRouter,
  public: publicRouter,
});

export type AppRouter = typeof appRouter;
