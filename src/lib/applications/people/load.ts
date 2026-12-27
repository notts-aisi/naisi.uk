import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { groupTagOf } from "@/lib/courses/programmeAttendance";
import { runMoveRefusal } from "@/lib/courses/staffMove/plan";
import { londonDateKey } from "@/lib/courses/weekPlan";
import type { SessionUser } from "@/lib/firebase/session";
import { enrolmentHasLeft, normalizeCourseEnrolment, placementIsTold } from "@/lib/firestore/courseEnrolments";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { canReadApplication, opensProgrammeGroups, roleOnProgramme } from "../access";
import { isInTerm } from "../decisions";
import { isTimed } from "../freedPlaces/groups";
import { placeHoldersOn, type PlaceHolder } from "../handover/holders";
import { RUNS_COLLECTION, readRun } from "../handover/run";
import { own } from "../keys";
import type { ApplicationDoc, DecisionDoc, ProgrammeSettings } from "../model";
import type { ApplicationForm } from "../normalise";
import { isId } from "../normalise";
import { loadForm } from "../repo";
import { listDecisions, listDecisionsOnce, listSentApplications, listSentApplicationsOnce } from "../staffRepo";
import { programmePeople, type PeopleGroup, type PeopleModel, type PeopleSeat } from "./model";
import type { PeopleView } from "./views";
import { placesSentence } from "./words";

/**
 * A PROGRAMME'S PEOPLE TAB, READ, and the count beside the
 * tab.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`opensProgrammeGroups`), decided
 * from the form's own settings before anybody is read. A reviewer is answered
 * `not-yours` and anybody with no role on the programme as for a programme
 * that is not there, both before any application, decision or run is read.
 *
 * NOBODY IS READ UNTIL DECISIONS HAVE BEEN SENT. Who holds a place is a
 * person's to be told on decision day: before the term is marked as sent the
 * tab says so and lists nobody. After it, everybody who holds a place is
 * counted, an admin who applied included, exactly as the hand-over and the
 * times picture count them, so the tab's 30 is theirs.
 *
 * WHAT IS READ: the form; every sent application on it and every decision;
 * the run the programme names, its groups and each seat on it (one equality
 * on one field each, so no declared index). The rows are built field by
 * field in `./model.ts`: names, degree lines, groups, replies with their
 * days, fit marks and where each place stands, and for somebody who gave a
 * place back the reason and the day. No address, no access requirement, no
 * painted week, no answer and no reason somebody gave for leaving the run
 * leaves this module.
 *
 * WHAT IS WRITTEN: nothing.
 */

export type PeopleOutcome =
  | { status: "ok"; view: PeopleView }
  /** No form here, no such programme on it, or no role on it. */
  | { status: "none" }
  /**
   * A role on the programme that is neither an admin's nor its lead's. Only
   * the form was read. `perCourse` when the programme is an intake of a
   * per-course term (`./hubLoad.ts`), so the refusal speaks of that tab.
   */
  | { status: "not-yours"; perCourse?: true };

const GROUPS_COLLECTION = "courseGroups";

/** The run's live groups in the board's order, each with its letter and, if it has one, its weekly session. */
async function groupsOf(db: Firestore, runId: string): Promise<{ groups: PeopleGroup[]; facilitating: Set<string> }> {
  const snap = await db.collection(GROUPS_COLLECTION).where("runId", "==", runId).get();
  const live = snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived && group.runId === runId);
  // Who facilitates a group that still meets: they sit only in the group they run, so are never offered a move.
  const facilitating = new Set(live.flatMap((group) => group.facilitatorUids));
  const groups = live
    .sort(compareGroupsByMeeting)
    .map((group) => {
      const name = group.name.trim() || "Untitled group";
      return {
        id: group.id,
        name,
        tag: groupTagOf(name),
        // The weekly slot and nothing else: no room and no meeting link. A
        // group with no day and time yet has no session to make or miss, as
        // "Fits none of the 4 times" counts on the freed places page.
        session: isTimed(group, runId)
          ? {
              weekday: group.session.weekday,
              startTimeLocal: group.session.startTimeLocal,
              durationMinutes: group.session.durationMinutes,
            }
          : null,
      };
    });
  return { groups, facilitating };
}

/**
 * Each learner's seat on the run, by uid: its group, and whether it has left
 * the run, by the person's own act (`withdrawn`) or by staff's (`removed`).
 * Every seat, told or not: the programme's lead and admins place people, and
 * see where they put them before Publish tells anybody, as the allocation
 * board shows them. Nobody else reaches this.
 */
