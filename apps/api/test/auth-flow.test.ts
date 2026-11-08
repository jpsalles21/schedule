/**
 * The admin sign-in rules, end to end: each test goes through the Worker's real
 * `fetch`, cookies included, on SQLite with the real migrations.
 */
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Env } from "../src/context";
import worker from "../src/index";
import { sha256 } from "../src/lib/encoding";
import { currentStep, totpAt } from "../src/services/totp";
import { createTestD1 } from "./support/d1";

const ORIGIN = "https://admin.test";
const EMAIL = "admin@example.com";
const PASSWORD = "a long enough password";
const SETUP_CODE = "setup-code-from-the-server";
const MINUTE = 60_000;

let env: Env;
let sqlite: DatabaseSync;

beforeEach(() => {
  // Date only: Web Crypto and promises keep running for real.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-06T12:00:00Z") });
  const test = createTestD1();
  sqlite = test.sqlite;
  env = {
    DB: test.d1,
    ENVIRONMENT: "local",
    APP_ORIGINS: ORIGIN,
    ADMIN_EMAIL: EMAIL,
    ADMIN_BOOTSTRAP_SECRET: SETUP_CODE,
    TOTP_ENCRYPTION_KEY: "a-long-encryption-key-for-the-tests",
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Answer = {
  ok: boolean;
  status: number;
  data: any;
  message?: string;
  setCookie: string | null;
};

async function send(request: Request): Promise<Answer> {
  const response = await worker.fetch(request, env);
  const body = (await response.json()) as any;
  return {
    ok: response.ok,
    status: response.status,
    data: body.result?.data,
    message: body.error?.message,
    setCookie: response.headers.get("set-cookie"),
  };
}

const headers = (cookie?: string, ip = "198.51.100.1") => ({
  "cf-connecting-ip": ip,
  ...(cookie ? { cookie } : {}),
});

function mutate(path: string, input: unknown, cookie?: string, ip?: string) {
  return send(
    new Request(`https://api.internal/trpc/${path}`, {
      method: "POST",
      headers: {
        ...headers(cookie, ip),
        origin: ORIGIN,
        "content-type": "application/json",
      },
      body: JSON.stringify(input),
    }),
  );
}

function query(path: string, cookie?: string) {
  return send(
    new Request(`https://api.internal/trpc/${path}`, { headers: headers(cookie) }),
  );
}

function cookieOf(answer: Answer): string {
  const value = answer.setCookie?.split(";")[0];
  if (!value) throw new Error("No cookie in the answer");
  return value;
}

const code = (secret: string, offset = 0) => totpAt(secret, currentStep() + offset);
const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);

const register = (overrides: Record<string, unknown> = {}) =>
  mutate("adminAuth.register", {
    email: EMAIL,
    password: PASSWORD,
    setupCode: SETUP_CODE,
    ...overrides,
  });

/** Account created and authenticator on: the state after the first sign-in. */
async function enrolled() {
  const pending = cookieOf(await register());
  const { secret } = (await mutate("adminAuth.totpSetup", undefined, pending)).data;
  const enabled = await mutate(
    "adminAuth.totpEnable",
    { code: await code(secret) },
    pending,
  );
  // The next code belongs to a later step: this one is spent.
  advance(31_000);
  return {
    secret: secret as string,
    pending,
    session: cookieOf(enabled),
    recoveryCodes: enabled.data.recoveryCodes as string[],
  };
}

const login = (password = PASSWORD, email = EMAIL, ip?: string) =>
  mutate("adminAuth.login", { email, password }, undefined, ip);

/* ---------------------------------------------------------- the only account */

test("the account needs the admin e-mail and the setup code, with one answer for both", async () => {
  const wrongEmail = await register({ email: "other@example.com" });
  const wrongCode = await register({ setupCode: "guess" });
  expect(wrongEmail.status).toBe(403);
  expect(wrongCode.status).toBe(403);
  expect(wrongEmail.message).toBe(wrongCode.message);
  expect(sqlite.prepare("SELECT count(*) AS n FROM admins").get()).toEqual({ n: 0 });
});

test("without a configured setup code, nobody creates the account", async () => {
  env.ADMIN_BOOTSTRAP_SECRET = undefined;
  expect((await register()).status).toBe(403);
});

test("there is only ever one account", async () => {
  expect((await register()).ok).toBe(true);
  const second = await register();
  expect(second.status).toBe(409);
  env.ADMIN_EMAIL = "new-admin@example.com";
  expect((await register({ email: "new-admin@example.com" })).status).toBe(409);
});

test("another e-mail cannot sign in, even with the right password", async () => {
  await enrolled();
  const answer = await login(PASSWORD, "other@example.com");
  expect(answer.status).toBe(401);
  expect(answer.setCookie).toBeNull();
});

test("a session stops working when the account is no longer the admin e-mail", async () => {
  const { session } = await enrolled();
  env.ADMIN_EMAIL = "new-admin@example.com";
  expect((await query("adminAuth.me", session)).status).toBe(401);
});

/* ------------------------------------------------------- password and session */

test("the password opens only a 15-minute provisional session", async () => {
  await enrolled();
  const answer = await login();
  expect(answer.ok).toBe(true);
  expect(answer.setCookie).toContain("Max-Age=900");
  const cookie = cookieOf(answer);

  const me = await query("adminAuth.me", cookie);
  expect(me.data.mfaVerified).toBe(false);
  expect((await query("adminAuth.recoveryStatus", cookie)).status).toBe(401);

  advance(15 * MINUTE + 1000);
  expect((await query("adminAuth.me", cookie)).status).toBe(401);
});

test("the authenticator code turns it into a 30-day session with a new token", async () => {
  const { secret } = await enrolled();
  const provisional = cookieOf(await login());
  const verified = await mutate(
    "adminAuth.totpVerify",
    { code: await code(secret) },
    provisional,
  );
  expect(verified.ok).toBe(true);
  expect(verified.setCookie).toContain(`Max-Age=${30 * 86_400}`);
  const session = cookieOf(verified);
  expect(session).not.toBe(provisional);

  expect((await query("adminAuth.me", provisional)).status).toBe(401);
  expect((await query("adminAuth.me", session)).data.mfaVerified).toBe(true);
  expect((await query("adminAuth.recoveryStatus", session)).ok).toBe(true);

  advance(30 * 86_400_000 + 1000);
  expect((await query("adminAuth.me", session)).status).toBe(401);
});

test("the cookie is HttpOnly and SameSite=Lax, and Secure outside local", async () => {
  await enrolled();
  env.ENVIRONMENT = "production";
  env.TURNSTILE_SECRET_KEY = "secret";
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: true })),
  );
  const answer = await mutate("adminAuth.login", {
    email: EMAIL,
    password: PASSWORD,
    turnstileToken: "token",
  });
  for (const attribute of ["HttpOnly", "SameSite=Lax", "Secure", "Path=/"])
    expect(answer.setCookie).toContain(attribute);
});

