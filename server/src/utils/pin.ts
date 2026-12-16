import crypto from "node:crypto";
import { promisify } from "node:util";

const pbkdf2Async = promisify(crypto.pbkdf2);

export const PIN_PBKDF2_ITERATIONS = 100_000;
const PIN_KEY_LENGTH = 32;

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function safeCompareHexOrString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates an offline-verifiable PBKDF2-SHA256 verifier matching Web Crypto API
 * (`crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: rawBytes, iterations })`).
 */
export async function createMemberPinVerifier(pin: string): Promise<{
  saltHex: string;
  hashHex: string;
  iterations: number;
}> {
  const salt = crypto.randomBytes(16);
  const derived = await pbkdf2Async(pin, salt, PIN_PBKDF2_ITERATIONS, PIN_KEY_LENGTH, "sha256");
  return {
    saltHex: salt.toString("hex"),
    hashHex: derived.toString("hex"),
    iterations: PIN_PBKDF2_ITERATIONS,
  };
}

export async function verifyMemberPinVerifier(
  pin: string,
  saltHex: string,
  expectedHashHex: string,
  iterations: number = PIN_PBKDF2_ITERATIONS,
): Promise<boolean> {
  if (!pin || !saltHex || !expectedHashHex) {
    return false;
  }
  const salt = Buffer.from(saltHex, "hex");
  const derived = await pbkdf2Async(pin, salt, iterations, PIN_KEY_LENGTH, "sha256");
  const expectedBuf = Buffer.from(expectedHashHex, "hex");
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateKioskActivationCode(): string {
  const bytes = crypto.randomBytes(8);
  let raw = "";
  for (let i = 0; i < 8; i++) {
    raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function generateKioskDeviceSecret(): string {
  return crypto.randomBytes(32).toString("base64url");
}
