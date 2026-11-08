import "@cloudflare/workers-types";
import { eq } from "drizzle-orm";
import { createDatabase } from "@schedule/db";
import { adminSessions, admins } from "@schedule/db/schema";
import { sha256 } from "./lib/encoding";
import { SESSION_COOKIE, readCookie } from "./services/session";

export interface Env {
  DB: D1Database;
  /** "local" turns off Secure cookies and allows running without Turnstile. */
  ENVIRONMENT?: string;
  /** Pages allowed to send state-changing calls, comma-separated. */
  APP_ORIGINS?: string;
  /** The only e-mail that may sign in. */
  ADMIN_EMAIL?: string;
  /** Creates the initial account; delete it once used. */
  ADMIN_BOOTSTRAP_SECRET?: string;
  /** Encrypts the TOTP secret at rest. */
  TOTP_ENCRYPTION_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLocaleLowerCase("en-US");
}

export function isAdminEmail(env: Pick<Env, "ADMIN_EMAIL">, email: string): boolean {
  return Boolean(env.ADMIN_EMAIL) && normalizeEmail(env.ADMIN_EMAIL!) === email;
}

export async function createContext(input: {
  req: Request;
  env: Env;
  resHeaders: Headers;
}) {
  const db = createDatabase(input.env.DB);
  let admin: null | {
    id: string;
    email: string;
    sessionId: string;
    /** Password and authenticator code both checked for this session. */
    mfaVerified: boolean;
    totpEnabled: boolean;
  } = null;

  const token = readCookie(input.req.headers.get("cookie"), SESSION_COOKIE);
  if (token) {
    const [record] = await db
      .select({
        sessionId: adminSessions.id,
        expiresAt: adminSessions.expiresAt,
        mfaVerifiedAt: adminSessions.mfaVerifiedAt,
        id: admins.id,
        email: admins.email,
        totpEnabledAt: admins.totpEnabledAt,
      })
      .from(adminSessions)
      .innerJoin(admins, eq(adminSessions.adminId, admins.id))
      .where(eq(adminSessions.tokenHash, await sha256(token)))
      .limit(1);

    if (
      record &&
      record.expiresAt > new Date().toISOString() &&
      isAdminEmail(input.env, normalizeEmail(record.email))
    ) {
      admin = {
        id: record.id,
        email: record.email,
        sessionId: record.sessionId,
        mfaVerified: Boolean(record.mfaVerifiedAt && record.totpEnabledAt),
        totpEnabled: Boolean(record.totpEnabledAt),
      };
    } else if (record) {
      await db.delete(adminSessions).where(eq(adminSessions.id, record.sessionId));
    }
  }

  return { req: input.req, env: input.env, resHeaders: input.resHeaders, db, admin };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
