/** The command line's words for days, times and durations. */
import {
  DAY_END,
  addDays,
  atMinute,
  inCalendar,
  minuteOf,
  weekIndex,
  type Day,
} from "./calendar";
import { plain } from "./language";

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];
const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** Portuguese works too, accents or not: "sex", "sábado", "dezembro". */
const PT_WEEKDAYS = [
  "domingo",
  "segunda",
  "terca",
  "quarta",
  "quinta",
  "sexta",
  "sabado",
];
const PT_MONTHS = [
  "janeiro",
  "fevereiro",
  "marco",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

const find = (names: string[], word: string) =>
  word.length >= 3 ? names.findIndex((name) => name.startsWith(word)) : -1;

const nameIndex = (names: string[], word: string) => {
  const english = find(names, word);
  if (english >= 0) return english;
  return find(names === WEEKDAYS ? PT_WEEKDAYS : PT_MONTHS, word);
};

const pad = (value: number) => String(value).padStart(2, "0");

function isRealDate(day: Day): boolean {
  const time = Date.parse(`${day}T12:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === day;
}

/** A month and day: in the year given, or else the one on the calendar. */
function dateFrom(month: number, date: number, today: Day, given?: number): Day | null {
  if (given) {
    const day = `${given}-${pad(month)}-${pad(date)}`;
    return isRealDate(day) ? day : null;
  }
  const year = Number(today.slice(0, 4));
  const options = [year, year + 1]
    .map((value) => `${value}-${pad(month)}-${pad(date)}`)
    .filter(isRealDate);
  return options.find((day) => inCalendar(day, today)) ?? options[0] ?? null;
}

/** Reads a day: today, tomorrow, fri, 27/11, 27.11, 27/11/2026, nov 27, 27 nov, +2. */
export function parseDay(text: string, today: Day, base: Day = today): Day | null {
  const words = plain(text)
    .replaceAll(",", " ")
    .split(/\s+/)
    .filter((word) => word && word !== "de");
  if (words.length > 1 && nameIndex(WEEKDAYS, words[0] ?? "") >= 0) words.shift();
  if (words.length === 2) {
    const [first = "", second = ""] = words;
    const inFirst = nameIndex(MONTHS, first);
    const month = inFirst >= 0 ? inFirst : nameIndex(MONTHS, second);
    const number = Number(inFirst >= 0 ? second : first);
    return month >= 0 && Number.isInteger(number)
      ? dateFrom(month + 1, number, today)
      : null;
  }
  if (words.length !== 1) return null;
  const word = words[0] ?? "";
  if (word === "today" || word === "hoje") return today;
  if (word === "tomorrow" || word === "amanha") return addDays(today, 1);
  if (word === "yesterday" || word === "ontem") return addDays(today, -1);
  if (/^[+-]\d+$/.test(word)) return addDays(base, Number(word));
  if (/^\d{4}-\d{2}-\d{2}$/.test(word)) return isRealDate(word) ? word : null;
  // Day first, as in 27/11. Month first only when that can't be a date, as in 11/27.
  const numeric = /^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}))?$/.exec(word);
  if (numeric) {
    const [first, second] = [Number(numeric[1]), Number(numeric[2])];
    const year = numeric[3] ? Number(numeric[3]) : undefined;
    return dateFrom(second, first, today, year) ?? dateFrom(first, second, today, year);
  }
  const weekday = nameIndex(WEEKDAYS, word);
  return weekday < 0 ? null : addDays(today, (weekday - weekIndex(today) + 7) % 7);
}

/** Reads a time, in minutes: 11, 11:30, 1130, 14h, 14h30, 9am, 5:30pm, now. */
export function parseClock(text: string, now: number): number | null {
  if (text === "now" || text === "agora") return minuteOf(now);
  const match = /^(\d{1,2})(?:h(\d{2})?|:?(\d{2}))?(am|pm)?$/.exec(text);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] ?? match[3] ?? 0);
  if (match[4] && text.includes("h")) return null;
  if (minutes > 59) return null;
  if (match[4]) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (match[4] === "pm" ? 12 : 0);
  }
  if (hours === 24 && !minutes) return DAY_END;
  return hours > 23 ? null : hours * 60 + minutes;
}

export type Clocks = { from: number; to: number };

/** Reads a range: 14-16, 14:00-15:30, 9am-5pm. 23:59 is the end of the day. */
export function parseRange(text: string, now: number): Clocks | null {
  const parts = text.split("-");
  if (parts.length !== 2) return null;
  const from = parseClock(parts[0] ?? "", now);
  const to = parseClock(parts[1] ?? "", now);
  if (from === null || to === null) return null;
  return { from, to: to === DAY_END - 1 ? DAY_END : to };
}

/** Reads a duration, in minutes: 30, 30m, 1h, 1h30, 1.5h. */
export function parseDuration(text: string): number | null {
  const match = /^(?:(\d+(?:\.\d+)?)h)?(?:(\d+)(?:m|min)?)?$/.exec(text);
  if (!text || !match) return null;
  const total = Math.round(Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0));
  return total > 0 ? total : null;
}

/** Splits a range from the other words. "14 to 16" and "14 - 16" count as 14-16. */
export function takeRange(words: string[], now: number) {
  const tokens = words
    .join(" ")
    .replace(/\s+(?:-|to)\s+/g, "-")
    .split(" ")
    .filter(Boolean);
  const index = tokens.findIndex((token) => parseRange(token, now));
  if (index < 0) return { range: null, rest: tokens };
  return {
    range: parseRange(tokens[index] ?? "", now),
    rest: tokens.filter((_, at) => at !== index),
  };
}

/** A range on a day. An end at or before the start is the next morning: 22-06. */
export function spanOn(day: Day, range: Clocks) {
  const start = atMinute(day, range.from);
  const end = range.to > range.from ? day : addDays(day, 1);
  return { start, end: atMinute(end, range.to) };
}

/** A moment written as a time and maybe a day, in either order: "fri 22:00", "6 sat". */
function readMoment(text: string, today: Day, base: Day, now: number) {
  const tokens = text.split(/\s+/).filter(Boolean);
  // The last token that reads as a time: in "nov 20 22", 20 is the date.
  let index = -1;
  for (let at = tokens.length - 1; at >= 0; at -= 1)
    if (parseClock(tokens[at] ?? "", now) !== null) {
      index = at;
      break;
    }
  if (index < 0) return null;
  const minute = parseClock(tokens[index] ?? "", now) ?? 0;
  const words = tokens.filter((_, at) => at !== index);
  const day = words.length ? parseDay(words.join(" "), today, base) : null;
  if (words.length && !day) return null;
  return { day, minute: minute === DAY_END - 1 ? DAY_END : minute };
}

/**
 * Reads when something happens, in instants:
 * "14-16" and "14-16 fri" are on one day, the day on screen unless one is given;
 * "22-6 fri" crosses midnight, because the end comes before the start;
 * "fri 22:00 to sat 14:00" gives each end its own day.
 */
export function parseSpan(words: string[], today: Day, base: Day, now: number) {
  const sides = words.join(" ").split(/\s+(?:to|-|–|→)\s+/);
  if (sides.length === 2) {
    const left = readMoment(sides[0] ?? "", today, base, now);
    const right = readMoment(sides[1] ?? "", today, base, now);
    if (left && right && (left.day || right.day)) {
      const startDay = left.day ?? base;
      const start = atMinute(startDay, left.minute);
      let end = atMinute(right.day ?? startDay, right.minute);
      if (end <= start && !right.day)
        end = atMinute(addDays(startDay, 1), right.minute);
      return { start, end, day: startDay };
    }
  }
  const { range, rest } = takeRange(words, now);
  if (!range) return null;
  const day = rest.length ? parseDay(rest.join(" "), today, base) : base;
  return day ? { ...spanOn(day, range), day } : null;
}
