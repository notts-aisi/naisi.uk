import {
  sanitizeBlocks,
  youtubeIdFromUrl,
  type Block,
} from "./newsletterBlocks";
import { sanitizeSignupForm, type FormQuestion } from "./events";
import { isValidDateKey, type WeekPlanEntry } from "../courses/weekPlan";
import { normalizeCohort, type RunCohort } from "../courses/cohortLabel";
import { normalizeTeamsFrom, type TeamsFrom } from "../courses/teams/model";
import { WEEK_BLOCK_LIMITS } from "../courses/weekBlocks/limits";
import { isClockTime, sanitizeWeekBlocks, type WeekBlock } from "../courses/weekBlocks/model";
import { isCrestKey, type CrestKey } from "../crests/keys";
import { normalizeRubric, type CourseRubric } from "../courses/rubric";
import { normalizeCourseRoutes, type CourseRoutes } from "../courses/routes/model";
import { normalizePredictionCard, type PredictionCard } from "../courses/predictions/model";

/**
 * Courses data model — `courses/{id}` → `courseRuns/{id}` (top-level) →
 * `courseRuns/{runId}/weeks/{wNN}`. A course is the evergreen curriculum
 * shell; a run is one delivery of it (e.g. "Autumn 2026") carrying the
 * cohort's dates, application form, and server-owned role arrays; weeks hold
 * the authored content.
 *
 * Curriculum content (guideBlocks, materials, exercises, checklist) is
 * authored by `draftCourse` permission holders, as newsletter and event blocks
 * are. Member-authored content NEVER lives here and is never `Block[]`: it is
 * typed `string` everywhere (see courseProgress / courseExercises) and
 * rendered as text nodes only, which is the XSS boundary.
 */

// Re-exported so consumers of the courses data model get the week-plan entry
// type from one place. The shape itself lives in `../courses/weekPlan` next to
// the week maths that interprets it.
export type { WeekPlanEntry } from "../courses/weekPlan";

// V3 W1 PR7. Same reasoning as the week-plan entry above: the shape lives next
// to the ONE formatter that renders it (`cohortLabel`), and consumers of the
// courses data model get it from here.
export type { RunCohort, CohortTerm } from "../courses/cohortLabel";

// ---- Course ----

export type CourseTrack = "technical" | "governance" | "general";

export const COURSE_TRACKS: CourseTrack[] = ["technical", "governance", "general"];

export const COURSE_TRACK_LABELS: Record<CourseTrack, string> = {
  technical: "Technical",
  governance: "Governance",
  general: "General",
};

export type CourseStatus = "draft" | "published" | "archived";

export const COURSE_STATUSES: CourseStatus[] = ["draft", "published", "archived"];

export const COURSE_STATUS_LABEL: Record<CourseStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

