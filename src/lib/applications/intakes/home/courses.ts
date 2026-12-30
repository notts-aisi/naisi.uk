import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { groupSessions } from "@/lib/courses/programmeAttendance";
import type { ShownCrest } from "@/lib/crests/resolve";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { normalizeCourseAttendance, type CourseAttendanceDoc } from "@/lib/firestore/courseAttendance";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { opensProgrammeGroups, roleOnProgramme, type ProgrammeRole } from "../../access";
import { applicationFormPath } from "../../editor/olderRounds";
import { PER_COURSE_FORM_VERSION } from "../../model";
import { INTAKE_APPLICATIONS_COLLECTION } from "../collections";
import { countPlaces, readPlaceHolders } from "../decide/places";
import { hubTermOf } from "../normalise";
import { weekOf } from "../stands";
import { leadNamesFor, leadsWords } from "./leadName";
import { leadsOf } from "../../leads";
import { loadIntakeStanding, type IntakeStanding } from "./standing";

/**
 * THE COURSES PAGE'S CARDS FOR THIS TERM'S INTAKES: one card for each intake
 * of a per-course term that is not over, that the reader has a role on,
 * decided at the point of use (`roleOnProgramme`, which holds a lead and a
 * reviewer to their bar when it is asked). An admin sees every intake; a
 * lead the ones they lead; a reviewer the ones they review, whose card opens
 * their queue. A view-as session is given none, as an intake's home refuses
 * one. Combined forms keep their own cards (`loadProgrammesList`).
 *
 * Each card: the course's name and crest, where it stands in one line (the
 * head's own words, `loadIntakeStanding`), three numbers for the stage, who
 * leads it, and Open. A reviewer's card has the applications' line and no
 * numbers: nothing of the run is read for them.
 *
 * What is read, for one intake of 40 people in 5 groups: the term, its
 * lead's account (`./leadName.ts`), and where the intake stands
 * (`./standing.ts`); while
 * applications are taken, one count of its sent applications (no application
 * read) and the applications that hold a place (never more than the places
 * sent); while a week is under way, the run's registers (one a group a week
 * at most). Nothing grows with the number of applications.
 */

export type IntakeCardNumber = { value: string; label: string };

export type IntakeCard = {
  termId: string;
  intakeId: string;
  name: string;
  /** The crest to draw: the resolver's answer, as the intake's view chose it (its own, else its course's). */
  shownCrest: ShownCrest;
  /** Where it stands, in one line: "Applications open · Apply by {day}". */
  line: string;
  /** Three numbers for the stage (two for a course joined by invitation while it is set up); none for a reviewer. */
  numbers: IntakeCardNumber[];
  /** "Lead: Tess", or "No lead yet". */
  lead: string;
  open: { href: string; label: string };
  /** The reader's role on the intake, as the card was decided for them: what the Courses page's opening line is written for. */
  role: "admin" | "lead" | "reviewer";
};

export type IntakeCardsTerm = { id: string; label: string; cards: IntakeCard[] };

/** Who the Courses page's opening line is written for. */
export type CoursesReader = "admin" | "lead" | "reviewer" | "both" | "none";

/**
 * WHO THE COURSES PAGE'S OPENING LINE IS FOR: what the reader leads or
 * reviews among the combined forms' programmes (`combined`, the list's own
 * answer) and this term's intakes (each card's role) together. An admin is
 * told about every course once anything is listed; somebody who leads one
 * and reviews another, both; nobody with nothing listed is told anything.
 */
