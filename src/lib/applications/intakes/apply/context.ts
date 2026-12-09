import "server-only";
import type { DocumentReference, DocumentSnapshot, Firestore, Query, QuerySnapshot, Transaction } from "firebase-admin/firestore";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { own } from "../../keys";
import { QUESTION_SETS_SUBCOLLECTION } from "../../model";
import { formRef } from "../../repo";
import { isId } from "../../keys";
import { isIdPart } from "../collections";
import type { FormSet } from "../formModel";
import { formSetsInOrder, normaliseFormSet } from "../formNormalise";
import type { IntakeEntry, PerCourseTerm } from "../model";
import { intakeViewOf, readTerm, type IntakeRunFacts, type IntakeView } from "../view";
import { NO_SUCH_FORM } from "./model";

/**
 * THE TERM, THE INTAKE AND ITS SECTIONS, read the same way by the page that
 * draws an application, the routes that save and send it, and the lists that
 * count its sections. One reader, so what is shown and what is enforced are
 * read from the same documents.
 *
 * It reads through a {@link Reader}: the database, or a transaction (which
 * has to read everything before it writes anything). Every miss answers the
 * same, so what comes back never says whether a draft intake, an unknown one
 * or a combined form's programme was asked for.
 */

/** Reads documents from the database, or from the transaction a writer is in. */
export type Reader = {
  doc(ref: DocumentReference): Promise<DocumentSnapshot>;
  docs(refs: readonly DocumentReference[]): Promise<DocumentSnapshot[]>;
  query(query: Query): Promise<QuerySnapshot>;
};

export function readerOf(db: Firestore, tx?: Transaction): Reader {
  if (!tx) {
    return {
      doc: (ref) => ref.get(),
      docs: async (refs) => (refs.length === 0 ? [] : db.getAll(...refs)),
      query: (query) => query.get(),
    };
  }
  return {
    doc: (ref) => tx.get(ref),
    docs: async (refs) => (refs.length === 0 ? [] : tx.getAll(...refs)),
    query: (query) => tx.get(query),
  };
}

export type ApplyContext = {
  termId: string;
  intakeId: string;
  /** The stored term document, as stored, for `termRefusesWrites` and the lock fields. */
  stored: unknown;
  term: PerCourseTerm;
  entry: IntakeEntry;
  /** The intake as the apply page and the routes read it at `now`. */
  view: IntakeView;
  /** Every section of the term, in the order the term asks them. */
  sets: FormSet[];
};

export type ContextAnswer = { ok: true; context: ApplyContext } | { ok: false; status: 404; error: string };

const missing = (): ContextAnswer => ({ ok: false, status: 404, error: NO_SUCH_FORM });

export async function loadApplyContext(
  db: Firestore,
  reader: Reader,
  termId: string,
  intakeId: string,
  now: Date,
  /** `withSets: false` reads the term and the run and NONE of the question sets: `sets` comes back empty. For a page that draws no question. */
  { withSets = true }: { withSets?: boolean } = {},
): Promise<ContextAnswer> {
  if (!isId(termId) || !isIdPart(intakeId)) return missing();
  const termRef = formRef(db, termId);
  const [termSnap, setsSnap] = await Promise.all([
    reader.doc(termRef),
    withSets ? reader.query(termRef.collection(QUESTION_SETS_SUBCOLLECTION)) : Promise.resolve(null),
  ]);
  if (!termSnap.exists) return missing();
  const read = readTerm(termSnap.id, termSnap.data());
  if (!read || read.kind !== "per-course") return missing();
  const entry = own(read.term.programmes, intakeId);
  if (!entry) return missing();
  let run: IntakeRunFacts | null = null;
  if (entry.runId && isId(entry.runId)) {
    const runSnap = await reader.doc(db.collection("courseRuns").doc(entry.runId));
    if (runSnap.exists) {
      const found = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
      run = { id: found.id, status: found.status, startDate: found.startDate };
    }
  }
  const view = intakeViewOf(read, intakeId, run, now);
  if (!view) return missing();
  const sets: FormSet[] = [];
  for (const doc of setsSnap ? setsSnap.docs : []) {
    const set = normaliseFormSet(doc.id, termId, doc.data());
    if (set) sets.push(set);
  }
  return {
    ok: true,
    context: {
      termId,
      intakeId,
      stored: termSnap.data(),
      term: read.term,
      entry,
      view,
      sets: formSetsInOrder(read.term.questionSetIds, sets),
    },
  };
}
