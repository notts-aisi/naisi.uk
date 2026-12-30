import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { listTermsForHub } from "@/lib/applications/handover/run";
import { own } from "@/lib/applications/keys";
import type { ProgrammeKind } from "@/lib/applications/model";
import type { ApplicationForm } from "@/lib/applications/normalise";
import { leadsOf, leadsWithStanding } from "@/lib/applications/leads";
import { holdsStanding } from "@/lib/firebase/eligibility";
import type { Role, SessionUser } from "@/lib/firebase/session";
import { firstWord } from "@/lib/firestore/applicationEmails";

/**
 * THE LEAD OF THE PROGRAMME THAT NAMES A COURSE RUN, AND WHETHER THEY STILL
 * STAND. The one answer, for a gate and for a sender alike.
 *
 * A course run has no lead of its own. A programme on an application form
 * names the run its people go onto (`programmes.<id>.runId`, written only by
 * `setProgrammeRun` in `src/lib/applications/handover/run.ts`), and that
 * programme's lead (`programmes.<id>.leadUid`) leads the run. An intake of a
 * per-course term names the run made for it the same way (written when the
 * course is added to the term, `src/lib/applications/intakes/write.ts`), and
 * its lead leads that run, as does each of its co-leads (`coLeadUids`, through
 * `leadsWithStanding`). Two kinds of code ask about them:
 *
 *  - A GATE asks whether the person making the request is that lead
 *    (`programmeLedBy`), and holds them to the bar with their live session.
 *  - A SENDER OR A JOB asks who leads: every lead who stands
 *    (`readRunLeads`, for who is given a task and who a sentence names), the
 *    lead who signs an email (`readSigningLead`: the one who pressed, else the
 *    first), or one lead to ask (`readRunLead`). The leads are not the person
 *    asking, so their stored accounts are read and held to the same bar.
 *
 * ## Derived when it is asked, and kept nowhere
 *
 * Nothing copies the lead onto the run: not onto `trackLeadUids`, not onto
 * anything else. The forms are read each time the question is put, so a lead
 * who is replaced, whose programme stops naming the run, or who no longer
 * meets the bar is nobody on the run from the next request.
 *
 * ## The bar is asked again, in one place
 *
 * A lead is appointed behind the reviewer bar (`admissionRounds.leadUid` in
 * `src/lib/firebase/eligibility.ts`: an admin or SU-recognised committee),
 * and nothing clears the name when the account changes. Every answer here
 * goes through `leadsNamingProgramme`, which asks `leadsWithStanding`.
 *
 * ## One programme, or nobody
 *
 * `setProgrammeRun` lets one programme, on one form, name a run. Should two
 * ever be stored naming the same run, nobody leads it through either: the
 * answer is never a guess between them.
 *
 * Staff only: it reads every form's programmes. Nothing that builds an
 * applicant's page may import it.
 */

/** The programme that names a run, as far as the question of its lead needs it. */
export type NamingProgramme = {
  roundId: string;
  programmeId: string;
  /** The uid the form names as the programme's lead, or null. Not held to any bar yet. */
  leadUid: string | null;
  /**
   * An intake's co-leads, present only when it names any (never on a combined
   * form). Each leads the run as the lead does, and signs what they send (`readSigningLead`).
   */
  coLeadUids?: readonly string[];
  /** The programme's short name ("AGI Strategy"), or null when it has none. */
  shortName: string | null;
  /** A fellowship or an incubator: Publish sends an incubator's people their own email. */
  kind: ProgrammeKind;
};

/**
 * The one programme, on any of these forms in any state, whose `runId` names
 * this run. Null when none does, and when more than one does. Pure.
 */
export function namingProgrammeIn(
  forms: readonly ApplicationForm[],
  runId: string,
): NamingProgramme | null {
  if (!runId) return null;
  const found: NamingProgramme[] = [];
  for (const form of forms) {
    for (const programmeId of form.programmeIds) {
      const programme = own(form.programmes, programmeId);
      if (!programme || programme.runId !== runId) continue;
      found.push({
        roundId: form.round.id,
        programmeId,
        leadUid: programme.leadUid,
        ...(programme.coLeadUids && programme.coLeadUids.length > 0 ? { coLeadUids: [...programme.coLeadUids] } : {}),
        shortName: programme.shortName.trim() || null,
        kind: programme.kind,
      });
    }
  }
  return found.length === 1 ? found[0] : null;
}

