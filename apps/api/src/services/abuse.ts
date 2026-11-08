/**
 * Abuse protection for the sign-in endpoints: attempt limits stored in D1 and
 * Cloudflare Turnstile verification.
 */
import { TRPCError } from "@trpc/server";
import type { Context } from "../context";

type AbuseContext = Pick<Context, "req" | "env">;

/** Client IP as seen by Cloudflare; the header survives the service binding. */
export function clientIp(ctx: Pick<Context, "req">): string {
  return ctx.req.headers.get("cf-connecting-ip") ?? "local";
}

export type Rule = {
  /** Attempts allowed inside the window. */
  limit: number;
  windowSeconds: number;
  /** Lockout after the limit is reached. */
  blockSeconds: number;
};

export const rules = {
  /** Any admin login attempt from one IP. */
  loginIp: { limit: 10, windowSeconds: 900, blockSeconds: 1800 },
  /** Wrong passwords for one e-mail. */
  loginEmail: { limit: 5, windowSeconds: 1800, blockSeconds: 1800 },
  /** Attempts to create the initial account from one IP. */
  registerIp: { limit: 5, windowSeconds: 3600, blockSeconds: 3600 },
  /** Wrong authenticator or recovery codes. */
  code: { limit: 5, windowSeconds: 1800, blockSeconds: 1800 },
} satisfies Record<string, Rule>;

function tooMany(retryAt: string): never {
  const minutes = Math.max(1, Math.ceil((Date.parse(retryAt) - Date.now()) / 60_000));
  throw new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: `Too many attempts. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`,
  });
}

/** Throws while a key is locked out, without counting a new attempt. */
export async function assertNotBlocked(ctx: AbuseContext, key: string) {
  const row = await ctx.env.DB.prepare(
    "SELECT blocked_until FROM rate_limits WHERE key = ?",
  )
    .bind(key)
    .first<{ blocked_until: string | null }>();
  if (row?.blocked_until && row.blocked_until > new Date().toISOString())
    tooMany(row.blocked_until);
}

/**
 * Counts one attempt for `key`. When the window is over it starts again; when
 * the limit is reached the key is locked for `blockSeconds`.
 */
export async function hit(ctx: AbuseContext, key: string, rule: Rule) {
  await assertNotBlocked(ctx, key);
  const now = new Date();
  const windowStart = new Date(now.getTime() - rule.windowSeconds * 1000).toISOString();
  const blockedUntil = new Date(now.getTime() + rule.blockSeconds * 1000).toISOString();
  await ctx.env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count, blocked_until) VALUES (?, ?, 1, NULL)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN rate_limits.window_start < ? THEN 1 ELSE rate_limits.count + 1 END,
       window_start = CASE WHEN rate_limits.window_start < ? THEN excluded.window_start ELSE rate_limits.window_start END,
       blocked_until = CASE
         WHEN rate_limits.window_start >= ? AND rate_limits.count + 1 >= ? THEN ?
         ELSE NULL END`,
  )
    .bind(
      key,
      now.toISOString(),
      windowStart,
      windowStart,
      windowStart,
      rule.limit,
      blockedUntil,
    )
    .run();
}

/** Forgets the counter (after a successful attempt). */
export async function clear(ctx: AbuseContext, key: string) {
  await ctx.env.DB.prepare("DELETE FROM rate_limits WHERE key = ?").bind(key).run();
}

/**
 * Verifies a Turnstile token. Only the local environment runs without
 * TURNSTILE_SECRET_KEY; anywhere else a missing key refuses the sign-in.
 */
export async function verifyTurnstile(ctx: AbuseContext, token: string | undefined) {
  const secret = ctx.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (ctx.env.ENVIRONMENT === "local") return;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Anti-bot check not configured.",
    });
  }
  if (!token)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Confirm you're not a robot and try again.",
    });
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  const ip = clientIp(ctx);
  if (ip !== "local") body.append("remoteip", ip);
  let success = false;
  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      { method: "POST", body },
    );
    success = Boolean(((await response.json()) as { success?: boolean }).success);
  } catch {
    success = false;
  }
  if (!success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "We couldn't confirm you're not a robot. Try again.",
    });
}
