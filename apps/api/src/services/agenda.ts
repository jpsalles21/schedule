import { FUTURE_DAYS, MINUTE, PAST_DAYS, overlaps } from "@schedule/agenda";
import type { Block, Patch } from "@schedule/agenda";
import { TRPCError } from "@trpc/server";

const DAY = 1440 * MINUTE;
/** A day is local to the viewer, so the window goes a little past the calendar. */
const MARGIN_DAYS = 2;

type Row = {
  id: string;
  starts_at: number;
  ends_at: number;
  type: Block["type"];
};

const toBlock = (row: Row): Block => ({
  id: row.id,
  start: row.starts_at,
  end: row.ends_at,
  type: row.type,
});

/** The blocks on the calendar and when the agenda last changed. */
export async function readAgenda(db: D1Database) {
  const now = Date.now();
  const [rows, meta] = await Promise.all([
    db
      .prepare(
        "SELECT id, starts_at, ends_at, type FROM blocks WHERE ends_at > ? AND starts_at < ? ORDER BY starts_at",
      )
      .bind(
        now - (PAST_DAYS + MARGIN_DAYS) * DAY,
        now + (FUTURE_DAYS + MARGIN_DAYS) * DAY,
      )
      .all<Row>(),
    db
      .prepare("SELECT updated_at FROM agenda_meta WHERE id = 1")
      .first<{ updated_at: number }>(),
  ]);
  return { blocks: rows.results.map(toBlock), updatedAt: meta?.updated_at ?? null };
}

/** Blocks that a patch would leave overlapping, among the ones it touches. */
async function overlapAfter(db: D1Database, patch: Patch): Promise<boolean> {
  if (!patch.puts.length) return false;
  const start = Math.min(...patch.puts.map((block) => block.start));
  const end = Math.max(...patch.puts.map((block) => block.end));
  const { results } = await db
    .prepare(
      "SELECT id, starts_at, ends_at, type FROM blocks WHERE ends_at > ? AND starts_at < ?",
    )
    .bind(start, end)
    .all<Row>();
  const replaced = new Set([...patch.removes, ...patch.puts.map((block) => block.id)]);
  const stored = results.map(toBlock).filter((block) => !replaced.has(block.id));
  return patch.puts.some(
    (block, index) =>
      stored.some((other) => overlaps(block, other)) ||
      patch.puts.slice(index + 1).some((other) => overlaps(block, other)),
  );
}

/** Applies a whole patch or none of it. */
export async function applyPatch(db: D1Database, patch: Patch) {
  if (await overlapAfter(db, patch))
    throw new TRPCError({
      code: "CONFLICT",
      message: "That overlaps another block.",
    });
  const updatedAt = Date.now();
  await db.batch([
    ...patch.removes.map((id) =>
      db.prepare("DELETE FROM blocks WHERE id = ?").bind(id),
    ),
    ...patch.puts.map((block) =>
      db
        .prepare(
          `INSERT INTO blocks (id, starts_at, ends_at, type) VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             starts_at = excluded.starts_at,
             ends_at = excluded.ends_at,
             type = excluded.type`,
        )
        .bind(block.id, block.start, block.end, block.type),
    ),
    db
      .prepare(
        `INSERT INTO agenda_meta (id, updated_at) VALUES (1, ?)
         ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at`,
      )
      .bind(updatedAt),
  ]);
  return { updatedAt };
}
