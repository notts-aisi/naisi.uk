import "server-only";
import { createHash } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { runNamedByIntakeIfKnown } from "@/lib/applications/intakes/placing/intakeRun";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { FINISHING_COLLECTION } from "../finishing/model";
import { countingPiecesOf, type CountingPiece, type ReadableWeek } from "../weekBlocks/reader";
import {
  INTAKE_RULE_KIND,
  INTAKE_RULE_LIMITS,
  INTAKE_RULE_REFUSALS,
  NO_CERTIFICATE_FINGERPRINT,
  inPersonNeededOf,
  intakeRuleId,
  normalizeIntakeRule,
  parseIntakeRuleSettings,
  sessionsNeededOf,
  taughtSessionsOf,
  type IntakeRule,
  type IntakeRuleSettings,
  type RulePiece,
} from "./model";
import { certificateRuleSentence } from "./words";

/**
 * THE ONE WRITER OF AN INTAKE'S CERTIFICATE RULE (`./model.ts` says what it
 * holds). The settings' route calls it inside its own transaction, once it
 * has decided the caller may save the course's settings; nothing else writes
 * the document.
 *
 * From what it is handed it builds everything nobody types: the pieces
 * switched on in the run's own weeks (`countingPiecesOf`), the taught
 * sessions of the run's plan (`taughtSessionsOf`), the sentence
 * (`certificateRuleSentence`, over the sessions needed as a number) and its
 * fingerprint. It stamps `setAt` at every save, `firstSetAt` at the first
 * only, and `byUid`. Where presenting counts it stores `presenting: true` and
 * the occasion (`symposium`), and the sentence says it; with presenting off
 * neither key is stored, so such a rule is stored exactly as before.
 *
 * It READS THE RULE'S OWN DOCUMENT FIRST, in the transaction, and then
 * writes it: call it after every other read of the transaction. It refuses
 * (`IntakeRuleRefused`, in staff words) settings the run's taught sessions
 * cannot hold, a date more than two years after the day of the save (`now`)
 * or a second date not after the first, more pieces than the rule keeps, and
 * words too long to keep;
 * and it throws on a run whose document is the combined form's rule, which
 * no intake's save may overwrite, and on a run no intake of a per-course term
 * names (`runNamedByIntakeIfKnown`: a combined form's run, a run nobody
 * names, or one it cannot tell about), so no such run ever keeps an intake's
 * rule.
 *
 * NEVER: write the document any other way; call it from a page; call it
 * without the caller's own gate (it checks no person).
 */

/** A save refused, in staff words, before anything is written. */
export class IntakeRuleRefused extends Error {
  constructor(readonly words: string) {
    super(words);
    this.name = "IntakeRuleRefused";
  }
}

export type IntakeRuleWriteInput = {
  run: CourseRunDoc;
  /** As `parseIntakeRuleSettings` gave them; checked again here against the run. */
  settings: IntakeRuleSettings;
  /** The run's own weeks (`courseRuns/{runId}/weeks`), whose switched-on pieces count. */
  weeks: ReadonlyArray<ReadableWeek & { id: string; weekNumber: number }>;
  /** Who is saving. */
  byUid: string;
  /** The moment of the save, which no date may be more than two years after; the clock when absent. */
  now?: Date;
};

export type IntakeRuleWritten = {
  /** The rule as it was before this save, or null at the first. */
  before: IntakeRule | null;
  /** What was written, without its two times (the server's own). */
  written: Omit<IntakeRule, "setAt" | "firstSetAt">;
  /** The pieces named in the words, in page order, with their names as the weeks held them. */
  pieces: CountingPiece[];
  /** No rule of this kind was stored before: the first save. */
  first: boolean;
  /** The words people read differ from the words stored before: none before, and none now, is no change. */
  wordsChanged: boolean;
};

/** The first 16 hex characters of the SHA-256 of the words; `"none"` for a course with no certificate. */
export function fingerprintOf(words: string): string {
  return words ? createHash("sha256").update(words, "utf8").digest("hex").slice(0, 16) : NO_CERTIFICATE_FINGERPRINT;
}

