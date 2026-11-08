import { fromBase64Url, toBase64Url } from "../lib/encoding";

/**
 * Time-based one-time passwords (RFC 6238): 6 digits, 30-second steps,
 * HMAC-SHA1, the defaults every authenticator app reads.
 */
const STEP_SECONDS = 30;
const DIGITS = 6;
/** Accepts the previous and next step too, for clock drift. */
const DRIFT_STEPS = 1;
const SECRET_BYTES = 20;
const ISSUER = "Schedule Admin";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

export function fromBase32(text: string): Uint8Array<ArrayBuffer> {
  const clean = text.replace(/=+$/, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Invalid base32");
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(output);
}

export function newTotpSecret(): string {
  return toBase32(crypto.getRandomValues(new Uint8Array(SECRET_BYTES)));
}

export function totpUri(secret: string, account: string): string {
  const label = encodeURIComponent(`${ISSUER}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer: ISSUER,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params}`;
}

export async function totpAt(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    fromBase32(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = mac[mac.length - 1]! & 15;
  const binary =
    ((mac[offset]! & 0x7f) << 24) |
    (mac[offset + 1]! << 16) |
    (mac[offset + 2]! << 8) |
    mac[offset + 3]!;
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

export function currentStep(now = Date.now()): number {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

/**
 * The step a code matches, or null. Steps at or before `lastStep` are refused,
 * so an intercepted code cannot be replayed.
 */
export async function matchTotp(
  secret: string,
  code: string,
  lastStep: number | null,
  now = Date.now(),
): Promise<number | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const step = currentStep(now);
  for (let delta = -DRIFT_STEPS; delta <= DRIFT_STEPS; delta += 1) {
    const candidate = step + delta;
    if (lastStep !== null && candidate <= lastStep) continue;
    if ((await totpAt(secret, candidate)) === code) return candidate;
  }
  return null;
}

async function encryptionKey(material: string | undefined): Promise<CryptoKey> {
  if (!material || material.length < 32)
    throw new Error("TOTP_ENCRYPTION_KEY must have at least 32 characters.");
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(material),
    "HKDF",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode("schedule-admin-totp"),
      info: new Uint8Array(),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Stores the secret as `v1.<iv>.<ciphertext>`, never in plain text. */
export async function sealTotpSecret(
  secret: string,
  material: string | undefined,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(material),
    new TextEncoder().encode(secret),
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(sealed))}`;
}

export async function openTotpSecret(
  sealed: string,
  material: string | undefined,
): Promise<string> {
  const [version, ivText, dataText] = sealed.split(".");
  const iv = ivText ? fromBase64Url(ivText) : null;
  const data = dataText ? fromBase64Url(dataText) : null;
  if (version !== "v1" || !iv || !data) throw new Error("Invalid sealed secret");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(material),
    data,
  );
  return new TextDecoder().decode(plain);
}

/** Ten recovery codes like `K7Q2M-9XW4P`, shown once. */
export function newRecoveryCodes(count = 10): string[] {
  // 32 letters, so `byte % 32` has no bias.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: count }, () => {
    const bytes = crypto.getRandomValues(new Uint8Array(10));
    const chars = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
    return `${chars.slice(0, 5)}-${chars.slice(5)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return `${clean.slice(0, 5)}-${clean.slice(5)}`;
}
