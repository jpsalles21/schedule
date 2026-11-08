import { eq } from "drizzle-orm";
import { adminSessions } from "@schedule/db/schema";
import type { Context } from "../context";
import { sha256, toBase64Url } from "../lib/encoding";

export const SESSION_COOKIE = "schedule_admin_session";
/** Between the password and the authenticator code. */
const PENDING_SECONDS = 15 * 60;
/** A verified session (password and authenticator code). */
const VERIFIED_SECONDS = 30 * 86_400;

type SessionContext = Pick<Context, "db" | "env" | "req" | "resHeaders">;

function newToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

function setCookie(ctx: SessionContext, token: string, seconds: number) {
  // Everything but local development is HTTPS, so Secure is the default.
  const secure = ctx.env.ENVIRONMENT === "local" ? "" : "; Secure";
  ctx.resHeaders.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`,
  );
}

export function readCookie(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const prefix = `${name}=`;
  const item = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return item ? decodeURIComponent(item.slice(prefix.length)) : null;
}

/** After the password: reaches only the authenticator step, for 15 minutes. */
export async function issuePendingSession(ctx: SessionContext, adminId: string) {
  const token = newToken();
  const now = new Date();
  await ctx.db.insert(adminSessions).values({
    id: crypto.randomUUID(),
    adminId,
    tokenHash: await sha256(token),
    expiresAt: new Date(now.getTime() + PENDING_SECONDS * 1000).toISOString(),
    createdAt: now.toISOString(),
    mfaVerifiedAt: null,
  });
  setCookie(ctx, token, PENDING_SECONDS);
}

/** After the authenticator code: a new token, with full access for 30 days. */
export async function promoteSession(ctx: SessionContext, sessionId: string) {
  const token = newToken();
  const now = new Date();
  await ctx.db
    .update(adminSessions)
    .set({
      tokenHash: await sha256(token),
      mfaVerifiedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + VERIFIED_SECONDS * 1000).toISOString(),
    })
    .where(eq(adminSessions.id, sessionId));
  setCookie(ctx, token, VERIFIED_SECONDS);
}

export async function revokeSession(ctx: SessionContext) {
  const token = readCookie(ctx.req.headers.get("cookie"), SESSION_COOKIE);
  if (token)
    await ctx.db
      .delete(adminSessions)
      .where(eq(adminSessions.tokenHash, await sha256(token)));
  setCookie(ctx, "", 0);
}
