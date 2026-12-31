import { normalizeAdmissionRound } from "@/lib/firestore/admissionRounds";
import { own } from "../keys";
import {
  APPLICATION_LIMITS,
  PER_COURSE_FORM_VERSION,
  type DecisionEmailTest,
  type EmailWording,
  type ProgrammeSettings,
} from "../model";
import {
  isApplicationForm,
  isId,
  isPerCourseTerm,
  normaliseForm,
  normaliseProgramme,
  type ApplicationForm,
} from "../normalise";
import {
  INTAKE_APPLICATION_STATES,
  FIRST_TIMELINE_WEEK,
  INTAKE_LIMITS,
  INTAKE_EMAIL_KINDS,
  JOIN_MODES,
  PHASE_COLOURS,
  REVIEW_MODES,
  SESSIONS_MODES,
  type CheckedMark,
  type IntakeApplications,
  type IntakeEntry,
  type IntakeEmailKind,
  type IntakeSettingsDoc,
  type JoinMode,
  type PerCourseTerm,
  type PerCourseTermFields,
  type PhaseColour,
  type ReviewBatch,
  type ReviewMode,
  type SessionsMode,
  type StartedFrom,
  type TimelinePhase,
  type TimelineWeek,
} from "./model";

/**
 * Reading a per-course term, its intakes and their side documents.
 *
 * Every function here takes what Firestore handed back and returns the shape
 * `./model.ts` declares, and nothing else, by the rules `../normalise.ts`
 * reads the combined form by: a field this build does not know is dropped, a
 * value of the wrong type becomes the empty value for its field, a list is cut
 * at its cap, and nothing throws.
 *
 * Pure, with no Firestore import, so it runs in a route, in a test and in a
 * page that has already been handed a projection.
 */

type Raw = Record<string, unknown>;

function asRecord(v: unknown): Raw {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {};
}

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string") {
    const parsed = new Date(v);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** A field that holds something: not absent, and not a stored null. */
function isStored(v: unknown): boolean {
  return v !== undefined && v !== null;
}

/** "YYYY-MM-DD", or null. Never an instant. */
export function civilDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d ? v : null;
}

/** A whole number in a range, or null. */
function intIn(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  return n >= min && n <= max ? n : null;
}

