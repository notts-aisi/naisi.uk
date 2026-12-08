import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { normalizeUser, isEligibleAdmissionsReviewer } from "@/lib/firestore/users";
import { own } from "../keys";
import { isId, isPerCourseTerm } from "../normalise";
import { formRef } from "../repo";
import { readCourses, readEveryTerm, readRuns } from "./load";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "./collections";
import type { IntakeSettingsDoc } from "./model";
import { normaliseIntakeSettings, normalisePerCourseTerm } from "./normalise";
import { intakePanelOf, type IntakePanel } from "./panel";
import { intakeViewOf, runIdsOf, termStartKey, type TermRead } from "./view";
import { lastIntakeOf } from "./write";

/**
 * WHAT THE ADMIN SCREENS READ ABOUT TERMS AND INTAKES: a course's intakes
 * newest first, one intake, the per-course terms and the people a lead can be.
 *
 * Staff only, and in fact admins only: an intake names its lead, and the
 * screens that call these are the ones an admin alone is let into. A caller
 * gates first; nothing here asks who is calling and nothing here writes.
 * Every query is one equality on one field, which needs no declared index.
 */

/** The name a person goes by on a screen: their display name, else their address, else nothing. */
function nameOf(data: Record<string, unknown> | undefined): string | null {
  const user = normalizeUser("x", data ?? {});
  return user.displayName || user.email || null;
}

async function namesOf(db: Firestore, uids: Iterable<string>): Promise<Map<string, string | null>> {
  const ids = [...new Set([...uids].filter((uid) => isId(uid)))];
  const out = new Map<string, string | null>();
  if (ids.length === 0) return out;
  const snaps = await db.getAll(...ids.map((uid) => db.collection("users").doc(uid)));
  for (const snap of snaps) out.set(snap.id, snap.exists ? nameOf(snap.data()) : null);
  return out;
}

/**
 * An intake's side document's id, or null for a pair no side document can be
 * built for (`intakeSettingsId` refuses a part that is not one): such an
 * intake is read as having no settings.
 */
function settingsKey(termId: string, intakeId: string): string | null {
  return isId(termId) && isIdPart(intakeId) ? intakeSettingsId(termId, intakeId) : null;
}

async function settingsOf(
  db: Firestore,
  pairs: readonly { termId: string; intakeId: string }[],
): Promise<Map<string, IntakeSettingsDoc>> {
  const out = new Map<string, IntakeSettingsDoc>();
  const ids = pairs.map((pair) => settingsKey(pair.termId, pair.intakeId)).filter((id): id is string => id !== null);
  if (ids.length === 0) return out;
  const snaps = await db.getAll(...ids.map((id) => db.collection(INTAKE_SETTINGS_COLLECTION).doc(id)));
  for (const snap of snaps) if (snap.exists) out.set(snap.id, normaliseIntakeSettings(snap.id, snap.data()));
  return out;
}

function termIdOf(read: TermRead): string {
  return read.kind === "legacy" ? read.form.round.id : read.term.round.id;
}

/** The admin's switch of one per-course intake, or null for a combined form's programme. */
function switchOf(read: TermRead, intakeId: string) {
  return read.kind === "per-course" ? (own(read.term.programmes, intakeId)?.applications ?? null) : null;
}

async function panelsFor(
  db: Firestore,
  found: { read: TermRead; intakeId: string }[],
  now: Date,
): Promise<IntakePanel[]> {
  if (found.length === 0) return [];
  const runIds: string[] = [];
  const courseIds: string[] = [];
  for (const { read, intakeId } of found) {
    const runId = runIdsOf(read).get(intakeId);
    if (runId) runIds.push(runId);
    const programme = read.kind === "legacy" ? own(read.form.programmes, intakeId) : own(read.term.programmes, intakeId);
    if (programme?.courseId) courseIds.push(programme.courseId);
  }
  const [runs, courses, settings] = await Promise.all([
    readRuns(db, runIds),
    readCourses(db, courseIds),
    settingsOf(
      db,
      found.filter((each) => each.read.kind === "per-course").map((each) => ({ termId: termIdOf(each.read), intakeId: each.intakeId })),
    ),
  ]);
  const views = found.flatMap(({ read, intakeId }) => {
    const runId = runIdsOf(read).get(intakeId) ?? null;
    const programme = read.kind === "legacy" ? own(read.form.programmes, intakeId) : own(read.term.programmes, intakeId);
    const view = intakeViewOf(
      read,
      intakeId,
      runId === null ? null : (runs.get(runId) ?? null),
      now,
      programme?.courseId ? (courses.get(programme.courseId) ?? null) : null,
    );
    return view ? [{ read, view }] : [];
  });
  const names = await namesOf(db, views.map((each) => each.view.leadUid).filter((uid): uid is string => uid !== null));
  return views.map(({ read, view }) =>
    intakePanelOf(view, {
      applications: switchOf(read, view.intakeId),
      settings: settings.get(settingsKey(view.termId, view.intakeId) ?? "") ?? null,
      leadName: view.leadUid ? (names.get(view.leadUid) ?? null) : null,
      termStart: termStartKey(read),
    }),
  );
}

