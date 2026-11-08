import { expect, test } from "vitest";
import {
  fromBase32,
  matchTotp,
  newRecoveryCodes,
  newTotpSecret,
  normalizeRecoveryCode,
  openTotpSecret,
  sealTotpSecret,
  toBase32,
  totpAt,
} from "../src/services/totp";

const KEY = "a-long-encryption-key-for-the-tests";
// RFC 6238 appendix B, SHA-1 seed "12345678901234567890", last 6 digits.
const rfcSecret = toBase32(new TextEncoder().encode("12345678901234567890"));

test("matches the RFC 6238 test vectors", async () => {
  expect(rfcSecret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  expect(await totpAt(rfcSecret, Math.floor(59 / 30))).toBe("287082");
  expect(await totpAt(rfcSecret, Math.floor(1111111109 / 30))).toBe("081804");
  expect(await totpAt(rfcSecret, Math.floor(20000000000 / 30))).toBe("353130");
});

test("base32 round-trips a new secret", () => {
  const secret = newTotpSecret();
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  expect(toBase32(fromBase32(secret))).toBe(secret);
});

test("accepts the neighbouring steps and refuses a reused one", async () => {
  const now = 1111111109_000;
  const step = Math.floor(now / 30_000);
  const previous = await totpAt(rfcSecret, step - 1);
  expect(await matchTotp(rfcSecret, previous, null, now)).toBe(step - 1);
  expect(await matchTotp(rfcSecret, previous, step - 1, now)).toBeNull();
  expect(
    await matchTotp(rfcSecret, await totpAt(rfcSecret, step - 2), null, now),
  ).toBeNull();
  expect(await matchTotp(rfcSecret, "12a456", null, now)).toBeNull();
});

test("the stored secret is encrypted and bound to the key", async () => {
  const secret = newTotpSecret();
  const sealed = await sealTotpSecret(secret, KEY);
  expect(sealed).not.toContain(secret);
  expect(await openTotpSecret(sealed, KEY)).toBe(secret);
  await expect(openTotpSecret(sealed, `${KEY}-other`)).rejects.toThrow();
  await expect(sealTotpSecret(secret, "short")).rejects.toThrow();
});

test("recovery codes are unique and normalised", () => {
  const codes = newRecoveryCodes();
  expect(codes).toHaveLength(10);
  expect(new Set(codes).size).toBe(10);
  for (const code of codes)
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);
  expect(normalizeRecoveryCode(" k7q2m 9xw4p ")).toBe("K7Q2M-9XW4P");
});