test("nothing secret is stored in plain text", async () => {
  const { secret, session, recoveryCodes } = await enrolled();
  const admin = sqlite.prepare("SELECT * FROM admins").get() as any;
  expect(admin.password_hash).toMatch(/^pbkdf2-sha256\$100000\$/);
  expect(admin.password_hash).not.toContain(PASSWORD);
  expect(admin.totp_secret).toMatch(/^v1\./);
  expect(admin.totp_secret).not.toContain(secret);

  const token = decodeURIComponent(session.split("=")[1]!);
  const row = sqlite.prepare("SELECT * FROM admin_sessions").get() as any;
  expect(row.token_hash).toBe(await sha256(token));
  expect(JSON.stringify(row)).not.toContain(token);

  const stored = sqlite
    .prepare("SELECT code_hash FROM admin_recovery_codes")
    .all() as any[];
  expect(stored).toHaveLength(10);
  expect(stored.map((item) => item.code_hash)).not.toContain(recoveryCodes[0]);
});

test("logging out ends the session", async () => {
  const { session } = await enrolled();
  const answer = await mutate("adminAuth.logout", undefined, session);
  expect(answer.setCookie).toContain("Max-Age=0");
  expect((await query("adminAuth.me", session)).status).toBe(401);
  expect(sqlite.prepare("SELECT count(*) AS n FROM admin_sessions").get()).toEqual({
    n: 0,
  });
});

/* ------------------------------------------------------------------ TOTP codes */

test("a code cannot be used twice", async () => {
  const { secret } = await enrolled();
  const used = await code(secret);
  const first = await mutate(
    "adminAuth.totpVerify",
    { code: used },
    cookieOf(await login()),
  );
  expect(first.ok).toBe(true);

  const replay = await mutate(
    "adminAuth.totpVerify",
    { code: used },
    cookieOf(await login()),
  );
  expect(replay.status).toBe(401);
});

test("the code that enabled the authenticator is already spent", async () => {
  const pending = cookieOf(await register());
  const { secret } = (await mutate("adminAuth.totpSetup", undefined, pending)).data;
  const used = await code(secret);
  await mutate("adminAuth.totpEnable", { code: used }, pending);
  const replay = await mutate(
    "adminAuth.totpVerify",
    { code: used },
    cookieOf(await login()),
  );
  expect(replay.status).toBe(401);
});

test("of two simultaneous requests with one code, only one gets in", async () => {
  const { secret } = await enrolled();
  const used = await code(secret);
  const [left, right] = [cookieOf(await login()), cookieOf(await login())];
  const answers = await Promise.all([
    mutate("adminAuth.totpVerify", { code: used }, left),
    mutate("adminAuth.totpVerify", { code: used }, right),
  ]);
  expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
});