export type CourseDoc = {
  /** Firestore doc id: `slugId(title)`. */
  id: string;
  title: string;
  /** One-line hook shown on the catalogue card. */
  tagline: string;
  /** Public course intro. Authored content (see module comment). */
  summaryBlocks: Block[];
  track: CourseTrack;
  /** Free-text difficulty line, e.g. "No prior experience needed". */
  level: string;
  /** Rough weekly commitment shown on the catalogue, e.g. 5. */
  estimatedWeeklyHours: number | null;
  /**
   * When written work due "the day before" a session is due, on this course:
   * a London time that day ("12:00": by noon the day before), or null for by
   * the end of the day. A block week names only the rule (`When`); the time
   * is this setting, so two courses differ without a line of code
   * (`dueMoment` in `src/lib/courses/weekBlocks/due.ts`). Set in the course's
   * details; null on every course written before it.
   */
  dayBeforeDueTime: string | null;
  /**
   * The rubric a written answer is given feedback on (`src/lib/courses/rubric.ts`):
   * rows by levels, one descriptor in each cell, never a mark. Set by an admin
   * in the course's details through its route; null for a course with none,
   * whose review page offers the comment alone. Read through `rubricOf`.
   */
  rubric: CourseRubric | null;
  /**
   * The credit line every certificate of this course carries after its weeks
   * ("6 weeks · based on the BlueDot Impact
   * curriculum", on a finished certificate and a facilitator's alike), or ""
   * for none. Stored as it prints after the dot, so it starts as typed; the
   * programme's Settings shows it as a line of its own, first letter in
   * capitals. Set on the course's own page in the course editor. A
   * certificate copies it when it is issued, so a later change reaches only
   * certificates issued after it.
   */
  credit: string;
  status: CourseStatus;
  /**
   * The run whose curriculum the PUBLIC course pages display. Set by admins
   * when a run's content is ready to be the shop window; null falls back to
   * "no curriculum preview yet".
   */
  showcaseRunId: string | null;
  authorUid: string;
  /**
   * Members granted edit access to this specific course without holding the
   * global draft permission (events `collaboratorUids` pattern). Server-owned:
   * pinned in rules, mutated only via routes.
   */
  collaboratorUids: string[];
  /**
   * The programme crest this course carries (one of the four keys in
   * `src/components/ProgrammeCrest.tsx`), or null for none, which shows the
   * NAISI emblem in its place. Set by an admin through
   * `/api/courses/[courseId]/crest`, and by an admin or the lead of an intake
   * of the course through `/api/courses/[courseId]/details` (Course details
   * in the editor). Which crest a page
   * shows is `src/lib/crests/resolve.ts`'s to say: a programme's own crest
   * wins over its course's.
   */
  crest: CrestKey | null;
  /**
   * The course's routes and deadlines (`src/lib/courses/routes/model.ts`):
   * where a fellow could go next, each route with what it is and when its
   * round closes, under the day they were all checked. Shown in place of the
   * guide's own tables on a week that lists routes, and read by the
   * facilitators' notes. Set by an admin in the course's details through its
   * route; null for a course with none.
   */
  routes: CourseRoutes | null;
  /**
   * The course's credence card for sealed predictions
   * (`src/lib/courses/predictions/model.ts`): its questions, the week each
   * person fills it in and seals it, and the week it opens in beside the same
   * questions asked again. Set by an admin in the course's details through its
   * route; null for a course with none, which shows no card on any week.
   */
  predictionCard: PredictionCard | null;
  /**
   * A fellowship or the incubator: what kind of course this is, whatever term
   * it runs in. Absent on every course made before courses took their own
   * applications, and read as null then: nothing guesses a kind for a course
   * that has none, so a course is added to a term only once it says
   * (`src/lib/applications/intakes/write.ts`).
   */
  kind: CourseKind | null;
  /**
   * The programme colour this course is drawn in: one of the programme colour
   * tokens in `src/theme/tokens.css` (`--programme-<key>`), whose keys are the
   * crest keys. Null for a course with none, and for every course made before
   * the field existed.
   */
  colour: ProgrammeColour | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

/** What kind of course a course is. The same two kinds a programme on a form has. */
export type CourseKind = "fellowship" | "incubator";

export const COURSE_KINDS: readonly CourseKind[] = ["fellowship", "incubator"];

/**
 * A programme colour: the key of one `--programme-<key>` token in
 * `src/theme/tokens.css`. Those tokens are one per programme crest, so the
 * keys are the crest keys and are checked by the crest's own check.
 */
export type ProgrammeColour = CrestKey;

/** True for a value that names a programme colour token. */
export function isProgrammeColour(value: unknown): value is ProgrammeColour {
  return isCrestKey(value);
}

/** A stored kind, or null: an absent or unknown kind is never read as one. */
function asCourseKind(value: unknown): CourseKind | null {
  return COURSE_KINDS.includes(value as CourseKind) ? (value as CourseKind) : null;
}

// ---- Course run ----

export type CourseRunStatus =
  | "draft"
  | "applications-open"
  | "applications-closed"
  | "running"
  | "completed"
  | "cancelled";

export const COURSE_RUN_STATUSES: CourseRunStatus[] = [
  "draft",
  "applications-open",
  "applications-closed",
  "running",
  "completed",
  "cancelled",
];

export const COURSE_RUN_STATUS_LABEL: Record<CourseRunStatus, string> = {
  draft: "Draft",
  "applications-open": "Applications open",
  "applications-closed": "Applications closed",
  running: "Running",
  completed: "Completed",
  cancelled: "Cancelled",
};

/**
 * How people get onto a run.
 *
 * `admissions` is the historical shape: apply, be reviewed, be allocated.
 * `open` is the pre-course / bootcamp shape from the V3 decisions, where
 * everyone who signs up gets a place and there is no application at all.
 *
 * SERVER-OWNED and birth-pinned to `admissions`, because it opens a WRITE
 * DOOR: an open-mode run admits an enrolment with no application behind it.
 * That puts it in the same tier as the role arrays and the counters, not in
 * the drafter's content band, and
 * `PATCH /api/courses/runs/[runId]/enrol-mode` is its only writer.
 */
export type CourseEnrolMode = "admissions" | "open";

export const COURSE_ENROL_MODES: CourseEnrolMode[] = ["admissions", "open"];

export const COURSE_ENROL_MODE_LABEL: Record<CourseEnrolMode, string> = {
  admissions: "Applications and review",
  open: "Open enrolment",
};

/**
 * One stream inside a run (e.g. technical / governance / generalist on the
 * research incubator). A week's materials, exercises and checklist items may
 * each be scoped to a subset of these through `streamIds`; an item with none
 * is CORE and shown to everybody.
 *
 * SERVER-OWNED, birth-pinned empty, pinned on update, for the same reason
 * `enrolMode` is: the enrol route validates a member's requested stream
 * against this list, and `courseEnrolments.streamId` is `allow write: if
 * false`. A client-direct edit here could therefore invalidate rows in a
 * collection the client cannot write, which is the definition of a field that
 * does not belong in the content band.
 */
export type CourseRunStream = {
  /** Short slug, stable for the life of the run; item `streamIds` name it. */
  id: string;
  label: string;
};

/**
 * The one exercise a member must complete to clear the run's submission bar
 * (the pre-course's "6 sessions, attend 4 in full, plus the submission").
 *
 * STORED ABSENT WHEN UNSET, NEVER NULL. `firestore.rules` pins this field
 * with `.get('submissionExerciseRef', {})` on BOTH sides, and a stored null
 * compares unequal to that default, which would wedge every later non-admin
 * edit of the run, the exact trap already recorded for `templateId` at
 * courses.ts:729 and in the rules block itself. The normaliser therefore
 * omits the key rather than returning null, so a doc round-tripped through it
 * can never reintroduce one.
 */
export type SubmissionExerciseRef = {
  /** Week doc id, "w01".."w60". */
  weekId: string;
  exerciseId: string;
};

/**
 * Per-status application counters, maintained transactionally by the apply /
 * decide routes. Server-owned: rules pin the whole map against client writes.
 */
export type ApplicationCounts = {
  pending: number;
  accepted: number;
  rejected: number;
  waitlisted: number;
  withdrawn: number;
};

export const EMPTY_APPLICATION_COUNTS: ApplicationCounts = {
  pending: 0,
  accepted: 0,
  rejected: 0,
  waitlisted: 0,
  withdrawn: 0,
};

export type CourseRunDoc = {
  /** Firestore doc id: `slugId(courseTitle + label)`. */
  id: string;
  courseId: string;
  /** Denormalised course title so run lists render without a second read. */
  courseTitle: string;
  /** Human run label, e.g. "Autumn 2026". */
  label: string;
  /** Academic year tag, e.g. "2026/27" — matches `users.paidMembershipYears`. */
  academicYear: string;
  status: CourseRunStatus;
  /**
   * Server-owned (see `CourseEnrolMode`). Absent on every run written before
   * V3, which normalises to "admissions", the behaviour those runs already
   * had.
   */
  enrolMode: CourseEnrolMode;
  /** Server-owned (see `CourseRunStream`). Empty = a run with no streams. */
  streams: CourseRunStream[];
  /**
   * Server-owned counter: how many people are on this run through OPEN
   * ENROLMENT right now. Moved only by the transactions that write
   * `courseEnrolments`, so it can never drift from the rows it summarises,
   * following the `groupCount` / `memberCount` precedent.
   *
   * ── WHAT IT COUNTS, EXACTLY ─────────────────────────────────────────────
   * Enrolments that are BOTH `status: "active"` AND `selfEnrolled`. Every
   * writer agrees on that definition, and there are four of them:
   *
   *  1. the open-enrol route, +1 on the seat and -1 on the drop-out;
   *  2. the remove route, -1 when the row it retires was active and
   *     self-enrolled (a removed open-enrol cohort that still read as
   *     populated is how the enrol-mode route ends up refusing to reopen a
   *     run nobody is on);
   *  3. the reinstate route, +1 when it flips a withdrawn self-enrolled row
   *     back to active;
   *  4. the account-deletion sweep, -1 per self-enrolled active row it
   *     deletes.
   *
   * Nothing counts an allocated admissions learner, so nothing may uncount
   * one either: a decrement for a row that was never counted drives this
   * negative.
   *
   * NOT HANDLED HERE, stated rather than hidden: the allocation route does NOT move
   * it, so an ADMISSIONS run reads 0 however many learners it has. Nothing
   * may use this to answer "is anybody on this run": the enrol-mode route
   * asks that question with an aggregate `count()` over the enrolments
   * themselves, precisely because this number cannot answer it. Widening the
   * definition means teaching the allocation route to move it in the same
   * transaction as the row it writes.
   */
  enrolledCount: number;
  /**
   * The run's submission bar, or ABSENT when it has none. Never null on the
   * wire. See `SubmissionExerciseRef`.
   */
  submissionExerciseRef?: SubmissionExerciseRef;
  /**
   * CIVIL date string "YYYY-MM-DD" (Europe/London), NOT a timestamp — week
   * maths runs on civil dates so DST transitions can't shift week boundaries.
   * Interpreted exclusively by `../courses/weekPlan`.
   */
  startDate: string;
  /** Ordered teaching weeks + breaks. Interpreted by `currentWeekFor()`. */
  weekPlan: WeekPlanEntry[];
  /**
   * V3 W1 PR7. The STRUCTURED cohort (term, year and cohort number) that
   * replaces `label` on every learner-facing and public surface, rendered by
   * the one formatter `cohortLabel(run)` in `../courses/cohortLabel`.
   *
   * Client-writable authoring content, not a role or a counter: it names a
   * cohort, it gates nothing and no route reads it to decide anything.
   * `runContentOk()` caps its key set.
   *
   * ABSENT, NEVER NULL ON THE WIRE, exactly like `submissionExerciseRef` two
   * fields up and for the same mechanical reason: the rules cap is
   * `request.resource.data.get('cohort', {}).keys().hasOnly([...])`, and
   * `.keys()` on a stored null raises, which denies the write. So the write
   * path deletes the key to unset it (`updateRun`, `deleteField()`) and never
   * writes a null. The `null` in this type is the READ side only.
   */
  cohort: RunCohort | null;
  /**
   * V3 W1 PR7. The "start here" panel shown above the week rail on the run
   * home before week 1, and collapsed after it. Authored content, like
   * `guideBlocks`, and unlike `coursePages.pitchBlocks` this one is behind the
   * signed-in `/learn` gate, never on a logged-out page. Client-writable;
   * `runContentOk()` caps the length.
   */
  startHereBlocks: Block[];
  /** Application form — reuses the events form machinery verbatim. */
  applicationForm: FormQuestion[];
  /** Applications window. Null = no automatic bound on that side. */
  applicationsOpenAt: Date | null;
  applicationsCloseAt: Date | null;
  /** Soft cap on accepted applicants; null = uncapped. */
  applicationCap: number | null;
  /**
   * Server-owned role arrays (routes only; pinned in rules). Admissions is
   * deliberately a DIFFERENT array from facilitation — reviewing applicants
   * grants no access to the cohort, and vice versa.
   */
  admissionsReviewerUids: string[];
  runFacilitatorUids: string[];
  trackLeadUids: string[];
  /** Server-owned counters (see ApplicationCounts). */
  applicationCounts: ApplicationCounts;
  groupCount: number;
  /** Subscription channel for cohort email, always `cohort:<runId>`. */
  channel: string;
  /**
   * Soft archive — the everyday half of the v2-1 deletion protocol, mirroring
   * `courseGroups.archived` and deliberately ORTHOGONAL to `status` (a
   * completed run and a cancelled run can both be archived; adding an
   * "archived" status member would have collided with the lifecycle table in
   * the status route). Archived runs drop out of the admin default list, the
   * public catalogue, /me live sections and application windows; member
   * history keeps reading. The destroy cascade also sets it in its opening
   * write, so a run mid-destroy is already off every discovery surface.
   */
  archived: boolean;
  /**
   * TEMPLATE PROVENANCE (v2 decision 3). The `courseTemplates` snapshot this
   * run's weeks were last applied from, and the label that snapshot carried at
   * the time. Null on a run authored from scratch or copied run-to-run.
   *
   * Server-owned, pinned in rules: only
   * `POST /api/courses/runs/[runId]/apply-template` (Admin SDK) writes them.
   * Provenance that the people who edit the curriculum can also edit is not
   * provenance — a run could claim to be teaching "Autumn 2026 final" while
   * carrying something else, and the snapshot is the only record of what a
   * cohort was actually given.
   *
   * `templateLabel` is a POINT-IN-TIME copy, deliberately not resolved through
   * `templateId` at read time: the snapshot doc can be relabelled or deleted,
   * and "which version did this cohort get" must survive both.
   */
  templateId: string | null;
  templateLabel: string | null;
  /**
   * Pitching week's settings (see `RunPitchSettings`). Authored content,
   * edited in the run editor beside the run's other settings and written
   * client-direct like them. Every part reads as null until somebody sets it.
   */
  pitchSettings: RunPitchSettings;
  /**
   * How an incubator's teams are made on the programme page's Teams tab
   * (`src/lib/courses/teams/model.ts`): from pitching week's pitches, or from
   * the agenda the application form asked people to rank. Authored content,
   * set in the run editor's Pitching week section beside `pitchSettings` and
   * written client-direct with them. Null until somebody says: there is no
   * default, and the Teams tab makes no team until it is set.
   */
  teamsFrom: TeamsFrom | null;
  /**
   * THE DAY GROUPS GO OUT, as planned: the day the people holding a place
   * are emailed their group, day and room, a civil "YYYY-MM-DD" in London.
   * Null until somebody sets it. It is the plan, never the record of the
   * press: when Publish actually told somebody is on their own seat
   * (`allocatedEmailAt`).
   *
   * Set by the programme's lead and admins on the programme's Groups tab,
   * above its sessions, through its route
   * (`.../programmes/[programmeId]/groups-go-out`), and
   * read by every sentence that names the day: Home's "Your group’s on its
   * way", week 1's line before groups go out, the application page's "When
   * you’re free", the programme's head. Read here only as a valid date.
   */
  groupsGoOutOn: string | null;
  /**
   * An incubator's hand-in dates (see `TeamHandInSettings`): the day each
   * team's one hand-in is due and the week of the showcase. Set by the
   * programme's lead and admins on the programme's Teams tab, through its
   * route (`.../programmes/[programmeId]/teams/hand-in`), and read by each
   * team's page. Both null until somebody sets them: there is no default.
   */
  teamHandIn: TeamHandInSettings;
  /**
   * HOW MANY DAYS AFTER THE RUN'S LAST SESSION ITS WORK CLOSES (the week
   * stays open, `src/lib/courses/weekWork/closes.ts`): every week of the run
   * takes work until the end of the London day this many days after the day
   * of its last session, and is read only after. Optional and read only: no
   * page sets it yet, and a run without it (every run so far) reads as null,
   * which closes 14 days after.
   */
  workClosesAfterDays: number | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

/**
 * AN INCUBATOR'S HAND-IN, AS ITS RUN HOLDS IT: each team hands in once, by a day, and shows its work
 * at a showcase.
 *
 *  - `dueOn`: the London civil date hand-ins are due. A team can change its
 *    hand-in until 23:59 in London that day, the house's closing minute, and
 *    not after.
 *  - `showcaseWeek`: the taught week whose session is the showcase. Its day,
 *    time and room are that session's, as each team's group holds it, so a
 *    showcase held somewhere else that week is a change to that session.
 *
 * Facts about one term, typed by the lead or an admin: no default, and a
 * sentence built from an unset one is left out. Stored as
 * `{ dueOn, showcaseWeek }` and read through `normalizeTeamHandIn`, which
 * treats anything else as unset.
 */
export type TeamHandInSettings = {
  dueOn: string | null;
  showcaseWeek: number | null;
};

/** Nothing set. */
export const NO_TEAM_HAND_IN: TeamHandInSettings = { dueOn: null, showcaseWeek: null };

/** The stored `teamHandIn` map, read. A real date and a week from 1 to 60 are kept; anything else is unset. */
export function normalizeTeamHandIn(raw: unknown): TeamHandInSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NO_TEAM_HAND_IN;
  const data = raw as Record<string, unknown>;
  const week = data.showcaseWeek;
  return {
    dueOn: typeof data.dueOn === "string" && isValidDateKey(data.dueOn) ? data.dueOn : null,
    showcaseWeek: typeof week === "number" && Number.isInteger(week) && week >= 1 && week <= 60 ? week : null,
  };
}

/**
 * PITCHING WEEK, AND THE TEAMS IT LEADS TO.
 *
 * In an incubator's pitching week each person pitches a paper and a twist,
 * alone or with one partner from their group, and picks the pitches they
 * would join; the lead makes teams from that. WHICH week is pitching week is
 * a flag on that week's own document (`CourseWeekDoc.pitching`). The rest is
 * the run's, here, stored as `courseRuns.pitchSettings`:
 *
 *  - `pickLimit`: how many pitches one person may say they would join;
 *  - `teamSize`: how small and how large a team may be, set as a pair;
 *  - `teamsMadeOn`: the London civil date the teams are made.
 *
 * NONE OF THESE HAS A DEFAULT. They are facts about one term, typed by
 * whoever sets the programme up, so an unset value is null and every
 * sentence built from it is left out. A run with no `pickLimit` takes
 * pitches and lets nobody pick until it is set.
 *
 * Stored as `{ pickLimit, teamSizeMin, teamSizeMax, teamsMadeOn }`, each a
 * number, a "YYYY-MM-DD" string or null, and read through
 * `normalizePitchSettings`, which treats anything else as unset.
 */
export type RunPitchSettings = {
  pickLimit: number | null;
  teamSize: { min: number; max: number } | null;
  teamsMadeOn: string | null;
};

/** Nothing set. */
export const NO_PITCH_SETTINGS: RunPitchSettings = {
  pickLimit: null,
  teamSize: null,
  teamsMadeOn: null,
};

/**
 * The stored `pitchSettings` map, read. A whole number in range is kept and
 * anything else is unset; a team size counts only when both ends are set and
 * the smaller is not above the larger.
 */
export function normalizePitchSettings(raw: unknown): RunPitchSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NO_PITCH_SETTINGS;
  const data = raw as Record<string, unknown>;
  const whole = (value: unknown, max: number): number | null =>
    typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max
      ? value
      : null;
  const pickLimit = whole(data.pickLimit, COURSE_FIELD_LIMITS.maxPitchPicks);
  const min = whole(data.teamSizeMin, COURSE_FIELD_LIMITS.maxTeamSize);
  const max = whole(data.teamSizeMax, COURSE_FIELD_LIMITS.maxTeamSize);
  const teamsMadeOn =
    typeof data.teamsMadeOn === "string" && isValidDateKey(data.teamsMadeOn)
      ? data.teamsMadeOn
      : null;
  return {
    pickLimit,
    teamSize: min !== null && max !== null && min <= max ? { min, max } : null,
    teamsMadeOn,
  };
}

