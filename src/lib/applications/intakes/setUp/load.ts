import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { normalizeUser } from "@/lib/firestore/users";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import type { SessionUser } from "@/lib/firebase/session";
import { programmePath } from "@/lib/courses/weeksTab/paths";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { roleOnProgramme } from "../../access";
import { eligibleReviewers } from "../../editor/people";
import { own } from "../../keys";
import { leadsOf } from "../../leads";
import { isId } from "../../normalise";
import { formRef } from "../../repo";
import { roleOnIntake } from "../access";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import { confirmationTestStanding } from "../confirmationTest";
import { countPlaces, readPlaceHolders } from "../decide/places";
import { outcomeTestIsCurrent } from "../decide/outcomeTest";
import { loadSections } from "../formLoad";
import { INTAKE_LIMITS } from "../model";
import { hubTermOf, normaliseIntakeSettings } from "../normalise";
import { intakeViewOf, readTerm } from "../view";
import { promisedTheDayCount, type ReviewerNote, type SetUpView } from "./model";
import { startFromOffer, startedFromOf } from "./startFrom";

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
 * question sections (`loadSections`); for an intake started from another
 * term, that term's name and the plan of weeks its intake has; and, for the
 * guided page read by an admin while the intake is a draft that Start from
 * would overwrite nothing on, every per-course term and the course's page,
 * to name the earlier term it could start from. None of it grows with
 * applications but the places held, which are at most the places sent.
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
  const role = roleOnIntake(user, { termId, intakeId, leadUid: entry.leadUid, coLeadUids: entry.coLeadUids, reviewerUids: entry.reviewerUids });
  if (role === "reviewer") return { status: "not-yours" };
  if (role !== "admin" && role !== "lead") return { status: "none" };

  const settingsRef = db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId));
  const runRef = entry.runId && isId(entry.runId) ? db.collection("courseRuns").doc(entry.runId) : null;
  const leads = leadsOf(entry);
  const named = [...new Set([...leads, ...entry.reviewerUids])];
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

  // Names and whether each named person is an admin, read from their own accounts. Each is named by the
  // staff rule for the reader's own role (`nameForViewer`): this page is an admin's or the lead's, both held
  // to the committee or an admin above, so it is the whole name, as the head over the intake names its lead.
  const people = new Map<string, { name: string; admin: boolean }>();
  for (const doc of accounts) {
    if (!doc.exists) continue;
    const account = normalizeUser(doc.id, doc.data() ?? {});
    people.set(doc.id, {
      name: nameForViewer({ role: user.role }, accountNamesOf(doc.data()), "Somebody with no name set"),
      admin: account.role === "admin",
    });
  }
  const nameOf = (uid: string) => people.get(uid)?.name ?? "A former member";
  const noteOf = (uid: string): ReviewerNote => (leads.includes(uid) ? "lead" : people.get(uid)?.admin ? "admin" : "reviewer");

  const startedFrom = settings.startedFrom ? await startedFromOf(db, settings.startedFrom) : null;
  // The earlier term it could be started from, for the guided page alone, only while Start from would overwrite nothing.
  const lastTerm =
    options.lastTerm && role === "admin" && entry.applications === "draft" && !settings.startedFrom
      ? await startFromOffer(db, termId, read.term.startsOn, entry.courseId, {
          entry,
          settings,
          settingsData: settingsSnap.exists ? settingsSnap.data() : undefined,
          run,
        })
      : null;
  const counted = countPlaces(entry.places, holders, { termId, intakeId });
  // Places sent and not withdrawn (a reversal clears the result), answered or not, that promised the day stored now.
  const groupsOutOn = run?.groupsGoOutOn ?? null;
  const promised = promisedTheDayCount(holders, groupsOutOn);
  // Week 1 is fixed once the groups have gone out, or once the run holds a whole first day and has started. A run with
  // no first day (moved to Running before its intake's week 1 was set) takes its week 1 for the first time here.
  const week1Fixed =
    run !== null &&
    (runData?.allocationPublishedAt != null ||
      (isValidDateKey(run.startDate) && ["running", "completed", "cancelled"].includes(run.status)));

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
      groupsOut: runData?.allocationPublishedAt != null,
      plan: run
        ? run.weekPlan.map((slot) => (slot.kind === "week" ? { kind: "week" as const, weekNumber: slot.weekNumber } : { kind: "break" as const }))
        : null,
      timeline: { phases: settings.timeline.phases.map((phase) => ({ ...phase })), weeks: settings.timeline.weeks.map((week) => ({ ...week })) },
      places: entry.places,
      held: counted.held,
      coming: counted.coming,
      promisedGroupsBy: promised > 0 ? promised : null,
      peoplePerGroup: settings.peoplePerGroup,
      sessionsMode: settings.sessionsMode,
      lead: entry.leadUid ? { uid: entry.leadUid, name: nameOf(entry.leadUid) } : null,
      coLeads: leads.filter((uid) => uid !== entry.leadUid).map((uid) => ({ uid, name: nameOf(uid) })),
      roomForALead: leads.length < INTAKE_LIMITS.maxCoLeads + 1,
      reviewers: entry.reviewerUids.map((uid) => ({ uid, name: nameOf(uid), note: noteOf(uid) })),
      // Naming a lead is an admin's alone, so the lead is handed nobody to name; somebody who leads already is not offered.
      leadChoices: role === "admin" ? choices.filter((person) => !leads.includes(person.uid)).map((person) => ({ uid: person.uid, name: person.fullName })) : [],
      reviewerChoices: choices.map((person) => ({ uid: person.uid, name: person.fullName })),
      confirmation: confirmationTestStanding(settings).state,
      outcomeEmailsUntested: USUAL_OUTCOMES.filter((kind) => !outcomeTestIsCurrent(kind, settings)).length,
      questions: {
        sections: sections?.sections.length ?? 0,
        questions: (sections?.sections ?? []).reduce((sum, section) => sum + section.questions.length, 0),
      },
      checked: { dates: settings.checked.dates !== null, questions: settings.checked.questions !== null },
      startedFrom,
      lastTerm,
      alongside: {
        options: read.term.programmeIds.flatMap((id) => {
          const other = id === intakeId ? undefined : own(read.term.programmes, id);
          if (!other || (other.closed && !settings.heldAlongside.includes(id))) return [];
          return [{ intakeId: id, name: other.name }];
        }),
        ticked: settings.heldAlongside.filter((id) => id !== intakeId && own(read.term.programmes, id) !== undefined),
      },
    },
  };
}
