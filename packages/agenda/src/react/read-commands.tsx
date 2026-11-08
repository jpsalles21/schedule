"use client";

import type { ReactNode } from "react";
import {
  addDays,
  clockAt,
  dayTitle,
  inCalendar,
  mondayOf,
  type Day,
} from "../calendar";
import { DAY_WORDS } from "../complete";
import { parseDay } from "../parse";
import {
  blockName,
  count,
  freeOn,
  laneOf,
  nextFreeText,
  rangeText,
  segmentsOn,
  slotDuration,
  statusAt,
  type Block,
  type Slot,
} from "../rules";
import { StatusLine } from "./board";
import type { Commands, Output, Shell } from "./shell";

export type HelpRow = {
  use: string;
  does: string;
  /** Text to leave in the prompt. Without it, clicking runs the command. */
  fill?: string;
};

export const READ_HELP: HelpRow[] = [
  { use: "now", does: "free or busy right now" },
  { use: "when", does: "the next free slot" },
  { use: "week", does: "the whole week, day by day" },
  { use: "free", does: "free slots on this day" },
  { use: "busy", does: "busy blocks on this day" },
  { use: "today", does: "go to today" },
  { use: "tomorrow", does: "go to tomorrow" },
  { use: "prev", does: "the day before" },
  { use: "next", does: "the day after" },
  { use: "day <day>", does: "fri, 27/11, nov 27, +2", fill: "day " },
  { use: "month", does: "show or hide the calendar" },
  { use: "date", does: "the date, time and time zone here" },
  { use: "history", does: "the commands you ran" },
  { use: "clear", does: "clear this output" },
  { use: "help", does: "list the commands" },
];

export const Bad = ({ children }: { children: ReactNode }) => (
  <span className="bad">{children}</span>
);

function SlotLine({ slot, name, lane }: { slot: Slot; name?: string; lane: string }) {
  return (
    <span className={`ink-${lane}`}>
      {rangeText(slot)}
      {"  "}
      {slotDuration(slot).padEnd(6)}
      {name}
    </span>
  );
}

export function listFree(blocks: Block[], day: Day): ReactNode[] {
  const slots = freeOn(blocks, day);
  if (!slots.length) return [`${dayTitle(day)}: no free time`];
  return [
    `${dayTitle(day)}: ${count(slots.length, "free slot")}`,
    ...slots.map((slot) => <SlotLine slot={slot} lane="free" />),
  ];
}

export function listBusy(blocks: Block[], day: Day): ReactNode[] {
  const segments = segmentsOn(blocks, day);
  if (!segments.length) return [`${dayTitle(day)}: free all day`];
  return [
    `${dayTitle(day)}: ${count(segments.length, "busy block")}`,
    ...segments.map((segment) => (
      <SlotLine
        slot={segment}
        lane={laneOf(segment.block)}
        name={blockName(segment.block)}
      />
    )),
  ];
}

/** Each day of the week, with its busy blocks. Clicking a day opens it. */
function weekLines(blocks: Block[], day: Day, today: Day, go: (day: Day) => void) {
  const monday = mondayOf(day);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  return [
    <div className="weekgrid">
      {days.map((item) => {
        const segments = segmentsOn(blocks, item);
        return (
          <span key={item} className="weekrow">
            <button
              type="button"
              className="cmdlink"
              aria-current={item === today ? "date" : undefined}
              onClick={() => go(item)}
            >
              {dayTitle(item)}
            </button>
            <span>
              {segments.length ? (
                segments.map((segment, index) => (
                  <span key={segment.block.id}>
                    {index ? ", " : ""}
                    <span className={`ink-${laneOf(segment.block)}`}>
                      {rangeText(segment)}
                      {segment.block.type ? ` ${blockName(segment.block)}` : ""}
                    </span>
                  </span>
                ))
              ) : (
                <span className="ink-free">free all day</span>
              )}
            </span>
          </span>
        );
      })}
    </div>,
  ];
}

