import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeUser } from "@/lib/firestore/users";
import { own } from "../../keys";
import { withoutOwnApplication, type IntakeAccess } from "../access";
import { loadApplyContext, readerOf, type ApplyContext, type Reader } from "../apply/context";
import { normaliseIntakeApplication } from "../apply/normalise";
import { storedReplySaysAnswered } from "../apply/outcome";
import { intakeTaking } from "../apply/window";
import { INTAKE_APPLICATIONS_COLLECTION, isIdPart } from "../collections";
import { pendingOutcome } from "../decide/state";
import { normaliseIntakeDecision } from "../review/decision";
import { accessOfIntake } from "../review/world";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";
import { inGroup, type StageFact } from "./groups";
import { STAGE_GROUPS, type StageGroup } from "./model";

/**
 * WHAT A STAGE EMAIL'S SCREEN AND SEND ARE DRAWN FROM, read in two steps so
 * that nobody is read about before they are known to be a decider:
 *
 *  1. {@link openStage}: the term, the intake and who may, from the same
 *     reader the apply screens use (so what is shown and what is enforced
 *     come from the same documents).
 *  2. {@link readPeople}: every application of the intake, the decision on
 *     each, and the account of each person, and from them the five groups.
 *
 * Both take a `Reader`: the database, or the transaction a send is in. A send
 * calls them INSIDE its transaction, so the list it emails is the list at
 * that moment and never the one a page showed.
 *
 * Nobody is in a group who is the caller (nobody emails their own
 * application as an applicant), whose account is gone, or whose application
 * carries no address. STAFF ONLY: it names the decisions collection.
 */

export type StagePerson = {
  uid: string;
  /** Where it goes: the address on the application, or on the account when the application has none. Never stored. */
  to: string;
  /** Their preferred name where they gave one, else the first word of their name, else "there". */
  firstName: string;
};

export type StageOpen = {
  context: ApplyContext;
  access: IntakeAccess;
  /** Whether the intake takes applications right now, read from the stored intake. */
  taking: boolean;
};

export type StagePeople = Record<StageGroup, StagePerson[]>;

export async function openStage(db: Firestore, reader: Reader, termId: string, intakeId: string, now: Date): Promise<StageOpen | null> {
  const loaded = await loadApplyContext(db, reader, termId, intakeId, now);
  if (!loaded.ok) return null;
  const { context } = loaded;
  return {
    context,
    access: accessOfIntake(termId, intakeId, context.entry),
    taking: intakeTaking(context.view, now).ok,
  };
}

const NO_FIRST_NAME = "there";

/** A person's first name from their account, never from a request. */
export function firstNameOf(account: { displayName?: string | null; profile?: { preferredName?: string | null } | null }): string {
  const preferred = account.profile?.preferredName?.trim();
  if (preferred) return preferred.slice(0, 60);
  const first = account.displayName?.trim().split(/\s+/)[0];
  return first ? first.slice(0, 60) : NO_FIRST_NAME;
}

/** The people in one group: read through `own`, so a group name nobody made reads as nobody. */
export const peopleIn = (people: StagePeople, group: StageGroup): StagePerson[] => own(people, group) ?? [];

const emptyPeople = (): StagePeople => ({ started: [], "in-review": [], "on-hold": [], "accepted-no-reply": [], everyone: [] });

export async function readPeople(db: Firestore, reader: Reader, open: StageOpen, caller: SessionUser): Promise<StagePeople> {
  const { context } = open;
  const { termId, intakeId } = context;
  const [apps, decisions] = await Promise.all([
    reader.query(db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId)),
    reader.query(db.collection(INTAKE_DECISIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId)),
  ]);
  const decisionByUid = new Map<string, ReturnType<typeof normaliseIntakeDecision>>();
  for (const doc of decisions.docs) {
    const read = normaliseIntakeDecision(doc.id, doc.data());
    if (read && read.termId === termId && read.intakeId === intakeId) decisionByUid.set(read.uid, read);
  }
  type Row = { fact: StageFact; email: string; at: number };
  const rows: Row[] = [];
  for (const doc of apps.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    // Read by the ids the document is KEYED by, never by fields it stores.
    if (!read || read.termId !== termId || read.intakeId !== intakeId || !isIdPart(read.uid)) continue;
    const decision = decisionByUid.get(read.uid) ?? null;
    const raw = (doc.data() ?? {}) as Record<string, unknown>;
    rows.push({
      email: read.email.trim(),
      at: (read.sentAt ?? read.createdAt)?.getTime() ?? 0,
      fact: {
        uid: read.uid,
        stage: read.stage,
        keptBack: read.keptBack !== null,
        wasSent: read.wasSent,
        resultOutcome: read.result?.outcome ?? null,
        resultWasSent: read.resultWasSent,
        invited: read.via === "invitation" && read.result?.outcome === "invitation",
        replyGiven: storedReplySaysAnswered(raw.reply),
        placeEnded: read.placeEnded !== null,
        decision: decision
          ? {
              outcome: decision.outcome,
              hold: decision.hold,
              wasSent: decision.wasSent,
              unreadable: decision.unreadable,
              pendingSend: decision.wasSent && pendingOutcome(decision) !== null,
            }
          : null,
      },
    });
  }
  // Nobody is emailed as an applicant to their own intake: the caller's own is left out before anything else.
  const allowed = new Set(withoutOwnApplication(caller, rows.map((row) => row.fact.uid)));
  const candidates = rows.filter((row) => allowed.has(row.fact.uid));
  const accounts = await reader.docs(candidates.map((row) => db.collection("users").doc(row.fact.uid)));
  const people = emptyPeople();
  const ordered = candidates
    .map((row, at) => ({ row, account: accounts[at] }))
    .sort((a, b) => a.row.at - b.row.at || a.row.fact.uid.localeCompare(b.row.fact.uid));
  for (const { row, account } of ordered) {
    // An account that has gone is nobody.
    if (!account || !account.exists) continue;
    const user = normalizeUser(account.id, account.data() ?? {});
    const to = row.email || (user.email ?? "").trim();
    if (!to) continue;
    const person: StagePerson = { uid: row.fact.uid, to, firstName: firstNameOf(user) };
    for (const group of STAGE_GROUPS) if (inGroup(group, row.fact, open.taking)) peopleIn(people, group).push(person);
  }
  return people;
}

export { readerOf };
