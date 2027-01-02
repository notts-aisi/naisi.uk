import "server-only";
import type { Role, SessionUser } from "@/lib/firebase/session";
import {
  canCirculateWorksheet,
  canDraftCourse,
  isEligibleAdmissionsReviewer,
  type UserPermissions,
} from "@/lib/firestore/users";

/**
 * BEING NAMED IS NOT A STANDING GRANT.
 *
 * A dozen documents in this database carry an array of uids that decides what
 * the people in it may do: a run's `trackLeadUids`, a round's `reviewerUids`,
 * a circulation's `staffUids`, a worksheet's `authorUid`. Every one of those
 * arrays is written behind a bar — the run roles route intersects with the
 * approved accounts, the round roles route runs `isEligibleAdmissionsReviewer`
 * against each candidate's live user document, a worksheet can only be created
 * by a committee member. This module asks the same bar again when the
 * authority is USED, so a person who no longer meets the bar their appointment
 * required is refused by the gates that read these arrays.
 *
 * The check sits at the point of USE, where the live session already is:
 * `getCurrentUser` re-reads the live role on every request, so the role in
 * hand is always correct. `firestore.rules` applies the same rule in its own
 * dialect: the role test sits inside `isAuthor()` rather than beside its
 * callers.
 *
 * ── HOW TO USE IT ───────────────────────────────────────────────────────────
 *
 * A gate that would otherwise read
 *
 *     const isTrackLead = run.trackLeadUids.includes(actor.uid);
 *
 * reads
 *
 *     const isTrackLead = isNamedWithStanding(
 *       actor, "courseRuns.trackLeadUids", run.trackLeadUids,
 *     );
 *
 * and the admin branch stays where it was. Admins are deliberately NOT folded
 * in here: they are resource-independent (`isAdmin()` in the rules matches the
 * whole collection whatever the document says), every gate already writes that
 * branch, and hiding it inside a predicate named for an array would make an
 * admin look like a track lead in a stack trace.
 *
 * `tests/authority-at-use.test.mjs` walks the tree for the raw comparison and
 * fails on one that is not registered as something other than a gate, so a new
 * route that reads an authority array against its caller's own uid is covered
 * without anybody remembering that this module exists.
 *
 * ── WHAT THIS IS NOT ────────────────────────────────────────────────────────
 *
 * It is not per-document authorisation: it answers "does this person still
 * meet the bar their appointment required", not "are they on this document".
 * Both halves are needed and `isNamedWithStanding` is the one that takes both,
 * which is why it is the function the gates call and `holdsStanding` is
 * exported mostly for the guard to execute.
 *
 * It is not a replacement for `firestore.rules`, and it is not a substitute
 * for one either. Every array below is pinned against client WRITES, but the
 * READ side is a separate question. A route that refuses a rejected account is
 * worth nothing if the browser can read the same document directly, so the
 * rules apply `isApprovedAccount()` inside `isCompleter()`, `isReviewer()`,
 * `isCollaborator()`, `isOwnEvent()`, `isCourseCollaborator()`,
 * `isOwnCourse()` and `hasPerm()`, and `isStaff()` and the two
 * `isParentStaff()` helpers ask the whole of the `circulations.staffUids` bar
 * below (committee, admin or `circulateWorksheet`). This module is the half
 * for the routes that use the Admin SDK and therefore see no rules at all; the
 * two halves have to be read together.
 *
 * It does not clear stale membership. A demoted person stays listed in the
 * array they were appointed to, and a surface that renders the list will still
 * show their name. Removing them is an admin's act on the run or the round;
 * refusing them is this module's, and refusing is the half that has to be
 * right when nobody remembers to tidy up.
 */

/**
 * An approved account: on the roster and not waiting or refused. The floor
 * under every authority below, and the whole bar for the arrays an admin fills
 * from the approved-accounts query rather than from a narrower one.
 */
const APPROVED_ROLES: readonly Role[] = ["member", "committee", "admin"];

function isApprovedAccount(user: Pick<SessionUser, "role">): boolean {
  return APPROVED_ROLES.includes(user.role);
}

/** The library tier: `isLibraryUser()` in `firestore.rules`, in TypeScript. */
function isLibraryUser(user: Pick<SessionUser, "role">): boolean {
  return user.role === "committee" || user.role === "admin";
}

