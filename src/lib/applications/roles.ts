import "server-only";
import { FieldValue, type DocumentSnapshot, type Firestore } from "firebase-admin/firestore";
import { isNamedWithStanding } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { isEligibleAdmissionsReviewer, normalizeUser } from "@/lib/firestore/users";
import { own } from "./keys";
import { leadsOf } from "./leads";
import { APPLICATION_LIMITS } from "./model";
import { isApplicationForm, normaliseForm, type ApplicationForm } from "./normalise";

/**
 * APPOINTING A PROGRAMME'S LEAD AND ITS REVIEWERS. The one writer.
 *
 * This is an ACCESS GRANT, not authoring: being named here is what lets a
 * person read applications, which are personal. So it has the same three
 * properties as the round roles route it sits beside:
 *
 *  - ONLY AN ADMIN CHANGES THE LEAD. A programme's own lead may add and
 *    remove its reviewers, and nobody else may.
 *  - EVERYBODY NAMED IS CHECKED AGAINST THEIR LIVE USER DOCUMENT. A lead or a
 *    reviewer has to be an admin or SU-recognised committee, read at request
 *    time and never taken from the browser, and a refusal names the person
 *    rather than dropping them, because a reviewer who vanishes from a saved
 *    list is a programme that quietly ends up under-staffed.
 *  - THE ROUND'S OWN `reviewerUids` IS KEPT AS THE UNION of every lead and
 *    reviewer on the form, together with the server-owned
 *    `users.admissionsReviewer` flag that draws the sidebar entry. Every
 *    existing gate keys off those two, so they keep meaning "this person is
 *    on this round" without any of them learning about programmes.
 *
 * The write is one transaction on the round, so two people editing two
 * programmes at once each see the other's change in the union.
 *
 * WHO MAY, AND WHO MAY BE NAMED, ARE BOTH DECIDED INSIDE THAT TRANSACTION.
 * The caller's standing is asked of the form the transaction read, and each
 * named person's eligibility of the user documents it read, so there is no
 * moment between the check and the write in which a lead could have been
 * replaced or somebody named could have stopped being eligible: either
 * change makes the transaction run again and meet the refusal. The same two
 * questions are asked once before it as well, of a plain read, so that a
 * request which is plainly not allowed is answered without opening one. That
 * earlier answer decides nothing by itself.
 */

export type ProgrammeRolesChange = {
  /** Omit to leave the lead as it is. Null removes the lead. */
  leadUid?: string | null;
  /** Omit to leave the reviewers as they are. */
  reviewerUids?: string[];
};

export type ProgrammeRolesResult =
  | { ok: true; form: ApplicationForm; added: string[]; removed: string[] }
  | { ok: false; status: 400 | 403 | 404; error: string; uids?: string[] };

function refuse(
  status: 400 | 403 | 404,
  error: string,
  uids?: string[],
): ProgrammeRolesResult {
  return uids ? { ok: false, status, error, uids } : { ok: false, status, error };
}

/** Everybody a form names: every lead (an intake's co-leads among them) and every reviewer, once each. */
export function everyoneNamedOn(form: Pick<ApplicationForm, "programmeIds" | "programmes">): string[] {
  const named: string[] = [];
  for (const programmeId of form.programmeIds) {
    const programme = own(form.programmes, programmeId);
    if (!programme) continue;
    for (const uid of [...leadsOf(programme), ...programme.reviewerUids]) {
      if (uid && !named.includes(uid)) named.push(uid);
    }
  }
  return named;
}

export type Refused = Extract<ProgrammeRolesResult, { ok: false }>;

/**
 * Why this caller may not make this change to this programme, or null when
 * they may. Asked of whichever reading of the programme it is handed: the
 * answer that counts is the one from the form the transaction read.
 */
function notTheirs(
  actor: SessionUser,
  programme: { leadUid: string | null },
  change: ProgrammeRolesChange,
): Refused | null {
  const isAdmin = actor.role === "admin";
  const isLead = isNamedWithStanding(actor, "admissionRounds.leadUid", programme.leadUid);
  if (!isAdmin && !isLead) {
    return {
      ok: false,
      status: 403,
      error: "Only an admin or this programme's lead can change who reviews it.",
    };
  }
  if (change.leadUid !== undefined && !isAdmin) {
    return { ok: false, status: 403, error: "Only an admin can change the lead." };
  }
  return null;
}

/**
 * Of these accounts, in the order handed, the first that may be named as a
 * lead: it has an account, and is an admin or SU-recognised committee (the
 * bar {@link cannotBeNamed} holds every new name to). Null when none may.
 * What moves a co-lead up when the lead goes, so a co-lead who has since lost
 * the bar never becomes the lead while another still meets it.
 */
