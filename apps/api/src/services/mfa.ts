import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { admins } from "@schedule/db/schema";
import type { Context } from "../context";
import { matchTotp, openTotpSecret } from "./totp";

export const codeSchema = z.string().trim().min(6).max(20);

export function wrongCode(): never {
  throw new TRPCError({
    code: "UNAUTHORIZED",
    message: "Incorrect or expired code.",
  });
}

/** Checks a 6-digit code against the stored secret and burns its step. */
export async function acceptTotp(
  ctx: Pick<Context, "db" | "env">,
  adminId: string,
  code: string,
): Promise<boolean> {
  const [row] = await ctx.db
    .select({ secret: admins.totpSecret, lastStep: admins.totpLastStep })
    .from(admins)
    .where(eq(admins.id, adminId))
    .limit(1);
  if (!row?.secret) wrongCode();
  const secret = await openTotpSecret(row.secret, ctx.env.TOTP_ENCRYPTION_KEY);
  const step = await matchTotp(secret, code.replace(/\s/g, ""), row.lastStep ?? null);
  if (step === null) return false;
  // The condition is what stops a reuse: of two requests sending the same code
  // at once, only one changes the row.
  const burned = await ctx.env.DB.prepare(
    "UPDATE admins SET totp_last_step = ? WHERE id = ? AND (totp_last_step IS NULL OR totp_last_step < ?)",
  )
    .bind(step, adminId, step)
    .run();
  return (burned.meta.changes ?? 0) > 0;
}