/** A time as stored, or null. */
function dateOf(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const holder = value as { toDate?: () => Date } | null;
  return holder && typeof holder.toDate === "function" ? holder.toDate() : null;
}

/**
 * WHAT A SAVE WOULD STORE, worked out without writing: the fields and the
 * pieces named, or the refusal. The writer stores exactly this; a page that
 * shows the sentence before the save asks it too, so the two never differ.
 */
export function intakeRuleToStore(input: Omit<IntakeRuleWriteInput, "byUid">): { ok: true; fields: Omit<IntakeRule, "setAt" | "firstSetAt" | "byUid">; pieces: CountingPiece[] } | { ok: false; words: string } {
  const { run } = input;
  const taught = taughtSessionsOf(run);
  const parsed = parseIntakeRuleSettings(input.settings, taught, input.now);
  if (!parsed.ok) return { ok: false, words: parsed.error };
  const settings = parsed.value;
  if (!settings.gives) {
    return {
      ok: true,
      fields: { runId: run.id, gives: false, sessions: null, inPerson: 0, pieces: [], taught, words: "", fingerprint: NO_CERTIFICATE_FINGERPRINT },
      pieces: [],
    };
  }
  const pieces = countingPiecesOf(input.weeks);
  if (pieces.length > INTAKE_RULE_LIMITS.maxPieces) return { ok: false, words: INTAKE_RULE_REFUSALS.tooManyPieces };
  const needed = sessionsNeededOf(settings, taught);
  const inPerson = inPersonNeededOf(settings, taught);
  // Presenting and its occasion are kept only while presenting is on: no key at all otherwise.
  const presenting = settings.presenting === true && settings.symposium ? { presenting: true as const, symposium: settings.symposium } : {};
  const words = certificateRuleSentence({ gives: true, needed, taught, inPerson, pieces, ...presenting }) ?? "";
  if (!words || words.length > INTAKE_RULE_LIMITS.maxWords) return { ok: false, words: INTAKE_RULE_REFUSALS.wordsTooLong };
  const stored: RulePiece[] = pieces.map(({ weekId, blockId, kind }) => ({ weekId, blockId, kind }));
  return {
    ok: true,
    fields: { runId: run.id, gives: true, sessions: settings.sessions, inPerson: settings.inPerson, pieces: stored, taught, words, fingerprint: fingerprintOf(words), ...presenting },
    pieces,
  };
}

/** THE ONE WRITE (see the module comment). */
export async function writeIntakeRuleIn(tx: Transaction, db: Firestore, input: IntakeRuleWriteInput): Promise<IntakeRuleWritten> {
  // Outside the transaction: which term names the run is read, never written, here.
  if ((await runNamedByIntakeIfKnown(db, input.run.id)) !== true) throw new Error("No intake names this run: an intake's certificate rule is kept only on an intake's run.");
  const ref = db.collection(FINISHING_COLLECTION).doc(intakeRuleId(input.run.id));
  const snap = await tx.get(ref);
  const raw = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
  if (raw && raw.kind !== INTAKE_RULE_KIND) throw new Error("This run keeps a rule of another kind: an intake's rule cannot be written over it.");
  const before = raw ? normalizeIntakeRule(snap.id, raw) : null;
  const built = intakeRuleToStore(input);
  if (!built.ok) throw new IntakeRuleRefused(built.words);
  const written = { ...built.fields, byUid: input.byUid };
  tx.set(ref, {
    kind: INTAKE_RULE_KIND,
    ...written,
    setAt: FieldValue.serverTimestamp(),
    firstSetAt: before?.firstSetAt ?? dateOf(raw?.firstSetAt) ?? FieldValue.serverTimestamp(),
  });
  return {
    before,
    written,
    pieces: built.pieces,
    first: raw === null,
    wordsChanged: (before?.fingerprint ?? NO_CERTIFICATE_FINGERPRINT) !== written.fingerprint,
  };
}