/**
 * What a bar reads of a person: the role, the SU flag and the permission keys,
 * and nothing else. A live session carries all three, and so does a user
 * document read for somebody who is not the caller, which is how a route asks
 * whether a person it is about to NAME on a document would stand there
 * (`readAccounts` in src/lib/worksheets/access.ts).
 */
export type StandingSubject = Pick<SessionUser, "role"> & {
  readonly suRecognised?: boolean;
  readonly permissions?: UserPermissions;
};

type StandingBar = {
  /** `collection.field`, exactly as the guard's scanner names it. */
  readonly field: string;
  /** The file that WRITES the array, and the bar it applies at that moment. */
  readonly appointedBy: string;
  /** The same bar, re-asked of the live session. */
  readonly test: (user: StandingSubject) => boolean;
  /** Why the bar is this one and not a looser or a stricter one. */
  readonly why: string;
};

/**
 * Every stored authority a route or a server page reads against its caller's
 * own uid, with the bar that put the uid there.
 *
 * The rule for a new entry: the bar here is the bar the APPOINTMENT applies,
 * not a bar somebody would like it to be. When the two differ the appointment
 * is the bug, because a person who could be appointed today and refused
 * tomorrow is a support ticket rather than a security boundary. Where the
 * appointment bar is genuinely wide, `why` says so out loud rather than
 * pretending the narrow one is enforced somewhere else.
 */
