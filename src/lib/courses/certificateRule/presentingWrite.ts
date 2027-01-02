import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { FINISHING_COLLECTION } from "../finishing/model";
import { intakeRuleId, normalizeIntakeRule, type IntakeRule } from "./model";
import {
  PRESENTING_KIND,
  PRESENTING_REFUSALS,
  normalizePresenting,
  parsePresented,
  parsePresentingChoice,
  presentingId,
  type PresentingChoice,
  type PresentingRecord,
  type PresentingWay,
} from "./presenting";

/**
 * THE WRITERS OF A PERSON'S PRESENTING RECORD (`./presenting.ts` says what it
 * holds), and the one function that deletes the lines of why on a run.
 * Nothing else writes the record; no route or page calls any of them yet.
 *
 *  - `writePresentingChoiceIn`: the person's own choice, and its line of why.
 *    Going back to the first way deletes the line.
 *  - `writePresentedIn`: what a lead or an admin recorded: one of the four
 *    ways, or nothing after an undo. Nobody records their own.
 *  - `readLinesOfWhyIn`: every line of why on a run, read in a transaction,
 *    with the write that deletes them all: for presenting being switched off
 *    and for the course's close.
 *
 * Each reads what it needs FIRST, in the transaction, and then writes: call
 * it after every other read of the transaction. Each decides nothing about
 * who may write: its caller admits the person first (the person for their
 * own choice; the course's standing leads and admins for a record).
 *
 * The line of why is handed to nobody from here: no answer of these
 * functions carries it.
 */

/** A write refused, in the words its caller shows, before anything is written. */
export class PresentingRefused extends Error {
  constructor(readonly words: string) {
    super(words);
    this.name = "PresentingRefused";
  }
}

/**
 * The rule and the record, read in the transaction; a record of another kind
 * at the address is never written over. A run or an account id that cannot
 * be a document's is a plain error (the caller's mistake, not a refusal
 * anybody reads).
 */
async function readBoth(tx: Transaction, db: Firestore, runId: string, uid: string): Promise<{ rule: IntakeRule | null; ref: DocumentReference; before: PresentingRecord | null }> {
  if (!runId || runId.includes("/") || !uid || uid.includes("/")) throw new Error("A presenting record needs a run id and an account id, neither empty nor holding a slash.");
  const rows = db.collection(FINISHING_COLLECTION);
  const ref = rows.doc(presentingId(runId, uid));
  const [ruleSnap, snap] = await Promise.all([tx.get(rows.doc(intakeRuleId(runId))), tx.get(ref)]);
  const rule = ruleSnap.exists ? normalizeIntakeRule(ruleSnap.id, (ruleSnap.data() ?? {}) as Record<string, unknown>) : null;
  const raw = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
  if (raw && raw.kind !== PRESENTING_KIND) throw new Error("A document of another kind is at this presenting record's address.");
  return { rule, ref, before: raw ? normalizePresenting(snap.id, raw) : null };
}

/** What a write left: the way chosen and the way recorded, never the line. */
export type PresentingWritten = { chose: PresentingWay | null; presented: PresentingWay | null };

/**
 * THE PERSON'S CHOICE: the way they will present and, for any way but the
 * first, their one line of why. Checked again against the rule read in the
 * transaction (`parsePresentingChoice`): refused where presenting does not
 * count, the way asks for a line and has none, or the second date is chosen
 * where the course holds none. The first way keeps no line, so going back to
 * it deletes one. What a lead recorded is left as it is.
 */
export async function writePresentingChoiceIn(
  tx: Transaction,
  db: Firestore,
  input: { runId: string; uid: string; choice: PresentingChoice },
): Promise<PresentingWritten> {
  const { rule, ref, before } = await readBoth(tx, db, input.runId, input.uid);
  const parsed = parsePresentingChoice(input.choice, rule);
  if (!parsed.ok) throw new PresentingRefused(parsed.error);
  const { way, why } = parsed.value;
  tx.set(
    ref,
    { kind: PRESENTING_KIND, runId: input.runId, uid: input.uid, chose: way, why, whyHeld: why !== "", choseAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
  return { chose: way, presented: before?.presented ?? null };
}

/**
 * WHAT A LEAD OR AN ADMIN RECORDED: that the person presented, in one of the
 * four ways, or `null` for an undo. Checked again against the rule
 * (`parsePresented`): refused where presenting does not count, or the second
 * date is recorded where the course holds none; and refused to anybody
 * recording their own. An undo clears the way, its time and who recorded it,
 * and writes nothing where there is no record. What the person chose and
 * their line are left as they are.
 */
export async function writePresentedIn(
  tx: Transaction,
  db: Firestore,
  input: { runId: string; uid: string; presented: PresentingWay | null; byUid: string },
): Promise<PresentingWritten> {
  const { rule, ref, before } = await readBoth(tx, db, input.runId, input.uid);
  const parsed = parsePresented({ presented: input.presented }, rule);
  if (!parsed.ok) throw new PresentingRefused(parsed.error);
  if (input.byUid === input.uid) throw new PresentingRefused(PRESENTING_REFUSALS.ownRecord);
  const { presented } = parsed.value;
  if (presented === null && before === null) return { chose: null, presented: null };
  tx.set(
    ref,
    {
      kind: PRESENTING_KIND,
      runId: input.runId,
      uid: input.uid,
      presented,
      presentedAt: presented === null ? null : FieldValue.serverTimestamp(),
      byUid: presented === null ? null : input.byUid,
    },
    { merge: true },
  );
  return { chose: before?.chose ?? null, presented };
}

/**
 * EVERY LINE OF WHY ON A RUN, read in the transaction by one equality on the
 * run, with the write that deletes them all: `deleteAll()` empties each line
 * and leaves the way chosen and the way recorded as they are. For presenting
 * being switched off (in the rule's own save) and for the course's close.
 * Read it before the transaction's first write; call `deleteAll()` after its
 * last read. A record of another run, or of another kind, is never touched.
 */
export async function readLinesOfWhyIn(tx: Transaction, db: Firestore, runId: string): Promise<{ count: number; deleteAll: () => void }> {
  const snap = await tx.get(db.collection(FINISHING_COLLECTION).where("runId", "==", runId));
  const held = snap.docs.filter((doc) => {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    return data.kind === PRESENTING_KIND && data.runId === runId && (data.whyHeld === true || (typeof data.why === "string" && data.why !== ""));
  });
  return {
    count: held.length,
    deleteAll: () => {
      for (const doc of held) tx.update(doc.ref, { why: "", whyHeld: false });
    },
  };
}
