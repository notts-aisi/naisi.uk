import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { normalizeUser } from "@/lib/firestore/users";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import type { SessionUser } from "@/lib/firebase/session";
import { programmePath } from "@/lib/courses/weeksTab/paths";
import { roleOnProgramme } from "../../access";
import { eligibleReviewers } from "../../editor/people";
import { own } from "../../keys";
import { isId } from "../../normalise";
import { formRef } from "../../repo";
import { roleOnIntake } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { confirmationTestStanding } from "../confirmationTest";
import { countPlaces, readPlaceHolders } from "../decide/places";
import { outcomeTestIsCurrent } from "../decide/outcomeTest";
import { loadSections } from "../formLoad";
import { hubTermOf, normaliseIntakeSettings } from "../normalise";
import { intakeViewOf, readTerm } from "../view";
import { lastIntakeOf } from "../write";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { FORM_VERSION, PER_COURSE_FORM_VERSION } from "../../model";
import type { ReviewerNote, SetUpView } from "./model";

/**
 * AN INTAKE AS ITS SETTING UP SHOWS IT, READ ON THE SERVER: the Settings
 * tab's, the guided page's and the home checklist's one reading
 * (`./model.ts` says what each part is).
 *
 * ## Who is given it
 *
 * An admin, and the lead of THIS intake held to the lead's bar at the point
 * of use (`roleOnIntake`). Its reviewer is answered `not-yours` (the page
 * sends them to their queue), a programme on a combined form `combined` (its
 * own Settings tab is unchanged), and everybody else, and every address that
 * names nothing, `none`. A view-as session never reaches it: the admin area
 * draws a notice in its place, and every write it leads to is a route that
 * refuses one.
 *
 * ## What is read, for an intake in its first weeks
 *
 * The term; the intake's settings; its run; the places held (the intake's
 * applications whose result can hold one, counted and never named); the
 * accounts of its lead and reviewers (names and whether each is an admin);
 * who could be named (admins and committee, one query); the intake's own
 * question sections (`loadSections`); and, for an intake started from
 * another term, that term's name. None of it grows with applications but the
 * places held, which are at most the places sent.
 */

export type SetUpOutcome =
  | { status: "none" }
  | { status: "not-yours" }
  | { status: "combined" }
  | { status: "ok"; view: SetUpView };

/** The four outcome emails an intake sends as a matter of course; the others go only now and then. */
const USUAL_OUTCOMES = ["accept", "lets-talk", "another-course", "not-this-time"] as const;