export const AUTHORITY: Record<string, StandingBar> = {
  // ── Admission rounds ──────────────────────────────────────────────────────
  // The strictest bar in the file: the appointment route runs a live check
  // against the candidate's user document, and the use-time gates ask the
  // same question again.
  "admissionRounds.reviewerUids": {
    field: "admissionRounds.reviewerUids",
    appointedBy:
      "src/app/api/admissions/rounds/[roundId]/roles/route.ts, via isEligibleAdmissionsReviewer",
    test: (user) => isEligibleAdmissionsReviewer(user),
    why:
      "Reviewers read applications, which are member PII plus free text about an applicant's " +
      "circumstances, so the bar is the trust boundary that already gates the users collection " +
      "and the committee task board. The roles route checks it against the candidate's live user " +
      "document; nothing clears the array when that document changes, so it is asked again here.",
  },
  "admissionRounds.finalDeciderUid": {
    field: "admissionRounds.finalDeciderUid",
    appointedBy:
      "src/app/api/admissions/rounds/[roundId]/roles/route.ts, via isEligibleAdmissionsReviewer",
    test: (user) => isEligibleAdmissionsReviewer(user),
    why:
      "The decider appoints facilitators onto a course run and mails applicants their outcome, " +
      "which is strictly more than a reviewer does, so it cannot be a looser bar than the " +
      "reviewer one it is appointed alongside.",
  },

  // A PROGRAMME'S LEAD on an application form (`src/lib/applications/`). The
  // lead is named per programme inside the round's `programmes` map; a
  // programme's reviewers are named beside them and answer to the reviewer
  // entry above, because they are the same people under the same bar.
  "admissionRounds.leadUid": {
    field: "admissionRounds.leadUid",
    appointedBy: "src/lib/applications/roles.ts, via isEligibleAdmissionsReviewer",
    test: (user) => isEligibleAdmissionsReviewer(user),
    why:
      "A lead reads every application that ranked their programme and decides it, which is " +
      "strictly more than a reviewer does, so the bar cannot be looser than the reviewer one. " +
      "`setProgrammeRoles` checks it against the candidate's live user document, only an admin " +
      "may change the lead, and nothing clears the name when that document changes, so it is " +
      "asked again here.",
  },
  // AN INTAKE'S CO-LEADS, beside its lead on a per-course term's entry. They
  // lead the intake as the lead does, so they stand behind the lead's bar.
  "admissionRounds.coLeadUids": {
    field: "admissionRounds.coLeadUids",
    appointedBy: "src/lib/applications/intakes/write.ts, via cannotBeNamed (isEligibleAdmissionsReviewer)",
    test: (user) => isEligibleAdmissionsReviewer(user),
    why:
      "A co-lead does everything the lead does on their intake (reads and decides every application, " +
      "places people, reads their work), so the bar is the lead's. `updateIntake` checks it against " +
      "each new co-lead's live user document, only an admin may change the list, and nothing clears a " +
      "name when that document changes, so it is asked again here.",
  },

  // ── Course runs and groups ────────────────────────────────────────────────
  // A DELIBERATELY WIDE BAR. The run roles route offers every approved account
  // and documents why ("Approved members, committee and admins - the only
  // people who may hold a course role"), so a plain member holding a run role
  // is a product decision. The role does not survive the account: a track
  // lead who is later rejected loses the allocation board, the admissions
  // queue, the run's content, its groups and its mailing tools. That is what
  // these entries enforce. Raising any of the three to the SU-recognised bar
  // is one edit to `test` here plus the matching one in the roles route's
  // candidate query.
  "courseRuns.admissionsReviewerUids": {
    field: "courseRuns.admissionsReviewerUids",
    appointedBy: "src/app/api/courses/runs/[runId]/roles/route.ts, via ELIGIBLE_ROLES",
    test: isApprovedAccount,
    why:
      "The roles route intersects the requested list with a query for role in " +
      "[member, committee, admin], so an approved account is exactly what appointment required.",
  },
  "courseRuns.trackLeadUids": {
    field: "courseRuns.trackLeadUids",
    appointedBy: "src/app/api/courses/runs/[runId]/roles/route.ts, via ELIGIBLE_ROLES",
    test: isApprovedAccount,
    why: "Same array, same route, same intersection with the approved accounts.",
  },
  "courseRuns.authorUid": {
    field: "courseRuns.authorUid",
    appointedBy:
      "src/features/courses/courseMutations.ts `createRun`, under firestore.rules `courseRuns` create: " +
      "a course drafter or approver writes their own uid",
    test: canDraftCourse,
    why:
      "The run's author may author its weeks only while they still hold draftCourse, which is what " +
      "`canEditRun()` in firestore.rules asks beside the author's uid (`canDraftCourse() && " +
      "authorUid == uid`). A drafter whose permission is taken away, or whose account no longer " +
      "stands, is nobody on the runs they wrote.",
  },
  "courseRuns.runFacilitatorUids": {
    field: "courseRuns.runFacilitatorUids",
    appointedBy:
      "src/app/api/courses/runs/[runId]/roles/route.ts, via ELIGIBLE_ROLES; also " +
      "src/app/api/admissions/rounds/[roundId]/decide/route.ts, which arrayUnions an " +
      "appointed applicant",
    test: isApprovedAccount,
    why:
      "The decide route adds an applicant the round appointed, and that applicant was an " +
      "approved account when they applied; the roles route applies the same intersection.",
  },
  // THE ENROLMENT IS AN AUTHORITY TOO, and it is the one the facilitators
  // route writes ALONGSIDE `courseGroups.facilitatorUids` (a `role:
  // "facilitator"` row, so that "every run you touch" is one query). The run
  // routes read it as the first of three paths to access and called it "the
  // usual one", so a floor on the other two and not on this one would be a
  // floor on the rare paths only.
  "courseEnrolments.uid": {
    field: "courseEnrolments.uid",
    appointedBy:
      "src/app/api/courses/runs/[runId]/allocation/publish/route.ts for a learner, " +
      "src/app/api/courses/groups/[groupId]/facilitators/route.ts for a facilitator",
    test: isApprovedAccount,
    why:
      "Both writers place an approved account: allocation publishes an accepted applicant, and " +
      "the facilitators route intersects with the same approved-accounts query the array does. " +
      "A withdrawn or removed enrolment already loses access the moment it is written; this is " +
      "the same rule for an account that is removed instead of a row.",
  },
  // A RESPONSE IS THE SAME SHAPE AS AN ENROLMENT: a document whose id is the
  // person it belongs to. `isOwner()` in `firestore.rules` carries the roster
  // floor for the client-direct autosave, and the submit route is the Admin
  // SDK half of the same door.
  "circulationResponses.uid": {
    field: "circulationResponses.uid",
    appointedBy:
      "src/app/api/worksheets/circulations/route.ts and its add-recipients sibling, which mint " +
      "one response per recipient after checking isEligibleRecipient",
    test: isApprovedAccount,
    why:
      "Deliberately the roster rather than the library tier the recipient was picked under: a " +
      "committee member demoted mid-worksheet should still be able to finish answering the " +
      "thing they were sent, while an account that has left the roster should not go on pushing " +
      "text at a surface staff read. `isOwner()` in the rules applies the same line.",
  },
  "courseGroups.facilitatorUids": {
    field: "courseGroups.facilitatorUids",
    appointedBy:
      "src/app/api/courses/groups/[groupId]/facilitators/route.ts, via ELIGIBLE_ROLES",
    test: isApprovedAccount,
    why:
      "The facilitators route intersects with the same approved-accounts query, and staffing a " +
      "group also upserts a facilitator enrolment, so the two must agree about who is eligible.",
  },
  // A PERSON'S STANDING AS A FACILITATOR OF A RUN, before or beside any group:
  // `courseFacilitating/{runId}__standing__{uid}`, whose `uid` names them.
  "courseFacilitating.uid": {
    field: "courseFacilitating.uid",
    appointedBy:
      "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/route.ts, " +
      "which adds only an approved account (member, committee or admin)",
    test: isApprovedAccount,
    why:
      "Adding somebody as a facilitator by hand takes the same approved accounts a group's facilitators " +
      "route intersects with, so a standing and a group's list agree about who may facilitate. Nothing " +
      "ends a standing when the account's role changes, so it is asked again where the standing is used.",
  },

  // ONE SESSION GIVEN TO SOMEBODY. The register's `cover.byUid`, on a cover
  // of kind "given", lets the person it names open that session's register,
  // its check-in and its report until the grant ends, whatever else they
  // are. The give names only somebody who runs things on the programme
  // (`runsThingsOn`), and that bar depends on the run, so it has two halves:
  // this entry is the half a session can answer (an approved account), and
  // the register's gate (`registerAccess.ts`) asks the run's half, the same
  // `runsThingsOn`, every time a given session is used.
  "courseAttendance.cover.byUid": {
    field: "courseAttendance.cover.byUid",
    appointedBy:
      "src/app/api/courses/groups/[groupId]/attendance/cover/route.ts, via approvedPerson and runsThingsOn",
    test: isApprovedAccount,
    why:
      "The cover route gives a session only to an approved account that runs things on the programme: an admin, " +
      "the committee, the programme's lead, a run's track lead or a facilitator of a live group of the run. The " +
      "approved account is asked here; whether they run anything is a question about the run, asked with it " +
      "by the register's gate at every use through the same `runsThingsOn`, so somebody who runs nothing there " +
      "loses the session before the grant ends.",
  },

  // ── Events ────────────────────────────────────────────────────────────────
  // The bar the broadcast route already chose, applied to the rest of the
  // tree. Its wording is the reason, kept verbatim in spirit: "Being named on
  // an event is a responsibility, not a standing credential. A member demoted
  // off the committee still passes, deliberately: they are still an approved
  // member and still the person responsible for the event their name is on."
  "events.authorUid": {
    field: "events.authorUid",
    appointedBy:
      "src/app/api/events/[id]/... — the author is whoever created the event holding draftEvent",
    test: isApprovedAccount,
    why:
      "An account's name stays on every event it ever authored, and a `permissions.draftEvent` " +
      "key says nothing about whether the account is still approved, so the author branch needs " +
      "the approved-account floor. Demotion off the committee deliberately does NOT revoke it: " +
      "an approved member is still the person responsible for their own event.",
  },
  "events.collaboratorUids": {
    field: "events.collaboratorUids",
    appointedBy:
      "src/app/api/events/[id]/collaborators/route.ts, intersected with committee and admins",
    test: isApprovedAccount,
    why:
      "Appointment is narrower than this (committee and admins only), but the broadcast route " +
      "settled the use-time bar for the pair on purpose and the two halves of one gate must not " +
      "disagree: a collaborator demoted to member keeps the event they are responsible for, a " +
      "rejected account keeps nothing.",
  },

  // ── Worksheets ────────────────────────────────────────────────────────────
  "worksheets.authorUid": {
    field: "worksheets.authorUid",
    appointedBy: "firestore.rules `allow create: if isLibraryUser() && authorUid == uid`",
    test: isLibraryUser,
    why:
      "The rules put the role test INSIDE isAuthor() so that a demoted or rejected author loses " +
      "read and update of a document the whole committee browses. Delete is a route rather than " +
      "a rule, so it applies both halves itself, and this is the role half.",
  },
  "circulations.staffUids": {
    field: "circulations.staffUids",
    appointedBy:
      "src/app/api/worksheets/circulations/route.ts: the sender (canCirculate), named reviewers " +
      "checked with isEligibleRecipient, and the worksheet's author while their stored account " +
      "meets this same bar (standsAsCirculationStaff)",
    test: (user) => isLibraryUser(user) || canCirculateWorksheet(user),
    why:
      "Staff read every recipient's answers and the reviewer-only scores. The reviewers are named " +
      "under the library tier and the sender under `circulateWorksheet`, which a plain member may " +
      "hold, so the live bar is the union of the two: narrowing it to the library tier would lock " +
      "a member-sender out of the circulation they sent. The worksheet's author is named only " +
      "while their stored account meets the same union, asked by the route before it writes. " +
      "`isStaff()` and the two `isParentStaff()` helpers in firestore.rules ask the same union, so " +
      "a page that reads client-direct and the route behind it agree. The approved-account floor " +
      "in `holdsStanding` (and `isApprovedAccount()` inside `hasPerm()` in the rules) is what " +
      "keeps the permission half of that union from admitting an account that is no longer " +
      "approved. Revoking `circulateWorksheet` from a plain member ends their standing on " +
      "circulations they already sent, not only their ability to send more. Admins reach every " +
      "circulation whatever the array says.",
  },

  // ── Tasks ─────────────────────────────────────────────────────────────────
  "tasks.completerUids": {
    field: "tasks.completerUids",
    appointedBy:
      "the task editor and the templates — anyone approved may be assigned, including plain " +
      "members on an assignees-only task",
    test: isApprovedAccount,
    why:
      "There is no role bar on being assigned a task and there should not be: the visibility " +
      "model puts plain members on their own tasks. The floor is the roster, so an account that " +
      "was rejected stops acting on the tasks its name is still on.",
  },
  "tasks.reviewerUids": {
    field: "tasks.reviewerUids",
    appointedBy: "the task editor and the templates, same as the completers",
    test: isApprovedAccount,
    why:
      "The other half of the same assignment, with the same floor for the same reason: a " +
      "reviewer is picked from the people already on the task rather than from a role, so the " +
      "only thing that has to survive the appointment is the account being on the roster.",
  },
};