async function seatsOf(db: Firestore, runId: string, facilitating: ReadonlySet<string>): Promise<Map<string, PeopleSeat>> {
  const snap = await db.collection("courseEnrolments").where("runId", "==", runId).get();
  const seats = new Map<string, PeopleSeat>();
  for (const doc of snap.docs) {
    const seat = normalizeCourseEnrolment(doc.id, doc.data() ?? {});
    if (seat.runId !== runId || seat.role !== "learner" || !seat.uid) continue;
    // The day somebody left the run, and nothing they said: a leaver's reason
    // is read out on the programme's Overview, its one reader.
    seats.set(seat.uid, {
      groupId: seat.groupId,
      left: enrolmentHasLeft(seat.status)
        ? { at: seat.droppedOutAt, by: seat.status === "removed" ? "staff" : "themselves" }
        : null,
      told: placementIsTold(seat),
      facilitates: facilitating.has(seat.uid),
      active: seat.status === "active",
    });
  }
  return seats;
}

export async function loadProgrammePeople(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
): Promise<PeopleOutcome> {
  if (!isId(roundId) || !isId(programmeId)) return { status: "none" };
  const form = await loadForm(db, roundId);
  if (!form) return { status: "none" };
  const programme = own(form.programmes, programmeId);
  if (!programme) return { status: "none" };
  // Who leads it, from the form's settings, asked at the point of use.
  const role = roleOnProgramme(actor, form, programmeId);
  if (role === null) return { status: "none" };
  if (!opensProgrammeGroups(role)) return { status: "not-yours" };

  const view: PeopleView = {
    roundId: form.round.id,
    programmeId: programme.id,
    programmeName: programme.shortName.trim() || programme.name.trim(),
    viewer: role === "admin" ? "admin" : "lead",
    blank: "not-sent",
    sentence: placesSentence(0, 0),
    confirm: null,
    counts: { everyone: 0, coming: 0, "havent-said": 0, "not-said-free": 0, "gave-back": 0, invited: 0 },
    rows: [],
  };
  // Nobody is listed, or counted, until everybody has been told.
  if (form.decisionsSentAt === null) return { status: "ok", view };

  const read = await readProgrammePeople(db, actor, form, programme);
  if (!read) return { status: "ok", view };
  const { model } = read;
  return { status: "ok", view: { ...view, blank: null, sentence: model.sentence, confirm: model.confirm, counts: model.counts, rows: model.rows } };
}

/** The People tab's model, and what it was worked out from that another reader of the same people needs. */
export type ProgrammePeopleRead = {
  model: PeopleModel;
  /** Every sent application on the form, as read for the model. */
  applications: ApplicationDoc[];
  /** The run's live groups in the board's order, each with its letter: empty while it names no run. */
  groups: PeopleGroup[];
  /** Who facilitates one of those groups, by uid, whether or not they hold a place: People in groups' panel opens for each. */
  facilitatorUids: string[];
  /** The run the programme names, as read for the model, or null while it names none (or one being destroyed). */
  run: { id: string; label: string } | null;
};

/**
 * A form's sent applications and its decisions, read once by a caller that
 * asks about more than one programme on the form (search, for a lead of two),
 * so they are not read again for each. Exactly what `readProgrammePeople`
 * reads for itself when it is handed none.
 */
export type FormPeopleRead = {
  applications: ApplicationDoc[];
  decisions: Map<string, DecisionDoc>;
};

/**
 * THE PEOPLE TAB'S READ AND ITS MODEL, for a caller the tab's gate has
 * already answered (the programme's lead or an admin). People in groups
 * (`src/lib/applications/handover/peopleInGroups.ts`) asks this too, so its
 * line and its cards are this model's answers about the same records, read
 * once, and the two tabs cannot disagree about who holds a place, who is
 * invited, who said they are coming, or who gave a place back.
 *
 * Null until decisions have gone out: nobody is read before everybody has
 * been told, whoever asks.
 *
 * `formRead` is the form's applications and decisions when the caller has
 * read them already for this form; without it they are read here.
 */
