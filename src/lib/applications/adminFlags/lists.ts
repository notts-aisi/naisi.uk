import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isPerCourseReading } from "../intakes/normalise";
import type { StageName } from "../intakes/review/model";
import { readAllWithOpenDecisions, type OpenDecision } from "../intakes/review/read";
import { own } from "../keys";
import { isId } from "../normalise";
import { loadHubProgrammePeople } from "../people/hubLoad";
import { readRunHasFinished } from "../programmes/list";
import { loadTermForHub } from "../repo";

/**
 * THE LISTS AN ADMIN'S FLAG COLUMNS ARE DRAWN BESIDE, worked out on the server
 * from the caller's own reading of the course, never from ids a browser sends:
 *
 *  - an intake's All applications: the rows the admin's own list holds
 *    (`readIntakeList`, every row, with no filter), with the stage of each;
 *  - a course's People tab: the rows the admin's own tab holds
 *    (`loadHubProgrammePeople`), for an intake whatever its stage, and for a
 *    programme of a combined form only once its course is over: its run has
 *    finished by its own record (`readRunHasFinished`: marked completed, or
 *    past its last dated session; never a date in code). Once over, the
 *    column is "For next time", and several people can be flagged at once.
 *    A combined form's course still running draws no column, so its tab is
 *    exactly as it was, and so does one closed on its form while its run
 *    still meets.
 *
 * READS NO FLAG and answers nothing of one: the routes that draw a column read
 * the flags of the people these name, and only those. The caller's own row is
 * never named, so nothing of an admin's own flags is drawn for them. For
 * anybody who is not an admin, each answers as for a course that is not there.
 */

/** How an admin's People tab draws its flag column: headed "For next time", with a tick on each row, once the course is over. */
export type PeopleFlagColumn = { forNextTime: boolean };

/** The course a flag set from its People tab is about, as a new flag keeps it and the form's choices word it. */
export type FlagCourse = { termId: string; intakeId: string; courseId: string | null; runId: string | null; label: string };

/** The most characters a flag keeps of what it is about. */
const LABEL_MOST = 120;

/** The course's column, if its People tab draws one for an admin, and what a flag about it keeps; null when there is no such course. */
async function courseOf(db: Firestore, roundId: string, programmeId: string, now: Date): Promise<{ column: PeopleFlagColumn | null; course: FlagCourse } | null> {
  if (!isId(roundId) || !isId(programmeId)) return null;
  const term = await loadTermForHub(db, roundId);
  if (!term) return null;
  const programme = own(term.programmes, programmeId);
  if (!programme) return null;
  const over = await readRunHasFinished(db, programme, now);
  // An intake's tab draws the column from the start; a combined form's, only once its run has finished.
  const column = isPerCourseReading(term) ? { forNextTime: over } : over ? { forNextTime: true } : null;
  return {
    column,
    course: {
      termId: term.round.id,
      intakeId: programme.id,
      courseId: programme.courseId ?? null,
      runId: programme.runId ?? null,
      // As the form's choices word a course.
      label: `${programme.name}, ${term.round.label}`.slice(0, LABEL_MOST),
    },
  };
}

/**
 * Whether an admin's People tab of this course draws the flag column, and how:
 * null for anybody who is not an admin, for no such course, and for a
 * combined form's course still running, whose tab is exactly as it was.
 */
export async function peopleFlagColumn(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  programmeId: string,
  now: Date = new Date(),
): Promise<PeopleFlagColumn | null> {
  if (user.role !== "admin") return null;
  return (await courseOf(db, roundId, programmeId, now))?.column ?? null;
}

/** The people an admin's People tab of this course lists, with how its flag column is drawn and the course. */
export type PeopleFlagList = { column: PeopleFlagColumn; course: FlagCourse; uids: string[] };

/**
 * THE PEOPLE AN ADMIN'S PEOPLE TAB LISTS, by account id, the caller's own
 * left out: the tab's own rows, from its own loader. Null where the tab draws
 * no flag column for the caller (see `peopleFlagColumn`) or lists nobody to
 * them.
 */
export async function peopleFlagList(
  db: Firestore,
  user: SessionUser,
  roundId: string,
  programmeId: string,
  now: Date = new Date(),
): Promise<PeopleFlagList | null> {
  if (user.role !== "admin") return null;
  const read = await courseOf(db, roundId, programmeId, now);
  if (!read || !read.column) return null;
  const outcome = await loadHubProgrammePeople(db, user, roundId, programmeId, now);
  if (outcome.status !== "ok" || outcome.view.viewer !== "admin") return null;
  const uids = [...new Set(outcome.view.rows.map((row) => row.uid))].filter((uid) => uid !== user.uid);
  return { column: read.column, course: read.course, uids };
}

