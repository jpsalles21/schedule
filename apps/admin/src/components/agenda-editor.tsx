"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BLOCK_TYPES,
  DAY_END,
  DAY_WORDS,
  MINUTE,
  addBusy,
  addDays,
  atMinute,
  blockAt,
  blockName,
  blockTypes,
  clashOf,
  clearRange,
  clockAt,
  clockOf,
  copyDay,
  copyTo,
  count,
  dayOf,
  dayTitle,
  diff,
  endOf,
  extendTo,
  freeFrom,
  freeOn,
  inCalendar,
  isBlockType,
  isEmptyPatch,
  isPast,
  laneOf,
  minuteOf,
  mondayOf,
  monthOf,
  overlaps,
  parseClock,
  parseDay,
  parseDuration,
  parseRange,
  parseSpan,
  rangeText,
  roomAround,
  sameSchedule,
  segmentsOn,
  shiftMonth,
  startOf,
  statusAt,
  weekIndex,
  type Block,
  type BlockType,
  type Day,
  type Patch,
  type Segment,
} from "@schedule/agenda";
import {
  Bad,
  Clock,
  FreeBar,
  Hours,
  MonthGrid,
  NowLine,
  READ_HELP,
  ScrollHint,
  ShellOutput,
  ShellPrompt,
  StatusLine,
  TitleBar,
  isTyping,
  listBusy,
  listFree,
  readCommands,
  slotStyle,
  useDayNav,
  useMoreBelow,
  useNow,
  useShell,
  type HelpRow,
  type Output,
} from "@schedule/agenda/react";
import "@schedule/agenda/styles.css";
import { api } from "@/lib/trpc";

const SNAP = 15;
const SNAP_TIME = SNAP * MINUTE;
const REFRESH_MS = 30_000;
const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const HINT = "free 11 · busy 14-16 flight · delay 30m · help";

const ADMIN_HELP: HelpRow[] = [
  { use: "free 11", does: "free from 11:00: the block ends there", fill: "free 11" },
  { use: "free 14-15", does: "open a gap in the day", fill: "free 14-15" },
  { use: "free day", does: "clear the whole day", fill: "free day" },
  { use: "busy 14-16", does: "add a busy block", fill: "busy 14-16" },
  {
    use: "busy 16-18 airport",
    does: "add one with a type",
    fill: "busy 16-18 airport",
  },
  {
    use: "flight 22-6 fri",
    does: "overnight, Friday into Saturday",
    fill: "flight 22-6 fri",
  },
  {
    use: "flight fri 22 to sat 14",
    does: "each end on its own day",
    fill: "flight fri 22:00 to sat 14:00",
  },
  { use: "busy 1h", does: "busy from now, for 1h", fill: "busy 1h" },
  { use: "delay 30m", does: "the current block runs late", fill: "delay 30m" },
  { use: "rm 14", does: "remove the block at 14:00", fill: "rm 14" },
  { use: "undo", does: "undo the last change" },
  { use: "redo", does: "redo it" },
  { use: "security", does: "password and recovery codes" },
  { use: "logout", does: "sign out", fill: "logout" },
  ...READ_HELP,
];

const snap = (minute: number) => Math.min(Math.round(minute / SNAP) * SNAP, DAY_END);
const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, high));
const usage = (text: string, examples: string[] = []) => [
  <span className="dim">usage: {text}</span>,
  ...examples.map((example) => <span className="dim">{`  ${example}`}</span>),
];

/** The clock time a block ends at, on the day it ends. */
const endDayOf = (block: Block) => dayOf(block.end - 1);
const endMinuteOf = (block: Block) => minuteOf(block.end - 1) + 1;