/**
 * Why these settings cannot be saved, in a sentence for whoever typed them,
 * or null when they can. The run editor asks before it writes, and the write
 * asks again.
 */
export function pitchSettingsError(settings: RunPitchSettings): string | null {
  const { pickLimit, teamSize, teamsMadeOn } = settings;
  const inRange = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  if (pickLimit !== null && !inRange(pickLimit, COURSE_FIELD_LIMITS.maxPitchPicks)) {
    return `How many pitches a person may pick is a whole number from 1 to ${COURSE_FIELD_LIMITS.maxPitchPicks}.`;
  }
  if (
    teamSize !== null &&
    (!inRange(teamSize.min, COURSE_FIELD_LIMITS.maxTeamSize) ||
      !inRange(teamSize.max, COURSE_FIELD_LIMITS.maxTeamSize) ||
      teamSize.min > teamSize.max)
  ) {
    return `A team’s size is two whole numbers from 1 to ${COURSE_FIELD_LIMITS.maxTeamSize}, the smaller first.`;
  }
  if (teamsMadeOn !== null && !isValidDateKey(teamsMadeOn)) {
    return "Give the day the teams are made as a real date.";
  }
  return null;
}

/** The stored shape of these settings: four fields, each set or null. */
export function storedPitchSettings(
  settings: RunPitchSettings,
): Record<"pickLimit" | "teamSizeMin" | "teamSizeMax" | "teamsMadeOn", number | string | null> {
  return {
    pickLimit: settings.pickLimit,
    teamSizeMin: settings.teamSize?.min ?? null,
    teamSizeMax: settings.teamSize?.max ?? null,
    teamsMadeOn: settings.teamsMadeOn,
  };
}

