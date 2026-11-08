/**
 * The agenda through the Worker's real `fetch`, on SQLite with the real migrations.
 * Sign-in has its own tests: here the session is written straight to the database.
 */
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Env } from "../src/context";
import worker from "../src/index";
import { sha256 } from "../src/lib/encoding";
import { SESSION_COOKIE } from "../src/services/session";
import { createTestD1 } from "./support/d1";

const ORIGIN = "https://admin.test";
const EMAIL = "admin@example.com";
const NOW = Date.parse("2026-11-20T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let env: Env;
let sqlite: DatabaseSync;

const block = (id: string, start: number, end: number, type: string | null = null) => ({
  id: `blocks-${id}`,
  start: NOW + start * HOUR,
  end: NOW + end * HOUR,
  type,
});

async function session(mfa = true): Promise<string> {
  const token = `token-${mfa}`;
  const time = new Date(NOW).toISOString();
  sqlite
    .prepare(
      `INSERT OR IGNORE INTO admins (id, email, password_hash, totp_enabled_at, created_at, updated_at)
       VALUES ('admin', ?, 'hash', ?, ?, ?)`,
    )
    .run(EMAIL, time, time, time);
  sqlite
    .prepare(
      `INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at, mfa_verified_at)
       VALUES (?, 'admin', ?, ?, ?, ?)`,
    )
    .run(
      token,
      await sha256(token),
      new Date(NOW + DAY).toISOString(),
      time,
      mfa ? time : null,
    );
  return `${SESSION_COOKIE}=${token}`;
}

async function read() {
  const response = await worker.fetch(
    new Request("https://api.internal/trpc/public.agenda"),
    env,
  );
  return ((await response.json()) as any).result.data;
}

async function apply(input: unknown, cookie?: string, origin = ORIGIN) {
  const response = await worker.fetch(
    new Request("https://api.internal/trpc/agenda.change", {
      method: "POST",
      headers: {
        origin,
        "content-type": "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(input),
    }),
    env,
  );
  const body = (await response.json()) as any;
  return { status: response.status, data: body.result?.data, error: body.error };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
  const test = createTestD1();
  sqlite = test.sqlite;
  env = { DB: test.d1, ENVIRONMENT: "local", APP_ORIGINS: ORIGIN, ADMIN_EMAIL: EMAIL };
});

afterEach(() => {
  vi.useRealTimers();
});

test("an empty agenda has no blocks and no update time", async () => {
  expect(await read()).toEqual({ blocks: [], updatedAt: null });
});

test("anyone can read the agenda, in start order and with only the public fields", async () => {
  const cookie = await session();
  const late = block("late", 5, 6, "flight");
  const early = block("early", 1, 2);
  expect((await apply({ puts: [late, early], removes: [] }, cookie)).status).toBe(200);
  expect(await read()).toEqual({ blocks: [early, late], updatedAt: NOW });
});

test("only a verified session can change the agenda", async () => {
  const input = { puts: [block("a", 1, 2)], removes: [] };
  expect((await apply(input)).status).toBe(401);
  expect((await apply(input, await session(false))).status).toBe(401);
  expect((await read()).blocks).toEqual([]);
});

test("changes must come from an allowed page", async () => {
  const input = { puts: [block("a", 1, 2)], removes: [] };
  const answer = await apply(input, await session(), "https://elsewhere.test");
  expect(answer.status).toBe(403);
  expect((await read()).blocks).toEqual([]);
});

test("a patch can move, retype and remove blocks in one go", async () => {
  const cookie = await session();
  await apply({ puts: [block("a", 1, 2), block("b", 3, 4)], removes: [] }, cookie);
  vi.setSystemTime(NOW + HOUR);
  const answer = await apply(
    { puts: [block("a", 1, 3, "transit")], removes: ["blocks-b"] },
    cookie,
  );
  expect(answer.data).toEqual({ updatedAt: NOW + HOUR });
  expect(await read()).toEqual({
    blocks: [block("a", 1, 3, "transit")],
    updatedAt: NOW + HOUR,
  });
});

test("undoing is the patch the other way", async () => {
  const cookie = await session();
  await apply({ puts: [block("a", 1, 3)], removes: [] }, cookie);
  await apply({ puts: [block("a", 1, 2)], removes: [] }, cookie);
  await apply({ puts: [block("a", 1, 3)], removes: [] }, cookie);
  expect((await read()).blocks).toEqual([block("a", 1, 3)]);
});

test("blocks never overlap, and a refused patch changes nothing", async () => {
  const cookie = await session();
  const a = block("a", 1, 3);
  await apply({ puts: [a], removes: [] }, cookie);
  const stored = await read();

  const onTop = await apply(
    { puts: [block("b", 2, 4), block("c", 8, 9)], removes: [] },
    cookie,
  );
  expect(onTop.status).toBe(409);
  expect(onTop.error.message).toBe("That overlaps another block.");
  const each = await apply(
    { puts: [block("b", 5, 7), block("c", 6, 8)], removes: [] },
    cookie,
  );
  expect(each.status).toBe(409);
  expect(await read()).toEqual(stored);
});

test("blocks may touch, and a patch may replace what it would overlap", async () => {
  const cookie = await session();
  await apply({ puts: [block("a", 1, 3)], removes: [] }, cookie);
  const touching = await apply({ puts: [block("b", 3, 4)], removes: [] }, cookie);
  expect(touching.status).toBe(200);
  const replacing = await apply(
    { puts: [block("c", 1, 4)], removes: ["blocks-a", "blocks-b"] },
    cookie,
  );
  expect(replacing.status).toBe(200);
  const moved = await apply({ puts: [block("c", 2, 5)], removes: [] }, cookie);
  expect(moved.status).toBe(200);
  expect((await read()).blocks).toEqual([block("c", 2, 5)]);
});

test.each([
  ["ends before it starts", { ...block("a", 2, 1) }],
  ["has no length", { ...block("a", 1, 1) }],
  ["is longer than two weeks", { ...block("a", 1, 15 * 24 + 2) }],
  ["is not on a whole minute", { ...block("a", 1, 2), start: NOW + 1 }],
  ["has an unknown type", { ...block("a", 1, 2), type: "lunch" }],
  ["has a bad id", { ...block("a", 1, 2), id: "x" }],
])("refuses a block that %s", async (_name, value) => {
  const answer = await apply({ puts: [value], removes: [] }, await session());
  expect(answer.status).toBe(400);
  expect((await read()).blocks).toEqual([]);
});

test("the read window follows the calendar", async () => {
  const cookie = await session();
  const old = block("old", -24 * 70, -24 * 70 + 1);
  const near = block("near", -24 * 40, -24 * 40 + 1);
  const far = block("far", 24 * 400, 24 * 400 + 1);
  await apply({ puts: [old, near, far], removes: [] }, cookie);
  expect((await read()).blocks).toEqual([near]);
});