function blockTitle(block: Block): string {
  const first = dayOf(block.start);
  const last = endDayOf(block);
  const name = blockName(block);
  if (first === last) {
    const range = rangeText({ from: minuteOf(block.start), to: endMinuteOf(block) });
    return `${dayTitle(first)} · ${range} ${name}`;
  }
  return `${dayTitle(first)} ${clockAt(block.start)} → ${dayTitle(last)} ${clockOf(endMinuteOf(block))} ${name}`;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = React.useState(false);
  React.useEffect(() => {
    const media = matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

type Repeat = { days: Set<number>; weeks: number };
type Entry = { before: Block[]; message: string };

type Drag = {
  mode: "create" | "move" | "resize" | "tap" | "tapbar";
  before: Block[];
  day: Day;
  x: number;
  y: number;
  moved: boolean;
  id: string | null;
  edge: "from" | "to" | null;
  /** Where a new block started, in minutes. */
  anchor: number;
  /** Where the pointer was, in minutes. */
  minute: number;
  /** How far into the block it was grabbed, in minutes. */
  grab: number;
  segment: Segment | null;
  /** Instants the block can't go past. */
  low: number;
  high: number;
};

export function AgendaEditor() {
  const router = useRouter();
  const utils = api.useUtils();
  const agenda = api.public.agenda.useQuery(undefined, {
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });
  const change = api.agenda.change.useMutation();
  const logout = api.adminAuth.logout.useMutation({
    onSuccess: async () => {
      await utils.adminAuth.me.reset();
      router.replace("/login");
    },
  });

  const now = useNow();
  const today = now === null ? null : dayOf(now);
  const phone = useMediaQuery("(max-width: 760px)");

  const [blocks, setBlocks] = React.useState<Block[] | null>(null);
  /** What a drag shows until it ends. Nothing is saved before that. */
  const [draft, setDraft] = React.useState<Block[] | null>(null);
  const [selected, setSelected] = React.useState<string | null>(null);
  const [repeat, setRepeat] = React.useState<Repeat | null>(null);
  const [error, setError] = React.useState("");
  const [calendar, setCalendar] = React.useState({ open: false, month: "" });
  const [log, setLog] = React.useState<string[]>([]);
  const [undoStack, setUndoStack] = React.useState<Entry[]>([]);
  const [redoStack, setRedoStack] = React.useState<Entry[]>([]);
  const [saving, setSaving] = React.useState<"idle" | "saving" | "failed">("idle");

  const tip = React.useRef<HTMLDivElement>(null);
  const tui = React.useRef<HTMLElement>(null);
  const drag = React.useRef<Drag | null>(null);
  const pending = React.useRef(0);
  const queue = React.useRef<Promise<unknown>>(Promise.resolve());

  const nav = useDayNav(today, {
    keys: false,
    onChange: (day) => {
      setSelected(null);
      setRepeat(null);
      setError("");
      setCalendar((current) => ({ ...current, month: monthOf(day) }));
    },
  });
  const day = nav.day ?? today ?? "";
  const list = blocks ?? [];
  const shown = draft ?? list;
  const segments = day ? segmentsOn(shown, day) : [];
  const selectedBlock = shown.find((block) => block.id === selected) ?? null;

  // The server is the truth, except while a change of ours is on its way there.
  React.useEffect(() => {
    if (agenda.data && !pending.current && !drag.current) setBlocks(agenda.data.blocks);
  }, [agenda.data]);

  const say = (message: string) =>
    setLog((current) => [`${clockAt(Date.now())} ${message}`, ...current].slice(0, 40));

  /** Back to what the server has. It may equal the last read, so this sets it directly. */
  async function sync() {
    const { data } = await agenda.refetch();
    if (data && !pending.current && !drag.current) setBlocks(data.blocks);
  }

  function save(patch: Patch) {
    pending.current += 1;
    setSaving("saving");
    void utils.public.agenda.cancel();
    queue.current = queue.current.then(async () => {
      try {
        await change.mutateAsync(patch);
        pending.current -= 1;
        if (!pending.current) {
          setSaving((current) => (current === "failed" ? current : "idle"));
          await sync();
        }
      } catch (cause) {
        pending.current -= 1;
        setSaving("failed");
        setUndoStack([]);
        setRedoStack([]);
        say(`not saved: ${cause instanceof Error ? cause.message : "try again"}`);
        void utils.adminAuth.me.invalidate();
        if (!pending.current) await sync();
      }
    });
  }

  /** Every change goes through here: shown at once, saved, logged and undoable. */
  function commit(message: string, next: Block[], before = list) {
    const patch = diff(before, next);
    if (isEmptyPatch(patch)) return;
    setBlocks(next);
    setSaving("saving");
    setUndoStack((stack) => [...stack, { before, message }]);
    setRedoStack([]);
    say(message);
    save(patch);
  }

  function undo() {
    const entry = undoStack.at(-1);
    if (!entry) return null;
    setUndoStack((stack) => stack.slice(0, -1));
    setRedoStack((stack) => [...stack, { before: list, message: entry.message }]);
    setBlocks(entry.before);
    say(`undone: ${entry.message}`);
    save(diff(list, entry.before));
    return entry.message;
  }

  function redo() {
    const entry = redoStack.at(-1);
    if (!entry) return null;
    setRedoStack((stack) => stack.slice(0, -1));
    setUndoStack((stack) => [...stack, { before: list, message: entry.message }]);
    setBlocks(entry.before);
    say(`redone: ${entry.message}`);
    save(diff(list, entry.before));
    return entry.message;
  }

  const deselect = () => {
    setSelected(null);
    setRepeat(null);
    setError("");
  };

  const select = (id: string) => {
    setSelected(id);
    setRepeat(null);
    setError("");
  };

  const changeBlock = (id: string, update: Partial<Block>) =>
    list.map((block) => (block.id === id ? { ...block, ...update } : block));

  const others = (id: string) => list.filter((block) => block.id !== id);

  /** The room a block has on this day. A block that crosses midnight is not held to it. */
  function roomOf(block: Block, target: Day) {
    const room = roomAround(list, block, block.id);
    return {
      low:
        block.start < startOf(target) ? room.low : Math.max(room.low, startOf(target)),
      high: block.end > endOf(target) ? room.high : Math.min(room.high, endOf(target)),
    };
  }

  /** A new block of one hour at a time of day. It stays its own block. */
  function createAt(target: Day, minute: number) {
    const from = clamp(snap(minute - 30), 0, DAY_END - SNAP);
    const start = atMinute(target, from);
    const span = { start, end: start + SNAP_TIME };
    if (list.some((block) => overlaps(block, span))) return;
    const high = Math.min(roomAround(list, span, null).high, endOf(target));
    const block: Block = {
      id: crypto.randomUUID(),
      start,
      end: Math.min(start + 60 * MINUTE, high),
      type: null,
    };
    commit(
      `busy, ${dayTitle(target)} ${rangeText({ from, to: minuteOf(block.end) || DAY_END })}`,
      [...list, block],
    );
    select(block.id);
  }

  function addBlock() {
    const wanted =
      day === today && now !== null ? Math.ceil(minuteOf(now) / 30) * 30 : 540;
    const slots = freeOn(list, day);
    const fits = (slot: { from: number; to: number }) =>
      slot.to - Math.max(slot.from, wanted) >= SNAP;
    const slot = slots.find(fits) ?? slots[0];
    if (slot)
      createAt(day, (fits(slot) ? Math.max(slot.from, wanted) : slot.from) + 30);
  }

  function setTimes(block: Block, start: number, end: number, message: string) {
    if (end <= start) return setError("end must be after start");
    const other = others(block.id).find((item) => overlaps(item, { start, end }));
    if (other) {
      const [segment] = segmentsOn([other], dayOf(other.start));
      return setError(
        `conflicts with ${segment ? rangeText(segment) : blockName(other)}`,
      );
    }
    setError("");
    commit(message, changeBlock(block.id, { start, end }));
  }

  function setClock(block: Block, edge: "from" | "to", text: string) {
    const [hours = 0, minutes = 0] = text.split(":").map(Number);
    const minute = hours * 60 + minutes;
    if (edge === "from") {
      const start = atMinute(dayOf(block.start), minute);
      if (start !== block.start)
        setTimes(block, start, block.end, `resized, ${dayTitle(dayOf(start))} ${text}`);
    } else {
      const end = atMinute(endDayOf(block), minute === DAY_END - 1 ? DAY_END : minute);
      if (end !== block.end)
        setTimes(
          block,
          block.start,
          end,
          `resized, ${dayTitle(endDayOf(block))} ${text}`,
        );
    }
  }

  function setType(block: Block, type: BlockType | null) {
    const name = type ?? "busy";
    commit(`type: ${name}`, changeBlock(block.id, { type }));
  }

  function release(block: Block) {
    deselect();
    commit(
      `deleted, ${blockTitle(block)}`,
      list.filter((item) => item.id !== block.id),
    );
  }

  function targetDays(plan: Repeat): Day[] {
    const monday = mondayOf(day);
    const days: Day[] = [];
    for (let week = 0; week < plan.weeks; week += 1)
      for (const index of [...plan.days].sort())
        days.push(addDays(monday, week * 7 + index));
    return days.filter(
      (item) => item !== day && today !== null && inCalendar(item, today),
    );
  }

  function applyRepeat(plan: Repeat) {
    let next = list;
    let done = 0;
    const days = targetDays(plan);
    for (const target of days) {
      if (selectedBlock) {
        const copy = copyTo(selectedBlock, target);
        if (next.some((block) => overlaps(block, copy))) continue;
        next = [...next, copy];
      } else next = copyDay(next, day, target);
      done += 1;
    }
    const skipped = days.length - done;
    setRepeat(null);
    if (!done) return say(`nothing copied, ${count(skipped, "day")} with conflicts`);
    commit(
      `copied to ${count(done, "day")}${skipped ? `, ${skipped} with conflicts` : ""}`,
      next,
    );
  }

  const toggleMonth = () =>
    setCalendar((current) => ({ open: !current.open, month: monthOf(day) }));

  /* ------------------------------------------------------------ commands */

  /** Runs a change from the prompt and shows the day it touched. */
  function edit(message: string, target: Day, next: Block[], same: string): Output {
    if (sameSchedule(list, next)) return [same];
    deselect();
    commit(message, next);
    nav.go(target);
    return [message];
  }

  const readDay = (words: string[]) =>
    words.length && today ? parseDay(words.join(" "), today, day) : day;
  const onCalendar = (target: Day | null): target is Day =>
    Boolean(target && today && inCalendar(target, today));

  function freeCommand(args: string[]): Output {
    if (!args.length) return listFree(list, day);
    const time = now ?? 0;
    if (args[0] === "day" || args[0] === "all") {
      const target = readDay(args.slice(1));
      if (!onCalendar(target))
        return usage("free day [day]", ["free day", "free day fri"]);
      return edit(
        `free all day, ${dayTitle(target)}`,
        target,
        clearRange(list, startOf(target), endOf(target)),
        "already free all day",
      );
    }
    const words = args[0] === "from" ? args.slice(1) : args;
    const span = today ? parseSpan(words, today, day, time) : null;
    if (span) {
      if (!onCalendar(span.day)) return [<Bad>that day is not on the calendar</Bad>];
      if (span.end <= span.start) return [<Bad>the end must be after the start</Bad>];
      const text = `${clockAt(span.start)}-${clockAt(span.end)}`;
      return edit(
        `free ${text}, ${dayTitle(span.day)}`,
        span.day,
        clearRange(list, span.start, span.end),
        `already free ${text}`,
      );
    }
    const minute = parseClock(words[0] ?? "", time);
    const target = readDay(words.slice(1));
    if (minute === null || !onCalendar(target))
      return usage("free <time> [day]  or  free <start>-<end> [day]", [
        "free 11          free from 11:00: the block ends there",
        "free 14-15       open a gap in the day",
        "free day         clear the whole day",
      ]);
    return edit(
      `free from ${clockOf(minute)}, ${dayTitle(target)}`,
      target,
      freeFrom(list, atMinute(target, minute)),
      `already free at ${clockOf(minute)}`,
    );
  }

  function busyCommand(args: string[]): Output {
    if (!args.length) return listBusy(list, day);
    const time = now ?? 0;
    const type = args.find(isBlockType) ?? null;
    const words = args.filter((word) => !isBlockType(word));
    const name = type ?? "busy";
    const help = usage(`${name} <start>-<end> [day]`, [
      `${name} 14-16                   on the day on screen`,
      `${name} 14-16 fri               on Friday`,
      `${name} 14-16 27/11             on November 27`,
      `${name} 22-6 fri                overnight, Friday into Saturday`,
      `${name} fri 22:00 to sat 14:00  each end on its own day`,
      `${name} 27/11 22h to 28/11 6h   the same, with dates`,
      ...(type ? [] : ["busy 1h                       from now, for an hour"]),
    ]);
    if (words[0] === "day") {
      const target = readDay(words.slice(1));
      if (!onCalendar(target)) return help;
      const cleared = clearRange(list, startOf(target), endOf(target));
      const next = addBusy(
        cleared,
        { start: startOf(target), end: endOf(target) },
        type,
      );
      return edit(
        `busy all day, ${dayTitle(target)}`,
        target,
        next,
        "already busy all day",
      );
    }
    const only = words.length === 1 ? (words[0] ?? "") : "";
    const size = only && !parseRange(only, time) ? parseDuration(only) : null;
    const span = size
      ? { start: time, end: time + size * MINUTE, day: today ?? day }
      : today
        ? parseSpan(words, today, day, time)
        : null;
    if (!span) return help;
    if (!onCalendar(span.day)) return [<Bad>that day is not on the calendar</Bad>];
    if (span.end <= span.start) return [<Bad>the end must be after the start</Bad>];
    const other = clashOf(list, span, type);
    if (other) return [<Bad>conflicts with {blockTitle(other)}</Bad>];
    const block = { id: "", start: span.start, end: span.end, type };
    return edit(
      `${name}, ${blockTitle(block).replace(/ \S+$/, "")}`,
      span.day,
      addBusy(list, span, type),
      "nothing to change",
    );
  }

  function delayCommand(args: string[]): Output {
    const size = parseDuration(args[0] ?? "");
    if (!size) return usage("delay <time>", ["delay 30m", "delay 1h", "delay 1h30"]);
    const block = now === null ? null : blockAt(list, now);
    if (!block) return [<Bad>nothing is running right now</Bad>];
    const end = block.end + size * MINUTE;
    return edit(
      `running late, ${blockName(block)} until ${clockAt(end)}`,
      today ?? day,
      extendTo(list, block.id, end),
      "nothing to change",
    );
  }

  function removeCommand(args: string[]): Output {
    const minute = parseClock(args[0] ?? "", now ?? 0);
    const target = readDay(args.slice(1));
    if (minute === null || !onCalendar(target))
      return usage("rm <time> [day]", ["rm 14      the block at 14:00", "rm 9 fri"]);
    const block = blockAt(list, atMinute(target, minute));
    if (!block) return [`no block at ${clockOf(minute)}`];
    return edit(
      `deleted, ${blockTitle(block)}`,
      target,
      list.filter((item) => item.id !== block.id),
      "nothing to change",
    );
  }

  /** The next free hour on the day on screen, from now when it is today. */
  function nextOpening(): string | null {
    if (now === null || !day) return null;
    const after = day === today ? Math.ceil(minuteOf(now) / SNAP) * SNAP : 540;
    const slot = freeOn(list, day).find(
      (item) => item.to - Math.max(item.from, after) >= SNAP,
    );
    if (!slot) return null;
    const from = Math.max(slot.from, after);
    return `${clockOf(from)}-${clockOf(Math.min(from + 60, slot.to))}`;
  }

  /** What usually follows a command, filled in from what is on screen. */
  function suggestFor(name: string): string | null {
    const running = now === null ? null : blockAt(list, now);
    if (name === "busy" || isBlockType(name)) return nextOpening();
    if (name === "free") return running && day === today ? "now" : null;
    if (name === "delay" || name === "late") return running ? "30m" : null;
    if (name === "rm") {
      const target =
        selectedBlock ?? segmentsOn(list, day).find((item) => !item.cutStart)?.block;
      return target ? clockAt(target.start) : null;
    }
    return null;
  }

  const shell = useShell(
    () => {
      if (now === null || today === null) return { commands: {}, fallback: () => null };
      const read = readCommands({
        blocks: list,
        now,
        day,
        today,
        go: nav.go,
        toggleMonth,
        help: ADMIN_HELP,
        shell: () => shell,
      });
      return {
        fallback: read.fallback,
        hint: HINT,
        keepArrows: Boolean(selected),
        commands: {
          ...read.commands,
          free: freeCommand,
          busy: busyCommand,
          flight: (args) => busyCommand([...args, "flight"]),
          airport: (args) => busyCommand([...args, "airport"]),
          transit: (args) => busyCommand([...args, "transit"]),
          delay: delayCommand,
          late: delayCommand,
          rm: removeCommand,
          undo: () => {
            const message = undo();
            return [message ? `undone: ${message}` : "nothing to undo"];
          },
          redo: () => {
            const message = redo();
            return [message ? `redone: ${message}` : "nothing to redo"];
          },
          security: () => router.push("/security"),
          logout: () => logout.mutate(),
        },
        complete: (words) => {
          const [name = "", ...rest] = words;
          if (name === "free")
            return rest.length ? DAY_WORDS : ["day", "from", "now", ...DAY_WORDS];
          if (name === "busy")
            return rest.length ? [...blockTypes, ...DAY_WORDS] : ["day", "1h", "30m"];
          if (isBlockType(name))
            return rest.length ? ["to", ...DAY_WORDS] : ["day", ...DAY_WORDS];
          if (name === "delay" || name === "late")
            return rest.length ? [] : ["15m", "30m", "1h"];
          if (name === "rm") return rest.length ? DAY_WORDS : [];
          return read.complete(words);
        },
        suggest: (name) => suggestFor(name) ?? read.suggest(name),
      };
    },
    { storageKey: "agenda-admin-history" },
  );

  /* ------------------------------------------------------------ dragging */

  const minuteAt = (lane: Element, event: PointerEvent) => {
    const box = lane.getBoundingClientRect();
    return clamp((event.clientY - box.top) / box.height, 0, 1) * DAY_END;
  };

  function showTip(event: PointerEvent, text: string) {
    const element = tip.current;
    if (!element) return;
    element.hidden = false;
    element.textContent = text;
    element.style.left = `${event.clientX}px`;
    element.style.top = `${event.clientY}px`;
  }

  function onPointerDown(event: PointerEvent) {
    const target = event.target as Element | null;
    const lane = target?.closest?.("[data-lane]");
    if (!lane || event.button) return;
    const touch = event.pointerType !== "mouse";
    const minute = minuteAt(lane, event);
    const base: Drag = {
      mode: touch ? "tap" : "create",
      before: list,
      day,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      id: null,
      edge: null,
      anchor: snap(minute),
      minute,
      grab: 0,
      segment: null,
      low: startOf(day),
      high: endOf(day),
    };
    const bar = target?.closest<HTMLElement>("[data-bar]");
    if (!bar) {
      const point = atMinute(day, snap(minute));
      const room = roomAround(list, { start: point, end: point }, null);
      base.low = Math.max(room.low, base.low);
      base.high = Math.min(room.high, base.high);
      drag.current = base;
      return;
    }
    const id = bar.dataset.bar ?? "";
    const segment = segments.find((item) => item.block.id === id);
    if (!segment) return;
    const room = roomOf(segment.block, day);
    const handle = target?.closest<HTMLElement>("[data-handle]");
    const common = { ...base, id, segment, low: room.low, high: room.high };
    if (handle) {
      const edge = handle.dataset.handle === "from" ? "from" : "to";
      drag.current = { ...common, mode: "resize", edge };
    } else if (touch && selected !== id) drag.current = { ...common, mode: "tapbar" };
    else drag.current = { ...common, mode: "move", grab: minute - segment.from };
    if (drag.current.mode !== "tapbar") event.preventDefault();
  }

  function onPointerMove(event: PointerEvent) {
    const current = drag.current;
    if (!current) {
      const target = event.target as Element | null;
      const lane = event.pointerType === "mouse" && target?.closest?.("[data-lane]");
      if (lane && !target?.closest?.("[data-bar]"))
        showTip(event, clockOf(snap(minuteAt(lane, event))));
      else if (tip.current) tip.current.hidden = true;
      return;
    }
    if (current.mode === "tap" || current.mode === "tapbar") return;
    const moved = Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 4;
    if (!current.moved && !moved) return;
    current.moved = true;
    const lane = document.querySelector("[data-lane]");
    if (!lane) return;
    const minute = minuteAt(lane, event);
    const before = current.before;

    if (current.mode === "create") {
      current.id ??= crypto.randomUUID();
      const first = Math.min(current.anchor, snap(minute));
      const last = Math.max(current.anchor, snap(minute));
      const start = Math.max(atMinute(current.day, first), current.low);
      const end = Math.max(
        Math.min(atMinute(current.day, last), current.high),
        start + SNAP_TIME,
      );
      setSelected(current.id);
      setDraft([...before, { id: current.id, start, end, type: null }]);
      showTip(event, `${clockAt(start)}-${clockAt(end)}`);
      return;
    }
    const block = before.find((item) => item.id === current.id);
    if (!block || !current.segment) return;
    let next: Pick<Block, "start" | "end">;
    if (current.mode === "resize") {
      const point = atMinute(current.day, snap(minute));
      next =
        current.edge === "from"
          ? { start: clamp(point, current.low, block.end - SNAP_TIME), end: block.end }
          : {
              start: block.start,
              end: clamp(point, block.start + SNAP_TIME, current.high),
            };
    } else {
      const shift =
        Math.round((minute - current.grab - current.segment.from) / SNAP) *
        SNAP *
        MINUTE;
      const size = block.end - block.start;
      const start = clamp(block.start + shift, current.low, current.high - size);
      next = { start, end: start + size };
    }
    setDraft(
      before.map((item) => (item.id === block.id ? { ...item, ...next } : item)),
    );
    const [shownSegment] = segmentsOn([{ ...block, ...next }], current.day);
    if (shownSegment) showTip(event, rangeText(shownSegment));
  }

  function onPointerUp() {
    const finished = drag.current;
    drag.current = null;
    if (tip.current) tip.current.hidden = true;
    if (!finished) return;
    if (finished.moved && finished.id && draft) {
      const block = draft.find((item) => item.id === finished.id);
      const name =
        finished.mode === "create"
          ? "created"
          : finished.mode === "resize"
            ? "resized"
            : "moved";
      setDraft(null);
      if (block) {
        commit(`${name}, ${blockTitle(block)}`, draft, finished.before);
        select(block.id);
      }
      return;
    }
    setDraft(null);
    if (finished.mode === "tap") createAt(finished.day, finished.minute);
    else if (finished.id && (finished.mode === "tapbar" || finished.mode === "move"))
      select(finished.id);
    else if (finished.id) select(finished.id);
    else deselect();
  }

  function onPointerCancel() {
    drag.current = null;
    setDraft(null);
    if (tip.current) tip.current.hidden = true;
  }

  function onDoubleClick(event: MouseEvent) {
    const target = event.target as Element | null;
    const lane = target?.closest?.("[data-lane]");
    if (!lane || target?.closest?.("[data-bar]") || phone) return;
    createAt(day, minuteAt(lane, event as PointerEvent));
  }

  /* ------------------------------------------------------------ keyboard */

  function onKeyDown(event: KeyboardEvent) {
    const typing = isTyping(event);
    const inPrompt = (event.target as HTMLElement | null)?.dataset?.shell !== undefined;
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "z" &&
      !(typing && inPrompt)
    ) {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (typing) return;
    if (event.key === "Escape") return deselect();
    if (selectedBlock) {
      const delta = { ArrowUp: -SNAP_TIME, ArrowDown: SNAP_TIME }[event.key];
      if (delta) {
        event.preventDefault();
        const room = roomOf(selectedBlock, day);
        const size = selectedBlock.end - selectedBlock.start;
        if (event.shiftKey) {
          const end = clamp(
            selectedBlock.end + delta,
            selectedBlock.start + SNAP_TIME,
            room.high,
          );
          const block = { ...selectedBlock, end };
          commit(`resized, ${blockTitle(block)}`, changeBlock(block.id, { end }));
        } else {
          const start = clamp(selectedBlock.start + delta, room.low, room.high - size);
          const block = { ...selectedBlock, start, end: start + size };
          commit(`moved, ${blockTitle(block)}`, changeBlock(block.id, block));
        }
        return;
      }
      // Holding Backspace in the prompt must not run past the text into a block.
      if ((event.key === "Backspace" || event.key === "Delete") && !event.repeat) {
        event.preventDefault();
        release(selectedBlock);
        return;
      }
    }
    const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (move) {
      event.preventDefault();
      nav.step(move);
    }
  }

  const handlers = React.useRef({
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onDoubleClick,
    onKeyDown,
  });
  handlers.current = {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onDoubleClick,
    onKeyDown,
  };

  React.useEffect(() => {
    const down = (event: PointerEvent) => handlers.current.onPointerDown(event);
    const move = (event: PointerEvent) => handlers.current.onPointerMove(event);
    const up = () => handlers.current.onPointerUp();
    const cancel = () => handlers.current.onPointerCancel();
    const double = (event: MouseEvent) => handlers.current.onDoubleClick(event);
    const key = (event: KeyboardEvent) => handlers.current.onKeyDown(event);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", cancel);
    document.addEventListener("dblclick", double);
    addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", cancel);
      document.removeEventListener("dblclick", double);
      removeEventListener("keydown", key);
    };
  }, []);

  // On a phone, the timeline opens at the time that matters, not at midnight.
  const ready = blocks !== null && now !== null && Boolean(nav.day);
  const more = useMoreBelow(tui, ready);
  React.useEffect(() => {
    if (!ready || !phone || !tui.current) return;
    const lane = tui.current.querySelector<HTMLElement>(".vboard .lane");
    const nowPane = tui.current.querySelector<HTMLElement>(".nowpane");
    if (!lane || !nowPane) return;
    const minute =
      day === today ? minuteOf(now ?? 0) : (segmentsOn(list, day)[0]?.from ?? 480);
    const top =
      lane.getBoundingClientRect().top - tui.current.getBoundingClientRect().top;
    tui.current.scrollTop =
      top +
      tui.current.scrollTop +
      (minute / DAY_END) * lane.offsetHeight -
      nowPane.offsetHeight -
      70;
    // Only when the page opens or the day changes, not on every clock tick.
  }, [ready, phone, nav.day]);

  if (now === null || today === null || !nav.day || blocks === null)
    return (
      <div className="desk">
        <p className="loading">
          {agenda.isError ? "agenda: can't reach the server" : "loading…"}
        </p>
      </div>
    );

  /* ------------------------------------------------------------ screens */

  const status = statusAt(shown, now);

  function nowPane() {
    const head = (
      <>
        <h2>right now</h2>
        <div className="state">
          <span>
            <StatusLine status={status} />
          </span>
          <span className="side">
            {clockAt(now ?? 0)}
            {agenda.data?.updatedAt
              ? ` · updated at ${clockAt(agenda.data.updatedAt)}`
              : ""}
          </span>
        </div>
      </>
    );
    const moment = now ?? 0;
    const block = status.block;
    if (!block)
      return (
        <>
          {head}
          <div className="group">
            <span>got busy? for</span>
            {[30, 60, 120].map((size) => (
              <button
                key={size}
                type="button"
                className="btn"
                onClick={() =>
                  commit(
                    `busy until ${clockAt(moment + size * MINUTE)}`,
                    addBusy(list, { start: moment, end: moment + size * MINUTE }, null),
                  )
                }
              >
                {size < 60 ? `${size}m` : `${size / 60}h`}
              </button>
            ))}
          </div>
        </>
      );
    const first = (Math.floor(minuteOf(moment) / 30) + 1) * 30;
    const times = [first, first + 30, first + 60]
      .map((minute) => atMinute(dayOf(moment), minute))
      .filter((time) => time < block.end);
    return (
      <>
        {head}
        <div className="group">
          <span>finished early? free from</span>
          <button
            type="button"
            className="btn main"
            onClick={() =>
              commit(`free from ${clockAt(moment)}`, freeFrom(list, moment))
            }
          >
            now
          </button>
          {times.map((time) => (
            <button
              key={time}
              type="button"
              className="btn"
              onClick={() => commit(`free from ${clockAt(time)}`, freeFrom(list, time))}
            >
              {clockAt(time)}
            </button>
          ))}
        </div>
        <div className="group">
          <span>running late? add</span>
          {[15, 30, 60].map((size) => (
            <button
              key={size}
              type="button"
              className="btn"
              onClick={() => {
                const end = block.end + size * MINUTE;
                commit(
                  `running late, ${blockName(block)} until ${clockAt(end)}`,
                  extendTo(list, block.id, end),
                );
              }}
            >
              +{size < 60 ? `${size}m` : "1h"}
            </button>
          ))}
        </div>
      </>
    );
  }

  function repeatSection(label: string) {
    if (!repeat)
      return (
        <section>
          <button
            type="button"
            className="btn"
            style={{ width: "100%" }}
            onClick={() =>
              setRepeat({ days: new Set([(weekIndex(day) + 6) % 7]), weeks: 1 })
            }
          >
            {label}
          </button>
        </section>
      );
    const plan = repeat;
    return (
      <section>
        <p className="cap">{label}</p>
        <div className="dayrow">
          {WEEKDAYS.map((name, index) => (
            <button
              key={name}
              type="button"
              className="btn"
              aria-pressed={plan.days.has(index)}
              onClick={() => {
                const days = new Set(plan.days);
                if (days.has(index)) days.delete(index);
                else days.add(index);
                setRepeat({ ...plan, days });
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="repeatline">
          <span>for</span>
          <select
            aria-label="For how many weeks"
            value={plan.weeks}
            onChange={(event) =>
              setRepeat({ ...plan, weeks: Number(event.target.value) })
            }
          >
            {[1, 2, 3, 4, 6, 8].map((weeks) => (
              <option key={weeks} value={weeks}>
                {count(weeks, "week")}
              </option>
            ))}
          </select>
        </div>
        <div className="row" style={{ marginTop: 6 }}>
          <button
            type="button"
            className="btn main"
            style={{ flex: 1 }}
            onClick={() => applyRepeat(plan)}
          >
            apply
          </button>
          <button type="button" className="btn" onClick={() => setRepeat(null)}>
            cancel
          </button>
        </div>
      </section>
    );
  }

  function timeRow(block: Block, edge: "from" | "to", label: string) {
    const value = clockOf(edge === "from" ? minuteOf(block.start) : endMinuteOf(block));
    const onDay = edge === "from" ? dayOf(block.start) : endDayOf(block);
    const crosses = dayOf(block.start) !== endDayOf(block);
    const nudge = (delta: number) => {
      const start = edge === "from" ? block.start + delta : block.start;
      const end = edge === "to" ? block.end + delta : block.end;
      setTimes(block, start, end, `resized, ${blockTitle({ ...block, start, end })}`);
    };
    return (
      <label className="time">
        <span className="dim">{label}</span>
        <input
          key={`${block.id}-${edge}-${value}`}
          type="time"
          step="300"
          defaultValue={value}
          aria-label={label}
          onBlur={(event) => {
            if (event.target.value && event.target.value !== value)
              setClock(block, edge, event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <button
          type="button"
          className="btn"
          aria-label="15 minutes less"
          onClick={() => nudge(-SNAP_TIME)}
        >
          -15
        </button>
        <button
          type="button"
          className="btn"
          aria-label="15 minutes more"
          onClick={() => nudge(SNAP_TIME)}
        >
          +15
        </button>
        {crosses ? <em>{dayTitle(onDay)}</em> : null}
      </label>
    );
  }

  function blockPanel(block: Block) {
    const types: Array<[BlockType | null, string, string]> = [
      [null, "busy", "busy"],
      ...blockTypes.map((key): [BlockType, string, string] => [
        key,
        BLOCK_TYPES[key].label,
        key,
      ]),
    ];
    return (
      <>
        <h3>{blockTitle(block)}</h3>
        <section className="times">
          {timeRow(block, "from", "start")}
          {timeRow(block, "to", "end")}
          {error ? <p className="error">{error}</p> : null}
        </section>
        <section>
          <p className="cap">type</p>
          <div className="types">
            {types.map(([key, label, swatch]) => (
              <button
                key={label}
                type="button"
                className="btn"
                aria-pressed={block.type === key}
                onClick={() => setType(block, key)}
              >
                <i className={swatch} />
                {label}
              </button>
            ))}
          </div>
        </section>
        {repeatSection("copy to other days")}
        <section className="row">
          <button
            type="button"
            className="btn danger"
            style={{ flex: 1 }}
            onClick={() => release(block)}
          >
            delete block
          </button>
          <button type="button" className="btn" onClick={deselect}>
            done
          </button>
        </section>
      </>
    );
  }

  function dayPanel() {
    const hasBlocks = segments.length > 0;
    return (
      <>
        <section>
          {hasBlocks ? (
            <p className="cap">{count(segments.length, "busy block")}</p>
          ) : (
            <p className="free-note">free all day</p>
          )}
        </section>
        <section className="row">
          <button
            type="button"
            className="btn main"
            style={{ flex: 1 }}
            disabled={!freeOn(list, day).length}
            onClick={addBlock}
          >
            + add block
          </button>
        </section>
        <section className="row">
          <button
            type="button"
            className="btn"
            style={{ flex: 1 }}
            onClick={() => {
              deselect();
              commit(
                `busy all day, ${dayTitle(day)}`,
                addBusy(
                  clearRange(list, startOf(day), endOf(day)),
                  { start: startOf(day), end: endOf(day) },
                  null,
                ),
              );
            }}
          >
            busy all day
          </button>
          <button
            type="button"
            className="btn"
            style={{ flex: 1 }}
            disabled={!hasBlocks}
            onClick={() => {
              deselect();
              commit(
                `free all day, ${dayTitle(day)}`,
                clearRange(list, startOf(day), endOf(day)),
              );
            }}
          >
            free all day
          </button>
        </section>
        {hasBlocks ? repeatSection("copy to other days") : null}
      </>
    );
  }

  const hints: Array<[string, string]> = selectedBlock
    ? [
        ["drag", "move"],
        ["edges", "resize"],
        ["↑↓", "move 15min"],
        ["⇧↑↓", "change end"],
        ["⌫", "delete"],
        ["esc", "done"],
      ]
    : [
        ["drag on the day", "add a block"],
        ["click a block", "edit it"],
        ["←→", "change day"],
      ];

  return (
    <div className="desk">
      <Clock now={now} />
      <section className="window app" aria-label="Agenda, admin">
        <TitleBar>salles — agenda --edit ◂ -zsh</TitleBar>
        <main className="tui" ref={tui}>
          <section className="pane nowpane" aria-label="Right now">
            {nowPane()}
          </section>
          <section className="pane daypane" aria-label="The day">
            <h2>what people see</h2>
            <div className="dayhead-app">
              <strong>
                {day === today ? "today, " : ""}
                {dayTitle(day)}
              </strong>
              <span className="row">
                <button
                  type="button"
                  className="btn"
                  aria-label="Previous day"
                  onClick={() => nav.step(-1)}
                >
                  &larr;
                </button>
                <button type="button" className="btn" onClick={() => nav.go(today)}>
                  today
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-label="Next day"
                  onClick={() => nav.step(1)}
                >
                  &rarr;
                </button>
                <button
                  type="button"
                  className="btn"
                  aria-expanded={calendar.open}
                  onClick={toggleMonth}
                >
                  month
                </button>
              </span>
            </div>
            <div className="dayscroll">
              {calendar.open ? (
                <MonthGrid
                  month={calendar.month}
                  selected={day}
                  today={today}
                  blocks={shown}
                  onPick={(picked) => {
                    setCalendar((current) => ({ ...current, open: false }));
                    nav.go(picked);
                  }}
                  onMonth={(delta) =>
                    setCalendar((current) => ({
                      ...current,
                      month: shiftMonth(current.month, delta),
                    }))
                  }
                />
              ) : null}
              <div className="vboard edit">
                <Hours />
                <div className="lane" data-lane="">
                  {freeOn(shown, day).map((slot) => (
                    <FreeBar key={slot.from} slot={slot} day={day} now={now} />
                  ))}
                  {segments.map((segment) => (
                    <div
                      key={segment.block.id}
                      className={`vbar ebar ${laneOf(segment.block)} ${
                        selected === segment.block.id ? "selected" : ""
                      } ${isPast(segment, day, now) ? "past" : ""}`}
                      data-bar={segment.block.id}
                      title={`${rangeText(segment)} ${blockName(segment.block)}`}
                      style={slotStyle(segment)}
                    >
                      {segment.cutStart ? null : (
                        <i className="grip" data-handle="from" />
                      )}
                      <span>
                        {rangeText(segment)} {blockName(segment.block)}
                      </span>
                      {segment.cutEnd ? null : <i className="grip" data-handle="to" />}
                    </div>
                  ))}
                </div>
                <NowLine day={day} now={now} />
              </div>
            </div>
          </section>
          <div className="sidecol">
            <section className={`pane detail ${selectedBlock ? "floating" : ""}`}>
              <h2>{selectedBlock ? "edit block" : "this day"}</h2>
              <div className="detail-body">
                {selectedBlock ? blockPanel(selectedBlock) : dayPanel()}
              </div>
            </section>
            <section className="pane logpane" aria-label="History">
              <h2>history</h2>
              <ol>
                {log.slice(0, 8).map((line, index) => (
                  <li key={`${line}-${index}`}>{line}</li>
                ))}
              </ol>
            </section>
          </div>
          <ScrollHint scroller={tui} more={more} />
        </main>
        <section className="console" aria-label="Command line">
          <ShellOutput shell={shell} />
          <ShellPrompt shell={shell} />
        </section>
        <footer className="hints">
          {phone ? (
            <span>
              {selectedBlock
                ? "drag the handles to resize"
                : "tap the day to add a block"}
            </span>
          ) : (
            hints.map(([key, does]) => (
              <span key={key}>
                <b>{key}</b> {does}
              </span>
            ))
          )}
          <span className="push">
            {saving === "idle" ? null : (
              <span className={`saving ${saving === "failed" ? "bad" : ""}`}>
                {saving === "failed" ? "not saved" : "saving…"}
              </span>
            )}
            <button type="button" disabled={!undoStack.length} onClick={undo}>
              undo
            </button>
            <button type="button" disabled={!redoStack.length} onClick={redo}>
              redo
            </button>
          </span>
        </footer>
      </section>
      <p className="foot">
        <Link href="/security">security</Link>
        <button type="button" onClick={() => logout.mutate()}>
          sign out
        </button>
      </p>
      <div className="tip" ref={tip} hidden />
    </div>
  );
}