test("the authenticator cannot be replaced once it is on", async () => {
  const { session } = await enrolled();
  const provisional = cookieOf(await login());
  expect((await mutate("adminAuth.totpSetup", undefined, provisional)).status).toBe(
    409,
  );
  expect((await mutate("adminAuth.totpSetup", undefined, session)).status).toBe(409);
});

test("wrong codes lock the step", async () => {
  const { secret } = await enrolled();
  const cookie = cookieOf(await login());
  for (let attempt = 0; attempt < 5; attempt += 1)
    await mutate("adminAuth.totpVerify", { code: "000000" }, cookie);
  const locked = await mutate(
    "adminAuth.totpVerify",
    { code: await code(secret) },
    cookie,
  );
  expect(locked.status).toBe(429);
});

/* -------------------------------------------------------------- recovery codes */

test("the first activation returns 10 codes, and each works once", async () => {
  const { recoveryCodes } = await enrolled();
  expect(recoveryCodes).toHaveLength(10);

  const first = await mutate(
    "adminAuth.totpVerify",
    { code: recoveryCodes[0] },
    cookieOf(await login()),
  );
  expect(first.ok).toBe(true);
  expect(first.data.recoveryLeft).toBe(9);

  const again = await mutate(
    "adminAuth.totpVerify",
    { code: recoveryCodes[0] },
    cookieOf(await login()),
  );
  expect(again.status).toBe(401);
});

test("new recovery codes need a current code and replace the old ones", async () => {
  const { secret, session, recoveryCodes } = await enrolled();
  const refused = await mutate(
    "adminAuth.regenerateRecoveryCodes",
    { code: "000000" },
    session,
  );
  expect(refused.status).toBe(401);

  const fresh = await mutate(
    "adminAuth.regenerateRecoveryCodes",
    { code: await code(secret) },
    session,
  );
  expect(fresh.data.recoveryCodes).toHaveLength(10);
  const old = await mutate(
    "adminAuth.totpVerify",
    { code: recoveryCodes[1] },
    cookieOf(await login()),
  );
  expect(old.status).toBe(401);
});

/* --------------------------------------------------------- abuse and Turnstile */

test("wrong passwords lock the e-mail, even for the right password", async () => {
  await enrolled();
  for (let attempt = 0; attempt < 5; attempt += 1)
    await login("wrong password", EMAIL, `198.51.100.${attempt + 10}`);
  const locked = await login(PASSWORD, EMAIL, "203.0.113.9");
  expect(locked.status).toBe(429);
  expect(locked.message).toContain("Too many attempts");
});

test("one IP is limited across e-mails", async () => {
  for (let attempt = 0; attempt < 10; attempt += 1)
    await login("wrong password", `user${attempt}@example.com`);
  expect((await login("wrong password", "another@example.com")).status).toBe(429);
});

test("outside local, sign-in refuses to run without Turnstile configured", async () => {
  await enrolled();
  env.ENVIRONMENT = "production";
  expect((await login()).status).toBe(500);
});

test("a missing or rejected Turnstile token stops the password check", async () => {
  await enrolled();
  env.TURNSTILE_SECRET_KEY = "secret";
  expect((await login()).status).toBe(400);

  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ success: false })),
  );
  const rejected = await mutate("adminAuth.login", {
    email: EMAIL,
    password: PASSWORD,
    turnstileToken: "bad",
  });
  expect(rejected.status).toBe(400);
  expect(rejected.setCookie).toBeNull();
});

/* ------------------------------------------------------------------- the edges */

test("calls that change state must come from an allowed page, as JSON", async () => {
  const call = (requestHeaders: Record<string, string>) =>
    worker.fetch(
      new Request("https://api.internal/trpc/adminAuth.logout", {
        method: "POST",
        headers: requestHeaders,
        body: "{}",
      }),
      env,
    );
  const json = { "content-type": "application/json" };
  expect((await call(json)).status).toBe(403);
  expect((await call({ ...json, origin: "https://evil.test" })).status).toBe(403);
  expect((await call({ origin: ORIGIN, "content-type": "text/plain" })).status).toBe(
    415,
  );
});

test("the public site can read without an origin", async () => {
  expect((await query("public.health")).data).toEqual({ status: "ok" });
});

test("errors never carry a stack trace", async () => {
  const response = await worker.fetch(
    new Request("https://api.internal/trpc/adminAuth.me"),
    env,
  );
  expect(await response.text()).not.toContain('"stack"');
});

test("the daily job removes expired sessions and old counters", async () => {
  await enrolled();
  await login("wrong password");
  advance(31 * 86_400_000);
  await worker.scheduled(undefined, env);
  const count = (table: string) =>
    (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
  expect(count("admin_sessions")).toBe(0);
  expect(count("rate_limits")).toBe(0);
});
