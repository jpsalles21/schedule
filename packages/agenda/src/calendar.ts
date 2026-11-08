/**
 * Days and times in the viewer's own time zone. Blocks are instants, so a "day"
 * only exists on a device: the same block can sit on different days for different
 * people. Everything here reads the device's zone through `Date`.
 */

import { LOCALES, PT_MONTHS, PT_WEEKDAYS, type Language } from "./language";

/** A calendar day on this device, as YYYY-MM-DD. */
export type Day = string;

export const MINUTE = 60_000;
/** The end of a day, in minutes. Shown as 23:59. */
export const DAY_END = 1440;

/** How far the calendar goes from today. The API sends this window, with a margin. */
export const PAST_DAYS = 60;
export const FUTURE_DAYS = 365;

const pad = (value: number) => String(value).padStart(2, "0");

function split(day: Day): [number, number, number] {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  return [year, month, date];
}

export function dayOf(time: number): Day {
  const date = new Date(time);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The instant of a clock time on a day. Minute 1440 is the next day's midnight. */
export function atMinute(day: Day, minute: number): number {
  const [year, month, date] = split(day);
  return new Date(year, month - 1, date, 0, minute).getTime();
}

export const startOf = (day: Day) => atMinute(day, 0);
export const endOf = (day: Day) => atMinute(day, DAY_END);

export function addDays(day: Day, days: number): Day {
  const [year, month, date] = split(day);
  return dayOf(new Date(year, month - 1, date + days, 12).getTime());
}

export const minuteOf = (time: number) => {
  const date = new Date(time);
  return date.getHours() * 60 + date.getMinutes();
};

export const floorToMinute = (time: number) => Math.floor(time / MINUTE) * MINUTE;

export function inCalendar(day: Day, today: Day): boolean {
  return addDays(today, -PAST_DAYS) <= day && day <= addDays(today, FUTURE_DAYS);
}

/* Text. Days are formatted at noon, away from any midnight that a zone skips. */

const noon = (day: Day) => atMinute(day, 720);
const format = (
  time: number,
  options: Intl.DateTimeFormatOptions,
  language: Language = "en",
) => new Intl.DateTimeFormat(LOCALES[language], options).format(time);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Friday · Sexta-feira */
export const weekdayName = (day: Day, language: Language = "en") =>
  capital(format(noon(day), { weekday: "long" }, language));

/** Fri · sex */
export const weekdayShort = (day: Day, language: Language = "en") =>
  language === "pt"
    ? (PT_WEEKDAYS[weekIndex(day)] ?? "")
    : format(noon(day), { weekday: "short" });

/** November 20 · 20 de novembro */
export const monthDay = (day: Day, language: Language = "en") =>
  format(noon(day), { month: "long", day: "numeric" }, language);

/** November 2026 · novembro de 2026 */
export const monthTitle = (day: Day, language: Language = "en") =>
  format(noon(day), { month: "long", year: "numeric" }, language);

/** Fri Nov 20 · sex 20 nov */
export function dayTitle(day: Day, language: Language = "en"): string {
  const [, month, date] = split(day);
  if (language === "pt")
    return `${weekdayShort(day, "pt")} ${date} ${PT_MONTHS[month - 1]}`;
  return `${weekdayShort(day)} ${format(noon(day), { month: "short" })} ${date}`;
}

/** Fri 20 */
export const dayLabel = (day: Day) => `${weekdayShort(day)} ${split(day)[2]}`;

export const dayNumber = (day: Day) => split(day)[2];

/** Sunday is 0. */
export const weekIndex = (day: Day) => new Date(noon(day)).getDay();

/** A time of day. The end of the day reads 23:59, the last minute people can see. */
export function clockOf(minute: number): string {
  const shown = Math.min(minute, DAY_END - 1);
  return `${pad(Math.floor(shown / 60))}:${pad(shown % 60)}`;
}

export const clockAt = (time: number) => clockOf(minuteOf(time));

/** The month of a day, as YYYY-MM. */
export const monthOf = (day: Day) => day.slice(0, 7);

export function shiftMonth(month: string, delta: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return dayOf(new Date(year, number - 1 + delta, 1, 12).getTime()).slice(0, 7);
}

/** The cells of a month grid, Monday first: blanks, then every day. */
export function monthCells(month: string): Array<Day | null> {
  const first = `${month}-01`;
  const cells: Array<Day | null> = Array.from(
    { length: (weekIndex(first) + 6) % 7 },
    () => null,
  );
  for (let day = first; monthOf(day) === month; day = addDays(day, 1)) cells.push(day);
  return cells;
}

/** The Monday of a day's week. */
export const mondayOf = (day: Day) => addDays(day, -((weekIndex(day) + 6) % 7));