export function firstWhoMayBeNamed(docs: readonly DocumentSnapshot[]): string | null {
  for (const doc of docs) {
    if (doc.exists && isEligibleAdmissionsReviewer(normalizeUser(doc.id, doc.data() ?? {}))) return doc.id;
  }
  return null;
}

/**
 * Why these people cannot be named, or null when every one of them can: each
 * has to have an account, and to be an admin or SU-recognised committee, on
 * the user documents it is handed.
 */
export function cannotBeNamed(docs: readonly DocumentSnapshot[]): Refused | null {
  const missing: string[] = [];
  const ineligible: string[] = [];
  for (const doc of docs) {
    if (!doc.exists) {
      missing.push(doc.id);
      continue;
    }
    const candidate = normalizeUser(doc.id, doc.data() ?? {});
    if (!isEligibleAdmissionsReviewer(candidate)) {
      ineligible.push(candidate.displayName || candidate.email || doc.id);
    }
  }
  if (missing.length > 0) {
    return {
      ok: false,
      status: 400,
      error: "Somebody named here no longer has an account on this site. Reload and save again.",
      uids: missing,
    };
  }
  if (ineligible.length > 0) {
    return {
      ok: false,
      status: 400,
      error:
        `${ineligible.join(", ")} cannot be named here. Leads and reviewers have to be admins or ` +
        "SU-recognised committee, because they read applications.",
      uids: ineligible,
    };
  }
  return null;
}

function cleanUids(raw: readonly string[]): string[] {
  const out: string[] = [];
  for (const value of raw) {
    const uid = typeof value === "string" ? value.trim() : "";
    if (uid && !out.includes(uid)) out.push(uid);
  }
  return out;
}

/**
 * THE SIDEBAR FLAG, kept in step with who a round names. On for everybody
 * newly named, off for everybody taken off the round who is not still named
 * on another round. Both lookups are single-field, so neither needs a
 * composite index. The flag is a hint and never the boundary, so it is set
 * after the transaction that named the people, not inside it.
 *
 * Called by every writer that changes who a round's programmes or intakes
 * name, so the flag has one meaning wherever it is set.
 */
export async function syncReviewerFlags(
  db: Firestore,
  roundId: string,
  added: readonly string[],
  removed: readonly string[],
): Promise<void> {
  const stillElsewhere = new Set<string>();
  for (const uid of removed) {
    const asReviewer = await db
      .collection(ROUNDS_COLLECTION)
      .where("reviewerUids", "array-contains", uid)
      .get();
    if (asReviewer.docs.some((doc) => doc.id !== roundId)) {
      stillElsewhere.add(uid);
      continue;
    }
    const asDecider = await db
      .collection(ROUNDS_COLLECTION)
      .where("finalDeciderUid", "==", uid)
      .get();
    if (asDecider.docs.some((doc) => doc.id !== roundId)) stillElsewhere.add(uid);
  }
  const toClear = removed.filter((uid) => !stillElsewhere.has(uid));
  const flagWrites = [...added.map((uid) => [uid, true] as const), ...toClear.map((uid) => [uid, false] as const)];
  if (flagWrites.length > 0) {
    // An account deleted since it was named has no document to update, and one
    // missing document would reject the whole batch.
    const docs = await db.getAll(...flagWrites.map(([uid]) => db.collection("users").doc(uid)));
    const present = new Set(docs.filter((doc) => doc.exists).map((doc) => doc.id));
    const batch = db.batch();
    let writes = 0;
    for (const [uid, value] of flagWrites) {
      if (!present.has(uid)) continue;
      batch.update(db.collection("users").doc(uid), { admissionsReviewer: value });
      writes += 1;
    }
    if (writes > 0) await batch.commit();
  }
}

/**
 * The console flag for EVERYBODY a writer has just left named, not only the
 * difference its own change made: a person whose flag is not on gets it. A
 * retry after a flag write failed once finds the person already named, so
 * only this mends it. Never turns a flag off (that is `syncReviewerFlags`),
 * and passes over an account that no longer has a document.
 */
export async function ensureReviewerFlags(db: Firestore, named: readonly string[]): Promise<void> {
  const uids = [...new Set(named)];
  if (uids.length === 0) return;
  const docs = await db.getAll(...uids.map((uid) => db.collection("users").doc(uid)));
  const behind = docs.filter((doc) => doc.exists && (doc.data() ?? {}).admissionsReviewer !== true);
  if (behind.length === 0) return;
  const batch = db.batch();
  for (const doc of behind) batch.update(doc.ref, { admissionsReviewer: true });
  await batch.commit();
}