/**
 * The subscription channel for a run's cohort email. Deterministic from the
 * run id so the send routes, the subscribe-on-allocation step, and the stored
 * `channel` field can never disagree.
 */
export function courseRunChannel(runId: string): string {
  return `cohort:${runId}`;
}

// ---- Week ----

/**
 * A week's document as it is first made: every field empty but present, so
 * it meets the rules' shape checks from its first byte, and unpublished, so a
 * new week is never shown to anybody before somebody writes it. The run's
 * week editor makes one in the browser (`ensureWeekDoc`), and the loader's
 * first save from the Weeks tab makes one on the server; both start here.
 */
export function emptyWeekFields(weekNumber: number) {
  return {
    weekNumber,
    title: "",
    summary: "",
    guideBlocks: [] as Block[],
    materials: [] as Material[],
    exercises: [] as Exercise[],
    checklist: [] as ChecklistItem[],
    questions: [] as string[],
    estimatedMinutes: null,
    published: false,
  };
}

/**
 * Week doc id: "w01".."w60". Zero-padded so Firestore's lexicographic doc
 * ordering matches week order, and STABLE across copy-forward (clone-weeks
 * preserves ids so progress/exercise references survive re-runs).
 */
export function weekDocId(weekNumber: number): string {
  return `w${String(weekNumber).padStart(2, "0")}`;
}

/**
 * The key one SESSION is known by, everywhere: the register's doc id suffix
 * (`attendanceDocId`), the unmarked-register marker, the follow-up task id,
 * the rollup's `lastPushedSessionKey`.
 *
 * OCCURRENCE 1 IS `weekDocId(n)` EXACTLY, byte for byte. That invariant is
 * what let the occurrence dimension ship without migrating a single register,
 * and `src/lib/courses/sessions.ts` carries the long version of why.
 *
 * A HYPHEN for occurrence 2 and up, not `#` or `.`: the key is spliced into
 * Firestore document ids and into URL query values, and a hyphen needs no
 * escaping in either. `__` is the house id separator and is deliberately not
 * reused inside one component.
 *
 * IT LIVES HERE, beside `weekDocId`, rather than in the resolver that uses it
 * most. `courseAttendance.ts` needs it to build a doc id and is imported by
 * three client components; importing it from `sessions.ts` dragged the whole
 * schedule-resolution graph into their bundles for one line of string maths.
 * A test pins that `courseAttendance.ts` never imports the resolver.
 */
export function sessionKey(weekNumber: number, occurrence: number = 1): string {
  const base = weekDocId(weekNumber);
  const n = Number.isInteger(occurrence) ? occurrence : 1;
  return n <= 1 ? base : `${base}-${n}`;
}

export type CourseWeekDoc = {
  /** Firestore doc id: `weekDocId(weekNumber)`. */
  id: string;
  weekNumber: number;
  title: string;
  /**
   * Plain-text week summary. Doubles as the mirrored My Work task's
   * description, so it stays plain text — never blocks.
   */
  summary: string;
  /** The week's guide prose. Authored content (see module comment). */
  guideBlocks: Block[];
  materials: Material[];
  exercises: Exercise[];
  checklist: ChecklistItem[];
  /**
   * "Questions to think about": each one line of
   * plain text, in the order the week page numbers them (01, 02, 03). Empty
   * on a week nobody has given any, which draws no heading. Carried wherever
   * a week is copied, as the materials are. See `sanitizeWeekQuestions`.
   */
  questions: string[];
  /** Rough total for the week's materials, shown in the week header. */
  estimatedMinutes: number | null;
  /** Unpublished weeks are hidden from learners and the public curriculum. */
  published: boolean;
  /**
   * THE LEAD'S "MARK READY". Ready and Published
   * answer two different questions, and this is how they relate:
   *
   *  - PUBLISHED, unchanged, is whether the week can be read at all: by its
   *    groups as soon as it is published (every published week is open to
   *    read ahead, Zach, 27 October 2026), and on the public course pages
   *    when its run is the course's showcase run. Every reader that decides
   *    whether a week shows asks it.
   *  - READY is the lead's word that the week is finished. One route stores
   *    it, "Mark ready" and "Not ready" for the programme's lead and admins
   *    (`.../runs/[runId]/weeks/[weekId]/ready`), and marking a week ready
   *    publishes it in the same write (Zach, 26 October 2026), so a ready
   *    week is always a published one: read here, a stored `ready` counts
   *    only on a published week, whoever wrote what. "Not ready" takes back
   *    the mark alone: a week already open to its groups stays open.
   *    Whether a week is ready is asked of `weekIsReady`
   *    (`src/lib/courses/weekReady.ts`) and nothing else.
   *  - Week 1 opening BEFORE groups go out, to everybody holding a place,
   * asks READY, not Published: that is the lead deciding the
   *    week is fit to open early. After groups go out every published week
   *    is open to every group at once (Zach, 27 October 2026).
   *  - A published week that is not ready is a week shown by the switch in
   *    the run's week editor: it opens to its groups once groups go out, and
   *    never before.
   *
   * Read only off the RUN's week, as `pitching` is: no copy carries it, so
   * a group's copy, a template and another run's copy all start not ready.
   * Only the server writes it (the rules keep browsers off it). Only a
   * stored `true` is on.
   */
  ready: boolean;
  /**
   * The week as an ordered list of blocks (the v20 coursework,
   * `src/lib/courses/weekBlocks/model.ts`). ABSENT on every week written
   * before blocks, which reads and draws exactly as it always has. Written
   * only by the server; carried by every copy of a week (`weekBlocksField`).
   */
  blocks?: WeekBlock[];
  /**
   * This week is the run's pitching week (see `RunPitchSettings`). Ticked in
   * the week editor by whoever edits the run's weeks, and read only off the
   * RUN's week: a group's copy of a week does not carry it. Only a stored
   * `true` is on.
   */
  pitching: boolean;
  /**
   * WHO OWNS THE WEEK on its programme's Weeks tab ("Owner:
   * the lead or a helper"): the uid the lead or an admin chose there, or null
   * for the programme's lead, which is what every week starts as. Read only
   * off the RUN's week, as `ready` is: no copy carries it. Written only by the
   * owner route (`.../runs/[runId]/weeks/[weekId]/owner`). A stored uid that
   * is no longer the lead or one of the run's helpers is shown as the lead
   * (`src/lib/courses/weeksTab/load.ts`).
   */
  ownerUid: string | null;
  updatedAt?: Date | null;
  updatedByUid?: string | null;
};

