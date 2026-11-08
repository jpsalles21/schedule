/**
 * The agenda's rules, as pure functions over a list of blocks. Only busy time is
 * stored: whatever no block covers is free. The site reads through these and the
 * admin changes through them, so both agree on what a day looks like.
 */
import {
  DAY_END,
  MINUTE,
  atMinute,
  clockAt,
  clockOf,
  dayOf,
  dayTitle,
  endOf,
  minuteOf,
  startOf,
  weekdayShort,
  type Day,
} from "./calendar";
import type { Language } from "./language";

export const BLOCK_TYPES = {
  flight: { label: "flight", doing: "IN FLIGHT" },
  airport: { label: "airport", doing: "AT THE AIRPORT" },
  transit: { label: "transit", doing: "IN TRANSIT" },
} as const;

export type BlockType = keyof typeof BLOCK_TYPES;
export const blockTypes = Object.keys(BLOCK_TYPES) as [BlockType, ...BlockType[]];

export const isBlockType = (word: string): word is BlockType => word in BLOCK_TYPES;

export type Block = { id: string; start: number; end: number; type: BlockType | null };

/** A change to the agenda, and the only way one reaches the server. */
export type Patch = { puts: Block[]; removes: string[] };

/** A stretch of one day, in minutes from midnight. */
export type Slot = { from: number; to: number };

/** The part of a block inside one day. A block can cross midnight. */
export type Segment = Slot & {
  block: Block;
  /** The block goes on before this day starts or after it ends. */
  cutStart: boolean;
  cutEnd: boolean;
};

export type TimelineItem = (Slot & { free: true }) | (Segment & { free?: false });

const newId = () => crypto.randomUUID();
const byStart = (left: Block, right: Block) => left.start - right.start;
const sorted = (blocks: Block[]) => [...blocks].sort(byStart);

const NAMES = {
  en: {
    free: "free",
    busy: "busy",
    flight: "flight",
    airport: "airport",
    transit: "transit",
  },
  pt: {
    free: "livre",
    busy: "ocupado",
    flight: "voo",
    airport: "aeroporto",
    transit: "deslocamento",
  },
};

const DOING = {
  en: {
    free: "FREE",
    busy: "BUSY",
    flight: "IN FLIGHT",
    airport: "AT THE AIRPORT",
    transit: "IN TRANSIT",
  },
  pt: {
    free: "LIVRE",
    busy: "OCUPADO",
    flight: "EM VOO",
    airport: "NO AEROPORTO",
    transit: "EM DESLOCAMENTO",
  },
};

const WORDS = {
  en: {
    until: "until",
    nothing: "with nothing scheduled",
    late: "may run late",
    freeNow: "free now",
    nextFree: "next free",
    today: "today",
    at: "at",
    for: "for",
  },
  pt: {
    until: "até",
    nothing: "sem nada marcado",
    late: "pode atrasar",
    freeNow: "livre agora",
    nextFree: "próximo horário livre",
    today: "hoje",
    at: "às",
    for: "por",
  },
};

export const blockName = (block: Pick<Block, "type">, language: Language = "en") =>
  NAMES[language][block.type ?? "busy"];

/** What a free slot is called on screen. */
export const freeName = (language: Language = "en") => NAMES[language].free;

export const laneOf = (block: Pick<Block, "type">) => block.type ?? "busy";

/* Reading a day */

export function segmentsOn(blocks: Block[], day: Day): Segment[] {
  const start = startOf(day);
  const end = endOf(day);
  return sorted(blocks)
    .filter((block) => block.start < end && block.end > start)
    .map((block) => ({
      block,
      from: block.start <= start ? 0 : minuteOf(block.start),
      to: block.end >= end ? DAY_END : minuteOf(block.end),
      cutStart: block.start < start,
      cutEnd: block.end > end,
    }));
}

/** The free slots: what is left of the 24 hours. */
export function freeOn(blocks: Block[], day: Day): Slot[] {
  const free: Slot[] = [];
  let cursor = 0;
  for (const segment of segmentsOn(blocks, day)) {
    if (segment.from > cursor) free.push({ from: cursor, to: segment.from });
    cursor = Math.max(cursor, segment.to);
  }
  if (cursor < DAY_END) free.push({ from: cursor, to: DAY_END });
  return free;
}