export async function setProgrammeRoles(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  change: ProgrammeRolesChange,
): Promise<ProgrammeRolesResult> {
  const roundRef = db.collection(ROUNDS_COLLECTION).doc(roundId);

  // People this save could take off the form are looked up BEFORE the
  // transaction: whether another round still names them decides whether they
  // keep the sidebar flag. The flag is a hint and never the boundary, so a
  // read that is a moment stale costs a link, not access.
  const before = await roundRef.get();
  if (!before.exists || !isApplicationForm(before.data())) {
    return refuse(404, "There is no application form here.");
  }
  const stale = normaliseForm(before.id, before.data());
  // Read as the form's own key. `programmeId` is the caller's, and it goes on
  // to be written into a field path below, so anything the form does not hold
  // as a programme stops here.
  const staleProgramme = own(stale.programmes, programmeId);
  if (!staleProgramme) return refuse(404, "That programme is not on this form.");

  // Asked here of a plain read, to answer a request that is plainly not
  // allowed without opening a transaction, and asked AGAIN inside the
  // transaction, of the form it reads. The second answer is the one that
  // counts.
  const notAllowed = notTheirs(actor, staleProgramme, change);
  if (notAllowed) return notAllowed;

  const nextReviewers =
    change.reviewerUids === undefined ? null : cleanUids(change.reviewerUids);
  if (nextReviewers && nextReviewers.length > APPLICATION_LIMITS.maxProgrammeReviewers) {
    return refuse(
      400,
      `A programme takes at most ${APPLICATION_LIMITS.maxProgrammeReviewers} reviewers.`,
    );
  }
  const nextLead =
    change.leadUid === undefined
      ? undefined
      : typeof change.leadUid === "string" && change.leadUid.trim()
        ? change.leadUid.trim()
        : null;

  // Eligibility, against each newly named person's LIVE user document. The
  // same early answer as above, and asked again inside the transaction.
  const toCheck = cleanUids([...(nextReviewers ?? []), ...(nextLead ? [nextLead] : [])]);
  const userRefs = toCheck.map((uid) => db.collection("users").doc(uid));
  if (userRefs.length > 0) {
    const unnameable = cannotBeNamed(await db.getAll(...userRefs));
    if (unnameable) return unnameable;
  }

  type Written = { ok: true; added: string[]; removed: string[] };
  const outcome = await db.runTransaction(async (tx): Promise<Written | Refused | null> => {
    const snap = await tx.get(roundRef);
    if (!snap.exists || !isApplicationForm(snap.data())) return null;
    const form = normaliseForm(snap.id, snap.data());
    const programme = own(form.programmes, programmeId);
    if (!programme) return null;

    // WHO MAY, from the form this transaction read. A lead who was replaced
    // after the request began is no longer this programme's lead here.
    const noLongerTheirs = notTheirs(actor, programme, change);
    if (noLongerTheirs) return noLongerTheirs;
    // WHO MAY BE NAMED, from the user documents this transaction read.
    // Somebody whose standing changes while it runs makes it run again.
    if (userRefs.length > 0) {
      const noLongerNameable = cannotBeNamed(await tx.getAll(...userRefs));
      if (noLongerNameable) return noLongerNameable;
    }

    // Who the form names NOW is read from the programmes as well as from the
    // stored union, so a union that has drifted is repaired by the next save
    // rather than trusted: somebody named on a programme and missing from the
    // union still loses their flag when they are taken off.
    const namedBefore = new Set([
      ...form.round.reviewerUids,
      ...everyoneNamedOn(form),
      ...(form.round.finalDeciderUid ? [form.round.finalDeciderUid] : []),
    ]);

    const leadUid = nextLead === undefined ? programme.leadUid : nextLead;
    const reviewerUids = nextReviewers ?? programme.reviewerUids;
    const next = {
      ...form,
      programmes: { ...form.programmes, [programmeId]: { ...programme, leadUid, reviewerUids } },
    };
    const union = everyoneNamedOn(next);
    const namedAfter = new Set([
      ...union,
      ...(form.round.finalDeciderUid ? [form.round.finalDeciderUid] : []),
    ]);

    tx.update(roundRef, {
      [`programmes.${programmeId}.leadUid`]: leadUid,
      [`programmes.${programmeId}.reviewerUids`]: reviewerUids,
      reviewerUids: union,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      ok: true,
      added: [...namedAfter].filter((uid) => !namedBefore.has(uid)),
      removed: [...namedBefore].filter((uid) => !namedAfter.has(uid)),
    };
  });
  if (!outcome) return refuse(404, "That programme is not on this form.");
  if (!outcome.ok) return outcome;

  await syncReviewerFlags(db, roundId, outcome.added, outcome.removed);

  const saved = await roundRef.get();
  return {
    ok: true,
    form: normaliseForm(saved.id, saved.data()),
    added: outcome.added,
    removed: outcome.removed,
  };
}