// ---- Materials ----

export type MaterialType = "video" | "reading" | "link" | "note";

type BaseMaterial = {
  id: string;
  title: string;
  /** Rough time cost shown on the row, e.g. 25. */
  estimatedMinutes?: number;
  /** Optional/extension material — excluded from completion percentages. */
  optional?: boolean;
  /** Stream scope; see `ItemStreamIds`. */
  streamIds?: string[];
};

/**
 * STREAM SCOPE, shared verbatim by `Material`, `Exercise` and `ChecklistItem`.
 *
 * Absent OR empty means CORE: shown to every member of the run, whatever
 * stream they are on. A non-empty list names the `CourseRunStream` ids the
 * item belongs to, and a member sees it only if their `streamId` is in it.
 *
 * Both spellings of "core" are accepted deliberately. Absent is what every
 * pre-V3 week already stores and what the sanitisers emit (the house
 * absent-never-undefined rule); empty is what an editor leaves behind when
 * somebody selects streams and then deselects them all. Treating those two
 * differently would make an item silently vanish for the whole cohort.
 *
 * ONE READER. `src/lib/courses/streamScope.ts` is the single helper every
 * surface resolves this through. The week view, the curriculum list, the
 * progress page and the overview rail each count items independently today,
 * and a second interpretation shows one learner two different percentages for
 * the same week, which is worse than one wrong number.
 */
export type ItemStreamIds = string[];

export type VideoMaterial = BaseMaterial & {
  type: "video";
  /** YouTube URL (or bare id) — the renderer embeds via `youtubeIdFromUrl`. */
  url: string;
};

export type ReadingMaterial = BaseMaterial & {
  type: "reading";
  /** Link to the reading (paper, post, chapter). */
  url: string;
  /** Optional source attribution, e.g. "Smith et al.". */
  author?: string;
};

export type LinkMaterial = BaseMaterial & {
  type: "link";
  url: string;
  /** One-line note on why this link is here. */
  description?: string;
};

export type NoteMaterial = BaseMaterial & {
  type: "note";
  /** Short authored aside rendered inline in the material list. Plain text. */
  body: string;
};

export type Material =
  | VideoMaterial
  | ReadingMaterial
  | LinkMaterial
  | NoteMaterial;

/**
 * The `streamIds` key as it is STORED, or `{}` when the item is core.
 *
 * Spread into a rebuilt row (`...streamIdsKey(raw)`) so an item with no stream
 * scope carries no key at all: Firestore refuses `undefined`, and an empty
 * array on every row of every week is bytes with no meaning (see
 * `ItemStreamIds`: absent and empty already mean the same thing).
 *
 * Ids are de-duplicated, order-preserved, and capped both per-id and in
 * number. Nothing here checks an id against the run's declared streams: the
 * canonical list lives on the run doc, the sanitiser only ever sees one week,
 * and `streamScope.ts` already treats an id that matches no stream as
 * "nobody's stream", which is a scoped item nobody sees rather than a leak.
 */
function streamIdsKey(raw: unknown): { streamIds?: string[] } {
  if (!Array.isArray(raw)) return {};
  const seen: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    const id = value.slice(0, COURSE_FIELD_LIMITS.streamId);
    if (!id || seen.includes(id)) continue;
    seen.push(id);
    if (seen.length >= COURSE_FIELD_LIMITS.maxItemStreamIds) break;
  }
  return seen.length > 0 ? { streamIds: seen } : {};
}

