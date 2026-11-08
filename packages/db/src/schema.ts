import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/* ---------------------------------------------------------------------------
 * Admin access. There is one account, for the e-mail in ADMIN_EMAIL.
 * ------------------------------------------------------------------------- */

export const admins = sqliteTable(
  "admins",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    /** PBKDF2-SHA256, see services/password.ts. */
    passwordHash: text("password_hash").notNull(),
    /** TOTP secret, AES-GCM encrypted; set during setup, active once `totpEnabledAt`. */
    totpSecret: text("totp_secret"),
    totpEnabledAt: text("totp_enabled_at"),
    /** Last accepted 30-second step, so a code cannot be used twice. */
    totpLastStep: integer("totp_last_step"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (table) => [uniqueIndex("admins_email_lower_uq").on(sql`lower(${table.email})`)],
);

export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: text("id").primaryKey(),
    adminId: text("admin_id")
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    /** SHA-256 of the cookie token; the token itself is never stored. */
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: text("expires_at").notNull(),
    createdAt: text("created_at").notNull(),
    /** Null while the session waits for the authenticator code. */
    mfaVerifiedAt: text("mfa_verified_at"),
  },
  (table) => [
    index("admin_sessions_admin_idx").on(table.adminId),
    index("admin_sessions_expires_idx").on(table.expiresAt),
  ],
);

/** One-use codes to sign in without the authenticator. Stored only as hashes. */
export const adminRecoveryCodes = sqliteTable(
  "admin_recovery_codes",
  {
    id: text("id").primaryKey(),
    adminId: text("admin_id")
      .notNull()
      .references(() => admins.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull().unique(),
    usedAt: text("used_at"),
    createdAt: text("created_at").notNull(),
  },
  (table) => [index("admin_recovery_codes_admin_idx").on(table.adminId)],
);

/** Attempt counters by IP, e-mail or admin. */
export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: text("window_start").notNull(),
  count: integer("count").notNull().default(0),
  blockedUntil: text("blocked_until"),
});

/* ---------------------------------------------------------------------------
 * The agenda. Only busy time is stored: whatever no block covers is free.
 * ------------------------------------------------------------------------- */

export const blocks = sqliteTable(
  "blocks",
  {
    id: text("id").primaryKey(),
    /** Instants in epoch milliseconds: each viewer reads them in their own zone. */
    startsAt: integer("starts_at").notNull(),
    endsAt: integer("ends_at").notNull(),
    /** flight, airport or transit. Null is plain busy. */
    type: text("type"),
  },
  (table) => [
    index("blocks_starts_idx").on(table.startsAt),
    index("blocks_ends_idx").on(table.endsAt),
  ],
);

/** One row: when the agenda last changed, for the "Last update" line. */
export const agendaMeta = sqliteTable("agenda_meta", {
  id: integer("id").primaryKey(),
  updatedAt: integer("updated_at").notNull(),
});
