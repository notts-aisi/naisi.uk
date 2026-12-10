import { createHash } from "node:crypto";
import { own } from "../../keys";
import { isIdPart } from "../collections";
import type { StageWords } from "./message";
import { STAGE_EMAIL_LIMITS, STAGE_GROUPS, type IntakeStageEmailDoc, type StageClaim, type StageGroup } from "./model";

/**
 * A STAGE EMAIL'S RECORD, READ BACK, and the fingerprint of its words.
 *
 * Read fail closed, in both directions. A record that cannot be read in any
 * part is never sent: an unknown group reads as no group, and a test that
 * cannot be read is no test. And it counts as SENT, for refusing a second
 * life as a draft, when anything on it says so: a `sentAt`, a `sentByUid`, a
 * list of recipients or any claim. Nothing throws.
 *
 * Pure apart from the hash.
 */

type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  if (typeof obj?.toDate === "function") {
    const at = obj.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/**
 * A hash of the group, the subject and the message, which is what a test is
 * of: a test as the first person of one group never unlocks a send to another.
 */
export function wordsFingerprint(words: StageWords, group: StageGroup): string {
  return createHash("sha256").update(JSON.stringify([group, words.subject, words.body]), "utf8").digest("hex");
}

const groupOf = (v: unknown): StageGroup | null =>
  typeof v === "string" && (STAGE_GROUPS as readonly string[]).includes(v) ? (v as StageGroup) : null;

function readClaim(v: unknown): StageClaim {
  const raw = asRecord(v);
  return {
    claimedAt: tsToDate(raw.claimedAt),
    doneAt: tsToDate(raw.doneAt),
    failedAt: tsToDate(raw.failedAt),
    outcome: raw.outcome === "held" ? "held" : raw.outcome === "went" ? "went" : null,
  };
}

/** `intakeStageEmails/{id}`, read as the system reads it. Null only for an id that is not a document's. */
export function normaliseStageEmail(id: string, data: unknown): IntakeStageEmailDoc | null {
  if (!isIdPart(id)) return null;
  const raw = asRecord(data);
  const claimMap = asRecord(raw.claims);
  const claims: Record<string, StageClaim> = Object.fromEntries(
    Object.entries(claimMap)
      .filter(([key]) => isIdPart(key))
      .map(([key, value]) => [key, readClaim(value)] as const),
  );
  const recipientUids = Array.isArray(raw.recipientUids)
    ? [...new Set(raw.recipientUids.filter((uid): uid is string => isIdPart(uid)))].slice(0, STAGE_EMAIL_LIMITS.maxRecipients * 4)
    : [];
  const testRaw = asRecord(raw.test);
  const fingerprint = typeof testRaw.fingerprint === "string" && /^[0-9a-f]{64}$/.test(testRaw.fingerprint) ? testRaw.fingerprint : "";
  const sentAt = tsToDate(raw.sentAt);
  const sentByUid = isIdPart(raw.sentByUid) ? raw.sentByUid : null;
  const saysSent =
    (raw.sentAt !== undefined && raw.sentAt !== null) ||
    (raw.sentByUid !== undefined && raw.sentByUid !== null) ||
    (Array.isArray(raw.recipientUids) && raw.recipientUids.length > 0) ||
    Object.keys(claimMap).length > 0;
  return {
    id,
    termId: str(raw.termId, 200),
    intakeId: str(raw.intakeId, 200),
    group: groupOf(raw.group),
    subject: str(raw.subject, STAGE_EMAIL_LIMITS.subject),
    body: str(raw.body, STAGE_EMAIL_LIMITS.body),
    test: fingerprint ? { byUid: isIdPart(testRaw.byUid) ? testRaw.byUid : null, at: tsToDate(testRaw.at), fingerprint, to: testRaw.to === "shared" ? "shared" : "me" } : null,
    sentByUid,
    sentAt,
    wasSent: saysSent,
    sentCount: typeof raw.sentCount === "number" && Number.isInteger(raw.sentCount) && raw.sentCount >= 0 ? raw.sentCount : 0,
    recipientUids,
    claims,
    createdAt: tsToDate(raw.createdAt),
  };
}

/** Whether the test on this record is of exactly these words, for this group. A record with no readable test is not. */
export function testIsCurrent(record: Pick<IntakeStageEmailDoc, "test">, words: StageWords, group: StageGroup): boolean {
  return record.test !== null && record.test.fingerprint === wordsFingerprint(words, group);
}

/** How a record's people stand: who has been sent it, and who has not yet. */
export function tallyOf(record: Pick<IntakeStageEmailDoc, "recipientUids" | "claims">): { sent: number; held: number; missed: number } {
  let sent = 0;
  let held = 0;
  let missed = 0;
  for (const uid of record.recipientUids) {
    const claim = own(record.claims, uid);
    // A claim marked "went" went, whatever became of its finish write; one marked "held" was kept back; one that is
    // done and carries neither mark is an older record's, and went.
    if (claim?.outcome === "went" || (claim?.doneAt && claim.outcome !== "held")) sent += 1;
    else if (claim?.outcome === "held" || claim?.doneAt) held += 1;
    else missed += 1;
  }
  return { sent, held, missed };
}

/** Whether this person's email is finished with: it went or was kept back, so it is never sent again and never counted as missed. */
export function claimIsDone(claim: Pick<StageClaim, "doneAt" | "outcome"> | undefined): boolean {
  return Boolean(claim && (claim.doneAt || claim.outcome === "went" || claim.outcome === "held"));
}