export async function loadIntakeSetUp(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
  options: { lastTerm?: boolean } = {},
): Promise<SetUpOutcome> {
  if (!isId(termId) || !isIdPart(intakeId)) return { status: "none" };
  const snap = await formRef(db, termId).get();
  if (!snap.exists) return { status: "none" };
  const read = readTerm(snap.id, snap.data());
  if (!read) return { status: "none" };
  if (read.kind === "legacy") {
    // A programme on a combined form keeps its own Settings tab; its staff are sent there, everybody else told nothing.
    const form = hubTermOf(snap.id, snap.data());
    return form && roleOnProgramme(user, form, intakeId) ? { status: "combined" } : { status: "none" };
  }
  const entry = own(read.term.programmes, intakeId);
  if (!entry) return { status: "none" };
  const role = roleOnIntake(user, { termId, intakeId, leadUid: entry.leadUid, reviewerUids: entry.reviewerUids });
  if (role === "reviewer") return { status: "not-yours" };
  if (role !== "admin" && role !== "lead") return { status: "none" };

  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const runRef = entry.runId && isId(entry.runId) ? db.collection("courseRuns").doc(entry.runId) : null;
  const named = [...new Set([...(entry.leadUid ? [entry.leadUid] : []), ...entry.reviewerUids])];
  const [settingsSnap, runSnap, holders, accounts, choices, sections] = await Promise.all([
    settingsRef.get(),
    runRef ? runRef.get() : Promise.resolve(null),
    readPlaceHolders(db, termId, intakeId),
    named.length > 0 ? db.getAll(...named.map((uid) => db.collection("users").doc(uid))) : Promise.resolve([]),
    eligibleReviewers(db),
    loadSections(db, termId, intakeId),
  ]);
  const settings = normaliseIntakeSettings(settingsRef.id, settingsSnap.exists ? settingsSnap.data() : {});
  const runData = runSnap?.exists && runSnap.data()?.destroying !== true ? (runSnap.data() ?? {}) : null;
  const run = runData && runRef ? normalizeCourseRun(runRef.id, runData) : null;
  const view = intakeViewOf(read, intakeId, run ? { id: run.id, status: run.status, startDate: run.startDate } : null, now);
  if (!view) return { status: "none" };

  // Names and whether each named person is an admin, read from their own accounts.
  const people = new Map<string, { name: string; admin: boolean }>();
  for (const doc of accounts) {
    if (!doc.exists) continue;
    const account = normalizeUser(doc.id, doc.data() ?? {});
    people.set(doc.id, {
      name: account.profile?.preferredName?.trim() || account.displayName?.trim() || "Somebody with no name set",
      admin: account.role === "admin",
    });
  }
  const nameOf = (uid: string) => people.get(uid)?.name ?? "A former member";
  const noteOf = (uid: string): ReviewerNote => (uid === entry.leadUid ? "lead" : people.get(uid)?.admin ? "admin" : "reviewer");

  const startedFromLabel = settings.startedFrom ? await termLabelOf(db, settings.startedFrom.termId) : null;
  // The term it could be started from: every term of either kind, two equalities on one field, for the guided page alone.
  const lastTerm =
    options.lastTerm && role === "admin" && entry.applications === "draft" && !settings.startedFrom && entry.courseId
      ? await lastTermOf(db, entry.courseId, termId)
      : null;
  const counted = countPlaces(entry.places, holders, { termId, intakeId });
  const week1Fixed =
    run !== null &&
    (["running", "completed", "cancelled"].includes(run.status) || runData?.allocationPublishedAt != null);

  return {
    status: "ok",
    view: {
      reader: role,
      termId,
      termLabel: read.term.round.label,
      intakeId,
      courseId: entry.courseId,
      name: entry.name,
      hub: programmePath(termId, intakeId),
      reviewApi: `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/review`,
      status: view.status,
      applications: entry.applications,
      joinMode: entry.joinMode,
      takenOff: entry.closed,
      opensAt: entry.opensAt ? entry.opensAt.toISOString() : null,
      applyBy: entry.applyBy ? entry.applyBy.toISOString() : null,
      rollingEndsAt: entry.rollingEndsAt ? entry.rollingEndsAt.toISOString() : null,
      resultsBy: entry.resultsBy,
      groupsOutOn: run?.groupsGoOutOn ?? null,
      week1: entry.week1,
      week1Fixed,
      plan: run
        ? run.weekPlan.map((slot) => (slot.kind === "week" ? { kind: "week" as const, weekNumber: slot.weekNumber } : { kind: "break" as const }))
        : null,
      timeline: { phases: settings.timeline.phases.map((phase) => ({ ...phase })), weeks: settings.timeline.weeks.map((week) => ({ ...week })) },
      places: entry.places,
      held: counted.held,
      coming: counted.coming,
      peoplePerGroup: settings.peoplePerGroup,
      sessionsMode: settings.sessionsMode,
      lead: entry.leadUid ? { uid: entry.leadUid, name: nameOf(entry.leadUid) } : null,
      reviewers: entry.reviewerUids.map((uid) => ({ uid, name: nameOf(uid), note: noteOf(uid) })),
      // Naming a lead is an admin's alone, so the lead is handed nobody to name.
      leadChoices: role === "admin" ? choices.map((person) => ({ uid: person.uid, name: person.fullName })) : [],
      reviewerChoices: choices.map((person) => ({ uid: person.uid, name: person.fullName })),
      confirmation: confirmationTestStanding(settings).state,
      outcomeEmailsUntested: USUAL_OUTCOMES.filter((kind) => !outcomeTestIsCurrent(kind, settings)).length,
      questions: {
        sections: sections?.sections.length ?? 0,
        questions: (sections?.sections ?? []).reduce((sum, section) => sum + section.questions.length, 0),
      },
      checked: { dates: settings.checked.dates !== null, questions: settings.checked.questions !== null },
      startedFrom: settings.startedFrom ? { termLabel: startedFromLabel ?? "another term" } : null,
      lastTerm: lastTerm ? { termLabel: lastTerm } : null,
    },
  };
}

/** The name of the term the course last ran on, other than this one, or null. */
async function lastTermOf(db: Firestore, courseId: string, exceptTermId: string): Promise<string | null> {
  const [forms, terms] = await Promise.all([
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION).get(),
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get(),
  ]);
  const reads = [...forms.docs, ...terms.docs].flatMap((doc) => {
    const each = readTerm(doc.id, doc.data());
    return each ? [each] : [];
  });
  const from = lastIntakeOf(reads, courseId, exceptTermId);
  const read = from ? reads.find((each) => (each.kind === "legacy" ? each.form.round.id : each.term.round.id) === from.termId) : null;
  if (!read) return null;
  return read.kind === "legacy" ? read.form.round.label : read.term.round.label;
}

/** A term's name, read alone; null when it is gone. */
async function termLabelOf(db: Firestore, termId: string): Promise<string | null> {
  if (!isId(termId)) return null;
  const snap = await formRef(db, termId).get();
  const read = snap.exists ? readTerm(snap.id, snap.data()) : null;
  if (!read) return null;
  return read.kind === "legacy" ? read.form.round.label : read.term.round.label;
}