/** Distinct, well-formed ids, in the order given, cut at `cap`. */
function idList(v: unknown, cap: number): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const raw of v) {
    if (isId(raw) && !out.includes(raw)) out.push(raw);
    if (out.length >= cap) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// The term and its intakes
// ---------------------------------------------------------------------------

/**
 * One intake's programme entry. Everything the combined form's programme
 * carries is read by the combined form's own reader (`normaliseProgramme`),
 * so the course hub reads it exactly as it reads one of Autumn's, and the
 * intake's own fields beside it. An intake with no switch stored is a draft,
 * and one with no join mode takes applications by its form.
 */
export function normaliseIntakeEntry(id: string, v: unknown): IntakeEntry {
  const raw = asRecord(v);
  const joinMode = raw.joinMode as JoinMode;
  const applications = raw.applications as IntakeApplications;
  const opensAt = tsToDate(raw.opensAt);
  const applyBy = tsToDate(raw.applyBy);
  const rollingEndsAt = tsToDate(raw.rollingEndsAt);
  const programme = normaliseProgramme(id, raw);
  return {
    ...programme,
    // Never the lead again, at most three: an intake made before co-leads reads none.
    coLeadUids: idList(raw.coLeadUids, INTAKE_LIMITS.maxCoLeads + 1).filter((uid) => uid !== programme.leadUid).slice(0, INTAKE_LIMITS.maxCoLeads),
    opensAt,
    applyBy,
    // A date that is stored and cannot be read is not an absent date: the
    // view reads such an intake as closed (`intakeViewOf`).
    datesUnreadable:
      (isStored(raw.opensAt) && opensAt === null) ||
      (isStored(raw.applyBy) && applyBy === null) ||
      (isStored(raw.rollingEndsAt) && rollingEndsAt === null),
    resultsBy: civilDate(raw.resultsBy),
    week1: civilDate(raw.week1),
    joinMode: JOIN_MODES.includes(joinMode) ? joinMode : "form",
    applications: INTAKE_APPLICATION_STATES.includes(applications) ? applications : "draft",
    // Absent on every intake made before rolling applications could end on a day.
    rollingEndsAt,
  };
}

/**
 * A per-course term's own fields. `programmeIds` is the authority on which
 * intakes exist and in what order, read as the combined form's is: an id with
 * no entry of its OWN names no intake.
 */
export function normalisePerCourseTermFields(data: unknown): PerCourseTermFields {
  const raw = asRecord(data);
  const stored = asRecord(raw.programmes);
  const programmeIds = idList(raw.programmeIds, APPLICATION_LIMITS.maxProgrammes).filter((id) => {
    const entry = own(stored, id);
    return Boolean(entry) && typeof entry === "object";
  });
  const programmes: Record<string, IntakeEntry> = {};
  for (const id of programmeIds) programmes[id] = normaliseIntakeEntry(id, own(stored, id));
  return {
    formVersion: PER_COURSE_FORM_VERSION,
    startsOn: civilDate(raw.startsOn),
    endsOn: civilDate(raw.endsOn),
    sharedLockedAt: tsToDate(raw.sharedLockedAt),
    programmeIds,
    programmes,
    // A term's own cap, never the combined form's: a term holds its shared
    // sections and each intake's own.
    questionSetIds: idList(raw.questionSetIds, INTAKE_LIMITS.maxQuestionSets),
  };
}

/**
 * A round read as a per-course term: the round it is (the round's own reader,
 * untouched, so its counters and its grid are read by the code that already
 * reads them), and the term's own fields. The caller has asked
 * `isPerCourseTerm` of the stored document first.
 */
export function normalisePerCourseTerm(id: string, data: unknown): PerCourseTerm {
  return { round: normalizeAdmissionRound(id, asRecord(data)), ...normalisePerCourseTermFields(data) };
}

/**
 * An intake's entry as the combined form's programme, field by field: the
 * fields the hub was written for, and none of the intake's own.
 */
function programmeOfEntry(entry: IntakeEntry): ProgrammeSettings {
  return {
    id: entry.id,
    kind: entry.kind,
    name: entry.name,
    shortName: entry.shortName,
    pitch: entry.pitch,
    facts: entry.facts,
    starts: entry.starts,
    places: entry.places,
    groupCount: entry.groupCount,
    groupSize: entry.groupSize,
    leadUid: entry.leadUid,
    // Only when there are any, so the hub's reading of an intake with one lead is the shape it always was.
    ...(entry.coLeadUids.length > 0 ? { coLeadUids: [...entry.coLeadUids] } : {}),
    reviewerUids: [...entry.reviewerUids],
    useScores: entry.useScores,
    closed: entry.closed,
    runId: entry.runId,
    courseId: entry.courseId,
    crest: entry.crest,
    emailWording: { ...entry.emailWording },
  };
}

/**
 * A per-course term in the course hub's one shape (`ApplicationForm`): its
 * round, and its intakes as programmes. Everything only a combined form has
 * is empty, because a per-course term has none of it: no form-wide question
 * order (the hub reads none), no facilitating question, no invitations, no
 * decision day. So `decisionsSentAt` is null, and every hub screen that waits
 * for decision day before it names anybody names nobody here.
 *
 * `formVersion` stays 3, so a reader that has to tell the two kinds apart
 * still can.
 */
export function hubFormOfTerm(term: PerCourseTerm): ApplicationForm {
  const programmes: ApplicationForm["programmes"] = {};
  for (const id of term.programmeIds) {
    const entry = own(term.programmes, id);
    if (entry) programmes[id] = programmeOfEntry(entry);
  }
  return {
    round: term.round,
    formVersion: PER_COURSE_FORM_VERSION,
    programmeIds: [...term.programmeIds],
    programmes,
    questionSetIds: [],
    asksFacilitating: false,
    invitationReplyBy: null,
    placeConfirmBy: null,
    revealOtherReviews: false,
    noOfferWording: null,
    decisionEmailTest: null,
    freedPlaceTests: {},
    decisionsSentAt: null,
    decisionsSentByUid: null,
  };
}

/**
 * A STORED ROUND READ AS THE COURSE HUB READS A TERM, of either kind: a
 * combined form as the form's own reader reads it, a per-course term through
 * `hubFormOfTerm`, and null for a round of the older kind or for anything
 * else.
 *
 * The one door by which the hub's loaders reach a per-course term. A loader
 * that calls it serves both kinds; one that calls `loadForm` serves the
 * combined form alone. `tests/admissions-form-fence.test.mjs` lists every
 * caller.
 */
export function hubTermOf(id: string, data: unknown): ApplicationForm | null {
  if (isApplicationForm(data)) return normaliseForm(id, data);
  if (isPerCourseTerm(data)) return hubFormOfTerm(normalisePerCourseTerm(id, data));
  return null;
}

/** Whether a hub reading is of a per-course term (true) or of a combined form (false). */
export function isPerCourseReading(form: Pick<ApplicationForm, "formVersion">): boolean {
  return form.formVersion === PER_COURSE_FORM_VERSION;
}

// ---------------------------------------------------------------------------
// The side document
// ---------------------------------------------------------------------------

function asPhases(v: unknown): TimelinePhase[] {
  if (!Array.isArray(v)) return [];
  const out: TimelinePhase[] = [];
  for (const entry of v) {
    const raw = asRecord(entry);
    if (!isId(raw.id) || out.some((phase) => phase.id === raw.id)) continue;
    const colour = raw.colour as PhaseColour;
    out.push({
      id: raw.id,
      name: str(raw.name, INTAKE_LIMITS.phaseName),
      colour: PHASE_COLOURS.includes(colour) ? colour : "programme",
      // Only "none" is carried: anything else, absent included, is a phase whose weeks have a session.
      ...(raw.sessions === "none" ? { sessions: "none" as const } : {}),
    });
    if (out.length >= INTAKE_LIMITS.maxPhases) break;
  }
  return out;
}

function asWeeks(v: unknown, phases: readonly TimelinePhase[]): TimelineWeek[] {
  if (!Array.isArray(v)) return [];
  const out: TimelineWeek[] = [];
  for (const entry of v) {
    const raw = asRecord(entry);
    const number = intIn(raw.number, FIRST_TIMELINE_WEEK, INTAKE_LIMITS.maxTimelineWeeks);
    if (number === null || out.some((week) => week.number === number)) continue;
    // A week names a phase the timeline holds, or none: never one that is gone.
    const phaseId = isId(raw.phaseId) && phases.some((phase) => phase.id === raw.phaseId) ? raw.phaseId : null;
    out.push({
      number,
      title: str(raw.title, INTAKE_LIMITS.weekTitle),
      phaseId,
      summary: str(raw.summary, INTAKE_LIMITS.weekSummary),
    });
  }
  return out.sort((a, b) => a.number - b.number);
}

/**
 * An intake's batches. A batch needs an id of its own; its two lists keep
 * distinct ids, in the order stored, cut at their caps. A list cut short
 * reads fewer people, never more: a reviewer left off a batch reads nothing
 * in it, and an applicant left off one is read by its deciders alone.
 */
function asBatches(v: unknown): ReviewBatch[] {
  if (!Array.isArray(v)) return [];
  const out: ReviewBatch[] = [];
  for (const entry of v) {
    const raw = asRecord(entry);
    if (!isId(raw.id) || out.some((batch) => batch.id === raw.id)) continue;
    out.push({
      id: raw.id,
      label: str(raw.label, INTAKE_LIMITS.batchLabel),
      reviewerUids: idList(raw.reviewerUids, INTAKE_LIMITS.maxBatchReviewers),
      applicantUids: idList(raw.applicantUids, INTAKE_LIMITS.maxBatchApplicants),
    });
    if (out.length >= INTAKE_LIMITS.maxBatches) break;
  }
  return out;
}

function asWording(v: unknown): EmailWording | null {
  const raw = asRecord(v);
  const subject = str(raw.subject, APPLICATION_LIMITS.emailSubject);
  const body = str(raw.body, APPLICATION_LIMITS.emailBody);
  return subject || body ? { subject, body } : null;
}

/** A test that does not say who sent it, or carries no fingerprint, is no test. */
function asEmailTest(v: unknown): DecisionEmailTest | null {
  const raw = asRecord(v);
  if (typeof raw.byUid !== "string" || !raw.byUid) return null;
  if (typeof raw.wording !== "string" || !raw.wording) return null;
  // Where the test went, as a word. A record from before there was a choice went to its sender.
  return { byUid: str(raw.byUid, 128), at: tsToDate(raw.at), wording: str(raw.wording, 128), to: raw.to === "shared" ? "shared" : "me" };
}

/** An email kind's map, read by the kind's OWN key: anything else stored is dropped. */
function byOutcome<T>(v: unknown, read: (value: unknown) => T | null): Partial<Record<IntakeEmailKind, T>> {
  const raw = asRecord(v);
  const out: Partial<Record<IntakeEmailKind, T>> = {};
  for (const kind of INTAKE_EMAIL_KINDS) {
    const value = read(own(raw, kind));
    if (value !== null) out[kind] = value;
  }
  return out;
}

/**
 * A mark that a step is right. One that says neither who nor when is no
 * mark; one whose author's account has gone (`byUid` cleared to null) keeps
 * its time and still counts.
 */
function asCheckedMark(v: unknown): CheckedMark | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const raw = v as Raw;
  const byUid = typeof raw.byUid === "string" && raw.byUid ? str(raw.byUid, 128) : null;
  const at = tsToDate(raw.at);
  return byUid === null && at === null ? null : { byUid, at };
}