function zoneText(now: number): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "shortOffset" })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  return `${zone}${offset ? ` (${offset})` : ""}`;
}

export function HelpGrid({ rows, shell }: { rows: HelpRow[]; shell: Shell }) {
  return (
    <div className="helpgrid">
      {rows.map((row) => (
        <span key={row.use} className="helprow">
          <button
            type="button"
            className="cmdlink"
            onClick={() =>
              row.fill === undefined ? shell.run(row.use) : shell.fill(row.fill)
            }
          >
            {row.use}
          </button>
          <span className="dim">{row.does}</span>
        </span>
      ))}
      <span className="helpkeys dim">
        tab completes · → takes the suggestion · ↑↓ history · !! runs the last one ·
        ctrl+c cancels
      </span>
    </div>
  );
}

/** The commands that only read, the same on the site and the admin. */
export function readCommands({
  blocks,
  now,
  day,
  today,
  go,
  toggleMonth,
  help,
  shell,
}: {
  blocks: Block[];
  now: number;
  day: Day;
  today: Day;
  go: (day: Day) => void;
  toggleMonth: () => void;
  help: HelpRow[];
  shell: () => Shell;
}): {
  commands: Commands;
  fallback: (words: string[]) => Output | null;
  complete: (words: string[]) => string[];
  suggest: (name: string) => string | null;
} {
  const goTo = (target: Day): Output => {
    if (!inCalendar(target, today))
      return [<Bad>agenda: {dayTitle(target)} is not on the calendar</Bad>];
    go(target);
  };
  const helpLines = () => [<HelpGrid rows={help} shell={shell()} />];
  const readOnly = () => [<Bad>agenda: this terminal is read-only</Bad>];
  return {
    commands: {
      help: helpLines,
      now: () => {
        const status = statusAt(blocks, now);
        return [
          <StatusLine status={status} />,
          ...(status.free ? [] : [nextFreeText(blocks, now)]),
        ];
      },
      when: () => [nextFreeText(blocks, now)],
      week: () => weekLines(blocks, day, today, go),
      date: () => [`${dayTitle(today)} ${clockAt(now)} · ${zoneText(now)}`],
      whoami: () => ["salles"],
      history: () => {
        const lines = shell().history().slice(-20);
        if (!lines.length) return ["no commands yet"];
        return lines.map((line, index) => (
          <span>
            <span className="dim">{String(index + 1).padStart(3)} </span>
            <button
              type="button"
              className="cmdlink"
              onClick={() => shell().fill(line)}
            >
              {line}
            </button>
          </span>
        ));
      },
      free: (args) => (args.length ? readOnly() : listFree(blocks, day)),
      busy: (args) => (args.length ? readOnly() : listBusy(blocks, day)),
      ls: () => listBusy(blocks, day),
      today: () => goTo(today),
      tomorrow: () => goTo(addDays(today, 1)),
      yesterday: () => goTo(addDays(today, -1)),
      next: () => goTo(addDays(day, 1)),
      prev: () => goTo(addDays(day, -1)),
      day: (args) => {
        if (!args.length)
          return [
            <span className="dim">usage: day &lt;day&gt;</span>,
            <span className="dim"> day fri · day 27/11 · day nov 27 · day +2</span>,
          ];
        const target = parseDay(args.join(" "), today, day);
        return target
          ? goTo(target)
          : [<Bad>agenda: can&apos;t read that date: {args.join(" ")}</Bad>];
      },
      month: () => toggleMonth(),
      clear: () => undefined,
    },
    fallback: (words) => {
      const target = parseDay(words.join(" "), today, day);
      return target ? (goTo(target) ?? undefined) : null;
    },
    complete: (words) => (words[0] === "day" && words.length === 1 ? DAY_WORDS : []),
    suggest: (name) => (name === "day" ? "tomorrow" : null),
  };
}
