import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Field-level encryption for the most sensitive member data (medical notes,
 * emergency contacts). AES-256-GCM, random 96-bit IV per value.
 *
 * Keys: FIELD_ENCRYPTION_KEYS="2:<base64 32 bytes>,1:<old key>". The first key
 * encrypts; any listed key decrypts, so keys can rotate without downtime
 * (add a new first key, re-encrypt with reencryptSensitive(), then drop the old).
 * Generate one with: openssl rand -base64 32
 *
 * Each value is bound to where it lives (table, column, gym, row) as GCM
 * associated data, so a ciphertext copied into another member's row, or
 * another gym, fails to decrypt instead of leaking.
 *
 * Stored format: enc:v1:<keyId>:<iv>:<ciphertext+tag>, base64url parts.
 */

type Keyring = { current: string; keys: Map<string, Buffer> };

let cached: { raw: string; ring: Keyring } | undefined;

export class EncryptionConfigError extends Error {}

export function parseKeyring(raw: string | undefined): Keyring {
  if (!raw) throw new EncryptionConfigError("FIELD_ENCRYPTION_KEYS is not set");
  const keys = new Map<string, Buffer>();
  let current = "";
  for (const part of raw.split(",").map((p) => p.trim()).filter(Boolean)) {
    const i = part.indexOf(":");
    const id = part.slice(0, i);
    const key = Buffer.from(part.slice(i + 1), "base64");
    if (i < 1 || !/^[A-Za-z0-9_-]{1,16}$/.test(id)) throw new EncryptionConfigError("FIELD_ENCRYPTION_KEYS: each entry is <id>:<base64 key>");
    if (key.length !== 32) throw new EncryptionConfigError(`FIELD_ENCRYPTION_KEYS: key ${id} must be 32 bytes (openssl rand -base64 32)`);
    if (keys.has(id)) throw new EncryptionConfigError(`FIELD_ENCRYPTION_KEYS: duplicate key id ${id}`);
    keys.set(id, key);
    current ||= id;
  }
  if (!current) throw new EncryptionConfigError("FIELD_ENCRYPTION_KEYS is empty");
  return { current, keys };
}

function keyring(): Keyring {
  const raw = process.env.FIELD_ENCRYPTION_KEYS ?? "";
  if (cached?.raw !== raw) cached = { raw, ring: parseKeyring(raw) };
  return cached.ring;
}

const b64 = (b: Buffer) => b.toString("base64url");

export function encryptField(plaintext: string, aad: string, ring: Keyring = keyring()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", ring.keys.get(ring.current)!, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return `enc:v1:${ring.current}:${b64(iv)}:${b64(ct)}`;
}

export function decryptField(stored: string, aad: string, ring: Keyring = keyring()): string {
  const [tag, version, keyId, ivPart, ctPart] = stored.split(":");
  if (tag !== "enc" || version !== "v1" || !keyId || !ivPart || !ctPart) throw new Error("decryptField: not an encrypted value");
  const key = ring.keys.get(keyId);
  if (!key) throw new EncryptionConfigError(`decryptField: key ${keyId} is not in FIELD_ENCRYPTION_KEYS`);
  const data = Buffer.from(ctPart, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivPart, "base64url"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(data.subarray(data.length - 16));
  return Buffer.concat([decipher.update(data.subarray(0, data.length - 16)), decipher.final()]).toString("utf8");
}

/** Which key encrypted this value (for rotation reports). */
export const keyIdOf = (stored: string) => stored.split(":")[2] ?? null;

export const currentKeyId = () => keyring().current;