/**
 * The programme that names this run, read from every term of either kind
 * (`listTermsForHub`: one equality on one field for each kind). An intake of
 * a per-course term names its own run as a programme on a combined form
 * does, and its lead leads that run the same way.
 */
export async function readNamingProgramme(db: Firestore, runId: string): Promise<NamingProgramme | null> {
  if (!runId) return null;
  return namingProgrammeIn(await listTermsForHub(db), runId);
}

/**
 * IS THIS PERSON A LEAD OF THE PROGRAMME THAT NAMES THE RUN (its lead, or one
 * of an intake's co-leads), AND DO THEY STILL MEET THE BAR A LEAD IS
 * APPOINTED BEHIND?
 *
 * The one place the question is put, through `leadsWithStanding`. `person` is a
 * caller's live session, or a stored account read as one (`standingUserOf`).
 */
export function leadsNamingProgramme(person: SessionUser, naming: NamingProgramme | null): boolean {
  if (!naming) return false;
  return leadsWithStanding(person, naming);
}

/** A programme on a form, by its two ids. */
/**
 * Whether somebody meets the bar a programme's lead is held to, decided on
 * the session with no read. It says nothing about any one programme: a page
 * asks it first, so that only somebody who COULD lead costs the further
 * question of whether they lead the programme naming a run.
 */
export function meetsLeadBar(person: SessionUser): boolean {
  return holdsStanding(person, "admissionRounds.leadUid");
}

export type LedProgramme = { roundId: string; programmeId: string };

/**
 * The programme this caller leads that names the run, while they still meet
 * the bar, or null. Nobody below the bar can stand as a lead, so the forms
 * are not read for them at all.
 */
export async function programmeLedBy(
  db: Firestore,
  actor: SessionUser,
  runId: string,
): Promise<LedProgramme | null> {
  if (!meetsLeadBar(actor)) return null;
  const naming = await readNamingProgramme(db, runId);
  if (!naming || !leadsNamingProgramme(actor, naming)) return null;
  return { roundId: naming.roundId, programmeId: naming.programmeId };
}

/** The lead of the programme that names a run, as a sender or a job names them. */
export type RunLead = {
  uid: string;
  /** The first word of the name they chose, then of their account's, or "" when there is neither. */
  firstName: string;
  /** The programme they lead, which names the run. */
  naming: NamingProgramme;
};

/**
 * ONE LEAD OF THE PROGRAMME THAT NAMES THIS RUN, for a sender or a job that
 * names one person: the first of {@link readRunLeads}, so the lead while
 * their account still meets the bar, else the first of an intake's co-leads
 * who does. An intake with a lead who still stands never reads as having no
 * lead. Null for a run no programme names and when nobody named stands.
 *
 * A reader that TELLS somebody who reads or decides, or hands a card to
 * whoever leads, asks {@link readRunLeads} instead, so no co-lead is left out.
 *
 * `naming` is the programme when the caller has read it already (undefined
 * reads it here). Reads each named lead's account, never anybody else's.
 */
export async function readRunLead(
  db: Firestore,
  runId: string,
  naming?: NamingProgramme | null,
): Promise<RunLead | null> {
  return (await readRunLeads(db, runId, naming))[0] ?? null;
}

/**
 * EVERY LEAD OF THE PROGRAMME THAT NAMES THIS RUN who still meets the bar, in
 * `leadsOf` order: the lead first, then each of an intake's co-leads. Empty
 * for a run no programme names and when nobody named stands. What a reader
 * asks when it TELLS somebody who reads, sees or decides something of theirs,
 * or hands a card to whoever leads, so no co-lead is left out of it.
 *
 * `naming` as for {@link readRunLead}. Reads each named lead's account, never
 * anybody else's: one read for a combined form's programme, as before.
 */
