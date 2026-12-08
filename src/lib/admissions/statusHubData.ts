import "server-only";
import { buildStatusRow, sortStatusRows } from "./statusHub";
import type { ApplicationStatusRow } from "./statusTypes";
import { type Db } from "./applicantSession";
import { ROUNDS_COLLECTION, STAGES_SUBCOLLECTION } from "./roundRoutes";
import { isApplicationForm, isPerCourseTerm } from "@/lib/applications/normalise";
import {
  APPLICATIONS_COLLECTION,
  admissionApplicationId,
  normalizeAdmissionApplication,
} from "@/lib/firestore/admissionApplications";
import {
  normalizeAdmissionRound,
  normalizeAdmissionStage,
  type AdmissionRoundDoc,
  type AdmissionStageDoc,
} from "@/lib/firestore/admissionRounds";

/**
 * The reads behind the applicant status hub, in one module so the two pages
 * and `GET /api/admissions/applications/me` cannot drift into three different
 * ideas of what a caller's applications are.
 *
 * ## Addressed by uid, never by anything a caller sends
 *
 * `admissionApplications` is `allow read, write: if false`, so this is an
 * Admin SDK read with no rule underneath it. The only filter that matters is
 * therefore written here: `where("uid", "==", uid)` with a uid taken from the
 * session, and, on the single-round path, the deterministic document id built
 * from that same uid. There is no code path in this module that reads an
 * application belonging to anybody else, and none may be added: the staff
 * surfaces have their own routes, with their own blinding.
 *
 * ## Deliberately NOT filtered on window state
 *
 * This is the surface that has to survive the deadline. An applicant checking
 * on the Monday after applications closed is the most likely visitor it will
 * ever have, and a hub that hid their row the moment the window shut would be
 * useless exactly when it matters. Rounds that are no longer public objects at
 * all (a draft, or one that has been archived) still show their row, with no
 * link onward: the answers are still the applicant's own, and hiding somebody's
 * application because the team tidied up afterwards is a worse failure than an
 * unlinked card.
 *
 * ## Nothing in this module can address the private sibling collection
 *
 * The access-requirements answer lives in the private sibling of this
 * collection, and the privacy notice promises every read of it is recorded.
 * This surface records nothing, so it must be unable to read it, and "unable"
 * is meant structurally rather than as a habit: the collection name comes from
 * `@/lib/firestore/admissionApplications`, a leaf that knows a shape and an id
 * and holds no database handle, rather than from the apply tree's shared
 * context module, which exports the two helpers that address the private
 * sibling on a caller's behalf. The source pins in
 * `tests/admissions-status-hub.test.mjs` hold this module and the `/me` route
 * to it. Do not import that context module here for a constant: move the
 * constant instead.
 *
 * ## No `orderBy` on the query
 *
 * The house rule (sparse fields drop documents from an ordered query) plus a
 * second reason: ordering wants `updatedAt`, and the rows are joined to their
 * rounds in memory anyway. `sortStatusRows` is the one ordering, applied after
 * the join, so the API and both pages list them identically.
 *
 * ## An application made on an application form is still listed
 *
 * Every application shares one collection, whichever kind of round it is on,
 * and this list is where somebody comes back to find out what happened to
 * any of them. So a form application is NOT filtered out: a hub that said
 * "you have not applied to anything" to somebody who sent one last week would
 * read as the site having lost it. It is listed through the same projection
 * as every other row, which is a list of named fields, so what the row says
 * is its status and its dates and nothing a form keeps for itself.
 *
 * Two things are different for a form, and both are decided here from the
 * STORED round, before the round normaliser drops the field that says what
 * it is. No stages are read for one: a form asks its questions through its
 * own question sets, so there is no next stage to announce and nothing in
 * the older shape to read back. And the single-round loader says the round
 * is a form, so the page that reads one application back can stand aside for
 * the form's own. See `formFence.ts`.
 */

/**
 * Cap on how many of one person's applications the hub will load. Well past
 * anything real (an autumn intake, a facilitator round, a spring intake is
 * three), and there purely so a corrupted or scripted account cannot turn one
 * page render into an unbounded read.
 */
const MAX_ROWS = 50;

type RoundBundle = {
  round: AdmissionRoundDoc;
  stages: AdmissionStageDoc[];
  /** The round is an application form. Always with no stages: see the header. */
  applicationForm: boolean;
};

