import type { AdmissionRoundDoc } from "@/lib/firestore/admissionRounds";
import {
  APPLICATION_LIMITS,
  type DecisionEmailTest,
  type EmailWording,
  type PER_COURSE_FORM_VERSION,
  type ProgrammeSettings,
} from "../model";

/**
 * A TERM WHOSE COURSES EACH TAKE THEIR OWN APPLICATIONS: its shape, in one
 * place. Types and limits, no behaviour (that is `./normalise.ts`, `./view.ts`
 * and `./write.ts`).
 *
 * ## The words
 *
 *  - A COURSE is the lasting thing (`courses/{courseId}`): its page, crest,
 *    kind and colour. It outlives its terms.
 *  - A TERM is a season. Spring 2027 is one. A term is stored on an admission
 *    round, as the combined form is, and says which kind it is by
 *    `formVersion`: 2 for Autumn's one combined form, 3 for a term whose
 *    courses each take their own applications.
 *  - AN INTAKE is a course in a term. It is the term's programme entry
 *    (`programmes.<intakeId>`, the combined form's `ProgrammeSettings` with the
 *    fields below beside them) and the course run made for it
 *    (`courseRuns/{runId}`), so groups, weeks, attendance, coursework and
 *    messages stay keyed by the run and the existing course hub serves it.
 *
 * ## Where each piece is stored
 *
 *  - THE TERM is `admissionRounds/{termId}` with `formVersion: 3` and the
 *    fields in {@link PerCourseTermFields}, beside every field a round keeps.
 *  - EACH INTAKE is `programmes.<intakeId>` on the term, in
 *    {@link IntakeEntry}, and its run.
 *  - WHAT THE HUB NEVER READS about an intake (its page's timeline, how it is
 *    reviewed, its email tests and wording, when its questions locked) is
 *    `intakeSettings/{termId}__{intakeId}`, in {@link IntakeSettingsDoc}.
 *  - THE TERM'S QUESTION SETS are `admissionRounds/{termId}/questionSets`,
 *    the combined form's own subcollection and shape. A shared section is a
 *    set with scope `everybody`; an intake's own sections are sets scoped to
 *    its programme id.
 *
 * Every one of these is `allow read, write: if false` in the rules. Nothing is
 * read or written from a browser; routes on the Admin SDK are the boundary.
 *
 * ## What reads it
 *
 * Nothing written for the combined form. Its loader (`loadForm`) answers null
 * for a per-course term, and the older round code refuses one as it refuses a
 * form (`src/lib/admissions/formFence.ts`). The course hub reads one only
 * through `hubTermOf` (`./normalise.ts`), which the loaders that opt in call;
 * `tests/admissions-form-fence.test.mjs` lists every file that can address a
 * round with what it does about this kind.
 */

/** How somebody joins an intake: by its application form, or by invitation only (no form, no Apply button). */
export type JoinMode = "form" | "invitation";

export const JOIN_MODES: readonly JoinMode[] = ["form", "invitation"];

/**
 * Whether an intake takes applications: not yet, now, or no longer. An
 * admin's switch, stored. Whether its deadline has passed is worked out from
 * `applyBy` when it is read, never stored.
 */
export type IntakeApplications = "draft" | "open" | "closed";

export const INTAKE_APPLICATION_STATES: readonly IntakeApplications[] = ["draft", "open", "closed"];