export function coursesReaderOf(combined: CoursesReader, terms: readonly IntakeCardsTerm[], isAdmin: boolean): CoursesReader {
  const roles = terms.flatMap((term) => term.cards.map((card) => card.role));
  if (combined === "none" && roles.length === 0) return "none";
  if (isAdmin || combined === "admin" || roles.includes("admin")) return "admin";
  const leads = combined === "lead" || combined === "both" || roles.includes("lead");
  const reviews = combined === "reviewer" || combined === "both" || roles.includes("reviewer");
  return leads && reviews ? "both" : leads ? "lead" : reviews ? "reviewer" : "none";
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** How many registers of the run's past sessions are not finished: the run's registers, read once. */
async function registersToFinish(db: Firestore, standing: IntakeStanding, now: Date): Promise<number> {
  const run = standing.run;
  if (!run) return 0;
  const snap = await db.collection("courseAttendance").where("runId", "==", run.id).get();
  const registers = new Map<string, CourseAttendanceDoc>();
  for (const doc of snap.docs) {
    const register = normalizeCourseAttendance(doc.id, doc.data() ?? {});
    if (register.runId === run.id) registers.set(doc.id, register);
  }
  let count = 0;
  for (const group of standing.groups) {
    // "Not finished" is only ever a register that is owed (`registerOwed`, which groupSessions asks); said again here.
    for (const facts of groupSessions({ run, registers }, group, now).values()) if (facts.tag === "not-finished" && facts.owed) count += 1;
  }
  return count;
}

/** How many of the intake's applications have been sent, counted by the database: none is read. */
async function countSent(db: Firestore, termId: string, intakeId: string): Promise<number> {
  const snap = await db
    .collection(INTAKE_APPLICATIONS_COLLECTION)
    .where("termId", "==", termId)
    .where("intakeId", "==", intakeId)
    .where("stage", "==", "sent")
    .count()
    .get();
  return snap.data().count;
}

/** The three numbers for where an intake stands. */
async function numbersOf(db: Firestore, standing: IntakeStanding, termId: string, intakeId: string, now: Date): Promise<IntakeCardNumber[]> {
  const { stage, view, run } = standing;
  const places = view.places;
  const weeks = run ? run.weekPlan.filter((entry) => entry.kind === "week").length : 0;
  const groups = standing.groups.length;
  const placesNumber: IntakeCardNumber = { value: places === null ? "None set" : String(places), label: plural(places ?? 0, "place", "places") };
  switch (stage) {
    case "setting-up": {
      const weeksNumber: IntakeCardNumber = { value: String(weeks), label: plural(weeks, "week", "weeks") };
      // A course people join by invitation has no applications, so nobody to review them: no count of reviewers.
      if (standing.facts.joinMode === "invitation") return [placesNumber, weeksNumber];
      return [placesNumber, weeksNumber, { value: String(view.reviewerUids.length), label: plural(view.reviewerUids.length, "reviewer", "reviewers") }];
    }
    case "applying":
    case "rolling":
    case "closed": {
      const [sent, holders] = await Promise.all([countSent(db, termId, intakeId), readPlaceHolders(db, termId, intakeId)]);
      // Places sent and not given back: the place count's own word for them is "held".
      const { held: offered } = countPlaces(places, holders, { termId, intakeId });
      return [{ value: String(sent), label: "sent" }, { value: String(offered), label: "offered" }, placesNumber];
    }
    case "placing":
    case "groups-out": {
      const count = countPlaces(places, await readPlaceHolders(db, termId, intakeId), { termId, intakeId });
      return [{ value: String(count.coming), label: "coming" }, { value: String(groups), label: plural(groups, "group", "groups") }, placesNumber];
    }
    case "weeks": {
      const week = weekOf(standing.facts, now);
      const toFinish = await registersToFinish(db, standing, now);
      return [
        // The week under way of how many; in a week off, how many weeks it has (the card's line names the week off).
        week?.weekNumber != null
          ? { value: String(week.weekNumber), label: `of ${week.of} ${plural(week.of, "week", "weeks")}` }
          : { value: String(weeks), label: plural(weeks, "week", "weeks") },
        { value: String(toFinish), label: plural(toFinish, "register to finish", "registers to finish") },
        { value: String(standing.takingPart ?? 0), label: "taking part" },
      ];
    }
    default:
      return [
        { value: String(weeks), label: plural(weeks, "week", "weeks") },
        { value: String(groups), label: plural(groups, "group", "groups") },
        placesNumber,
      ];
  }
}

/** A term that is not over: not archived, and its last day today or later (or not set). */
function termOpen(endsOn: string | null, archived: boolean, now: Date): boolean {
  return !archived && (endsOn === null || endsOn >= londonDateKey(now));
}

export async function loadIntakeCards(db: Firestore, user: SessionUser, now: Date = new Date()): Promise<IntakeCardsTerm[]> {
  // A view-as session is given no intake's card, as an intake's home and its people refuse one.
  if (markerIsLive(await getImpersonator(), user.uid)) return [];
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get();
  const out: IntakeCardsTerm[] = [];
  for (const doc of snap.docs) {
    const form = hubTermOf(doc.id, doc.data());
    const data = (doc.data() ?? {}) as { endsOn?: unknown };
    if (!form || form.formVersion !== PER_COURSE_FORM_VERSION) continue;
    if (!termOpen(typeof data.endsOn === "string" ? data.endsOn : null, form.round.archived, now)) continue;
    const roles = form.programmeIds
      .map((id) => [id, roleOnProgramme(user, form, id)] as const)
      .filter((entry): entry is readonly [string, ProgrammeRole] => entry[1] !== null);
    if (roles.length === 0) continue;
    const cards: IntakeCard[] = [];
    for (const [intakeId, role] of roles) {
      const staff = opensProgrammeGroups(role);
      const standing = await loadIntakeStanding(db, form, intakeId, staff ? (role === "admin" ? "admin" : "lead") : "reviewer", now);
      if (!standing) continue;
      // A course people join by invitation takes no applications: its reviewer is given no card that opens nothing of theirs.
      if (!staff && standing.facts.joinMode === "invitation") continue;
      const base = `${applicationFormPath(form.round.id)}/programmes/${encodeURIComponent(intakeId)}`;
      // The lead by the name staff see for them everywhere else on the hub, the head over the intake's pages included.
      const leadNames = await leadNamesFor(db, user, leadsOf(standing.view));
      cards.push({
        termId: form.round.id,
        intakeId,
        name: standing.view.name.trim() || standing.view.shortName,
        shownCrest: standing.view.crest,
        line: standing.head.slice(0, 2).join(" · "),
        numbers: staff ? await numbersOf(db, standing, form.round.id, intakeId, now) : [],
        lead: leadsWords(leadNames.map((each) => each.name)),
        open: staff ? { href: `${base}/home`, label: "Open" } : { href: `${base}/review`, label: "Open" },
        role,
      });
    }
    if (cards.length > 0) out.push({ id: form.round.id, label: form.round.label, cards });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, "en"));
}
