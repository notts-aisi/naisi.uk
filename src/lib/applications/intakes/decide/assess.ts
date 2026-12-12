import "server-only";
import { createHash } from "node:crypto";
import { isReviewable } from "../apply/model";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { claudeConfigured } from "@/lib/ai/claude";
import { checkWriting, pangramConfigured, PANGRAM_MIN_WORDS, readingsForParts, wordCount, worthALook } from "@/lib/ai/pangram";
import type { SessionUser } from "@/lib/firebase/session";
import { namesFor } from "../../editor/people";
import { askForClaudeRead } from "../../assessment/claudeRead";
import { applicationReadOf, readForProgramme } from "../../assessment/stored";
import type { ClaudeRead, PangramAnswer, PangramCheck, StoredApplicationRead } from "../../assessment/types";
import { questionKey } from "../../model";
import { formRef } from "../../repo";
import { canReadAssessment } from "../access";
import { loadApplyContext, readerOf } from "../apply/context";
import { isIdPart } from "../collections";
import { answerOf, answerText, reviewSections } from "../review/shape";
import { termRefusesWrites } from "../writable";
import { readDecisionFacts, type DecisionFacts } from "./facts";
import { NOT_FOUND_ERROR } from "./model";
import type { Done, Refusal } from "./store";

/**
 * THE PANGRAM CHECK AND THE CLAUDE READ OF ONE APPLICATION, ON AN ADMIN'S
 * PRESS. Admins alone (`canReadAssessment`: never the intake's lead, never a
 * reviewer, never the applicant), asked again inside each transaction. Neither
 * ever runs by itself and neither runs for every application: each is one
 * press on one application.
 *
 * The two clients are the combined form's own, UNCHANGED: `checkWriting` and
 * `readingsForParts` for Pangram, `askForClaudeRead` for Claude. What goes to
 * either is the application's answers and the person's own "why" from their
 * account, and nothing else: no name, no address, no account id, no review,
 * no lean and no score. Claude is asked for its first, blind, pass alone.
 *
 * Kept staff-only, on the application's own decision record
 * (`intakeDecisions/{applicationId}.assessment`): one record for each
 * application, with when each part was last run and by whom (an account id,
 * turned into a name only on its way to the admin). No new collection.
 *
 * THREE STEPS, because a call to either service is far too long for a
 * transaction: (1) a transaction asks who may, whether the term takes writes,
 * whether this part was run lately (a limit) or is running, and claims the
 * part; (2) the service is asked; (3) a transaction asks who may again and
 * writes what came back. A failed call lets the claim go.
 */

export type AssessmentPartName = "claude" | "pangram";

/** The shortest time between two runs of one part on one application. */
export const RUN_AGAIN_AFTER_MS = 2 * 60_000;
/** A claim older than any call can live is not a call in flight. */
const CLAIM_MS = 5 * 60_000;
const DEADLINE_MS = 150_000;

export const NOT_SET_UP = (what: string) => `${what} isn’t set up on this site yet.`;
export const RAN_LATELY = "That was run a moment ago. Wait a couple of minutes before running it again.";
export const ALREADY_RUNNING = "That is running already.";
export const COULD_NOT_RUN = "That could not be run. Try again in a moment.";

export type AssessmentBlock = {
  claudeConfigured: boolean;
  pangramConfigured: boolean;
  claude: (ClaudeRead & { byName: string; outOfDate: boolean }) | null;
  pangram: (PangramCheck & { byName: string }) | null;
};

const refuse = (status: Refusal["status"], error: string): Refusal => ({ ok: false, status, error });
type Raw = Record<string, unknown>;
const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const timeOf = (v: unknown): number | null => {
  if (v instanceof Date) return v.getTime();
  const at = (v as { toDate?: () => Date } | null)?.toDate?.();
  if (at) return at.getTime();
  return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : null;
};

