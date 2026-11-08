import { initTRPC, TRPCError } from "@trpc/server";
import type { Context } from "./context";
import { isValidationError, unexpectedErrorMessage, validationMessage } from "./errors";

const t = initTRPC.context<Context>().create({
  errorFormatter({ shape, error }) {
    // Messages written for people (TRPCError without a cause) pass as they are.
    let message = shape.message;
    if (isValidationError(error.cause)) message = validationMessage(error.cause.issues);
    else if (error.code === "INTERNAL_SERVER_ERROR" && error.cause)
      message = unexpectedErrorMessage;
    // No stack traces in answers, whatever the environment.
    return { ...shape, message, data: { ...shape.data, stack: undefined } };
  },
});

export const router = t.router;
export const publicProcedure = t.procedure;

/** Signed in with the password; the authenticator step may still be pending. */
export const adminPendingProcedure = t.procedure.use(({ ctx, next }) => {
  const admin = ctx.admin;
  if (!admin)
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Sign in to the panel." });
  return next({ ctx: { ...ctx, admin } });
});

/** Password and authenticator code both verified. */
export const adminProcedure = adminPendingProcedure.use(({ ctx, next }) => {
  if (!ctx.admin.mfaVerified)
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Confirm the code from the authenticator app.",
    });
  return next({ ctx });
});
