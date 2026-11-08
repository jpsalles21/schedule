import { constantTimeEqual, fromBase64Url, toBase64Url } from "../lib/encoding";

// PBKDF2-SHA256. 100k iterations is the most the Workers runtime accepts and
// costs ~7 ms of CPU, inside the free plan's 10 ms per request.
const ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const MAX_HASH_LENGTH = 512;

function parseHash(encoded: string) {
  if (encoded.length > MAX_HASH_LENGTH) return null;
  const [algorithm, iterationText, saltText, digestText, ...rest] = encoded.split("$");
  const iterations = Number(iterationText);
  const salt = saltText ? fromBase64Url(saltText) : null;
  const digest = digestText ? fromBase64Url(digestText) : null;
  if (
    rest.length ||
    algorithm !== "pbkdf2-sha256" ||
    !Number.isSafeInteger(iterations) ||
    iterations < 1 ||
    iterations > ITERATIONS ||
    salt?.byteLength !== SALT_BYTES ||
    digest?.byteLength !== HASH_BYTES
  )
    return null;
  return { iterations, salt, digest };
}

async function derive(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const digest = await derive(password, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(digest)}`;
}

/** Whether the password matches. Malformed hashes are a mismatch, never an error. */
export async function verifyPassword(
  password: string,
  encoded: string,
): Promise<boolean> {
  const parsed = parseHash(encoded);
  if (!parsed) return false;
  try {
    const digest = await derive(password, parsed.salt, parsed.iterations);
    return constantTimeEqual(digest, parsed.digest);
  } catch {
    return false;
  }
}

/**
 * Spends the same time as a real check, so a login for an unknown e-mail
 * doesn't answer faster than a wrong password.
 */
export async function burnPasswordCheck(password: string): Promise<void> {
  await verifyPassword(
    password,
    `pbkdf2-sha256$${ITERATIONS}$${"A".repeat(22)}$${"A".repeat(43)}`,
  );
}

/** Compares digests, so the check takes the same time for any length. */
export async function verifySetupCode(
  supplied: string,
  configured: string | undefined,
): Promise<boolean> {
  if (!configured) return false;
  const encoder = new TextEncoder();
  const [suppliedDigest, configuredDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(supplied)),
    crypto.subtle.digest("SHA-256", encoder.encode(configured)),
  ]);
  return constantTimeEqual(
    new Uint8Array(suppliedDigest),
    new Uint8Array(configuredDigest),
  );
}