/** Short, collision-unlikely material id for the week editor. */
export function newMaterialId(): string {
  return `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyMaterial(type: MaterialType): Material {
  const id = newMaterialId();
  switch (type) {
    case "video":
      return { id, type: "video", title: "", url: "" };
    case "reading":
      return { id, type: "reading", title: "", url: "" };
    case "link":
      return { id, type: "link", title: "", url: "" };
    case "note":
      return { id, type: "note", title: "", body: "" };
  }
}

/**
 * Structural check — never trust arbitrary Firestore data. Video materials
 * must carry a URL `youtubeIdFromUrl` can parse: the renderer embeds YouTube
 * and nothing else, so a non-YouTube video is authored as a "link" instead.
 */
export function isValidMaterial(raw: unknown): raw is Material {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== "string" || typeof m.title !== "string") return false;
  if (typeof m.type !== "string") return false;
  switch (m.type) {
    case "video":
      return typeof m.url === "string" && youtubeIdFromUrl(m.url) !== null;
    case "reading":
    case "link":
      return typeof m.url === "string";
    case "note":
      return typeof m.body === "string";
    default:
      return false;
  }
}

/**
 * REBUILT KEY-BY-KEY, like `sanitizeExercises` and `sanitizeChecklist` beside
 * it — never `{ ...m }`.
 *
 * A spread keeps every key the input happens to carry, and a facilitator's
 * fork PATCH runs arbitrary request bodies through this same sanitiser on its
 * way into `courseGroups/{id}/weeks/{wNN}`, so each row is rebuilt from the
 * keys it names and anything else is dropped.
 *
 * For well-formed input the output has the same shape as the input, which is
 * what keeps every caller working: `normalizeCourseWeek` (the read path for
 * both canonical and forked weeks), the group-week PATCH route's
 * `materials.length !== body.materials.length` malformed check (this keeps
 * every ROW `isValidMaterial` accepts, up to the cap), and `materialError`'s
 * reads of `author` and `description`, which are declared fields and survive
 * the rebuild. `isValidMaterial` has already proved `id`, `title`, `type` and
 * the per-type payload, so the rebuild below can trust exactly those.
 */
export function sanitizeMaterials(raw: unknown): Material[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidMaterial)
    .slice(0, COURSE_FIELD_LIMITS.maxMaterials)
    .map((m) => {
      const extra = m as {
        estimatedMinutes?: unknown;
        optional?: unknown;
        streamIds?: unknown;
      };
      const minutes = extra.estimatedMinutes;
      const base = {
        id: m.id,
        title: m.title,
        optional: Boolean(extra.optional),
        // Absent, never `undefined`: Firestore refuses `undefined`, and the
        // old code expressed this with a `delete` on a spread copy.
        ...(typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0
          ? { estimatedMinutes: Math.round(minutes) }
          : {}),
        // Added KEY-BY-KEY, which is the only way it can persist at all: this
        // function rebuilds every row explicitly and drops unknown keys by
        // design (see the doc comment), so a `streamIds` handled only in
        // `isValidMaterial` would validate and then silently disappear.
        ...streamIdsKey(extra.streamIds),
      };
      switch (m.type) {
        case "video":
          return { ...base, type: "video", url: m.url };
        case "reading":
          return {
            ...base,
            type: "reading",
            url: m.url,
            ...(typeof m.author === "string" && m.author ? { author: m.author } : {}),
          };
        case "link":
          return {
            ...base,
            type: "link",
            url: m.url,
            ...(typeof m.description === "string" && m.description
              ? { description: m.description }
              : {}),
          };
        case "note":
          return { ...base, type: "note", body: m.body };
      }
    });
}

// ---- Exercises (definitions — responses live in courseExercises.ts) ----

export type ExerciseResponseType = "text" | "link";

export type Exercise = {
  id: string;
  /** The prompt shown to the member. */
  prompt: string;
  /** Optional hint / clarification shown below the prompt. */
  helpText?: string;
  /**
   * Gates what the member may submit. Enforced SERVER-SIDE at submit time —
   * rules can't cross-check a response against its definition, which is why
   * exercise responses are routes-only.
   */
  responseType: ExerciseResponseType;
  required: boolean;
  /** Cap on a text response's length, clamped into [1, responseText limit]. */
  maxLength: number;
  /** When true, cohort members can read each other's responses. */
  peerVisible: boolean;
  /**
   * Rough time cost of answering, in minutes: the same budget line the
   * materials carry, so a week's total can be summed over readings AND
   * questions rather than over readings alone.
   */
  estimatedMinutes?: number;
  /** Stream scope; see `ItemStreamIds`. */
  streamIds?: string[];
};

export function newExerciseId(): string {
  return `x_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyExercise(): Exercise {
  return {
    id: newExerciseId(),
    prompt: "",
    responseType: "text",
    required: false,
    maxLength: EXERCISE_MAX_LENGTH_DEFAULT,
    peerVisible: false,
  };
}

export function isValidExercise(raw: unknown): raw is Exercise {
  if (!raw || typeof raw !== "object") return false;
  const x = raw as Record<string, unknown>;
  if (typeof x.id !== "string" || typeof x.prompt !== "string") return false;
  if (x.responseType !== "text" && x.responseType !== "link") return false;
  if (typeof x.maxLength !== "number" || !Number.isFinite(x.maxLength)) return false;
  return true;
}

/** Default text-response cap for a fresh exercise. */
export const EXERCISE_MAX_LENGTH_DEFAULT = 2000;

/** Hard ceiling on any text response — mirrors EXERCISE_LIMITS.responseText. */
const EXERCISE_MAX_LENGTH_CEILING = 4000;

export function sanitizeExercises(raw: unknown): Exercise[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidExercise)
    .slice(0, COURSE_FIELD_LIMITS.maxExercises)
    .map((x) => {
      const extra = x as {
        helpText?: unknown;
        required?: unknown;
        peerVisible?: unknown;
        estimatedMinutes?: unknown;
        streamIds?: unknown;
      };
      const minutes = extra.estimatedMinutes;
      return {
        id: x.id,
        prompt: x.prompt,
        ...(typeof extra.helpText === "string" && extra.helpText
          ? { helpText: extra.helpText }
          : {}),
        responseType: x.responseType,
        required: Boolean(extra.required),
        maxLength: Math.min(
          EXERCISE_MAX_LENGTH_CEILING,
          Math.max(1, Math.round(x.maxLength)),
        ),
        peerVisible: Boolean(extra.peerVisible),
        // Both optional keys are added here rather than in `isValidExercise`,
        // for the reason spelled out on `sanitizeMaterials`: this map rebuilds
        // the row and drops anything it does not name.
        ...(typeof minutes === "number" && Number.isFinite(minutes) && minutes > 0
          ? { estimatedMinutes: Math.round(minutes) }
          : {}),
        ...streamIdsKey(extra.streamIds),
      };
    });
}

// ---- Checklist ----

export type ChecklistItem = {
  id: string;
  title: string;
  /** Optional expansion under the checkbox. */
  detail?: string;
  /**
   * When true, this item is projected as a subtask on the member's mirrored
   * My Work task (see courseTasks.ts). The item ID doubles as the subtask id,
   * so the projection stays idempotent across re-syncs.
   */
  mirrorToMyWork: boolean;
  /** Stream scope; see `ItemStreamIds`. */
  streamIds?: string[];
};

export function newChecklistItemId(): string {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyChecklistItem(): ChecklistItem {
  return { id: newChecklistItemId(), title: "", mirrorToMyWork: false };
}

export function isValidChecklistItem(raw: unknown): raw is ChecklistItem {
  if (!raw || typeof raw !== "object") return false;
  const c = raw as Record<string, unknown>;
  return typeof c.id === "string" && typeof c.title === "string";
}

export function sanitizeChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidChecklistItem)
    .slice(0, COURSE_FIELD_LIMITS.maxChecklistItems)
    .map((c) => {
      const extra = c as {
        detail?: unknown;
        mirrorToMyWork?: unknown;
        streamIds?: unknown;
      };
      return {
        id: c.id,
        title: c.title,
        ...(typeof extra.detail === "string" && extra.detail
          ? { detail: extra.detail }
          : {}),
        mirrorToMyWork: Boolean(extra.mirrorToMyWork),
        // Key-by-key, same reason as `sanitizeMaterials`.
        ...streamIdsKey(extra.streamIds),
      };
    });
}

// ---- Questions to think about ----

/**
 * One question as a week keeps it: a single line of plain text, its runs of
 * spaces and line breaks folded to one space and its ends trimmed. "" for
 * anything that is not text.
 */
export function oneLineQuestion(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
}

/**
 * A week's "Questions to think about", as stored:
 * each one line of text, blanks dropped, at most
 * `COURSE_FIELD_LIMITS.maxWeekQuestions`, each at most
 * `COURSE_FIELD_LIMITS.weekQuestion` characters. Every writer keeps to those
 * limits (the rules for the run's own weeks, the group week route for a
 * group's copy); this is the reader's half, so a hand-edited row draws
 * nothing it should not.
 */
export function sanitizeWeekQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(oneLineQuestion)
    .filter(Boolean)
    .slice(0, COURSE_FIELD_LIMITS.maxWeekQuestions)
    .map((question) => question.slice(0, COURSE_FIELD_LIMITS.weekQuestion));
}

// ---- Field limits ----

/**
 * Field length budgets for course authoring. Keep these in sync with
 * firestore.rules — client-side is for UX (maxLength + counters); the rules
 * (client-direct authoring paths) and routes are the security boundary.
 */