/** The fields an intake's programme entry carries beside the combined form's `ProgrammeSettings`. */
export type IntakeEntryFields = {
  /**
   * The intake's co-leads beside `leadUid`, at most `INTAKE_LIMITS.maxCoLeads`, never the
   * lead again, written by an admin alone (`updateIntake`). Empty on every
   * intake made before more than one lead could be named. Who leads the
   * intake is `leadsOf(entry)` (`../leads.ts`), never this by itself.
   */
  coLeadUids: string[];
  /** When applications open. An instant; null until somebody sets it. */
  opensAt: Date | null;
  /** The deadline. An instant; past it an open intake is "past the deadline". */
  applyBy: Date | null;
  /**
   * The day results are promised by, as a CIVIL date ("YYYY-MM-DD",
   * Europe/London): a promise about a day, as the combined form's
   * `decisionsByDate` is, and never compared against an instant.
   */
  resultsBy: string | null;
  /** The Monday of week 1, as a civil date. */
  week1: string | null;
  joinMode: JoinMode;
  applications: IntakeApplications;
  /**
   * When rolling applications end: an instant after `applyBy`, or null for an
   * intake that takes applications until its switch is turned off. Past it the
   * view reads the intake as closed, so every apply page and route refuses by
   * the window they already ask (`./apply/window.ts`). Absent on every intake
   * made before it existed, which reads as null.
   */
  rollingEndsAt: Date | null;
};

/**
 * What reading an intake's entry found out about it, beside what is stored.
 * Never stored.
 */
export type IntakeReadFacts = {
  /**
   * A stored `opensAt`, `applyBy` or `rollingEndsAt` is there and cannot be
   * read as an instant. Such an intake is never read as open: a deadline
   * nobody can read is not a deadline that has not passed.
   */
  datesUnreadable: boolean;
};

/** One intake's programme entry, as this system reads it. */
export type IntakeEntry = ProgrammeSettings & IntakeEntryFields & IntakeReadFacts;

/** The fields a round carries when it is a per-course term. */
export type PerCourseTermFields = {
  formVersion: typeof PER_COURSE_FORM_VERSION;
  /** The term's first and last day, as civil dates. */
  startsOn: string | null;
  endsOn: string | null;
  /**
   * When the term's shared sections stopped taking changes: stamped the
   * first time anybody sends an application that answers them. Null until
   * then.
   */
  sharedLockedAt: Date | null;
  /** Intake ids, in the order the term lists them. */
  programmeIds: string[];
  programmes: Record<string, IntakeEntry>;
  /** Question set ids, in the order the term asks them. */
  questionSetIds: string[];
};

/** A per-course term as the rest of this system reads it: the round it is, and the fields above. */
export type PerCourseTerm = PerCourseTermFields & { round: AdmissionRoundDoc };

// ---------------------------------------------------------------------------
// What the hub never reads
// ---------------------------------------------------------------------------

// The side document's collection and its id are named and built in
// `./collections.ts`, with every other collection of a per-course term.

/** Which colour a phase of the timeline is drawn in: the course's own, or the second one. */
export type PhaseColour = "programme" | "second";

export const PHASE_COLOURS: readonly PhaseColour[] = ["programme", "second"];

/**
 * Whether the weeks of a phase have a session: "weekly" (the groups meet each
 * week: the taught weeks) or "none" (project weeks, with no session).
 */
export type PhaseSessions = "weekly" | "none";

export const PHASE_SESSIONS: readonly PhaseSessions[] = ["weekly", "none"];

/**
 * One phase of the timeline an intake's page shows: "Reading groups",
 * "Project". `sessions` is there only when it is "none": a phase with none
 * stored (every phase made before it existed) has a session each week.
 */
export type TimelinePhase = { id: string; name: string; colour: PhaseColour; sessions?: "none" };

/** Whether a phase's weeks have a session. Absent means they do. */
export function phaseHasSessions(phase: Pick<TimelinePhase, "sessions"> | null | undefined): boolean {
  return phase?.sessions !== "none";
}

/**
 * The lowest number a week of the timeline may carry. Week 0 is a week before
 * week 1 (a crash course, an induction): a course that has one numbers it 0,
 * and its timeline starts there. `week1` stays the day week 1 starts.
 */
export const FIRST_TIMELINE_WEEK = 0;

/** One week of that timeline, in the phase it belongs to. */
export type TimelineWeek = {
  /** 1 for week 1; 0 for a week before it (`FIRST_TIMELINE_WEEK`). */
  number: number;
  title: string;
  /** A phase's id, or null for a week in no phase. */
  phaseId: string | null;
  summary: string;
};

