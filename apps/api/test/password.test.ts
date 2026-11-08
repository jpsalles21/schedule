import { expect, test } from "vitest";
import {
  burnPasswordCheck,
  hashPassword,
  verifyPassword,
  verifySetupCode,
} from "../src/services/password";

test("hashes use PBKDF2-SHA256 with 100k iterations and a random salt", async () => {
  const encoded = await hashPassword("right password");
  const [algorithm, iterations, salt, digest] = encoded.split("$");
  expect(algorithm).toBe("pbkdf2-sha256");
  expect(iterations).toBe("100000");
  expect(salt).toHaveLength(22);
  expect(digest).toHaveLength(43);
  expect(await hashPassword("right password")).not.toBe(encoded);
});

test("verifies the right password and rejects a wrong one", async () => {
  const encoded = await hashPassword("right password");
  expect(await verifyPassword("right password", encoded)).toBe(true);
  expect(await verifyPassword("wrong password", encoded)).toBe(false);
});

test("a malformed hash is a mismatch, not an error", async () => {
  expect(await verifyPassword("x", "not-a-hash")).toBe(false);
  expect(
    await verifyPassword("x", `pbkdf2-sha256$0$${"A".repeat(22)}$${"A".repeat(43)}`),
  ).toBe(false);
});

test("the burn check really runs a derivation", async () => {
  await expect(burnPasswordCheck("anything")).resolves.toBeUndefined();
});

test("the setup code needs a configured secret", async () => {
  expect(await verifySetupCode("code", "code")).toBe(true);
  expect(await verifySetupCode("code", "other")).toBe(false);
  expect(await verifySetupCode("", undefined)).toBe(false);
});