/** The application as the services are sent it: the answers, in the order asked, and nothing that names the person. */
export function applicationTextOf(facts: Pick<DecisionFacts, "app" | "entry" | "term">, sets: Parameters<typeof reviewSections>[0], intakeId: string) {
  const app = facts.app;
  if (!app) return { text: "", long: [] as { key: string; question: string; text: string; words: number }[] };
  const lines: string[] = [`Application to ${facts.entry.name}, ${facts.term.round.label}.`];
  const long: { key: string; question: string; text: string; words: number }[] = [];
  const motivation = app.sharedSnapshot?.aboutYou.motivation?.trim() ?? "";
  if (motivation) {
    lines.push("", "## Why they say they are applying", motivation);
    if (wordCount(motivation) >= PANGRAM_MIN_WORDS) long.push({ key: "motivation", question: "Why they say they are applying", text: motivation, words: wordCount(motivation) });
  }
  for (const section of reviewSections(sets, intakeId)) {
    lines.push("", `## ${section.label}`);
    for (const question of section.questions) {
      const value = answerOf(app, section, question);
      const text = answerText(value);
      lines.push(`Q: ${question.text}`, `A: ${text || "(left blank)"}`);
      if (typeof value === "string" && (question.type === "long" || question.type === "short") && wordCount(value) >= PANGRAM_MIN_WORDS) {
        long.push({ key: questionKey(section.id, question.id), question: question.text, text: value, words: wordCount(value) });
      }
    }
  }
  return { text: lines.join("\n"), long };
}

const fingerprintOf = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Pangram on the long answers, joined into ONE text and sent ONCE, read back one answer at a time. */
async function checkLongAnswers(answers: readonly { key: string; question: string; text: string; words: number }[]): Promise<Omit<PangramCheck, "tooShort" | "at">> {
  if (answers.length === 0) return { answers: [], failed: [], whole: null };
  const parts: { start: number; end: number }[] = [];
  let text = "";
  for (const answer of answers) {
    if (text) text += "\n\n";
    parts.push({ start: text.length, end: text.length + answer.text.length });
    text += answer.text;
  }
  const result = await checkWriting(text, Date.now() + DEADLINE_MS);
  if (!result.ok) return { answers: [], failed: answers.map((a) => ({ key: a.key, question: a.question, reason: result.reason })), whole: null };
  const readings = readingsForParts(parts, result.reading, result.windows);
  return {
    answers: answers.map((a, i): PangramAnswer => ({ key: a.key, question: a.question, words: a.words, ...readings[i], worthALook: worthALook(readings[i]) })),
    failed: [],
    whole: answers.length > 1 ? result.reading : null,
  };
}

/** The block an admin is sent, from the decision record's own `assessment`. Names are read here, never kept. */
export async function assessmentBlockOf(db: Firestore, intakeId: string, stored: unknown, currentFingerprint: string): Promise<AssessmentBlock> {
  const raw = asRecord(stored);
  const claudeRaw = asRecord(raw.claude);
  const pangramRaw = asRecord(raw.pangram);
  const names = await namesFor(db, [claudeRaw.byUid, pangramRaw.byUid].filter((uid): uid is string => typeof uid === "string"));
  const read = applicationReadOf(claudeRaw);
  const here = read ? readForProgramme(read, intakeId) : null;
  const check = Array.isArray(asRecord(pangramRaw.check).answers) ? (pangramRaw.check as PangramCheck) : null;
  const nameOf = (uid: unknown) => (typeof uid === "string" ? (names.get(uid) ?? "Somebody with no name set") : "Somebody with no name set");
  return {
    claudeConfigured: claudeConfigured(),
    pangramConfigured: pangramConfigured(),
    claude: here && read ? { ...here, byName: nameOf(claudeRaw.byUid), outOfDate: read.fingerprint !== currentFingerprint } : null,
    pangram: check ? { ...check, byName: nameOf(pangramRaw.byUid) } : null,
  };
}

/** What the transaction that claims a part read. */
type Claimed = { ok: true; facts: DecisionFacts } | Refusal;

