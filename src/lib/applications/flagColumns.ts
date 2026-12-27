import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { isPerCourseReading } from "./intakes/normalise";
import type { StageName } from "./intakes/review/model";
import { NO_FILTERS } from "./intakes/review/project";
import { readIntakeList } from "./intakes/review/read";
import { own } from "./keys";
import { isId } from "./normalise";
import { loadHubProgrammePeople } from "./people/hubLoad";
import { loadTermForHub } from "./repo";

/**
 * THE LISTS AN ADMIN'S FLAG COLUMNS ARE DRAWN BESIDE, worked out on the server
 * from the caller's own reading of the course, never from ids a browser sends:
 *
 *  - an intake's All applications: the rows the admin's own list holds
 *    (`readIntakeList`, every row, with no filter), with the stage of each;
 *  - an intake's People tab: the rows the admin's own tab holds
 *    (`loadHubProgrammePeople`). A programme of a combined form draws no
 *    column, so its tab is exactly as it was.
 *
 * READS NO FLAG and answers nothing of one: the routes that draw a column read
 * the flags of the people these name, and only those. The caller's own row is
 * never named, so nothing of an admin's own flags is drawn for them. For
 * anybody who is not an admin, each answers as for a course that is not there.
 */

/** Whether the course is an intake of a per-course term, the one kind whose People tab draws the column; null when there is no such course. */
async function isIntake(db: Firestore, roundId: string, programmeId: string): Promise<boolean | null> {
  if (!isId(roundId) || !isId(programmeId)) return null;
  const term = await loadTermForHub(db, roundId);
  if (!term || !own(term.programmes, programmeId)) return null;
  return isPerCourseReading(term);
}

/**
 * Whether an admin's People tab of this course draws the flag column: false for
 * anybody who is not an admin, for no such course, and for a programme of a
 * combined form, whose tab is exactly as it was.
 */
export async function peopleFlagColumn(db: Firestore, user: SessionUser, roundId: string, programmeId: string): Promise<boolean> {
  if (user.role !== "admin") return false;
  return (await isIntake(db, roundId, programmeId)) === true;
}

/** The people an admin's People tab of this course lists, by account id. */
export type PeopleFlagList = { uids: string[] };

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
  if (!(await peopleFlagColumn(db, user, roundId, programmeId))) return null;
  const outcome = await loadHubProgrammePeople(db, user, roundId, programmeId, now);
  if (outcome.status !== "ok" || outcome.view.viewer !== "admin") return null;
  return { uids: [...new Set(outcome.view.rows.map((row) => row.uid))].filter((uid) => uid !== user.uid) };
}

/** One row of an admin's All applications, as its flag column needs it. */
export type ApplicationsFlagRow = {
  uid: string;
  stage: StageName;
  /** When it was sent, as the list holds it, or null. */
  sentAt: string | null;
  /** Decided as an offer and not yet sent. */
  offerReady: boolean;
};

/** The Decision pill of an application decided as an offer and not yet sent, as the list words it. */
export const OFFER_READY_PILL = "Ready to send · Accept";

export type ApplicationsFlagAnswer = { ok: true; rows: ApplicationsFlagRow[] } | { ok: false; status: 403 | 404; error: string };

/**
 * THE ROWS AN ADMIN'S ALL APPLICATIONS HOLDS on this intake, every row with no
 * filter, the caller's own left out: the list's own reader for that admin
 * (`readIntakeList`), so nothing is named that the list does not show them.
 * Anybody who is not an admin is answered as for an intake that is not there.
 */
export async function applicationsFlagList(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<ApplicationsFlagAnswer> {
  const notFound = { ok: false as const, status: 404 as const, error: "Not found" };
  if (user.role !== "admin") return notFound;
  const read = await readIntakeList(db, user, termId, intakeId, "all", NO_FILTERS);
  if (!read.ok) return read;
  const { role, view } = read.value;
  if (role !== "admin" || view.kind !== "all") return notFound;
  return {
    ok: true,
    rows: view.rows
      .filter((row) => row.uid !== user.uid)
      .map((row) => ({
        uid: row.uid,
        stage: row.stage,
        sentAt: row.sentAt,
        offerReady: row.stage === "ready-to-send" && row.decision?.label === OFFER_READY_PILL,
      })),
  };
}

/** Where people stand who have not been offered a place yet, with the first of them by the oldest send. */
export type NotOffered = { toDecide: number; onHold: number; offersReady: number; othersReady: number; first: string };

/** The stages at which nobody has been told yet: still to decide, on hold, or decided and waiting to go. */
const NOT_TOLD: ReadonlySet<StageName> = new Set(["sent", "in-review", "on-hold", "ready-to-send"]);

/**
 * OF THESE PEOPLE, THOSE WHOSE APPLICATION IS WAITING FOR A DECISION TO GO
 * OUT: still to decide (sent or in review), on hold, or decided and not yet
 * sent, an offer counted apart from any other decision. The first is the one
 * sent longest ago. Null when there are none. A started application, and one
 * whose decision has gone, are neither.
 */
export function notOfferedAmong(rows: readonly ApplicationsFlagRow[], uids: ReadonlySet<string>): NotOffered | null {
  const waiting = rows
    .filter((row) => uids.has(row.uid) && NOT_TOLD.has(row.stage))
    .sort((a, b) => (a.sentAt ?? "9").localeCompare(b.sentAt ?? "9") || a.uid.localeCompare(b.uid));
  if (waiting.length === 0) return null;
  const count = (test: (row: ApplicationsFlagRow) => boolean) => waiting.filter(test).length;
  return {
    toDecide: count((row) => row.stage === "sent" || row.stage === "in-review"),
    onHold: count((row) => row.stage === "on-hold"),
    offersReady: count((row) => row.stage === "ready-to-send" && row.offerReady),
    othersReady: count((row) => row.stage === "ready-to-send" && !row.offerReady),
    first: waiting[0].uid,
  };
}
