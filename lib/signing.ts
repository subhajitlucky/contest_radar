import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, type KeyObject } from "node:crypto";

export const SIGNING_PRIVATE_KEY_ENV = "SIGNING_PRIVATE_KEY";
export const SIGNING_ALGORITHM = "Ed25519" as const;

function normalizeForCanonicalJson(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(normalizeForCanonicalJson);
  const output: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>).sort()) {
    const entry = (value as Record<string, unknown>)[key];
    if (entry !== undefined) output[key] = normalizeForCanonicalJson(entry);
  }
  return output;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalizeForCanonicalJson(value));
}

function generateKeys(): { privateKeyBase64: string; publicKeyBase64: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    privateKeyBase64: Buffer.from(
      privateKey.export({ type: "pkcs8", format: "der" })
    ).toString("base64"),
    publicKeyBase64: Buffer.from(
      publicKey.export({ type: "spki", format: "der" })
    ).toString("base64"),
  };
}

export function generateSigningKeyPair(): { privateKeyBase64: string; publicKeyBase64: string } {
  return generateKeys();
}

function importPrivateKey(base64: string): KeyObject | null {
  if (!base64) return null;
  try {
    return createPrivateKey({
      key: Buffer.from(base64.trim(), "base64"),
      format: "der",
      type: "pkcs8",
    });
  } catch {
    return null;
  }
}

function privateKeyFromEnv(privateKeyBase64?: string): KeyObject | null {
  return importPrivateKey(privateKeyBase64 ?? process.env[SIGNING_PRIVATE_KEY_ENV] ?? "");
}

export function signingConfigured(): boolean {
  return privateKeyFromEnv() !== null;
}

export function publicKeyBase64(): string | null {
  const privateKey = privateKeyFromEnv();
  if (!privateKey) return null;
  try {
    const publicKey = createPublicKey(privateKey);
    return Buffer.from(publicKey.export({ type: "spki", format: "der" })).toString("base64");
  } catch {
    return null;
  }
}

export function keyIdForPublicKey(publicKey: string): string {
  return createHash("sha256").update(publicKey).digest("hex").slice(0, 16);
}

export type SignedPayload = {
  algorithm: typeof SIGNING_ALGORITHM;
  keyId: string;
  publicKey: string;
  signature: string;
};

export function signJson(
  payload: unknown,
  privateKeyBase64?: string
): SignedPayload | null {
  const privateKey = privateKeyFromEnv(privateKeyBase64);
  if (!privateKey) return null;
  try {
    const publicKey = Buffer.from(
      createPublicKey(privateKey).export({ type: "spki", format: "der" })
    ).toString("base64");
    const signature = sign(null, Buffer.from(canonicalJson(payload)), privateKey).toString(
      "base64"
    );
    return {
      algorithm: SIGNING_ALGORITHM,
      keyId: keyIdForPublicKey(publicKey),
      publicKey,
      signature,
    };
  } catch {
    return null;
  }
}

export function verifyJsonSignature(
  payload: unknown,
  signature: string,
  publicKeyBase64Value: string
): boolean {
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(publicKeyBase64Value.trim(), "base64"),
      format: "der",
      type: "spki",
    });
    return verify(
      null,
      Buffer.from(canonicalJson(payload)),
      publicKey,
      Buffer.from(signature.trim(), "base64")
    );
  } catch {
    return false;
  }
}