export type Authority = keyof typeof AUTHORITY;

/**
 * Does this live session still meet the bar its appointment required?
 *
 * THE FLOOR IS APPLIED HERE, not in each entry. Every bar above is at least an
 * approved account, and two of them say so only implicitly (a `committee` role
 * carries it; a `permissions` key does NOT, because a permission says nothing
 * about whether the account is still approved). Putting the floor in one place
 * means a new entry written as a bare permission test cannot admit a pending
 * or rejected account by omission.
 *
 * Exported for the guard, which executes each bar against every persona, for
 * the rare gate that has already established membership some other way (a
 * query by `array-contains`, say) and needs only the standing half, and for a
 * route about to name somebody on a document, which asks it of their stored
 * account before it writes their uid.
 */
export function holdsStanding(user: StandingSubject, authority: Authority): boolean {
  const bar = AUTHORITY[authority];
  if (!bar) throw new Error(`Unknown authority: ${String(authority)}`);
  if (!isApprovedAccount(user)) return false;
  return bar.test(user);
}

/**
 * Is this caller named on the authority AND still standing?
 *
 * `named` is typed `unknown` on purpose. Half the gates that call this read
 * the field off a normalised document (`run.trackLeadUids`, a `string[]`) and
 * the other half read it straight off a raw snapshot (`task.completerUids`,
 * which on a legacy row may be absent or may not be an array at all). Taking
 * `unknown` and narrowing here means neither kind of call site needs a cast or
 * an `Array.isArray` guard of its own, and a field somebody hand-edited reads
 * as "not named" rather than throwing out of a gate.
 */
export function isNamedWithStanding(
  user: SessionUser,
  authority: Authority,
  named: unknown,
): boolean {
  if (!user.uid) return false;
  const isNamed =
    typeof named === "string"
      ? named === user.uid
      : Array.isArray(named) && named.includes(user.uid);
  if (!isNamed) return false;
  return holdsStanding(user, authority);
}
