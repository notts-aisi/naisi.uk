import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import type { SessionUser } from "@/lib/firebase/session";
import { isId } from "../../keys";
import { leadsOf } from "../../leads";
import { eligibleReviewers, namesFor } from "../../editor/people";
import type { CandidateView } from "../../editor/views";
import { aboutYouFromAccount } from "../../applicant/account";
import { roleOnIntake, withoutOwnApplication, type IntakeRole } from "../access";
import { accountIsRefused } from "../accountApproval";
import { isIdPart } from "../collections";
import { interviewIsOpen, waitingListIsOpen } from "../decide/state";
import { NOT_FOUND_ERROR, ONLY_DECIDERS, type StageName } from "./model";
import { NO_FILTERS, NO_NAME, allFor, interviewHeld, oneFor, queueFor, uidsMatching, type AllView, type DeciderApplicationView, type Filters, type Gate, type QueueView, type ReviewerApplicationView } from "./project";
import { contextOfWorld, factsOf, gateFor, loadWorld, readRoleOnIntake, type World } from "./world";

/**
 * THE READS BEHIND THE REVIEW SCREENS, each answering for the caller's role.
 *
 * The order is the same in every one: the intake and the caller's role on it
 * (nobody, an admin, the lead, a reviewer), then what that role may read. A
 * caller with no role, an application the caller may not read, one that does
 * not exist and the caller's own are ONE answer: 404 "Not found", with
 * nothing beside it.
 *
 * Staff only: nothing an applicant's request loads reaches this file.
 */

export type Answer<T> = { ok: true; value: T } | { ok: false; status: 403 | 404; error: string };

const notFound = (): { ok: false; status: 404; error: string } => ({ ok: false, status: 404, error: NOT_FOUND_ERROR });

