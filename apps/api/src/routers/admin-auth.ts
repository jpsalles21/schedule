import { and, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminRecoveryCodes, admins } from "@schedule/db/schema";
import { isAdminEmail, normalizeEmail, type Context } from "../context";
import { sha256 } from "../lib/encoding";
import {
  assertNotBlocked,
  clear,
  clientIp,
  hit,
  rules,
  verifyTurnstile,
} from "../services/abuse";
import { acceptTotp, codeSchema, wrongCode } from "../services/mfa";
import {
  burnPasswordCheck,
  hashPassword,
  verifyPassword,
  verifySetupCode,
} from "../services/password";
import {
  issuePendingSession,
  promoteSession,
  revokeSession,
} from "../services/session";
import {
  newRecoveryCodes,
  newTotpSecret,
  normalizeRecoveryCode,
  sealTotpSecret,
  totpUri,
} from "../services/totp";
import {
  adminPendingProcedure,
  adminProcedure,
  publicProcedure,
  router,
} from "../trpc";

const emailSchema = z.string().trim().email().max(254);
const turnstileSchema = z.string().max(2048).optional();

/** Replaces every recovery code; the plain codes are returned once. */
async function replaceRecoveryCodes(ctx: Context, adminId: string) {
  const codes = newRecoveryCodes();
  const now = new Date().toISOString();
  await ctx.env.DB.batch([
    ctx.env.DB.prepare("DELETE FROM admin_recovery_codes WHERE admin_id = ?").bind(
      adminId,
    ),
    ...(await Promise.all(
      codes.map(async (code) =>
        ctx.env.DB.prepare(
          "INSERT INTO admin_recovery_codes (id, admin_id, code_hash, created_at) VALUES (?, ?, ?, ?)",
        ).bind(crypto.randomUUID(), adminId, await sha256(code), now),
      ),
    )),
  ]);
  return codes;
}

async function recoveryCodesLeft(ctx: Context, adminId: string) {
  const rows = await ctx.db
    .select({ id: adminRecoveryCodes.id })
    .from(adminRecoveryCodes)
    .where(
      and(eq(adminRecoveryCodes.adminId, adminId), isNull(adminRecoveryCodes.usedAt)),
    );
  return rows.length;
}

/** Spends a recovery code. The condition makes it good for one use only. */
async function useRecoveryCode(ctx: Context, adminId: string, code: string) {
  const used = await ctx.env.DB.prepare(
    `UPDATE admin_recovery_codes SET used_at = ?
     WHERE admin_id = ? AND code_hash = ? AND used_at IS NULL`,
  )
    .bind(new Date().toISOString(), adminId, await sha256(normalizeRecoveryCode(code)))
    .run();
  return (used.meta.changes ?? 0) > 0;
}