/** Whether every reviewer reads every application, or applications are read in batches. */
export type ReviewMode = "everyone" | "batches";

export const REVIEW_MODES: readonly ReviewMode[] = ["everyone", "batches"];

/**
 * One batch of an intake's applications and the reviewers who read it.
 * Unless the stored mode is exactly "everyone", a reviewer reads only the
 * applications of the people in a batch they are in, so with batches on and
 * none made a reviewer reads nothing; a decider reads every one
 * (`./access.ts`).
 *
 *  - `reviewerUids`: who reads the batch. Each of them has to be named on the
 *    intake as well, and to stand behind the reviewer's bar when it is used:
 *    a name here grants nothing on its own.
 *  - `applicantUids`: whose applications are in it, by the applicant's uid
 *    (the application's id is built from the intake and the uid).
 *
 * Shape only; the package that builds reviewing writes it. A batch is read by
 * its own lists and never worked out from dates.
 */
export type ReviewBatch = {
  id: string;
  label: string;
  reviewerUids: string[];
  applicantUids: string[];
};

/**
 * The outcomes an intake's decision can have, and so the emails it can word:
 * Accept, Let's talk, Another course, Waiting list, Not this time, and
 * Decline.
 */
export type IntakeOutcome = "accept" | "lets-talk" | "another-course" | "waiting-list" | "not-this-time" | "decline";

export const INTAKE_OUTCOMES: readonly IntakeOutcome[] = [
  "accept",
  "lets-talk",
  "another-course",
  "waiting-list",
  "not-this-time",
  "decline",
];

/**
 * Every email an intake words and tests: each outcome's, the interview with a
 * day and a time, the email that withdraws an offer nobody answered, the
 * confirmation an applicant is sent when they send an
 * application, and the email that asks the people holding a place to check
 * their week and campuses before groups go out (`free-confirm`, tested only:
 * it has no wording of the intake's own), and the email that asks somebody
 * with no group possible at their campus whether they could get to another
 * (`free-elsewhere`, tested only, the same way), and the two emails of giving
 * somebody a place by hand: "You have a place on …" (`added-by-hand`) and
 * "Join NAISI" (`join-link`), each tested only, the same way; and the two
 * emails about an ask for a different group, the move to a group they asked
 * for and "Write back" (`different-group`, one test of both, tested only);
 * and the email to somebody added as a facilitator by hand
 * (`facilitator-added`), tested only too; and the invitation to facilitate
 * with its reminder (`facilitator-invitation`, one test of both, tested only).
 */
export type IntakeEmailKind =
  | IntakeOutcome
  | "interview"
  | "invitation"
  | "reversal"
  | "second-place"
  | "withdrawn"
  | "confirmation"
  | "free-confirm"
  | "free-elsewhere"
  | "added-by-hand"
  | "join-link"
  | "different-group"
  | "facilitator-added"
  | "facilitator-invitation"
  | "facilitator-application-yes"
  | "facilitator-application-no"
  | "facilitator-application-co-facilitator"
  | "co-facilitator-put-back";

export const INTAKE_EMAIL_KINDS: readonly IntakeEmailKind[] = [
  ...INTAKE_OUTCOMES,
  "interview",
  "invitation",
  "reversal",
  "second-place",
  "withdrawn",
  "confirmation",
  "free-confirm",
  "free-elsewhere",
  "added-by-hand",
  "join-link",
  "different-group",
  "facilitator-added",
  "facilitator-invitation",
  "facilitator-application-yes",
  "facilitator-application-no",
  "facilitator-application-co-facilitator",
  "co-facilitator-put-back",
];

/**
 * Where an intake's sessions are held: in person, online, or either (people
 * can join a session online, which counts as coming but not as in person).
 * "either" is what a missing value means, and what every intake made before
 * the choice existed reads as.
 */
export type SessionsMode = "in-person" | "either" | "online";

export const SESSIONS_MODES: readonly SessionsMode[] = ["in-person", "either", "online"];

