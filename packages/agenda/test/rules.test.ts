/**
 * Runs in New York on purpose: a zone with daylight saving is where day and clock
 * arithmetic breaks. November 1, 2026 has 25 hours there, and March 8 has 23.
 */
import { expect, test } from "vitest";
import {
  addBusy,
  addDays,
  applyPatch,
  atMinute,
  clashOf,
  clearRange,
  clockOf,
  copyDay,
  copyTo,
  dayOf,
  dayTitle,
  diff,
  endOf,
  extendTo,
  freeFrom,
  freeOn,
  inCalendar,
  isPast,
  minuteOf,
  monthCells,
  nextFreeText,
  rangeText,
  roomAround,
  sameSchedule,
  segmentsOn,
  shiftMonth,
  startOf,
  statusAt,
  timelineOn,
  type Block,
  type BlockType,
} from "../src";

const DAY = "2026-11-20";
const at = (clock: string, day = DAY) => {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return atMinute(day, hours * 60 + minutes);
};
const block = (
  id: string,
  from: string,
  to: string,
  type: BlockType | null = null,
  day = DAY,
): Block => ({ id, start: at(from, day), end: at(to, day), type });

/** The day from the mockup. */
const SAMPLE = [
  block("a", "10:00", "12:00"),
  block("b", "14:00", "15:30"),
  block("c", "16:00", "18:00", "airport"),
  block("d", "18:00", "24:00", "flight"),
];
const shown = (blocks: Block[], day = DAY) =>
  segmentsOn(blocks, day).map(
    (item) => `${rangeText(item)} ${item.block.type ?? "busy"}`,
  );

test("days follow the device's clock, through daylight saving", () => {
  expect(dayOf(at("23:59"))).toBe(DAY);
  expect(addDays(DAY, 12)).toBe("2026-12-02");
  expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
  expect(endOf("2026-11-01") - startOf("2026-11-01")).toBe(25 * 3_600_000);
  expect(endOf("2026-03-08") - startOf("2026-03-08")).toBe(23 * 3_600_000);
  expect(minuteOf(atMinute("2026-11-02", 600))).toBe(600);
  expect(dayTitle(DAY)).toBe("Fri Nov 20");
});

test("the end of the day reads 23:59", () => {
  expect(clockOf(1440)).toBe("23:59");
  expect(clockOf(630)).toBe("10:30");
});

test("the calendar has a beginning and an end, and months start on Monday", () => {
  expect(inCalendar(addDays(DAY, -60), DAY)).toBe(true);
  expect(inCalendar(addDays(DAY, -61), DAY)).toBe(false);
  expect(inCalendar(addDays(DAY, 366), DAY)).toBe(false);
  expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  const november = monthCells("2026-11"); // November 1 is a Sunday.
  expect(november.slice(0, 7)).toEqual([...Array(6).fill(null), "2026-11-01"]);
  expect(november.filter(Boolean)).toHaveLength(30);
});

test("a day is its blocks, and everything else is free", () => {
  expect(freeOn(SAMPLE, DAY).map(rangeText)).toEqual([
    "00:00-10:00",
    "12:00-14:00",
    "15:30-16:00",
  ]);
  expect(freeOn([], DAY).map(rangeText)).toEqual(["00:00-23:59"]);
  expect(freeOn([block("a", "00:00", "24:00")], DAY)).toEqual([]);
  expect(timelineOn(SAMPLE, DAY).map((item) => item.free ?? false)).toEqual([
    true,
    false,
    true,
    false,
    true,
    false,
    false,
  ]);
});

test("a block across midnight shows on both days, marked as cut", () => {
  const flight: Block = {
    id: "f",
    start: at("22:00"),
    end: at("04:30", "2026-11-21"),
    type: "flight",
  };
  const [night] = segmentsOn([flight], DAY);
  const [morning] = segmentsOn([flight], "2026-11-21");
  expect(rangeText(night!)).toBe("22:00-23:59");
  expect([night!.cutStart, night!.cutEnd]).toEqual([false, true]);
  expect(rangeText(morning!)).toBe("00:00-04:30");
  expect([morning!.cutStart, morning!.cutEnd]).toEqual([true, false]);
  expect(freeOn([flight], "2026-11-21").map(rangeText)).toEqual(["04:30-23:59"]);
});

test("the past is what already ended", () => {
  expect(isPast({ from: 600, to: 720 }, DAY, at("12:00"))).toBe(true);
  expect(isPast({ from: 600, to: 720 }, DAY, at("11:59"))).toBe(false);
});

test("right now says what is happening and until when", () => {
  expect(statusAt(SAMPLE, at("10:40"))).toMatchObject({
    free: false,
    tag: "BUSY",
    until: "until 12:00",
    note: "",
  });
  expect(statusAt(SAMPLE, at("13:00"))).toMatchObject({
    free: true,
    tag: "FREE",
    until: "until 14:00",
  });
  expect(statusAt(SAMPLE, at("17:00"))).toMatchObject({
    tag: "AT THE AIRPORT",
    note: "may run late",
  });
  expect(statusAt([], at("13:00")).until).toBe("with nothing scheduled");
  const overnight = [
    { id: "f", start: at("22:00"), end: at("04:30", "2026-11-21"), type: null },
  ];
  expect(statusAt(overnight, at("23:00")).until).toBe("until Sat 04:30");
  expect(statusAt(overnight, at("13:00")).until).toBe("until 22:00");
});