/** What an admin sees of one course's intakes: every one of them, newest term first, and where its last questions came from. */
export type CoursePanels = {
  intakes: IntakePanel[];
  /** The term the course last ran on, whose questions a new intake can start from; null when it has run on none. */
  lastTerm: { termId: string; label: string } | null;
  /** The per-course terms that could take the course now. */
  terms: TermChoice[];
};

export type TermChoice = {
  id: string;
  label: string;
  startsOn: string | null;
  endsOn: string | null;
  /** The term already holds this course, or holds as many courses as it can. */
  unavailable: string | null;
};

export async function loadCoursePanels(db: Firestore, courseId: string, now: Date = new Date()): Promise<CoursePanels> {
  if (!isId(courseId)) return { intakes: [], lastTerm: null, terms: [] };
  const reads = await readEveryTerm(db);
  const found: { read: TermRead; intakeId: string }[] = [];
  for (const read of reads) {
    for (const intakeId of runIdsOf(read).keys()) {
      const programme = read.kind === "legacy" ? own(read.form.programmes, intakeId) : own(read.term.programmes, intakeId);
      if (programme?.courseId === courseId) found.push({ read, intakeId });
    }
  }
  const panels = (await panelsFor(db, found, now)).sort(
    (a, b) => b.termStart.localeCompare(a.termStart) || a.termId.localeCompare(b.termId),
  );
  const last = lastIntakeOf(reads, courseId, "");
  const lastRead = last ? reads.find((read) => termIdOf(read) === last.termId) : null;
  const terms: TermChoice[] = [];
  for (const read of reads) {
    if (read.kind !== "per-course" || read.term.round.archived) continue;
    const holds = read.term.programmeIds.some((id) => own(read.term.programmes, id)?.courseId === courseId);
    terms.push({
      id: read.term.round.id,
      label: read.term.round.label,
      startsOn: read.term.startsOn,
      endsOn: read.term.endsOn,
      unavailable: holds ? "This course is on it already." : null,
    });
  }
  terms.sort((a, b) => (b.startsOn ?? "").localeCompare(a.startsOn ?? "") || a.id.localeCompare(b.id));
  return {
    intakes: panels,
    lastTerm: last && lastRead ? { termId: last.termId, label: lastRead.kind === "legacy" ? lastRead.form.round.label : lastRead.term.round.label } : null,
    terms,
  };
}

/** One intake of a per-course term, as the course's page shows it, or null. */
export async function loadIntakePanel(
  db: Firestore,
  termId: string,
  intakeId: string,
  now: Date = new Date(),
): Promise<IntakePanel | null> {
  if (!isId(termId) || !isId(intakeId)) return null;
  const snap = await formRef(db, termId).get();
  if (!snap.exists || !isPerCourseTerm(snap.data())) return null;
  const read: TermRead = { kind: "per-course", term: normalisePerCourseTerm(snap.id, snap.data()) };
  const [panel] = await panelsFor(db, [{ read, intakeId }], now);
  return panel ?? null;
}

/** One per-course term, for its own page: its name and days and its intakes. */
export type TermPage = {
  id: string;
  label: string;
  startsOn: string | null;
  endsOn: string | null;
  intakes: IntakePanel[];
};

export async function loadTermPage(db: Firestore, termId: string, now: Date = new Date()): Promise<TermPage | null> {
  if (!isId(termId)) return null;
  const snap = await formRef(db, termId).get();
  if (!snap.exists || !isPerCourseTerm(snap.data())) return null;
  const term = normalisePerCourseTerm(snap.id, snap.data());
  const read: TermRead = { kind: "per-course", term };
  const panels = await panelsFor(db, term.programmeIds.map((intakeId) => ({ read, intakeId })), now);
  return {
    id: term.round.id,
    label: term.round.label,
    startsOn: term.startsOn,
    endsOn: term.endsOn,
    intakes: panels,
  };
}

/** Every per-course term, newest first, for the Programmes page. */
export type TermListing = { id: string; label: string; startsOn: string | null; endsOn: string | null; intakeCount: number };

export async function listPerCourseTerms(db: Firestore): Promise<TermListing[]> {
  const snap = await db.collection(ROUNDS_COLLECTION).where("formVersion", "==", 3).get();
  const out: TermListing[] = [];
  for (const doc of snap.docs) {
    if (!isPerCourseTerm(doc.data())) continue;
    const term = normalisePerCourseTerm(doc.id, doc.data());
    if (term.round.archived) continue;
    out.push({
      id: term.round.id,
      label: term.round.label,
      startsOn: term.startsOn,
      endsOn: term.endsOn,
      intakeCount: term.programmeIds.length,
    });
  }
  return out.sort((a, b) => (b.startsOn ?? "").localeCompare(a.startsOn ?? "") || a.id.localeCompare(b.id));
}

/** Who can be named as an intake's lead: admins and SU-recognised committee, by name. */
export type LeadChoice = { uid: string; name: string };

export async function listLeadChoices(db: Firestore): Promise<LeadChoice[]> {
  const [admins, committee] = await Promise.all([
    db.collection("users").where("role", "==", "admin").get(),
    db.collection("users").where("role", "==", "committee").get(),
  ]);
  const out: LeadChoice[] = [];
  for (const doc of [...admins.docs, ...committee.docs]) {
    const user = normalizeUser(doc.id, doc.data());
    if (!isEligibleAdmissionsReviewer(user)) continue;
    out.push({ uid: doc.id, name: user.displayName || user.email || doc.id });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