/**
 * Somebody said a step of setting the intake up is right: who, and when. A
 * mark whose author's account has gone keeps its time and reads `byUid`
 * null: the step stays done.
 */
export type CheckedMark = { byUid: string | null; at: Date | null };

/** The two steps a copy from another term leaves to be checked: its dates and its questions. */
export type CheckedStep = "dates" | "questions";

export const CHECKED_STEPS: readonly CheckedStep[] = ["dates", "questions"];

/**
 * The intake another term's was copied from, when "Start from" was used:
 * which, when, and who pressed it. Null for an intake set up from nothing.
 */
export type StartedFrom = { termId: string; intakeId: string; at: Date | null; byUid: string | null };

/** `intakeSettings/{termId}__{intakeId}`, as this system reads it. */
export type IntakeSettingsDoc = {
  id: string;
  termId: string;
  intakeId: string;
  timeline: { phases: TimelinePhase[]; weeks: TimelineWeek[] };
  /**
   * The mode, for a screen to show. "everyone" when nothing readable is
   * stored, so read {@link IntakeSettingsDoc.reviewModeUnreadable} before
   * deciding anything from it.
   */
  reviewMode: ReviewMode;
  /**
   * The stored mode is not exactly one of the two (absent included, so a
   * document read from nothing says so). Never stored. A reviewer of such an
   * intake reads only what a batch names them for (`./access.ts`): the
   * default a screen shows is never what lets a reviewer read everything.
   */
  reviewModeUnreadable: boolean;
  /** How many reviews an application wants before it counts as read. */
  reviewsNeeded: number;
  batches: ReviewBatch[];
  /** The last test of each email, by kind: each outcome's, and the confirmation. */
  emailTests: Partial<Record<IntakeEmailKind, DecisionEmailTest>>;
  /** The intake's own wording for each email, by kind. */
  outcomeWording: Partial<Record<IntakeEmailKind, EmailWording>>;
  /** When the intake's own questions stopped taking changes. Null until then. */
  questionsLockedAt: Date | null;
  /**
   * How many people a group holds at most, 2 to 30, or null while nobody has
   * said. Its own field: Autumn's `groupSize` is a string on the programme
   * entry and is never given this meaning.
   */
  peoplePerGroup: number | null;
  /** Where sessions are held. "either" when nothing readable is stored. */
  sessionsMode: SessionsMode;
  /** The intake this one was started from, or null. */
  startedFrom: StartedFrom | null;
  /**
   * The two steps somebody has said are right. A step a copy filled in is
   * to do until it is marked; the questions' mark is also what opening
   * applications asks for.
   */
  checked: Record<CheckedStep, CheckedMark | null>;
  /**
   * The day an offer sent from now asks to be answered by, a London civil
   * date ("2027-01-22"), or null while nobody has set one. Set on Ready to
   * send. Each send of a place copies it onto the person's own result and
   * onto that send's entry on the decision, so changing it later leaves the
   * offers already sent as they were. Nothing lapses on the day.
   */
  offerReplyBy: string | null;
  /**
   * The day the last press of Send groups that asked anybody to accept their
   * group asked them to answer by, a London civil date, or null while no
   * press has. Written by that press, beside the same day on each seat it
   * asked (`groupReplyBy` on the seat); read only to open the next press's
   * dialog with it, while it is today or later. Changing it later leaves the
   * seats already asked as they were.
   */
  groupReplyBy: string | null;
  /**
   * The term's other intakes a place on this one may be held beside, by id
   * (`../heldAlongside.ts`): an admin's ticks on Settings, written on both
   * intakes in one transaction. Between two intakes ticked that way a place is
   * an ordinary place. Empty while nothing is ticked.
   */
  heldAlongside: string[];
  createdAt: Date | null;
  updatedAt: Date | null;
};