export async function readProgrammePeople(
  db: Firestore,
  actor: SessionUser,
  form: ApplicationForm,
  programme: Pick<ProgrammeSettings, "id" | "runId"> & Partial<Pick<ProgrammeSettings, "kind">>,
  formRead?: FormPeopleRead,
): Promise<ProgrammePeopleRead | null> {
  if (form.decisionsSentAt === null) return null;
  const runSnap = programme.runId ? await db.collection(RUNS_COLLECTION).doc(programme.runId).get() : null;
  const read = runSnap?.exists ? readRun(runSnap.id, runSnap.data()) : null;
  // A run being destroyed is no run to read groups or seats from.
  const runId = read && !read.destroying ? read.run.id : null;
  const groupsRead = runId ? groupsOf(db, runId) : Promise.resolve({ groups: [] as PeopleGroup[], facilitating: new Set<string>() });
  const [applications, decisions, { groups, facilitating }, seats] = await Promise.all([
    formRead ? Promise.resolve(formRead.applications) : listSentApplications(db, form),
    formRead ? Promise.resolve(formRead.decisions) : listDecisions(db, form.round.id),
    groupsRead,
    runId ? groupsRead.then(({ facilitating }) => seatsOf(db, runId, facilitating)) : Promise.resolve(new Map<string, PeopleSeat>()),
  ]);

  const programmePath = `/admin/admissions/forms/${encodeURIComponent(form.round.id)}/programmes/${encodeURIComponent(programme.id)}`;
  const model = programmePeople({
    form,
    programmeId: programme.id,
    applications,
    decisions,
    viewer: {
      uid: actor.uid,
      // The review screens' own rule for who may open one application.
      canRead: (ranked, joined) => canReadApplication(actor, form, ranked, joined),
    },
    groups,
    seats,
    programmePath,
    runNamed: runId !== null,
    // Moving somebody for good needs another group to go to: never on an incubator's run,
    // and never on a run that is over or archived (`runMoveRefusal`, which the move route asks).
    movable: runId !== null && read !== null && runMoveRefusal(read.run, read.destroying) === null && groups.length > 1 && programme.kind !== "incubator",
    today: londonDateKey(new Date()),
  });
  return {
    model,
    applications,
    groups,
    facilitatorUids: [...facilitating].sort(),
    run: runId && read ? { id: runId, label: read.run.label } : null,
  };
}

/**
 * How many people hold a place on the programme now: the number beside the
 * People tab. The same `holdsPlaceOn` the tab's own rows ask, over the people
 * in the term, so the tab's number is the number of rows it says hold a
 * place. Null until decisions have been sent, when nobody holds one yet.
 */
export async function countPlaceHolders(
  db: Firestore,
  form: ApplicationForm,
  programmeId: string,
): Promise<number | null> {
  if (form.decisionsSentAt === null) return null;
  // Read once for the page this count heads: the Attendance tab asks the same applications and decisions (`peopleRowUidsOf`).
  const [applications, decisions] = await Promise.all([
    listSentApplicationsOnce(db, form),
    listDecisionsOnce(db, form.round.id),
  ]);
  // Counted from the people in the term, like every other count of places.
  return placeHoldersOn(form, programmeId, applications.filter(isInTerm), decisions).length;
}

/**
 * WHOSE PAGE ON THE PROGRAMME WOULD OPEN FOR THIS READER: the uids of the
 * People tab's rows, by the tab's own model (`programmePeople`), which decides
 * who is a row from the applications and decisions alone, so neither the run,
 * its groups nor its seats are read for it. For a screen that links a name to
 * the person's page only where that page would open (the Attendance tab). The
 * applications and decisions are the page's one shared read
 * (`listSentApplicationsOnce`, `listDecisionsOnce`), which the programme's
 * head has already made for its count. Empty for anybody but an admin and
 * the programme's lead, and until decisions have gone out.
 */
export async function peopleRowUidsOf(
  db: Firestore,
  actor: SessionUser,
  form: ApplicationForm,
  programmeId: string,
): Promise<Set<string>> {
  // Nobody is read until decisions have gone out, whoever asks.
  if (form.decisionsSentAt === null) return new Set();
  const programme = own(form.programmes, programmeId);
  if (!programme || !opensProgrammeGroups(roleOnProgramme(actor, form, programmeId))) return new Set();
  const [applications, decisions] = await Promise.all([listSentApplicationsOnce(db, form), listDecisionsOnce(db, form.round.id)]);
  const model = programmePeople({
    form,
    programmeId: programme.id,
    applications,
    decisions,
    viewer: { uid: actor.uid, canRead: (ranked, joined) => canReadApplication(actor, form, ranked, joined) },
    groups: [],
    seats: new Map(),
    programmePath: "",
    runNamed: false,
  });
  return new Set(model.rows.map((row) => row.uid));
}

/**
 * Who holds a place on the programme now, by name: the same people
 * `countPlaceHolders` counts, by the same test, for a reader that lists them
 * (the Coursework tab and a person's page, for the programme's lead and
 * admins). Empty until decisions have been sent, when nobody holds one yet.
 */
export async function listPlaceHolders(
  db: Firestore,
  form: ApplicationForm,
  programmeId: string,
): Promise<PlaceHolder[]> {
  if (form.decisionsSentAt === null) return [];
  const [applications, decisions] = await Promise.all([
    listSentApplications(db, form),
    listDecisions(db, form.round.id),
  ]);
  return placeHoldersOn(form, programmeId, applications.filter(isInTerm), decisions);
}