export const COURSE_FIELD_LIMITS = {
  title: 120,
  tagline: 200,
  level: 80,
  /** A certificate's credit line ("based on the BlueDot Impact curriculum"). Keep in step with the certificate's own limit. */
  credit: 80,
  runLabel: 80,
  academicYear: 10,
  weekTitle: 120,
  weekSummary: 1000,
  materialTitle: 160,
  materialUrl: 500,
  materialAuthor: 120,
  materialDescription: 300,
  materialNoteBody: 1000,
  exercisePrompt: 1200,
  exerciseHelpText: 600,
  checklistTitle: 160,
  checklistDetail: 500,
  /**
   * "Questions to think about" on a week. Each question is one line,
   * as long as a checklist item's title. At most five on a week: the board
   * draws three, a handful is what a group can think about before one
   * session, and the rules check each question's length by its place in the
   * list (a rule cannot loop), so the number has to stay small. Keep both in
   * step with the weeks block in firestore.rules.
   */
  weekQuestion: 160,
  maxWeekQuestions: 5,
  maxSummaryBlocks: 40,
  maxGuideBlocks: 40,
  /**
   * V3 W1 PR7. The run home's "start here" panel. Half the guide-block budget:
   * this is an orientation note read once, not a week's worth of prose, and
   * the rules cap (`runContentOk()`) must be kept in step with it.
   */
  maxStartHereBlocks: 20,
  maxWeekPlanEntries: 60,
  maxMaterials: 30,
  maxExercises: 15,
  maxChecklistItems: 15,
  maxCollaborators: 10,
  maxAdmissionsReviewers: 10,
  maxRunFacilitators: 10,
  maxTrackLeads: 5,
  /**
   * Streams per run. Six is generous against the three the incubator actually
   * needs, and small enough that a stream picker stays a row of chips rather
   * than a scrolling list.
   */
  maxStreams: 6,
  streamId: 40,
  streamLabel: 60,
  /**
   * Streams a single material / exercise / checklist item may be scoped to.
   * Matches `maxStreams`: scoping an item to every stream is the same thing
   * as leaving it core, but there is no reason to refuse the write.
   */
  maxItemStreamIds: 6,
  /**
   * Bounds on pitching week's settings (`RunPitchSettings`). They catch a
   * typo; they are not the settings, which have no default.
   */
  maxPitchPicks: 10,
  maxTeamSize: 12,
  /**
   * A week written as blocks: one cap per kind of block and per field (see
   * `src/lib/courses/weekBlocks/limits.ts`, which they are kept in so the
   * block model can read them without importing this file).
   */
  ...WEEK_BLOCK_LIMITS,
} as const;

// ---- Submission URL validation ----

/** Same first-pass shape check as collaborators' optional-URL fields. */
const HTTP_URL = /^https?:\/\/[^\s.]+\.[^\s]+$/i;

/**
 * Validate a member-submitted URL (exercise link responses). Stricter than
 * `validateOptionalUrl`: after the regex, the URL must PARSE via `new URL()`,
 * carry an http/https protocol, and carry no userinfo — `https://user:pw@host`
 * URLs are a classic phishing shape and nothing legitimate needs them here.
 * Used by BOTH the client form (inline errors) and the submit route (the
 * security boundary). Returns an error string, or null when valid.
 */
export function validateSubmissionUrl(value: string, max: number): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed) return "Please enter a link.";
  if (trimmed.length > max) return "That link is too long.";
  if (!HTTP_URL.test(trimmed)) {
    return "That doesn't look like a valid link (it should start with http:// or https://).";
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return "That doesn't look like a valid link.";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return "Links must start with http:// or https://.";
  }
  if (url.username || url.password) {
    return "That link contains embedded credentials — please remove them.";
  }
  return null;
}

// ---- Normalisers ----

type Raw = Record<string, unknown>;

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const obj = v as { toDate?: () => Date };
  return typeof obj?.toDate === "function" ? obj.toDate() : null;
}

/** Normalize an unknown value into a de-duplicated list of uid strings. */
function asUidList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  for (const u of v) {
    if (typeof u === "string" && u) seen.add(u);
  }
  return Array.from(seen);
}

function asCourseStatus(v: unknown): CourseStatus {
  return COURSE_STATUSES.includes(v as CourseStatus) ? (v as CourseStatus) : "draft";
}

function asCourseTrack(v: unknown): CourseTrack {
  return COURSE_TRACKS.includes(v as CourseTrack) ? (v as CourseTrack) : "general";
}

function asRunStatus(v: unknown): CourseRunStatus {
  return COURSE_RUN_STATUSES.includes(v as CourseRunStatus)
    ? (v as CourseRunStatus)
    : "draft";
}

function asPositiveIntOrNull(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  return Math.floor(v);
}

function asCount(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return 0;
  return Math.floor(v);
}

/**
 * "YYYY-MM-DD" or empty string, never a partial, garbled, or IMPOSSIBLE date.
 *
 * `isValidDateKey` rather than a bare shape regex, because the shape is the
 * easy half. `2026-02-31` matches `\d{4}-\d{2}-\d{2}` and is not a day, so a
 * regex-only normaliser stores it happily and then every consumer of the run
 * degrades at once: `currentWeekFor` throws, so the guarded surfaces
 * (/learn, the rail, pacing, the nudge, the task mirror, the attendance
 * anchor) all fall back to "no dates" and the run looks alive while doing
 * nothing, with no error anywhere to explain it.
 *
 * This is also the ONLY layer that can make the check. `firestore.rules` has
 * no date arithmetic, so its regex is the strongest thing that layer can say
 * (a rule enumerating month lengths would still miss leap years). Normalising
 * an impossible date to "" makes it behave exactly like an unset one, which is
 * a state every reader already handles.
 */
function asCivilDate(v: unknown): string {
  return typeof v === "string" && isValidDateKey(v) ? v : "";
}

function isValidWeekPlanEntry(raw: unknown): raw is WeekPlanEntry {
  if (!raw || typeof raw !== "object") return false;
  const e = raw as Record<string, unknown>;
  if (e.kind === "week") {
    return typeof e.weekNumber === "number" && typeof e.weekId === "string";
  }
  if (e.kind === "break") {
    return typeof e.label === "string";
  }
  return false;
}

export function sanitizeWeekPlan(raw: unknown): WeekPlanEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidWeekPlanEntry)
    .slice(0, COURSE_FIELD_LIMITS.maxWeekPlanEntries);
}

/**
 * Absent (every pre-V3 run) and anything unrecognised normalise to
 * "admissions", which is the behaviour those runs already have. Open mode is
 * never reached by accident.
 */
function asEnrolMode(v: unknown): CourseEnrolMode {
  return COURSE_ENROL_MODES.includes(v as CourseEnrolMode)
    ? (v as CourseEnrolMode)
    : "admissions";
}

/**
 * Streams, de-duplicated on `id` and capped. A stream with no id is dropped
 * rather than defaulted: an id is what a week's `streamIds` and an
 * enrolment's `streamId` point at, so an id-less stream is unaddressable and
 * keeping it would show an empty chip nobody can be placed on.
 */
export function sanitizeStreams(raw: unknown): CourseRunStream[] {
  if (!Array.isArray(raw)) return [];
  const out: CourseRunStream[] = [];
  const seen = new Set<string>();
  for (const value of raw) {
    if (!value || typeof value !== "object") continue;
    const s = value as Record<string, unknown>;
    if (typeof s.id !== "string") continue;
    const id = s.id.slice(0, COURSE_FIELD_LIMITS.streamId);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label:
        typeof s.label === "string"
          ? s.label.slice(0, COURSE_FIELD_LIMITS.streamLabel)
          : "",
    });
    if (out.length >= COURSE_FIELD_LIMITS.maxStreams) break;
  }
  return out;
}

/**
 * The submission pointer, or `null` for "this run has no submission bar".
 *
 * The null here is a READ-SIDE convenience only: `normalizeCourseRun` turns
 * it back into an ABSENT key, because a stored null wedges the rules pin (see
 * `SubmissionExerciseRef`). Both halves of the ref must be present: a pointer
 * naming a week with no exercise is not a weaker pointer, it is one that
 * silently marks nobody complete.
 */