export async function readRunLeads(
  db: Firestore,
  runId: string,
  naming?: NamingProgramme | null,
): Promise<RunLead[]> {
  const named = naming === undefined ? await readNamingProgramme(db, runId) : naming;
  if (!named) return [];
  const uids = leadsOf(named).filter((uid) => !uid.includes("/"));
  const snaps = await Promise.all(uids.map((uid) => db.collection("users").doc(uid).get()));
  const out: RunLead[] = [];
  snaps.forEach((snap, index) => {
    if (!snap.exists) return;
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    if (!leadsNamingProgramme(standingUserOf(uids[index], data), named)) return;
    out.push({ uid: uids[index], firstName: firstNameOfUser(data), naming: named });
  });
  return out;
}

/**
 * WHO SIGNS AN EMAIL A LEAD SENDS: the lead who pressed, while they stand as
 * one (an intake's co-lead signs their own email), else the first lead who
 * stands, so an admin pressing signs as the lead, as before. Null when nobody
 * named stands.
 */
export async function readSigningLead(
  db: Firestore,
  runId: string,
  actorUid: string,
  naming?: NamingProgramme | null,
): Promise<RunLead | null> {
  const leads = await readRunLeads(db, runId, naming);
  return leads.find((lead) => lead.uid === actorUid) ?? leads[0] ?? null;
}

/** The first names of {@link readRunLeads}, those with one, in its order. */
export function leadFirstNamesOf(leads: readonly RunLead[]): string[] {
  return leads.map((lead) => lead.firstName).filter((name) => name !== "");
}

/**
 * The first names of {@link readRunLeads} as a sentence's slot that always
 * held one name takes them: that one lead's ("" with nobody who stands), so a
 * stored or answered shape with one lead is exactly as before, or every lead's,
 * the lead first, when more than one stands (`LeadNames` in `leadNames.ts`).
 */
export function leadNameSlotOf(leads: readonly RunLead[]): string | string[] {
  const names = leadFirstNamesOf(leads);
  return names.length > 1 ? names : (names[0] ?? "");
}

/**
 * A stored user document, read as the session shape the standing table
 * takes. Only the role, the SU flag and the permission keys decide a bar;
 * nothing else is copied.
 */
export function standingUserOf(uid: string, data: Record<string, unknown>): SessionUser {
  const perms = (data.permissions as Record<string, unknown> | undefined) ?? {};
  const role = typeof data.role === "string" ? (data.role as Role) : "pending";
  return {
    uid,
    email: null,
    role,
    suRecognised: data.suRecognised === true,
    permissions: {
      draftNewsletter: perms.draftNewsletter === true,
      approveNewsletter: perms.approveNewsletter === true,
      draftEvent: perms.draftEvent === true,
      approveEvent: perms.approveEvent === true,
      draftCourse: perms.draftCourse === true,
      approveCourse: perms.approveCourse === true,
      manageMembership: perms.manageMembership === true,
      circulateWorksheet: perms.circulateWorksheet === true,
    },
  };
}

/** The first word of the name a person chose, then of their account's, or "". */
export function firstNameOfUser(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const preferred = typeof profile.preferredName === "string" ? profile.preferredName : "";
  const display = typeof data.displayName === "string" ? data.displayName : "";
  return firstWord(preferred.trim() || display.trim());
}

/**
 * The name they go by, then the account's display name, then a placeholder.
 * Never an address. What the lead's tabs name people by (the Overview, the
 * Attendance grid and its CSV), and what facilitators read on the review
 * queue, group notes, get-ready and the ratings at the end.
 *
 * THE NAME THEY GO BY COMES FIRST, whoever reads it. The display name of an
 * account made with Google is Google's name for them, often their whole name,
 * and facilitators who are not on the committee read what this returns: the
 * privacy policy says only the committee sees a full name. A screen that
 * shows the committee a full name asks `nameForViewer`
 * (src/lib/names/staffName.ts), with the viewer, instead of this. A
 * certificate prints its own name (`certificateNameOf`).
 */
export function fullNameOfUser(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const display = typeof data.displayName === "string" ? data.displayName.trim() : "";
  const preferred = typeof profile.preferredName === "string" ? profile.preferredName.trim() : "";
  return preferred || display || "NAISI member";
}
