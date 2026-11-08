import { expect, test } from "vitest";
import {
  atMinute,
  parseClock,
  parseDay,
  parseDuration,
  parseRange,
  parseSpan,
  spanOn,
  takeRange,
} from "../src";

const TODAY = "2026-11-20"; // A Friday.
const NOW = atMinute(TODAY, 640); // 10:40

test.each([
  ["today", "2026-11-20"],
  ["tomorrow", "2026-11-21"],
  ["yesterday", "2026-11-19"],
  ["fri", "2026-11-20"],
  ["mon", "2026-11-23"],
  ["Monday", "2026-11-23"],
  ["nov 24", "2026-11-24"],
  ["24 nov", "2026-11-24"],
  ["november 24", "2026-11-24"],
  ["fri nov 20", "2026-11-20"],
  ["11/24", "2026-11-24"],
  ["2026-12-25", "2026-12-25"],
  ["+2", "2026-11-22"],
  ["-2", "2026-11-18"],
  ["jan 1", "2027-01-01"],
  ["27/11", "2026-11-27"],
  ["27.11", "2026-11-27"],
  ["27/11/2026", "2026-11-27"],
  ["5/1", "2027-01-05"],
  ["31/12", "2026-12-31"],
  ["27 november", "2026-11-27"],
  ["fri 27/11", "2026-11-27"],
  ["hoje", "2026-11-20"],
  ["amanhã", "2026-11-21"],
  ["ontem", "2026-11-19"],
  ["sex", "2026-11-20"],
  ["sábado", "2026-11-21"],
  ["seg", "2026-11-23"],
  ["27 de novembro", "2026-11-27"],
  ["27 dez", "2026-12-27"],
  ["5 de janeiro", "2027-01-05"],
])("reads the day %s", (text, day) => {
  expect(parseDay(text, TODAY)).toBe(day);
});

test.each([
  "foo",
  "feb 30",
  "2026-02-30",
  "13/40",
  "31/02",
  "27/11/26",
  "mo",
  "free day",
])("does not read the day %s", (text) => {
  expect(parseDay(text, TODAY)).toBeNull();
});

test("relative days start from the day on screen", () => {
  expect(parseDay("+2", TODAY, "2026-12-25")).toBe("2026-12-27");
});

test.each([
  ["11", 660],
  ["11:30", 690],
  ["1130", 690],
  ["930", 570],
  ["9am", 540],
  ["12am", 0],
  ["12pm", 720],
  ["5:30pm", 1050],
  ["24", 1440],
  ["now", 640],
  ["14h", 840],
  ["14h30", 870],
  ["9h", 540],
])("reads the time %s", (text, minute) => {
  expect(parseClock(text, NOW)).toBe(minute);
});

test.each(["25", "10:99", "13pm", "abc", "", "14h99", "9ham", "25h"])(
  "does not read the time %s",
  (text) => {
    expect(parseClock(text, NOW)).toBeNull();
  },
);

test("reads ranges, and 23:59 means the end of the day", () => {
  expect(parseRange("14-16", NOW)).toEqual({ from: 840, to: 960 });
  expect(parseRange("9am-5pm", NOW)).toEqual({ from: 540, to: 1020 });
  expect(parseRange("18-23:59", NOW)).toEqual({ from: 1080, to: 1440 });
  expect(parseRange("2026-11-24", NOW)).toBeNull();
  expect(parseRange("14", NOW)).toBeNull();
});

test.each([
  ["30", 30],
  ["30m", 30],
  ["30min", 30],
  ["1h", 60],
  ["1h30", 90],
  ["1.5h", 90],
  ["90m", 90],
])("reads the duration %s", (text, minutes) => {
  expect(parseDuration(text)).toBe(minutes);
});

test.each(["", "abc", "0", "h"])("does not read the duration %s", (text) => {
  expect(parseDuration(text)).toBeNull();
});

test("finds a range among other words, however it is written", () => {
  expect(takeRange(["nov", "27", "7-13"], NOW).range).toEqual({ from: 420, to: 780 });
  expect(takeRange(["nov", "27", "7-13"], NOW).rest).toEqual(["nov", "27"]);
  expect(takeRange(["14", "to", "16"], NOW).range).toEqual({ from: 840, to: 960 });
  expect(takeRange(["14", "-", "16", "mon"], NOW).rest).toEqual(["mon"]);
  expect(takeRange(["2026-11-24"], NOW).range).toBeNull();
});

test("an end before the start is the next morning", () => {
  expect(spanOn(TODAY, { from: 1320, to: 360 })).toEqual({
    start: atMinute(TODAY, 1320),
    end: atMinute("2026-11-21", 360),
  });
  expect(spanOn(TODAY, { from: 840, to: 960 })).toEqual({
    start: atMinute(TODAY, 840),
    end: atMinute(TODAY, 960),
  });
});

test.each([
  ["14-16", "2026-11-20", 840, "2026-11-20", 960],
  ["14 to 16", "2026-11-20", 840, "2026-11-20", 960],
  ["14-16 mon", "2026-11-23", 840, "2026-11-23", 960],
  ["mon 14-16", "2026-11-23", 840, "2026-11-23", 960],
  ["22-6", "2026-11-20", 1320, "2026-11-21", 360],
  ["22-6 mon", "2026-11-23", 1320, "2026-11-24", 360],
  ["fri 22:00 to sat 14:00", "2026-11-20", 1320, "2026-11-21", 840],
  ["nov 27 22 to nov 28 6", "2026-11-27", 1320, "2026-11-28", 360],
  ["sat 9 - sun 18", "2026-11-21", 540, "2026-11-22", 1080],
  ["22:00 to sat 6", "2026-11-20", 1320, "2026-11-21", 360],
  ["sat 22 to 23:59", "2026-11-21", 1320, "2026-11-22", 0],
  ["14-16 27/11", "2026-11-27", 840, "2026-11-27", 960],
  ["27/11 14-16", "2026-11-27", 840, "2026-11-27", 960],
  ["14h-16h30 27/11", "2026-11-27", 840, "2026-11-27", 990],
  ["22-6 27/11", "2026-11-27", 1320, "2026-11-28", 360],
  ["27/11 22h to 28/11 6h", "2026-11-27", 1320, "2026-11-28", 360],
  ["27 nov 22:00 to 29 nov 8", "2026-11-27", 1320, "2026-11-29", 480],
])("reads when %s happens", (text, startDay, from, endDay, to) => {
  const span = parseSpan(text.split(" "), TODAY, TODAY, NOW);
  expect(span).toMatchObject({
    start: atMinute(startDay, from),
    end: atMinute(endDay, to),
  });
});

test("an end given before the start is kept, for the caller to refuse", () => {
  const span = parseSpan("sat 14 to fri 10".split(" "), TODAY, TODAY, NOW);
  expect(span!.end).toBeLessThan(span!.start);
});

test.each(["foo", "14", "fri", "fri 14 to bar 16"])(
  "does not read %s as a time",
  (text) => {
    expect(parseSpan(text.split(" "), TODAY, TODAY, NOW)).toBeNull();
  },
);