/** Where the intake was started from: a term and an intake that are ids, or nothing. */
function asStartedFrom(v: unknown): StartedFrom | null {
  const raw = asRecord(v);
  if (!isId(raw.termId) || !isId(raw.intakeId)) return null;
  return {
    termId: raw.termId,
    intakeId: raw.intakeId,
    at: tsToDate(raw.at),
    byUid: typeof raw.byUid === "string" && raw.byUid ? str(raw.byUid, 128) : null,
  };
}

/**
 * `intakeSettings/{termId}__{intakeId}`. A document with nothing in it reads
 * as an intake reviewed once each, with no timeline yet, and says its mode is
 * unreadable (`reviewModeUnreadable`), so its reviewers read nothing until a
 * mode is stored. The fields an intake's setting up added later (people in a
 * group, where sessions are held, where it was started from, the two checked
 * marks) read, when absent, as nothing said, "either", none, and not checked.
 * The day to reply to an offer by reads, when absent, as none, and the
 * intakes a place may be held beside as none ticked.
 */
export function normaliseIntakeSettings(id: string, data: unknown): IntakeSettingsDoc {
  const raw = asRecord(data);
  const timeline = asRecord(raw.timeline);
  const phases = asPhases(timeline.phases);
  const reviewMode = raw.reviewMode as ReviewMode;
  const sessionsMode = raw.sessionsMode as SessionsMode;
  const checked = asRecord(raw.checked);
  return {
    id,
    termId: str(raw.termId, 120),
    intakeId: isId(raw.intakeId) ? raw.intakeId : "",
    timeline: { phases, weeks: asWeeks(timeline.weeks, phases) },
    reviewMode: REVIEW_MODES.includes(reviewMode) ? reviewMode : "everyone",
    // What the default above hides, said beside it: a reviewer reads
    // everything only when "everyone" is what is stored.
    reviewModeUnreadable: !REVIEW_MODES.includes(reviewMode),
    reviewsNeeded: intIn(raw.reviewsNeeded, 1, INTAKE_LIMITS.maxReviewsNeeded) ?? 1,
    batches: asBatches(raw.batches),
    emailTests: byOutcome(raw.emailTests, asEmailTest),
    outcomeWording: byOutcome(raw.outcomeWording, asWording),
    questionsLockedAt: tsToDate(raw.questionsLockedAt),
    peoplePerGroup: intIn(raw.peoplePerGroup, INTAKE_LIMITS.minPeoplePerGroup, INTAKE_LIMITS.maxPeoplePerGroup),
    sessionsMode: SESSIONS_MODES.includes(sessionsMode) ? sessionsMode : "either",
    startedFrom: asStartedFrom(raw.startedFrom),
    checked: { dates: asCheckedMark(own(checked, "dates")), questions: asCheckedMark(own(checked, "questions")) },
    offerReplyBy: civilDate(raw.offerReplyBy),
    groupReplyBy: civilDate(raw.groupReplyBy),
    heldAlongside: idList(raw.heldAlongside, APPLICATION_LIMITS.maxProgrammes),
    createdAt: tsToDate(raw.createdAt),
    updatedAt: tsToDate(raw.updatedAt),
  };
}
