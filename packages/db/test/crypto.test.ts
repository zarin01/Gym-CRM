import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptField, EncryptionConfigError, encryptField, keyIdOf, parseKeyring } from "../src/crypto.ts";

const k = () => randomBytes(32).toString("base64");
const ring = parseKeyring(`2:${k()},1:${k()}`);

test("round trip, with a fresh IV every time", () => {
  const a = encryptField("Torn ACL 2024", "ctx", ring);
  const b = encryptField("Torn ACL 2024", "ctx", ring);
  assert.notEqual(a, b);
  assert.ok(a.startsWith("enc:v1:2:"));
  assert.ok(!a.includes("ACL"));
  assert.equal(decryptField(a, "ctx", ring), "Torn ACL 2024");
});

test("a value moved to another row or gym won't decrypt", () => {
  const v = encryptField("asthma", "person_sensitive.medical_notes_enc:gymA:p1", ring);
  assert.throws(() => decryptField(v, "person_sensitive.medical_notes_enc:gymA:p2", ring));
  assert.throws(() => decryptField(v, "person_sensitive.medical_notes_enc:gymB:p1", ring));
});

test("tampering is detected", () => {
  const v = encryptField("asthma", "ctx", ring);
  const parts = v.split(":");
  const ct = Buffer.from(parts[4]!, "base64url");
  ct[0] = ct[0]! ^ 1;
  parts[4] = ct.toString("base64url");
  assert.throws(() => decryptField(parts.join(":"), "ctx", ring));
});

test("rotation: old keys still decrypt, new values use the first key", () => {
  const oldKey = k();
  const before = parseKeyring(`1:${oldKey}`);
  const v = encryptField("old", "ctx", before);
  const after = parseKeyring(`2:${k()},1:${oldKey}`);
  assert.equal(decryptField(v, "ctx", after), "old");
  assert.equal(keyIdOf(v), "1");
  assert.equal(keyIdOf(encryptField("new", "ctx", after)), "2");
  assert.throws(() => decryptField(v, "ctx", parseKeyring(`2:${k()}`)), EncryptionConfigError);
});

test("bad key config fails loudly", () => {
  assert.throws(() => parseKeyring(undefined), EncryptionConfigError);
  assert.throws(() => parseKeyring("1:c2hvcnQ="), /32 bytes/);
  assert.throws(() => parseKeyring(`1:${k()},1:${k()}`), /duplicate/);
  assert.throws(() => parseKeyring(k()), EncryptionConfigError);
});