/** One row of an admin's All applications, as its flag column needs it. */
export type ApplicationsFlagRow = {
  uid: string;
  stage: StageName;
  /** When it was sent, as the list holds it, or null. */
  sentAt: string | null;
  /** Decided as an offer and not yet sent. */
  offerReady: boolean;
  /** A decision that has gone out and is still open (an interview to come or held, or the waiting list), or null. */
  stillOpen: OpenDecision | null;
};

/** The Decision pill of an application decided as an offer and not yet sent, as the list words it. */
export const OFFER_READY_PILL = "Ready to send · Accept";

export type ApplicationsFlagAnswer = { ok: true; rows: ApplicationsFlagRow[] } | { ok: false; status: 403 | 404; error: string };

/**
 * THE ROWS AN ADMIN'S ALL APPLICATIONS HOLDS on this intake, every row with no
 * filter, the caller's own left out: the list's own reader for that admin
 * (`readAllWithOpenDecisions`, which is `readIntakeList`'s list with the
 * decisions still open beside it), so nothing is named that the list does not
 * show them. Anybody who is not an admin is answered as for an intake that is
 * not there.
 */
export async function applicationsFlagList(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<ApplicationsFlagAnswer> {
  const notFound = { ok: false as const, status: 404 as const, error: "Not found" };
  if (user.role !== "admin") return notFound;
  const read = await readAllWithOpenDecisions(db, user, termId, intakeId);
  if (!read.ok) return read;
  const { role, view, stillOpen } = read.value;
  if (role !== "admin") return notFound;
  return {
    ok: true,
    rows: view.rows
      .filter((row) => row.uid !== user.uid)
      .map((row) => ({
        uid: row.uid,
        stage: row.stage,
        sentAt: row.sentAt,
        offerReady: row.stage === "ready-to-send" && row.decision?.label === OFFER_READY_PILL,
        stillOpen: stillOpen.get(row.uid) ?? null,
      })),
  };
}

/** Where people stand who have not been offered a place yet, with the first of them by the oldest send. */
export type NotOffered = {
  toDecide: number;
  onHold: number;
  interview: number;
  interviewDone: number;
  waitingList: number;
  offersReady: number;
  othersReady: number;
  first: string;
};

/**
 * Where a row stands while nobody has offered them a place, or null when it is
 * not counted: still to decide (sent or in review), on hold, decided and not
 * yet sent (an offer apart from any other decision), or told a decision that
 * is still open: invited to an interview still to come, an interview held
 * and nothing decided since (the row's "Interview done"), or on the waiting
 * list (the decide package's own rule, `stillOpen`). A started or invited
 * application, one whose final decision has gone, and one whose offer was
 * withdrawn before it was answered (they were offered a place) are none of
 * these.
 */
function partOf(row: ApplicationsFlagRow): Exclude<keyof NotOffered, "first"> | null {
  switch (row.stage) {
    case "sent":
    case "in-review":
      return "toDecide";
    case "on-hold":
      return "onHold";
    case "ready-to-send":
      return row.offerReady ? "offersReady" : "othersReady";
    case "decision-sent":
      return row.stillOpen === "interview"
        ? "interview"
        : row.stillOpen === "interview-done"
          ? "interviewDone"
          : row.stillOpen === "waiting-list"
            ? "waitingList"
            : null;
    default:
      return null;
  }
}

/**
 * OF THESE PEOPLE, THOSE WHO HAVE NOT BEEN OFFERED A PLACE, counted by where
 * each stands (`partOf`). The first is the one sent longest ago, whichever
 * part they are in. Null when there are none.
 */
export function notOfferedAmong(rows: readonly ApplicationsFlagRow[], uids: ReadonlySet<string>): NotOffered | null {
  const counted = rows
    .flatMap((row) => {
      const part = uids.has(row.uid) ? partOf(row) : null;
      return part ? [{ row, part }] : [];
    })
    .sort((a, b) => (a.row.sentAt ?? "9").localeCompare(b.row.sentAt ?? "9") || a.row.uid.localeCompare(b.row.uid));
  if (counted.length === 0) return null;
  const out: NotOffered = { toDecide: 0, onHold: 0, interview: 0, interviewDone: 0, waitingList: 0, offersReady: 0, othersReady: 0, first: counted[0].row.uid };
  for (const { part } of counted) out[part] += 1;
  return out;
}