async function open(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<{ world: World; role: IntakeRole } | null> {
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  const opened = await readRoleOnIntake(db, user, termId, intakeId);
  if (!opened) return null;
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return null;
  const role = roleOnIntake(user, world.access);
  return role ? { world, role } : null;
}

const isDeciderRole = (role: IntakeRole) => role === "admin" || role === "lead";

/** The names a decider's screens use: every reviewer named or reviewing, and every lead. */
async function namesForDecider(db: Firestore, world: World): Promise<Map<string, string>> {
  return namesFor(db, [...world.access.reviewerUids, ...world.reviews.map((review) => review.reviewerUid), ...leadsOf(world.access)]);
}

/**
 * Each of these accounts as it stands NOW, read from the account: whether its university email is confirmed (only the
 * ones that are not kept back for want of it read as false), and which have been turned down in Approvals or are
 * gone. A turned-down account's application is in nobody's waiting block and cannot be let through.
 */
async function accountsNow(db: Firestore, uids: readonly string[]): Promise<{ confirmed: Map<string, boolean>; refused: Set<string> }> {
  const confirmed = new Map<string, boolean>();
  const refused = new Set<string>();
  if (uids.length === 0) return { confirmed, refused };
  const docs = await db.getAll(...uids.map((uid) => db.collection("users").doc(uid)));
  docs.forEach((doc, at) => {
    confirmed.set(uids[at], doc.exists ? aboutYouFromAccount(doc.data()).universityEmailVerified === true : false);
    if (accountIsRefused(doc)) refused.add(uids[at]);
  });
  return { confirmed, refused };
}

export type ListView = { role: IntakeRole; view: QueueView | AllView };

/** "queue" for any reviewer (a decider too), "all" for a decider alone. */
export async function readIntakeList(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  which: "queue" | "all",
  filters: Filters,
): Promise<Answer<ListView>> {
  const opened = await open(db, user, termId, intakeId);
  if (!opened) return notFound();
  const { world, role } = opened;
  const gate = gateFor(user, world);
  if (which === "all") {
    if (!isDeciderRole(role)) return { ok: false, status: 403, error: ONLY_DECIDERS };
    return { ok: true, value: { role, view: await allViewOf(db, world, role, gate, filters) } };
  }
  const context = contextOfWorld(world, new Map());
  return { ok: true, value: { role, view: queueFor(user.uid, factsOf(world), context, gate, filters.search) } };
}

/**
 * THE DECIDERS' LIST from a world already read: every row the gate lets the
 * caller read, with the names a decider's screens use and the block of
 * applications kept back for a check. Built here alone, for `readIntakeList`
 * and for `readAllWithOpenDecisions` below it.
 */
async function allViewOf(db: Firestore, world: World, role: IntakeRole, gate: Gate, filters: Filters): Promise<AllView> {
  const context = contextOfWorld(world, await namesForDecider(db, world));
  const facts = factsOf(world);
  const waitingUids = facts.filter((fact) => fact.application.keptBack !== null && gate.read(fact.application.uid)).map((fact) => fact.application.uid);
  const waiting = { ...(await accountsNow(db, waitingUids)), canLetThrough: role === "admin" };
  return allFor(facts, context, gate, filters, waiting);
}

/**
 * A decision that has gone out and is still open, as `../decide/state.ts` says: an interview still to come, an
 * interview held (the row's own "Interview done", `interviewHeld`), or the waiting list.
 */
export type OpenDecision = "interview" | "interview-done" | "waiting-list";

/**
 * THE DECIDERS' LIST, EVERY ROW, WITH THE DECISIONS STILL OPEN: what
 * `readIntakeList(..., "all", NO_FILTERS)` answers, from the same one read of
 * the intake and the same refusals for every role, and beside it, for each
 * listed person whose decision has gone out and is still open, which it is.
 * Whether a sent decision is still open is the decide package's own question
 * (`interviewIsOpen` and `waitingListIsOpen`, each through `openAfterSend`,
 * which reads `NOT_FINAL_OUTCOMES`); which of the two it is, this names: the
 * two not-final outcomes the strip counts, each with its words on the strip,
 * and an interview split as the row splits it (`interviewHeld`). The third
 * not-final outcome, an offer withdrawn before it was answered, is named by
 * neither on purpose: the person was offered a place, and the strip counts
 * those not offered one yet. Any other not-final outcome would be open and
 * named by neither, so `tests/admin-flag-columns` fails the moment
 * `NOT_FINAL_OUTCOMES` holds one it does not list, until it has a part on the
 * strip and its words. For the admins' flag column beside All applications,
 * which counts a prioritised person not yet offered a place.
 */
export async function readAllWithOpenDecisions(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
): Promise<Answer<{ role: IntakeRole; view: AllView; stillOpen: ReadonlyMap<string, OpenDecision> }>> {
  const opened = await open(db, user, termId, intakeId);
  if (!opened) return notFound();
  const { world, role } = opened;
  if (!isDeciderRole(role)) return { ok: false, status: 403, error: ONLY_DECIDERS };
  const view = await allViewOf(db, world, role, gateFor(user, world), NO_FILTERS);
  const stillOpen = new Map<string, OpenDecision>();
  for (const row of view.rows) {
    const decision = world.decisions.get(row.uid) ?? null;
    const which =
      decision && interviewIsOpen(decision) ? (interviewHeld(decision) ? "interview-done" : "interview") : waitingListIsOpen(decision) ? "waiting-list" : null;
    if (which) stillOpen.set(row.uid, which);
  }
  return { ok: true, value: { role, view, stillOpen } };
}

export type OneView = { role: IntakeRole; application: ReviewerApplicationView | DeciderApplicationView };

export async function readIntakeApplication(db: Firestore, user: SessionUser, termId: string, intakeId: string, applicantUid: string): Promise<Answer<OneView>> {
  if (!isIdPart(applicantUid)) return notFound();
  const opened = await open(db, user, termId, intakeId);
  if (!opened) return notFound();
  const { world, role } = opened;
  const fact = factsOf(world).find((each) => each.application.uid === applicantUid);
  if (!fact) return notFound();
  const names = isDeciderRole(role) ? await namesForDecider(db, world) : new Map<string, string>();
  const application = oneFor(user.uid, fact, contextOfWorld(world, names), gateFor(user, world));
  return application ? { ok: true, value: { role, application } } : notFound();
}

// ---------------------------------------------------------------------------
// Reviewers and batches
// ---------------------------------------------------------------------------

export type SetupView = {
  reviewMode: "everyone" | "batches";
  /** The stored mode could not be read: reviewers read nothing until one is saved. */
  modeUnreadable: boolean;
  settingsMissing: boolean;
  reviewsNeeded: number;
  coverage: { have: number; total: number; needed: number };
  batches: { id: string; label: string; applications: number; reviewers: string[] }[];
  reviewers: { uid: string; name: string; batchId: string | null; batchLabel: string | null; batchSize: number; done: number }[];
  candidates: CandidateView[];
};

export async function readReviewSetup(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<Answer<SetupView>> {
  const opened = await open(db, user, termId, intakeId);
  if (!opened) return notFound();
  const { world, role } = opened;
  if (!isDeciderRole(role)) return { ok: false, status: 403, error: ONLY_DECIDERS };
  const [names, candidates] = await Promise.all([namesForDecider(db, world), eligibleReviewers(db)]);
  const settings = world.settings;
  const needed = settings?.reviewsNeeded ?? 1;
  // Nobody counts their own application towards what the intake has covered.
  const sentUids = withoutOwnApplication(
    user,
    world.applications.filter((application) => isReviewable(application)).map((application) => application.uid),
  );
  const submittedBy = (uid: string) => world.reviews.filter((review) => review.applicantUid === uid && review.submittedAt !== null).length;
  const batches = settings?.batches ?? [];
  const reviewerUids = world.access.reviewerUids;
  return {
    ok: true,
    value: {
      reviewMode: settings?.reviewMode ?? "everyone",
      modeUnreadable: settings === null || settings.reviewModeUnreadable,
      settingsMissing: settings === null,
      reviewsNeeded: needed,
      coverage: { have: sentUids.filter((uid) => submittedBy(uid) >= needed).length, total: sentUids.length, needed },
      batches: batches.map((batch) => ({
        id: batch.id,
        label: batch.label,
        // Never the caller's own application, as everywhere else on this screen.
        applications: withoutOwnApplication(user, batch.applicantUids).length,
        reviewers: batch.reviewerUids.map((uid) => names.get(uid) ?? NO_NAME),
      })),
      reviewers: reviewerUids.map((uid) => {
        const batch = batches.find((each) => each.reviewerUids.includes(uid)) ?? null;
        return {
          uid,
          name: names.get(uid) ?? NO_NAME,
          batchId: batch?.id ?? null,
          batchLabel: batch?.label ?? null,
          batchSize: batch ? withoutOwnApplication(user, batch.applicantUids).length : 0,
          // Reviews of the caller's own application are left out, so the count cannot say who has read it.
          done: world.reviews.filter((review) => review.reviewerUid === uid && review.submittedAt !== null && review.applicantUid !== user.uid).length,
        };
      }),
      candidates,
    },
  };
}

/** The stages of the deciders' list an application waits at: nobody has decided it yet, read or not. */
const STILL_TO_READ_OR_DECIDE: ReadonlySet<StageName> = new Set(["sent", "in-review"]);

/**
 * HOW MANY APPLICATIONS WAIT FOR THIS READER ON THE INTAKE, as the Review tab
 * draws them, for "Review N" beside it in the menu. Null for a caller with no
 * role on it, and for no such intake.
 *
 *  - A decider (an admin, the intake's lead): the rows of the deciders' list
 *    ("All applications", `allFor`, with no filter) at the stage `sent` or
 *    `in-review`: still to be read or decided. One decided and not yet sent
 *    (Ready to send, On hold, Interviews) waits for nobody's reading, and is
 *    not counted. The stage is the list's own, so the menu and the tab cannot
 *    count two ways.
 *  - A reviewer: what is left in their own queue ("My queue", `queueFor`'s
 *    `left`), through their own gate, never a decider's number.
 *
 * It reads what the tab reads (`loadWorld`), after the role, and no name or
 * account beside it. It throws when a read fails, so a caller that keeps the
 * answer keeps only one the database gave.
 */
export async function readIntakeWaiting(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<number | null> {
  const opened = await open(db, user, termId, intakeId);
  if (!opened) return null;
  const { world, role } = opened;
  const gate = gateFor(user, world);
  const context = contextOfWorld(world, new Map());
  if (isDeciderRole(role)) {
    return allFor(factsOf(world), context, gate, NO_FILTERS).rows.filter((row) => STILL_TO_READ_OR_DECIDE.has(row.stage)).length;
  }
  return queueFor(user.uid, factsOf(world), context, gate).left;
}

/** What a page needs to know before it draws a tab: the caller's role on the intake, or null. */
export async function intakeRoleFor(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<IntakeRole | null> {
  // The role alone, from the term: the page that asks it loads nothing of the intake for somebody with no role on it.
  if (!isId(termId) || !isIdPart(intakeId)) return null;
  return (await readRoleOnIntake(db, user, termId, intakeId))?.role ?? null;
}

/**
 * The sent applications a batch change is about, oldest first: all of them,
 * or the ones a filter picks out. Read BEFORE the writer's transaction, which
 * asks again that each is sent and that the caller may batch it. Never the
 * caller's own.
 */
export async function readApplicantUids(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  filters: Filters | null,
): Promise<string[]> {
  // Role first, from the term alone, and only a decider's batch change is about anybody: nobody else makes the server
  // read an intake's applications, reviews, decisions and rankings, and the writer's one 404 follows.
  if (!isId(termId) || !isIdPart(intakeId)) return [];
  const roleOnly = await readRoleOnIntake(db, user, termId, intakeId);
  if (!roleOnly || !isDeciderRole(roleOnly.role)) return [];
  const opened = await open(db, user, termId, intakeId);
  if (!opened || !isDeciderRole(opened.role)) return [];
  const { world } = opened;
  const gate = gateFor(user, world);
  const facts = factsOf(world);
  const picked =
    filters === null
      ? facts.filter((fact) => isReviewable(fact.application) && gate.read(fact.application.uid)).map((fact) => fact.application.uid)
      : uidsMatching(facts, contextOfWorld(world, new Map()), gate, filters);
  const sentAt = new Map(world.applications.map((application) => [application.uid, application.sentAt?.getTime() ?? 0]));
  // For a split of every sent application, the caller's own is named in the list when they sent one, so the
  // writer can say it was left out (it takes it out itself, whoever passes it).
  const own = filters === null && world.applications.some((application) => application.uid === user.uid && isReviewable(application));
  return [...picked, ...(own ? [user.uid] : [])].sort((a, b) => (sentAt.get(a) ?? 0) - (sentAt.get(b) ?? 0) || a.localeCompare(b));
}
