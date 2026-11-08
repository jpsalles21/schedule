import { expect, test } from "vitest";
import { closest, commonPrefix } from "../src/complete";

const NAMES = ["free", "busy", "flight", "airport", "today", "tomorrow", "help"];

test("the common start of several words", () => {
  expect(commonPrefix(["today", "tomorrow"])).toBe("to");
  expect(commonPrefix(["flight"])).toBe("flight");
  expect(commonPrefix([])).toBe("");
});

test("a typo points to the command it most likely meant", () => {
  expect(closest("fre", NAMES)).toBe("free");
  expect(closest("flihgt", NAMES)).toBe("flight");
  expect(closest("hepl", NAMES)).toBe("help");
  expect(closest("xyz", NAMES)).toBeNull();
  expect(closest("a", NAMES)).toBeNull();
});