function asSubmissionExerciseRef(v: unknown): SubmissionExerciseRef | null {
  if (!v || typeof v !== "object") return null;
  const ref = v as Record<string, unknown>;
  if (typeof ref.weekId !== "string" || !ref.weekId) return null;
  if (typeof ref.exerciseId !== "string" || !ref.exerciseId) return null;
  return { weekId: ref.weekId, exerciseId: ref.exerciseId };
}

function asApplicationCounts(v: unknown): ApplicationCounts {
  const raw = (v ?? {}) as Raw;
  return {
    pending: asCount(raw.pending),
    accepted: asCount(raw.accepted),
    rejected: asCount(raw.rejected),
    waitlisted: asCount(raw.waitlisted),
    withdrawn: asCount(raw.withdrawn),
  };
}

/**
 * A course's credit line, trimmed, or "" for none. One longer than its limit
 * reads as none: the editor never writes one, and a certificate must not
 * carry a line nobody could see whole in the box that set it.
 */
function asCredit(value: unknown): string {
  if (typeof value !== "string") return "";
  const credit = value.trim();
  return credit.length <= COURSE_FIELD_LIMITS.credit ? credit : "";
}

export function normalizeCourse(id: string, data: Raw): CourseDoc {
  return {
    id,
    title: (data.title as string) ?? "",
    tagline: (data.tagline as string) ?? "",
    summaryBlocks: sanitizeBlocks(data.summaryBlocks),
    track: asCourseTrack(data.track),
    level: (data.level as string) ?? "",
    estimatedWeeklyHours: asPositiveIntOrNull(data.estimatedWeeklyHours),
    dayBeforeDueTime: isClockTime(data.dayBeforeDueTime) ? data.dayBeforeDueTime : null,
    rubric: normalizeRubric(data.rubric),
    credit: asCredit(data.credit),
    status: asCourseStatus(data.status),
    showcaseRunId: (data.showcaseRunId as string | null | undefined) ?? null,
    authorUid: (data.authorUid as string) ?? "",
    collaboratorUids: asUidList(data.collaboratorUids),
    // Only one of the four keys is a crest; anything else stored reads as none.
    crest: isCrestKey(data.crest) ? data.crest : null,
    routes: normalizeCourseRoutes(data.routes),
    predictionCard: normalizePredictionCard(data.predictionCard),
    // Absent on every course made before these fields: read as none, never guessed.
    kind: asCourseKind(data.kind),
    colour: isProgrammeColour(data.colour) ? data.colour : null,
    createdAt: tsToDate(data.createdAt),
    updatedAt: tsToDate(data.updatedAt),
  };
}

export function normalizeCourseRun(id: string, data: Raw): CourseRunDoc {
  const doc: CourseRunDoc = {
    id,
    courseId: (data.courseId as string) ?? "",
    courseTitle: (data.courseTitle as string) ?? "",
    label: (data.label as string) ?? "",
    academicYear: (data.academicYear as string) ?? "",
    status: asRunStatus(data.status),
    enrolMode: asEnrolMode(data.enrolMode),
    streams: sanitizeStreams(data.streams),
    enrolledCount: asCount(data.enrolledCount),
    startDate: asCivilDate(data.startDate),
    weekPlan: sanitizeWeekPlan(data.weekPlan),
    // Absent (every pre-V3 run) and malformed both read as null. See the
    // field comment for why a null must never be STORED.
    cohort: normalizeCohort(data.cohort),
    startHereBlocks: sanitizeBlocks(data.startHereBlocks).slice(
      0,
      COURSE_FIELD_LIMITS.maxStartHereBlocks,
    ),
    applicationForm: sanitizeSignupForm(data.applicationForm),
    applicationsOpenAt: tsToDate(data.applicationsOpenAt),
    applicationsCloseAt: tsToDate(data.applicationsCloseAt),
    applicationCap: asPositiveIntOrNull(data.applicationCap),
    admissionsReviewerUids: asUidList(data.admissionsReviewerUids),
    runFacilitatorUids: asUidList(data.runFacilitatorUids),
    trackLeadUids: asUidList(data.trackLeadUids),
    applicationCounts: asApplicationCounts(data.applicationCounts),
    groupCount: asCount(data.groupCount),
    channel:
      typeof data.channel === "string" && data.channel
        ? data.channel
        : courseRunChannel(id),
    archived: data.archived === true,
    // Absent → null. The apply-template route writes STRINGS and never null,
    // because firestore.rules pins these with `get(field, '')` — a stored
    // null would compare unequal to the '' default and wedge every legitimate
    // non-admin run edit. Absent-or-string is the only shape on the wire.
    templateId:
      typeof data.templateId === "string" && data.templateId ? data.templateId : null,
    templateLabel:
      typeof data.templateLabel === "string" && data.templateLabel
        ? data.templateLabel
        : null,
    pitchSettings: normalizePitchSettings(data.pitchSettings),
    teamsFrom: normalizeTeamsFrom(data.teamsFrom),
    groupsGoOutOn:
      typeof data.groupsGoOutOn === "string" && isValidDateKey(data.groupsGoOutOn) ? data.groupsGoOutOn : null,
    teamHandIn: normalizeTeamHandIn(data.teamHandIn),
    // A whole number of days, 0 to a year; anything else reads as unset.
    workClosesAfterDays:
      typeof data.workClosesAfterDays === "number" &&
      Number.isInteger(data.workClosesAfterDays) &&
      data.workClosesAfterDays >= 0 &&
      data.workClosesAfterDays <= 365
        ? data.workClosesAfterDays
        : null,
    createdAt: tsToDate(data.createdAt),
    updatedAt: tsToDate(data.updatedAt),
  };
  // ABSENT, never null: the key is only ever set when a real pointer is
  // stored. See `SubmissionExerciseRef` for why a null here wedges the run.
  const submissionExerciseRef = asSubmissionExerciseRef(data.submissionExerciseRef);
  if (submissionExerciseRef) doc.submissionExerciseRef = submissionExerciseRef;
  return doc;
}

/** A stored week owner: one account's uid, which names one document and is never longer than an account id can be. */
export function isWeekOwnerUid(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 128 && !value.includes("/") && value !== "." && value !== "..";
}

export function normalizeCourseWeek(id: string, data: Raw): CourseWeekDoc {
  return {
    id,
    weekNumber:
      typeof data.weekNumber === "number" && Number.isFinite(data.weekNumber)
        ? Math.floor(data.weekNumber)
        : 0,
    title: (data.title as string) ?? "",
    summary: (data.summary as string) ?? "",
    guideBlocks: sanitizeBlocks(data.guideBlocks),
    materials: sanitizeMaterials(data.materials),
    exercises: sanitizeExercises(data.exercises),
    checklist: sanitizeChecklist(data.checklist),
    questions: sanitizeWeekQuestions(data.questions),
    estimatedMinutes: asPositiveIntOrNull(data.estimatedMinutes),
    published: data.published === true,
    // A ready week is always a published one (see `CourseWeekDoc.ready`).
    ready: data.ready === true && data.published === true,
    // Absent on a week written before blocks: the key is only there when
    // the stored week has a list.
    ...(Array.isArray(data.blocks) ? { blocks: sanitizeWeekBlocks(data.blocks) } : {}),
    pitching: data.pitching === true,
    ownerUid: isWeekOwnerUid(data.ownerUid) ? data.ownerUid : null,
    updatedAt: tsToDate(data.updatedAt),
    updatedByUid: (data.updatedByUid as string | null | undefined) ?? null,
  };
}