test("the next free slot skips blocks that touch", () => {
  expect(nextFreeText(SAMPLE, at("10:40"))).toBe("next free: today at 12:00, for 2h");
  expect(nextFreeText(SAMPLE, at("13:00"))).toBe("free now, until 14:00");
  expect(nextFreeText(SAMPLE, at("17:00"))).toBe("next free: Sat Nov 21 at 00:00");
  expect(nextFreeText([], at("13:00"))).toBe("free now, with nothing scheduled");
});

test("free from a time ends the block there", () => {
  expect(shown(freeFrom(SAMPLE, at("11:00")))[0]).toBe("10:00-11:00 busy");
  expect(shown(freeFrom(SAMPLE, at("14:00")))).toHaveLength(3);
  expect(freeFrom(SAMPLE, at("03:00"))).toEqual(SAMPLE);
});

test("a range opens a gap, splitting what it crosses", () => {
  const next = clearRange(SAMPLE, at("14:30"), at("15:00"), () => "new");
  expect(shown(next).slice(1, 3)).toEqual(["14:00-14:30 busy", "15:00-15:30 busy"]);
  expect(next.find((item) => item.id === "new")?.start).toBe(at("15:00"));
  expect(shown(clearRange(SAMPLE, at("13:00"), at("17:00")))).toEqual([
    "10:00-12:00 busy",
    "17:00-18:00 airport",
    "18:00-23:59 flight",
  ]);
});

test("a new block joins what it touches of the same type, and nothing else", () => {
  const span = { start: at("12:00"), end: at("13:00") };
  expect(shown(addBusy(SAMPLE, span, null))[0]).toBe("10:00-13:00 busy");
  expect(shown(addBusy(SAMPLE, span, "transit")).slice(0, 2)).toEqual([
    "10:00-12:00 busy",
    "12:00-13:00 transit",
  ]);
  const bridged = addBusy(SAMPLE, { start: at("11:00"), end: at("14:30") }, null);
  expect(shown(bridged)[0]).toBe("10:00-15:30 busy");
  expect(clashOf(SAMPLE, { start: at("17:00"), end: at("19:00") }, "flight")?.id).toBe(
    "c",
  );
  expect(clashOf(SAMPLE, { start: at("11:00"), end: at("11:30") }, null)).toBeNull();
});

test("running late takes the time from what comes next", () => {
  expect(shown(extendTo(SAMPLE, "a", at("12:30")))[0]).toBe("10:00-12:30 busy");
  const longer = extendTo(SAMPLE, "c", at("19:00"));
  expect(shown(longer).slice(-2)).toEqual([
    "16:00-19:00 airport",
    "19:00-23:59 flight",
  ]);
  const past = extendTo(SAMPLE, "a", at("15:00"));
  expect(shown(past).slice(0, 2)).toEqual(["10:00-15:00 busy", "15:00-15:30 busy"]);
  const over = extendTo(SAMPLE, "a", at("15:45"));
  expect(shown(over).slice(0, 2)).toEqual(["10:00-15:45 busy", "16:00-18:00 airport"]);
});

test("the room around a block stops at its neighbors", () => {
  const room = roomAround(SAMPLE, SAMPLE[1]!, "b");
  expect([room.low, room.high]).toEqual([at("12:00"), at("16:00")]);
  const open = roomAround([], { start: at("10:00"), end: at("11:00") }, null);
  expect([open.low, open.high]).toEqual([-Infinity, Infinity]);
});

test("copies keep the clock time, even across a daylight saving change", () => {
  const copy = copyTo(block("a", "10:00", "12:00", "transit"), "2026-11-02", "z");
  expect(minuteOf(copy.start)).toBe(600);
  expect(copy.end - copy.start).toBe(7_200_000);
  expect(copy.type).toBe("transit");
  const next = copyDay(
    [...SAMPLE, block("x", "09:00", "10:00", null, "2026-11-23")],
    DAY,
    "2026-11-23",
  );
  expect(shown(next, "2026-11-23")).toEqual(shown(SAMPLE));
});

test("a patch turns one list into the other, and back", () => {
  const next = extendTo(freeFrom(SAMPLE, at("14:00")), "a", at("13:00"));
  const patch = diff(SAMPLE, next);
  expect(patch.removes).toEqual(["b"]);
  expect(patch.puts.map((item) => item.id)).toEqual(["a"]);
  expect(sameSchedule(applyPatch(SAMPLE, patch), next)).toBe(true);
  expect(sameSchedule(applyPatch(next, diff(next, SAMPLE)), SAMPLE)).toBe(true);
  expect(diff(SAMPLE, SAMPLE)).toEqual({ puts: [], removes: [] });
});

test("the site can speak Portuguese", () => {
  expect(dayTitle(DAY, "pt")).toBe("sex 20 nov");
  expect(statusAt(SAMPLE, at("10:40"), "pt")).toMatchObject({
    tag: "OCUPADO",
    until: "até 12:00",
  });
  expect(statusAt(SAMPLE, at("17:00"), "pt")).toMatchObject({
    tag: "NO AEROPORTO",
    note: "pode atrasar",
  });
  expect(statusAt([], at("13:00"), "pt").until).toBe("sem nada marcado");
  expect(nextFreeText(SAMPLE, at("10:40"), "pt")).toBe(
    "próximo horário livre: hoje às 12:00, por 2h",
  );
  expect(nextFreeText(SAMPLE, at("17:00"), "pt")).toBe(
    "próximo horário livre: sáb 21 nov às 00:00",
  );
  expect(nextFreeText(SAMPLE, at("13:00"), "pt")).toBe("livre agora, até 14:00");
});
