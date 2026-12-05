import { eq, sql } from "drizzle-orm";
import type { Tx } from "./client.ts";
import { currentKeyId, decryptField, encryptField, keyIdOf } from "./crypto.ts";
import { personSensitive } from "./schema/people.ts";

export type EmergencyContact = { name: string; phone: string; relation?: string };
export type SensitiveDetails = { medicalNotes: string | null; emergencyContacts: EmergencyContact[] };

const MAX_NOTES = 5000;
const MAX_CONTACTS = 5;

const aad = (tenantId: string, personId: string, column: string) => `person_sensitive.${column}:${tenantId}:${personId}`;

async function tenantOf(tx: Tx): Promise<string> {
  const [row] = await tx.execute<{ t: string | null }>(sql`select app_tenant()::text as t`);
  if (!row?.t) throw new Error("sensitive data needs a gym context (withContext with tenantId)");
  return row.t;
}

function cleanContacts(list: EmergencyContact[]): EmergencyContact[] {
  if (list.length > MAX_CONTACTS) throw new Error(`At most ${MAX_CONTACTS} emergency contacts`);
  return list.map((c) => ({
    name: String(c.name ?? "").trim().slice(0, 100),
    phone: String(c.phone ?? "").trim().slice(0, 40),
    ...(c.relation ? { relation: String(c.relation).trim().slice(0, 40) } : {}),
  })).filter((c) => c.name || c.phone);
}

/** Decrypted details, or null if none saved (or RLS hides them from the caller). */
export async function getSensitive(tx: Tx, personId: string): Promise<SensitiveDetails | null> {
  const [row] = await tx.select().from(personSensitive).where(eq(personSensitive.personId, personId));
  if (!row) return null;
  const t = row.tenantId;
  return {
    medicalNotes: row.medicalNotesEnc ? decryptField(row.medicalNotesEnc, aad(t, personId, "medical_notes_enc")) : null,
    emergencyContacts: row.emergencyContactsEnc
      ? (JSON.parse(decryptField(row.emergencyContactsEnc, aad(t, personId, "emergency_contacts_enc"))) as EmergencyContact[])
      : [],
  };
}

/** Encrypts and saves. Fields left undefined keep their current value. */
export async function setSensitive(tx: Tx, personId: string, details: Partial<SensitiveDetails>): Promise<void> {
  const tenantId = await tenantOf(tx);
  const values: { medicalNotesEnc?: string | null; emergencyContactsEnc?: string | null } = {};
  if (details.medicalNotes !== undefined) {
    const notes = details.medicalNotes?.trim() ?? "";
    if (notes.length > MAX_NOTES) throw new Error(`Medical notes are limited to ${MAX_NOTES} characters`);
    values.medicalNotesEnc = notes ? encryptField(notes, aad(tenantId, personId, "medical_notes_enc")) : null;
  }
  if (details.emergencyContacts !== undefined) {
    const contacts = cleanContacts(details.emergencyContacts);
    values.emergencyContactsEnc = contacts.length ? encryptField(JSON.stringify(contacts), aad(tenantId, personId, "emergency_contacts_enc")) : null;
  }
  if (!Object.keys(values).length) return;
  await tx
    .insert(personSensitive)
    .values({ tenantId, personId, ...values })
    .onConflictDoUpdate({ target: personSensitive.personId, set: { ...values, updatedAt: new Date() } });
}

/**
 * Key rotation: re-encrypt this gym's rows that aren't on the current key.
 * Run per gym after adding a new first key to FIELD_ENCRYPTION_KEYS.
 */
export async function reencryptSensitive(tx: Tx): Promise<number> {
  const current = currentKeyId();
  let n = 0;
  for (const row of await tx.select().from(personSensitive)) {
    const stale = [row.medicalNotesEnc, row.emergencyContactsEnc].some((v) => v && keyIdOf(v) !== current);
    if (!stale) continue;
    const d = await getSensitive(tx, row.personId);
    if (d) await setSensitive(tx, row.personId, d);
    n++;
  }
  return n;
}