/** The whole day, in order: free and busy. */
export function timelineOn(blocks: Block[], day: Day): TimelineItem[] {
  const free: TimelineItem[] = freeOn(blocks, day).map((slot) => ({
    ...slot,
    free: true,
  }));
  return [...free, ...segmentsOn(blocks, day)].sort(
    (left, right) => left.from - right.from,
  );
}

export const isPast = (slot: Slot, day: Day, now: number) =>
  atMinute(day, slot.to) <= now;

export const rangeText = (slot: Slot) => `${clockOf(slot.from)}-${clockOf(slot.to)}`;

export function durationOf(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return `${hours}h${rest ? String(rest).padStart(2, "0") : ""}`;
}

export const slotDuration = (slot: Slot) => durationOf(slot.to - slot.from);

export const count = (total: number, name: string) =>
  `${total} ${name}${total === 1 ? "" : "s"}`;

/* Reading right now */

export const blockAt = (blocks: Block[], time: number) =>
  blocks.find((block) => block.start <= time && time < block.end) ?? null;

/** A moment as the shortest text that is clear from now: 12:00, or Sat 04:30. */
function whenText(time: number, now: number, language: Language): string {
  const day = dayOf(time);
  return day === dayOf(now)
    ? clockAt(time)
    : `${weekdayShort(day, language)} ${clockAt(time)}`;
}

export type Status = {
  free: boolean;
  block: Block | null;
  tag: string;
  until: string;
  note: string;
};

export function statusAt(
  blocks: Block[],
  now: number,
  language: Language = "en",
): Status {
  const words = WORDS[language];
  const current = blockAt(blocks, now);
  if (current) {
    return {
      free: false,
      block: current,
      tag: DOING[language][current.type ?? "busy"],
      until: `${words.until} ${whenText(current.end, now, language)}`,
      note: current.type ? words.late : "",
    };
  }
  const next = sorted(blocks).find((block) => block.start > now);
  return {
    free: true,
    block: null,
    tag: DOING[language].free,
    until: next
      ? `${words.until} ${whenText(next.start, now, language)}`
      : words.nothing,
    note: "",
  };
}

/** The first free time from now on. Touching blocks count as one busy stretch. */
export function nextFree(blocks: Block[], now: number) {
  let cursor = now;
  for (const block of sorted(blocks)) {
    if (block.end <= cursor) continue;
    if (block.start > cursor) return { start: cursor, end: block.start };
    cursor = block.end;
  }
  return { start: cursor, end: null };
}

/** The answer to `when`. */
export function nextFreeText(
  blocks: Block[],
  now: number,
  language: Language = "en",
): string {
  const words = WORDS[language];
  const slot = nextFree(blocks, now);
  if (slot.start === now)
    return slot.end
      ? `${words.freeNow}, ${words.until} ${whenText(slot.end, now, language)}`
      : `${words.freeNow}, ${words.nothing}`;
  const day =
    dayOf(slot.start) === dayOf(now)
      ? words.today
      : dayTitle(dayOf(slot.start), language);
  const size = slot.end
    ? `, ${words.for} ${durationOf(Math.round((slot.end - slot.start) / MINUTE))}`
    : "";
  return `${words.nextFree}: ${day} ${words.at} ${clockAt(slot.start)}${size}`;
}

/* Changing the agenda. Each function returns the next list and changes nothing. */

export const overlaps = (
  left: Pick<Block, "start" | "end">,
  right: Pick<Block, "start" | "end">,
) => left.start < right.end && right.start < left.end;

/** The block of another type that a new one would run into. */
export const clashOf = (
  blocks: Block[],
  span: Pick<Block, "start" | "end">,
  type: BlockType | null,
) =>
  sorted(blocks).find((block) => overlaps(block, span) && block.type !== type) ?? null;

/** Free from a moment: the block that contains it ends there. */
export function freeFrom(blocks: Block[], time: number): Block[] {
  return blocks
    .filter((block) => block.start !== time)
    .map((block) =>
      block.start < time && time < block.end ? { ...block, end: time } : block,
    );
}