/** Budgets for what an intake's side document holds. */
/**
 * A per-course term's question sets. The term asks its shared sections of
 * everybody who applies to any of its courses, and each intake asks its own,
 * so the term's order holds both: at most `maxSharedSets` shared sets, and at
 * most `maxSetsPerIntake` for each of its at most
 * `APPLICATION_LIMITS.maxProgrammes` intakes. The combined form's own cap
 * (`APPLICATION_LIMITS.maxQuestionSets`) is a form's, and is never a term's.
 */
const MAX_SHARED_SETS = 8;
const MAX_SETS_PER_INTAKE = 6;

export const INTAKE_LIMITS = {
  maxSharedSets: MAX_SHARED_SETS,
  maxSetsPerIntake: MAX_SETS_PER_INTAKE,
  /** The length a term's stored order of question sets may reach: 8 + 8 x 6 = 56. */
  maxQuestionSets: MAX_SHARED_SETS + APPLICATION_LIMITS.maxProgrammes * MAX_SETS_PER_INTAKE,
  maxPhases: 6,
  phaseName: 40,
  maxTimelineWeeks: 20,
  weekTitle: 80,
  weekSummary: 300,
  maxBatches: 12,
  batchLabel: 60,
  /** A batch's readers: at most as many as an intake has reviewers. */
  maxBatchReviewers: APPLICATION_LIMITS.maxProgrammeReviewers,
  /** A batch's applicants. An intake is a few hundred people at the most. */
  maxBatchApplicants: 600,
  maxReviewsNeeded: 12,
  /** People in a group: a group of one is no group, and the largest room a session meets in is about thirty. */
  minPeoplePerGroup: 2,
  maxPeoplePerGroup: 30,
  /** Co-leads beside an intake's lead (`coLeadUids`): four leads in all at the most. */
  maxCoLeads: 3,
} as const;

/** The fewest taught weeks a course runs for: a week plan is never written empty. */
export const MIN_TAUGHT_WEEKS = 1;

/**
 * How many weeks a course runs for, as the route holds it and the Dates step
 * says it: the one sentence a count outside it is refused with, built from
 * the same two bounds the route checks.
 */
export const WEEKS_RANGE = `A course runs for between ${MIN_TAUGHT_WEEKS} and ${INTAKE_LIMITS.maxTimelineWeeks} weeks.`;

// ---------------------------------------------------------------------------
// The intake view
// ---------------------------------------------------------------------------

/**
 * Where an intake stands. WORKED OUT WHEN IT IS READ, NEVER STORED:
 *
 *  - `draft`, `open`, `past-deadline` (open, and after `applyBy`) and
 *    `closed` come from the intake's `applications` switch and its dates. An
 *    intake switched to open whose `opensAt` is still ahead is not open yet,
 *    and reads `draft`; one with no `opensAt` is open from the moment it is
 *    switched;
 *  - it FAILS CLOSED: a stored date that cannot be read, or a clock reading
 *    that is not a time, reads `closed`, never `open`;
 *  - `completed` comes from its run's own status, and wins. `running` comes
 *    from it too, and on a per-course term is shown only where the switch and
 *    the dates take no applications anyway: a run under way never closes an
 *    intake (on Autumn's combined form it wins, as it always has).
 */
export type IntakeStatus = "draft" | "open" | "past-deadline" | "closed" | "running" | "completed";

export const INTAKE_STATUSES: readonly IntakeStatus[] = [
  "draft",
  "open",
  "past-deadline",
  "closed",
  "running",
  "completed",
];

/**
 * Whether an intake's "Review N" is counted at all: only while it takes applications (open, or past its apply-by
 * date with applications still switched on). The one rule, asked by the menu and by the intake's own Applications
 * tab, so neither reads the intake's applications for that number at any other stage.
 */
export function reviewIsCounted(status: IntakeStatus): boolean {
  return status === "open" || status === "past-deadline";
}

/**
 * Which kind of term an intake is in. `legacy` is Autumn's combined form, whose
 * programmes are each read as an intake without anything of theirs rewritten.
 */
export type IntakeTermKind = "legacy" | "per-course";