export const adminAuthRouter = router({
  /**
   * Creates the one account. There is no public sign-up: it takes the e-mail in
   * ADMIN_EMAIL and the setup code, and works only while no account exists.
   */
  register: publicProcedure
    .input(
      z.object({
        email: emailSchema,
        password: z.string().min(10).max(128),
        setupCode: z.string().min(1).max(256),
        turnstileToken: turnstileSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await hit(ctx, `admin-register:ip:${clientIp(ctx)}`, rules.registerIp);
      await verifyTurnstile(ctx, input.turnstileToken);
      const email = normalizeEmail(input.email);
      const codeMatches = await verifySetupCode(
        input.setupCode,
        ctx.env.ADMIN_BOOTSTRAP_SECRET,
      );
      // One answer for both, so the form doesn't confirm which e-mail is the admin.
      if (!codeMatches || !isAdminEmail(ctx.env, email))
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Invalid e-mail or setup code.",
        });
      const [existing] = await ctx.db.select({ id: admins.id }).from(admins).limit(1);
      if (existing)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The admin account already exists.",
        });

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await ctx.db.insert(admins).values({
        id,
        email,
        passwordHash: await hashPassword(input.password),
        createdAt: now,
        updatedAt: now,
      });
      await issuePendingSession(ctx, id);
      return { totpEnabled: false };
    }),

  login: publicProcedure
    .input(
      z.object({
        email: emailSchema,
        password: z.string().min(1).max(128),
        turnstileToken: turnstileSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const email = normalizeEmail(input.email);
      const emailKey = `admin-login:email:${email}`;
      await hit(ctx, `admin-login:ip:${clientIp(ctx)}`, rules.loginIp);
      await assertNotBlocked(ctx, emailKey);
      await verifyTurnstile(ctx, input.turnstileToken);
      const [admin] = isAdminEmail(ctx.env, email)
        ? await ctx.db.select().from(admins).where(eq(admins.email, email)).limit(1)
        : [];
      if (!admin) await burnPasswordCheck(input.password);
      if (!admin || !(await verifyPassword(input.password, admin.passwordHash))) {
        await hit(ctx, emailKey, rules.loginEmail);
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Incorrect e-mail or password.",
        });
      }
      await clear(ctx, emailKey);
      await issuePendingSession(ctx, admin.id);
      return { totpEnabled: Boolean(admin.totpEnabledAt) };
    }),

  /** Answers during the authenticator step too; `mfaVerified` tells which. */
  me: adminPendingProcedure.query(({ ctx }) => ({
    email: ctx.admin.email,
    mfaVerified: ctx.admin.mfaVerified,
    totpEnabled: ctx.admin.totpEnabled,
  })),

  /** First sign-in: a new secret to scan. Replaces an unconfirmed one. */
  totpSetup: adminPendingProcedure.mutation(async ({ ctx }) => {
    if (ctx.admin.totpEnabled)
      throw new TRPCError({
        code: "CONFLICT",
        message: "The authenticator app is already set up.",
      });
    const secret = newTotpSecret();
    await ctx.db
      .update(admins)
      .set({
        totpSecret: await sealTotpSecret(secret, ctx.env.TOTP_ENCRYPTION_KEY),
        totpLastStep: null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(admins.id, ctx.admin.id));
    return { secret, uri: totpUri(secret, ctx.admin.email) };
  }),

  /** Confirms the scanned secret with a first code and opens the session. */
  totpEnable: adminPendingProcedure
    .input(z.object({ code: codeSchema }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.admin.totpEnabled)
        throw new TRPCError({
          code: "CONFLICT",
          message: "The authenticator app is already set up.",
        });
      const key = `admin-totp:${ctx.admin.id}`;
      await assertNotBlocked(ctx, key);
      if (!(await acceptTotp(ctx, ctx.admin.id, input.code))) {
        await hit(ctx, key, rules.code);
        wrongCode();
      }
      await clear(ctx, key);
      await ctx.db
        .update(admins)
        .set({ totpEnabledAt: new Date().toISOString() })
        .where(eq(admins.id, ctx.admin.id));
      const recoveryCodes = await replaceRecoveryCodes(ctx, ctx.admin.id);
      await promoteSession(ctx, ctx.admin.sessionId);
      return { recoveryCodes };
    }),

  /** Second step of every sign-in: an authenticator or recovery code. */
  totpVerify: adminPendingProcedure
    .input(z.object({ code: codeSchema }))
    .mutation(async ({ ctx, input }) => {
      if (!ctx.admin.totpEnabled)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Set up the authenticator app first.",
        });
      const key = `admin-totp:${ctx.admin.id}`;
      await assertNotBlocked(ctx, key);
      const digits = input.code.replace(/\s/g, "");
      const isTotp = /^\d{6}$/.test(digits);
      const accepted = isTotp
        ? await acceptTotp(ctx, ctx.admin.id, digits)
        : await useRecoveryCode(ctx, ctx.admin.id, input.code);
      if (!accepted) {
        await hit(ctx, key, rules.code);
        wrongCode();
      }
      await clear(ctx, key);
      await promoteSession(ctx, ctx.admin.sessionId);
      return {
        recoveryLeft: isTotp ? null : await recoveryCodesLeft(ctx, ctx.admin.id),
      };
    }),

  /** Unused recovery codes left, for the security page. */
  recoveryStatus: adminProcedure.query(async ({ ctx }) => ({
    left: await recoveryCodesLeft(ctx, ctx.admin.id),
  })),

  /** New recovery codes; asks for a current authenticator code. */
  regenerateRecoveryCodes: adminProcedure
    .input(z.object({ code: codeSchema }))
    .mutation(async ({ ctx, input }) => {
      const key = `admin-totp:${ctx.admin.id}`;
      await assertNotBlocked(ctx, key);
      if (!(await acceptTotp(ctx, ctx.admin.id, input.code))) {
        await hit(ctx, key, rules.code);
        wrongCode();
      }
      await clear(ctx, key);
      return { recoveryCodes: await replaceRecoveryCodes(ctx, ctx.admin.id) };
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    await revokeSession(ctx);
    return { ok: true };
  }),
});
