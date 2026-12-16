import type { KioskPinVerifier } from "@/lib/kioskDb";

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  const len = Math.floor(clean.length / 2);
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function ensureWebCrypto(): SubtleCrypto {
  if (typeof globalThis.crypto === "undefined" || !globalThis.crypto.subtle) {
    throw new Error(
      "Secure offline cryptography requires HTTPS or localhost (Web Crypto API unavailable).",
    );
  }
  return globalThis.crypto.subtle;
}

export async function sha256HexClient(value: string): Promise<string> {
  const subtle = ensureWebCrypto();
  const encoded = new TextEncoder().encode(value);
  const digest = await subtle.digest("SHA-256", encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function verifyMemberPinOffline(
  pin: string,
  verifier: KioskPinVerifier | null,
): Promise<boolean> {
  if (!pin || !verifier || !verifier.saltHex || !verifier.hashHex) {
    return false;
  }

  const subtle = ensureWebCrypto();
  const pinBytes = new TextEncoder().encode(pin);
  const baseKey = await subtle.importKey("raw", pinBytes, "PBKDF2", false, ["deriveBits"]);
  const saltBytes = hexToBytes(verifier.saltHex);

  const derivedBits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations: verifier.iterations,
      hash: "SHA-256",
    },
    baseKey,
    256,
  );

  const actualBytes = new Uint8Array(derivedBits);
  const expectedBytes = hexToBytes(verifier.hashHex);
  if (actualBytes.length !== expectedBytes.length) {
    return false;
  }

  // Constant-time XOR comparison.
  let diff = 0;
  for (let i = 0; i < actualBytes.length; i++) {
    diff |= actualBytes[i] ^ expectedBytes[i];
  }
  return diff === 0;
}