/** Opens a gap, cutting or splitting whatever is in the way. */
export function clearRange(
  blocks: Block[],
  start: number,
  end: number,
  id: () => string = newId,
): Block[] {
  const kept: Block[] = [];
  for (const block of blocks) {
    if (!overlaps(block, { start, end })) {
      kept.push(block);
      continue;
    }
    if (block.start < start) kept.push({ ...block, end: start });
    if (end < block.end) kept.push({ ...block, id: id(), start: end });
  }
  return kept;
}

/** A new block, merged with whatever touches it and has the same type. */
export function addBusy(
  blocks: Block[],
  span: Pick<Block, "start" | "end">,
  type: BlockType | null,
  id: string = newId(),
): Block[] {
  const merged: Block = { id, ...span, type };
  const rest: Block[] = [];
  let joined = false;
  for (const block of sorted(blocks)) {
    if (block.type === type && block.start <= merged.end && merged.start <= block.end) {
      merged.start = Math.min(merged.start, block.start);
      merged.end = Math.max(merged.end, block.end);
      if (!joined) merged.id = block.id;
      joined = true;
    } else rest.push(block);
  }
  return sorted([...rest, merged]);
}

/** Moves a block's end later, taking the time from whatever comes after it. */
export function extendTo(blocks: Block[], id: string, end: number): Block[] {
  const target = blocks.find((block) => block.id === id);
  if (!target) return blocks;
  const next: Block[] = [];
  for (const block of blocks) {
    if (block.id === id) next.push({ ...block, end });
    else if (block.start < target.end || block.start >= end) next.push(block);
    else if (block.end > end) next.push({ ...block, start: end });
  }
  return next;
}

/** The room around a stretch: the end of what comes before, the start of what follows. */
export function roomAround(
  blocks: Block[],
  span: Pick<Block, "start" | "end">,
  ignore: string | null,
) {
  const others = blocks.filter((block) => block.id !== ignore);
  return {
    low: Math.max(
      -Infinity,
      ...others.filter((block) => block.end <= span.start).map((block) => block.end),
    ),
    high: Math.min(
      Infinity,
      ...others.filter((block) => block.start >= span.end).map((block) => block.start),
    ),
  };
}

/** A block at the same clock time on another day. */
export function copyTo(block: Block, day: Day, id: string = newId()): Block {
  const start = atMinute(day, minuteOf(block.start));
  return { id, start, end: start + (block.end - block.start), type: block.type };
}

/** Replaces a day with the same blocks as another. */
export function copyDay(blocks: Block[], from: Day, to: Day): Block[] {
  const copies = segmentsOn(blocks, from).map((segment) => ({
    id: newId(),
    start: atMinute(to, segment.from),
    end: atMinute(to, segment.to),
    type: segment.block.type,
  }));
  return sorted([...clearRange(blocks, startOf(to), endOf(to)), ...copies]);
}

/** What turns one list into another. Undoing is the same call the other way round. */
export function diff(before: Block[], after: Block[]): Patch {
  const old = new Map(before.map((block) => [block.id, block]));
  const next = new Set(after.map((block) => block.id));
  return {
    puts: after.filter((block) => {
      const previous = old.get(block.id);
      return (
        !previous ||
        previous.start !== block.start ||
        previous.end !== block.end ||
        previous.type !== block.type
      );
    }),
    removes: before.filter((block) => !next.has(block.id)).map((block) => block.id),
  };
}

export const isEmptyPatch = (patch: Patch) =>
  !patch.puts.length && !patch.removes.length;

/** The list after a patch, as the server would have it. */
export function applyPatch(blocks: Block[], patch: Patch): Block[] {
  const replaced = new Set([...patch.removes, ...patch.puts.map((block) => block.id)]);
  return sorted([...blocks.filter((block) => !replaced.has(block.id)), ...patch.puts]);
}

/** The same schedule, ignoring ids. */
export const sameSchedule = (left: Block[], right: Block[]) => {
  const key = (blocks: Block[]) =>
    JSON.stringify(sorted(blocks).map(({ start, end, type }) => [start, end, type]));
  return key(left) === key(right);
};