async function loadRoundBundle(db: Db, roundId: string): Promise<RoundBundle | null> {
  const ref = db.collection(ROUNDS_COLLECTION).doc(roundId);
  const snap = await ref.get();
  if (!snap.exists) return null;
  // A term whose courses each take their own applications keeps none of them
  // in this collection, so to this list it is a round that is not there.
  if (isPerCourseTerm(snap.data())) return null;
  const round = normalizeAdmissionRound(snap.id, snap.data() ?? {});
  if (isApplicationForm(snap.data())) return { round, stages: [], applicationForm: true };
  const stagesSnap = await ref.collection(STAGES_SUBCOLLECTION).get();
  const stages = stagesSnap.docs
    .map((doc) => normalizeAdmissionStage(doc.id, doc.data() ?? {}))
    .sort((a, b) => a.order - b.order);
  return { round, stages, applicationForm: false };
}

/**
 * Every application this uid has, newest activity first.
 *
 * A row whose round document has gone (a hard-deleted round) is DROPPED rather
 * than half-rendered: the round is what carries the availability geometry, the
 * stage list and the deadline, so without it there is no honest way to say
 * what the application is to. It is logged, because it means a cascade missed
 * a row.
 */
export async function loadStatusRows(
  db: Db,
  uid: string,
  now: Date,
): Promise<ApplicationStatusRow[]> {
  const snap = await db
    .collection(APPLICATIONS_COLLECTION)
    .where("uid", "==", uid)
    .limit(MAX_ROWS)
    .get();
  if (snap.empty) return [];

  const roundIds = [
    ...new Set(
      snap.docs
        .map((doc) => (doc.data() ?? {}).roundId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ];
  const bundles = new Map<string, RoundBundle>();
  await Promise.all(
    roundIds.map(async (roundId) => {
      const bundle = await loadRoundBundle(db, roundId);
      if (bundle) bundles.set(roundId, bundle);
    }),
  );

  const rows: ApplicationStatusRow[] = [];
  for (const doc of snap.docs) {
    const data = doc.data() ?? {};
    const roundId = typeof data.roundId === "string" ? data.roundId : "";
    const bundle = bundles.get(roundId);
    if (!bundle) {
      console.warn("[admissions status] application with no round", doc.id, roundId);
      continue;
    }
    const application = normalizeAdmissionApplication(
      doc.id,
      data,
      bundle.round.availabilityGrid,
    );
    rows.push(buildStatusRow(application, bundle.round, bundle.stages, now));
  }
  return sortStatusRows(rows);
}

/**
 * One round's row for this uid, or null when they never applied to it.
 *
 * NULL IS A STATE, not an error: a missing row is what somebody who has not
 * applied yet has, and the detail page renders that as an invitation rather
 * than as a 404. `roundMissing` is the different thing, and the caller draws
 * the distinction: no round at all is a 404, no application is an empty state.
 *
 * `roundPublic` is the third: a draft or archived round is not a public object
 * (`/apply/[roundId]` answers 404 for one), so a stranger who guesses the id
 * must be told nothing about it. Somebody who APPLIED to it still sees their
 * own row, which is why this is a separate flag rather than a filter.
 *
 * `applicationForm` is the fourth: the round is an application form, whose
 * applications are read back on the form's own screens. The page that reads
 * one application back asks for those screens first. A form that still
 * reaches this loader is one that page may not show this caller, and the page
 * answers it as a round that is not there, whoever is asking.
 */
export async function loadStatusRowForRound(
  db: Db,
  uid: string,
  roundId: string,
  now: Date,
): Promise<
  | { roundMissing: true }
  | {
      roundMissing: false;
      roundPublic: boolean;
      applicationForm: boolean;
      row: ApplicationStatusRow | null;
    }
> {
  const bundle = await loadRoundBundle(db, roundId);
  if (!bundle) return { roundMissing: true };

  const roundPublic = !bundle.round.archived && bundle.round.status !== "draft";
  const { applicationForm } = bundle;

  const snap = await db
    .collection(APPLICATIONS_COLLECTION)
    // Addressed, not queried: the id builder takes the session uid, so this
    // can only ever be the caller's own row.
    .doc(admissionApplicationId(roundId, uid))
    .get();
  if (!snap.exists) return { roundMissing: false, roundPublic, applicationForm, row: null };

  const application = normalizeAdmissionApplication(
    snap.id,
    snap.data() ?? {},
    bundle.round.availabilityGrid,
  );
  return {
    roundMissing: false,
    roundPublic,
    applicationForm,
    row: buildStatusRow(application, bundle.round, bundle.stages, now),
  };
}