async function claim(db: Firestore, actor: SessionUser, termId: string, intakeId: string, uid: string, part: AssessmentPartName, now: Date): Promise<Claimed> {
  return db.runTransaction(async (tx): Promise<Claimed> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    // WHO MAY, from the entry this transaction read: an admin alone, never on their own application.
    if (!canReadAssessment(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    // Whether a service is set up is told to an admin only, AFTER the role: anybody else is told "Not found" whatever is configured.
    if (part === "claude" && !claudeConfigured()) return refuse(409, NOT_SET_UP("Claude"));
    if (part === "pangram" && !pangramConfigured()) return refuse(409, NOT_SET_UP("Pangram"));
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    if (!facts.app || !isReviewable(facts.app)) return refuse(409, "That application has not been sent.");
    const record = asRecord(asRecord((await tx.get(facts.decisionRef)).data()).assessment);
    const last = timeOf(asRecord(record[part]).at);
    if (last !== null && now.getTime() - last < RUN_AGAIN_AFTER_MS) return refuse(429, RAN_LATELY);
    const claimed = timeOf(record[`${part}ClaimedAt`]);
    if (claimed !== null && now.getTime() - claimed < CLAIM_MS) return refuse(409, ALREADY_RUNNING);
    tx.set(
      facts.decisionRef,
      { termId, intakeId, uid, assessment: { [`${part}ClaimedAt`]: now }, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    return { ok: true, facts };
  });
}

async function release(ref: DocumentReference, part: AssessmentPartName) {
  try {
    await ref.update({ [`assessment.${part}ClaimedAt`]: FieldValue.delete() });
  } catch (err) {
    console.error("[intake-assess] could not let a claim go", err);
  }
}

async function store(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  part: AssessmentPartName,
  result: Raw,
): Promise<{ ok: true } | Refusal> {
  return db.runTransaction(async (tx: Transaction): Promise<{ ok: true } | Refusal> => {
    const termSnap = await tx.get(formRef(db, termId));
    const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);
    if (!facts) return refuse(404, NOT_FOUND_ERROR);
    if (!canReadAssessment(actor, facts.access, { termId, intakeId, uid })) return refuse(404, NOT_FOUND_ERROR);
    const { stored } = facts;
    const closed = termRefusesWrites(stored);
    if (closed) return refuse(409, closed);
    // The outside call ran for a while: the application may be gone since (its account deleted). Nothing is written
    // for one that is, as the claim refuses it, and what is written carries the ids a destroy finds it by.
    if (!facts.app || !isReviewable(facts.app)) return refuse(409, "That application has not been sent.");
    tx.set(
      facts.decisionRef,
      { termId, intakeId, uid, assessment: { [part]: { ...result, byUid: actor.uid }, [`${part}ClaimedAt`]: FieldValue.delete() }, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    return { ok: true };
  });
}

/**
 * Run one part on one application, because an admin pressed its button.
 * Returns the block as it stands afterwards.
 */
export async function runIntakeAssessment(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  uid: string,
  part: AssessmentPartName,
  now: Date = new Date(),
): Promise<Done<AssessmentBlock> | Refusal> {
  if (!isIdPart(uid) || !isIdPart(intakeId)) return refuse(404, NOT_FOUND_ERROR);
  const claimed = await claim(db, actor, termId, intakeId, uid, part, now);
  if (!claimed.ok) return claimed;
  const { facts } = claimed;
  try {
    const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now);
    if (!loaded.ok) {
      await release(facts.decisionRef, part);
      return refuse(404, NOT_FOUND_ERROR);
    }
    const { text, long } = applicationTextOf(facts, loaded.context.sets, intakeId);
    const at = now.toISOString();
    let result: Raw;
    if (part === "claude") {
      const answer = await askForClaudeRead({
        application: text,
        committee: "",
        reviewed: false,
        programmes: [{ id: intakeId, shortName: facts.entry.shortName }],
      });
      if (!answer.ok) {
        await release(facts.decisionRef, part);
        return refuse(500, answer.reason);
      }
      const read: StoredApplicationRead = { ...answer.read, at, fingerprint: fingerprintOf(text), reviewerUids: {} };
      result = { read, at };
    } else {
      const checked = await checkLongAnswers(long);
      const motivationShort = (facts.app?.sharedSnapshot?.aboutYou.motivation ?? "").trim();
      const check: PangramCheck = { ...checked, tooShort: motivationShort && wordCount(motivationShort) < PANGRAM_MIN_WORDS ? 1 : 0, at };
      result = { check, at };
    }
    const stored = await store(db, actor, termId, intakeId, uid, part, result);
    if (!stored.ok) {
      await release(facts.decisionRef, part);
      return stored;
    }
    const record = (await facts.decisionRef.get()).data();
    return { ok: true, value: await assessmentBlockOf(db, intakeId, asRecord(record).assessment, fingerprintOf(text)) };
  } catch (err) {
    console.error("[intake-assess] a run failed", termId, intakeId, part, err);
    await release(facts.decisionRef, part);
    return refuse(500, COULD_NOT_RUN);
  }
}

/** Where the application's current fingerprint is worked out for a panel. */
export function currentFingerprint(facts: Pick<DecisionFacts, "app" | "entry" | "term">, sets: Parameters<typeof reviewSections>[0], intakeId: string): string {
  return fingerprintOf(applicationTextOf(facts, sets, intakeId).text);
}

