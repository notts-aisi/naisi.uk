import "server-only";
import type { PlaceHolder } from "@/lib/applications/handover/holders";
import { leadsOf } from "@/lib/applications/leads";
import type { ApplicationDoc } from "@/lib/applications/model";
import { gaveBackOn } from "@/lib/applications/people/model";
import type { PersonCategory } from "@/lib/applications/people/views";
import { comingReplyOf } from "@/lib/applications/status/coming";
import { standingOf as formStandingOf } from "@/lib/applications/status/standing";
import { standingUserOf } from "@/lib/courses/programmeLead";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { holdsStanding, type Authority } from "@/lib/firebase/eligibility";
import type { SessionUser } from "@/lib/firebase/session";
import { accountNamesOf, nameForViewer, type AccountNames } from "@/lib/names/staffName";
import type { IntakeApplicationDoc } from "../apply/model";

/**
 * EVERYBODY ON ONE COURSE IN A TERM, AS ONE LIST: who leads it, who reviews
 * its applications, who facilitates its groups, who is covering one of its
 * sessions today, and everybody who was offered a place on it, with where
 * that place stands. Worked out here from facts the loader read
 * (`./load.ts`); nothing here reads.
 *
 * ## For either kind of term
 *
 * An intake of a per-course term and a programme on a combined form are read
 * into the same facts by the loader, so a screen draws one shape. What
 * differs is only where a place is written: the person's own intake
 * application for an intake (or, for somebody no offer and no invitation gave
 * a place, the intake's run alone: their seat, or its accepted row), and the
 * combined form's application and decision for a programme (read through the
 * People tab's own model there, so the two cannot disagree about who holds a
 * place).
 *
 * ## Being named is not standing
 *
 * Every role here is a uid stored on a document, and nothing takes a name off
 * a document when its owner's account changes. Each role is held again to
 * the bar it was given behind (`holdsStanding`, the table in
 * `src/lib/firebase/eligibility.ts`), and one that no longer meets it is
 * returned as `lapsed`, never as holding the role. A lapsed role counts in no
 * filter of its kind.
 *
 * ## Site admins
 *
 * An admin can do everything on every course and is named on none, so admins
 * are their own list (`admins`), for the Admin pill. They are counted in
 * Everybody and Admins, and in no count of the people taking the course.
 *
 * ## What it never holds
 *
 * No application answer, no score, no review, no conduct record, no access
 * requirement, no reason somebody gave, and no address except to a reader the
 * view is for (`ADDRESSES_SHOWN_TO`). The view is built field by field, and
 * `tests/intake-everybody.test.mjs` fails on a field it does not list.
 */

// ---------------------------------------------------------------------------
// The shape
// ---------------------------------------------------------------------------

/** A London day: its key ("2027-02-23") and its words ("Tue 23 Feb"). */
export type Day = { key: string; words: string };

/** Whether somebody still meets the bar their role was given behind. */
export type RoleStanding = "holds" | "lapsed";

/** A group of the course's run, by id and name. */
export type GroupRef = { id: string; name: string };

/** One session somebody was given to run in a facilitator's place, while the cover holds. */
export type CoverSession = {
  groupId: string;
  groupName: string;
  weekNumber: number;
  /** Which of the week's sessions, from 1. */
  occurrence: number;
  /** The instant the cover stops holding (midnight after the session's day), as ISO text. */
  until: string;
};

/**
 * Where a person's place stands now.
 *
 *  - `offered`: a place was sent and they have not said they are coming.
 *  - `invited`: an invitation was sent and they have not answered it.
 *  - `coming`: they said they are coming, or accepted the invitation, and are in no group yet.
 *  - `placed`: they have a seat in one of the run's groups (`group`).
 *  - `finished`: their seat on the run is marked completed.
 *  - `gave-back`: they said "I can’t make it".
 *  - `declined`: they said "No thanks" to the invitation.
 *  - `left`: they left the run themselves.
 *  - `taken-off`: staff took them off the run.
 *  - `withdrawn`: a decider withdrew a place they never answered. It holds no
 *    place and is in no filter, not even Everybody: there is nothing of theirs
 *    on the course.
 */
export type PlaceStatus =
  | "offered"
  | "invited"
  | "coming"
  | "placed"
  | "finished"
  | "gave-back"
  | "declined"
  | "left"
  | "taken-off"
  | "withdrawn";

/** The statuses in which somebody holds a place now. */
export const HOLDING_STATUSES: readonly PlaceStatus[] = ["offered", "coming", "placed", "finished"];

export type Place = {
  status: PlaceStatus;
  /** The day the place or the invitation was sent to them, when it is on record. */
  offeredOn: Day | null;
  /**
   * The day to answer by, when one is stored: a combined form's invitation,
   * and its day to confirm a place by; on an intake, the day a place was sent
   * asking to be answered by (null for a place sent with none, and for an
   * invitation).
   */
  replyBy: Day | null;
  /** The day they said they are coming, or accepted the invitation, when it is on record. */
  saidYesOn: Day | null;
  /**
   * The group their seat on the run names, among the groups that still meet,
   * with whether Publish has told them. For somebody who left, the group they
   * were in while the seat still names it (a take-off clears it). Null with
   * no seat in such a group. `answerBy`, only while they were asked to accept
   * the group and have not (`groupAnswerAsked`): the day to answer by. They
   * are not in the group until they accept it.
   */
  group: (GroupRef & { told: boolean; answerBy?: Day | null }) | null;
  /** The day the place ended (gave it back, said no, left, taken off), when it is on record. */
  endedOn: Day | null;
  marks: {
    /**
     * THIS place was given as a second place in the term, as its own record
     * says: an admin's exception naming this programme on a combined form, an
     * invitation an admin made a second place, or an accept sent as one. Only
     * while the place holds. A mark on this course's place, never inferred
     * from the person's other courses, so their first course carries none.
     */
    secondPlace: boolean;
    /** The place came by an invitation they accepted. */
    byInvitation: boolean;
    /**
     * The place was given by hand (`via: "hand"` on their own record): who gave it, by account and by the name this
     * reader is shown (null for an account that is gone), and the day. Null for every other place, a seat or row the
     * run alone holds included (no record says who put them there).
     */
    byHand: { byUid: string | null; by: string | null; on: Day | null } | null;
  };
  /**
   * They have, or had, a place on the course that no offer and no invitation
   * gave them: it is written only on the run, as their seat or the run's
   * accepted row (somebody put on the course by hand). True whatever else is
   * on file for them on this intake, an application on hold included. Nobody
   * asked them whether they are coming.
   */
  placeWithoutOffer: boolean;
  /**
   * There is no application on file for them on this intake at all. True for
   * everybody whose record here is an invitation's, answered or not (an
   * invitation is no application), and for somebody the run alone places
   * with no record at their own id or only an invitation's. False on a
   * combined form, where everybody listed applied.
   */
  noApplication: boolean;
  /**
   * An application of theirs is on file here and is kept back for a check:
   * nobody opens it until an admin lets it through. Only ever true beside
   * `placeWithoutOffer` (a kept-back application is sent nothing).
   */
  applicationKeptBack: boolean;
};

/**
 * One role somebody holds on the course, and where it is written.
 *
 *  - `lead`, `reviewer`: the term's entry for the course.
 *  - `facilitator`: the run's groups that still meet, each one they facilitate.
 *  - `track-lead`: the run's own list of track leads.
 *  - `cover`: the registers that name them as given a session, while each holds.
 *  - `participant`: their application, and their seat on the run; or, with no
 *    offer or invitation behind the place, the run alone (`place.placeWithoutOffer`).
 */
export type HeldRole =
  | { kind: "lead"; from: "term"; standing: RoleStanding }
  | { kind: "reviewer"; from: "term"; standing: RoleStanding }
  | { kind: "facilitator"; from: "groups"; groups: GroupRef[]; standing: RoleStanding }
  | { kind: "track-lead"; from: "run"; standing: RoleStanding }
  | { kind: "cover"; from: "registers"; sessions: CoverSession[]; standing: RoleStanding }
  | { kind: "participant"; from: "application"; place: Place };

/** The role kinds, in the order a person's roles are listed. */
export const ROLE_ORDER: readonly HeldRole["kind"][] = ["lead", "reviewer", "track-lead", "facilitator", "cover", "participant"];

/** The filters every screen of the list offers, each counted here so every screen agrees. */
export const ROLE_FILTERS = ["everybody", "participants", "facilitators", "reviewers", "leads", "admins"] as const;
/**
 * The status filters this list can answer today. At the limit and Past the
 * rule come with the certificate rule. `gave-back` is not part of Everybody:
 * it is the list of people who gave a place back or said no.
 */
export const STATUS_FILTERS = ["offered", "coming", "left", "gave-back"] as const;

export type FilterKey = (typeof ROLE_FILTERS)[number] | (typeof STATUS_FILTERS)[number];

/**
 * One person on the course.
 *
 * Columns later steps add go here, each worked out in this model so every
 * screen agrees: sessions so far, work so far, where they stand on the
 * certificate, "Added by hand", their earlier terms, and (for admins only)
 * flags. The field list in `tests/intake-everybody.test.mjs` is where each is
 * added, with who may read it.
 */
export type PersonOnCourse = {
  uid: string;
  /** Their name as this reader may see it (`nameForViewer`). */
  name: string;
  /** Their account's address, to a reader `ADDRESSES_SHOWN_TO` names; null otherwise, and for an account with none. */
  email: string | null;
  /** A site admin as well: the screen draws the Admin pill beside their roles. */
  isAdmin: boolean;
  roles: HeldRole[];
  /** Every filter this person is under. */
  filters: FilterKey[];
};

/** A site admin, for the Admin pill. Named on no course. */
export type AdminOnSite = { uid: string; name: string; email: string | null };

export type TermKind = "per-course" | "combined";

/** Who may read the list: an admin, or the course's own lead. Nobody else is given one. */
export type EverybodyReader = "admin" | "lead";

export type EverybodyView = {
  termId: string;
  /** The intake's id, or the programme's on a combined form. */
  intakeId: string;
  termKind: TermKind;
  /** "AGI Strategy". */
  courseName: string;
  reader: EverybodyReader;
  /** The run the course names, while it is on the site. */
  runId: string | null;
  /** Everybody with a role on the course, in the list's order. Admins with no role on it are in `admins` alone. */
  people: PersonOnCourse[];
  admins: AdminOnSite[];
  /**
   * How many people each filter shows: who HOLDS something, so a lapsed role
   * counts in no filter, and somebody whose only tie to the course is a
   * lapsed role is listed in `people` (marked lapsed, for staff to mend) and
   * counted nowhere. `everybody` counts each person once, and counts the site
   * admins, as the People list's own total does; `participants` is the number
   * of people taking the course, and counts no admin who holds no place.
   */
  counts: Record<FilterKey, number>;
};

/** The readers shown each person's address. Reviewers never are, and nobody else is given the list at all. */
export const ADDRESSES_SHOWN_TO: readonly EverybodyReader[] = ["admin", "lead"];

// ---------------------------------------------------------------------------
// What the loader hands in
// ---------------------------------------------------------------------------

/** One account, as far as this list reads it. */
export type AccountFact = {
  /** The stored account read as the session shape the standing table takes. */
  standing: SessionUser;
  names: AccountNames;
  email: string | null;
};

/** A participant, with their place worked out by the term's own rule. */
export type ParticipantFact = {
  uid: string;
  /**
   * The name their application or row carries, said when the account holds no
   * name. With no application on file, the name the reader sees on their
   * account (`nameSeenBy`), as no record carries one.
   */
  nameOnRecord: string;
  place: Place;
};

/** A session given to somebody, read off its register, while the cover holds. */
export type CoverFact = { byUid: string; groupId: string; weekNumber: number; occurrence: number; until: Date };

export type EverybodyFacts = {
  termKind: TermKind;
  termId: string;
  intakeId: string;
  courseName: string;
  runId: string | null;
  leadUid: string | null;
  /** An intake's co-leads beside its lead (`leadsOf`): none on a combined form. */
  coLeadUids?: readonly string[];
  /**
   * Who leads the programme that names the run, while they stand, as the one
   * door says it (`readRunLead`): what a session given to somebody is held to.
   */
  runLeadUid: string | null;
  reviewerUids: readonly string[];
  /** The run's groups that still meet, in the order every tab lists them. */
  groups: readonly { id: string; name: string; facilitatorUids: readonly string[] }[];
  trackLeadUids: readonly string[];
  covers: readonly CoverFact[];
  participants: readonly ParticipantFact[];
  /** Every site admin, by uid. */
  adminUids: readonly string[];
  accounts: ReadonlyMap<string, AccountFact>;
};

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

/** An instant's London day, or null. */
export function dayOf(at: Date | null | undefined): Day | null {
  if (!(at instanceof Date) || Number.isNaN(at.getTime())) return null;
  return dayOfKey(londonDateKey(at));
}

/** A stored day ("2027-02-23"), or null when it is not one. */
export function dayOfKey(key: string | null | undefined): Day | null {
  if (typeof key !== "string") return null;
  const words = dayWords(key);
  return words ? { key, words } : null;
}

// ---------------------------------------------------------------------------
// A place
// ---------------------------------------------------------------------------

/** Somebody's seat on the run, as a place reads it. */
export type SeatFact = {
  groupId: string | null;
  status: "active" | "withdrawn" | "removed" | "completed";
  told: boolean;
  /** When they left the run, by whichever act. */
  leftAt: Date | null;
  /** The day to answer by, while they were asked to accept their group and have not (`groupAnswerAsked`); null otherwise. */
  groupAnswerBy?: string | null;
};

/** Where a place stands before the run is asked: what was sent, and what they answered. */
export type SentPlace = {
  status: Extract<PlaceStatus, "offered" | "invited" | "coming" | "gave-back" | "declined" | "withdrawn">;
  offeredOn: Day | null;
  replyBy: Day | null;
  saidYesOn: Day | null;
  endedOn: Day | null;
  byInvitation: boolean;
  /** No offer and no invitation was sent: the run alone holds the place (`sentWithoutOffer`). */
  placeWithoutOffer: boolean;
  /** No application is on file for them on this intake at all (an invitation's record is none). */
  noApplication: boolean;
  /** Their application on file is kept back for a check. */
  applicationKeptBack: boolean;
  /** Given by hand: who gave it and the day (named for a reader later, by `everybodyView`). */
  byHand?: { byUid: string | null; on: Day | null } | null;
};

/** What is on file at somebody's own id on an intake, as a place no offer gave reads it. */
export type OnFile = "nothing" | "application" | "kept-back";

/**
 * A PLACE NO OFFER AND NO INVITATION GAVE, before the run is asked: somebody
 * the intake's run holds a place for (their seat, or its accepted row) to
 * whom nothing was sent. Nothing was offered or answered on any record, so no
 * day is known; they hold a place and are in no group yet (`coming`), and
 * `placeOf` lays their seat over it by the one rule every place follows:
 * placed in a group that still meets, finished, left or taken off, each as
 * their seat says. `onFile`: what is on file at their own id on this intake
 * all the same: nothing (or only an invitation's record), an application (on
 * hold, say), or an application kept back for a check.
 */
export function sentWithoutOffer(onFile: OnFile): SentPlace {
  return {
    status: "coming",
    offeredOn: null,
    replyBy: null,
    saidYesOn: null,
    endedOn: null,
    byInvitation: false,
    placeWithoutOffer: true,
    noApplication: onFile === "nothing",
    applicationKeptBack: onFile === "kept-back",
  };
}

/**
 * THE PLACE, with the run's seat laid over what was sent and answered. The
 * seat decides once there is one: somebody who left the run or was taken off
 * it reads so whatever their application still says, and a seat in a group
 * that still meets is that group. With no seat, or a seat in no group, the
 * application's answer stands.
 */
export function placeOf(
  sent: SentPlace,
  seat: SeatFact | null,
  groups: ReadonlyMap<string, GroupRef>,
  secondPlace: boolean,
): Place {
  const group = seat && seat.groupId ? (groups.get(seat.groupId) ?? null) : null;
  const base: Place = {
    status: sent.status,
    offeredOn: sent.offeredOn,
    replyBy: sent.replyBy,
    saidYesOn: sent.saidYesOn,
    group: group && seat ? { id: group.id, name: group.name, told: seat.told, ...(seat.groupAnswerBy ? { answerBy: dayOfKey(seat.groupAnswerBy) } : {}) } : null,
    endedOn: sent.endedOn,
    marks: { secondPlace: false, byInvitation: sent.byInvitation, byHand: sent.byHand ? { byUid: sent.byHand.byUid, by: null, on: sent.byHand.on } : null },
    placeWithoutOffer: sent.placeWithoutOffer,
    noApplication: sent.noApplication,
    applicationKeptBack: sent.applicationKeptBack,
  };
  if (seat && (seat.status === "withdrawn" || seat.status === "removed")) {
    base.status = seat.status === "removed" ? "taken-off" : "left";
    base.endedOn = dayOf(seat.leftAt);
  } else if (seat && seat.status === "completed") {
    base.status = "finished";
  } else if (seat && seat.status === "active" && base.group && (sent.status === "offered" || sent.status === "coming")) {
    base.status = "placed";
  }
  base.marks.secondPlace = secondPlace && HOLDING_STATUSES.includes(base.status);
  return base;
}

/** Whether a place is held now. */
export const placeHolds = (place: Pick<Place, "status">): boolean => HOLDING_STATUSES.includes(place.status);

/**
 * WHAT WAS SENT ON AN INTAKE, AND WHAT THE PERSON ANSWERED, read off their
 * own application (`result`, `reply`) and nothing else: the record their own
 * page is drawn from, so the list and the person cannot disagree. Null for
 * anybody sent neither a place nor an invitation, and for a result that
 * cannot be read. It agrees with `holdsAPlace` (`../apply/replyRules.ts`):
 * a reply that cannot be read is no reply, so the place still counts. A
 * record whose result is an invitation is an invitation's, answered or not,
 * and no application (`noApplication`): said here, where it is known, so no
 * screen has to work it out from a status a seat may since have overwritten.
 *
 * A PLACE GIVEN BY HAND (`via: "hand"`) is a place nobody offered and nobody
 * was asked about: it holds from the day it was given (`coming`, with no day
 * they said yes, since they said nothing), with no application on file, and
 * carries who gave it and the day (`byHand`). "I can't make it" gives it back,
 * as it gives back any place.
 */
export function intakeSentPlace(application: Pick<IntakeApplicationDoc, "result" | "reply" | "keptBack"> & Partial<Pick<IntakeApplicationDoc, "via" | "addedByUid">>): SentPlace | null {
  const { result } = application;
  if (!result) return null;
  if (application.via === "hand") {
    if (result.outcome !== "accept") return null;
    const given = dayOf(result.sentAt);
    const hand = {
      offeredOn: given,
      replyBy: null,
      saidYesOn: null,
      endedOn: null,
      byInvitation: false,
      placeWithoutOffer: true,
      noApplication: true,
      applicationKeptBack: false,
      byHand: { byUid: application.addedByUid ?? null, on: given },
    };
    if (application.reply?.answer === "cannot") return { ...hand, status: "gave-back", endedOn: dayOf(application.reply.at) };
    return { ...hand, status: "coming" };
  }
  const offeredOn = dayOf(result.sentAt);
  const answer = application.reply?.answer ?? null;
  const answeredOn = dayOf(application.reply?.at ?? null);
  const sent = {
    offeredOn,
    replyBy: null,
    saidYesOn: null,
    endedOn: null,
    byInvitation: false,
    placeWithoutOffer: false,
    noApplication: result.outcome === "invitation",
    applicationKeptBack: application.keptBack !== null,
  };
  if (result.outcome === "accept") {
    if (answer === "cannot") return { ...sent, status: "gave-back", endedOn: answeredOn };
    if (answer === "coming") return { ...sent, status: "coming", saidYesOn: answeredOn };
    return { ...sent, status: "offered", replyBy: dayOfKey(result.replyBy) };
  }
  if (result.outcome === "invitation") {
    if (answer === "accepted") return { ...sent, status: "coming", saidYesOn: answeredOn, byInvitation: true };
    if (answer === "declined") return { ...sent, status: "declined", endedOn: answeredOn };
    return { ...sent, status: "invited" };
  }
  // A place withdrawn before they answered: offered on the day the place went, ended on the day it was withdrawn.
  if (result.outcome === "withdrawn") {
    return { ...sent, status: "withdrawn", offeredOn: dayOfKey(result.offeredOn), replyBy: dayOfKey(result.replyBy), endedOn: offeredOn };
  }
  return null;
}

/**
 * WHAT WAS SENT ON A COMBINED FORM, AND WHAT THE PERSON ANSWERED, for one row
 * of the People tab's own model (`programmePeople`, which decides the
 * `category`), read off the person's own application with the functions that
 * model asks: `standingOf`, `comingReplyOf` and `gaveBackOn`. The form's day
 * to confirm a place by is the reply-by day of a place not yet said yes to;
 * an invitation carries its own.
 */
export function formSentPlace(
  category: PersonCategory,
  application: ApplicationDoc,
  programmeId: string,
  placeConfirmBy: string | null,
): SentPlace {
  const standing = formStandingOf(application);
  const offeredOn = dayOf(application.freedPlace?.offeredAt ?? application.result?.publishedAt ?? null);
  const sent = { offeredOn, replyBy: null, saidYesOn: null, endedOn: null, byInvitation: false, placeWithoutOffer: false, noApplication: false, applicationKeptBack: false };
  if (category === "invited") return { ...sent, status: "invited", replyBy: dayOfKey(application.invitation?.replyBy) };
  if (category === "gave-back") {
    const released = standing.kind === "released" ? standing : null;
    return {
      ...sent,
      status: released?.how === "no-thanks" ? "declined" : "gave-back",
      endedOn: dayOf(gaveBackOn(application)),
      byInvitation: released?.via === "invitation" && released.how === "cant-make-it",
    };
  }
  const byInvitation = standing.kind === "place" && standing.via === "invitation";
  const reply = comingReplyOf(application, programmeId);
  if (reply.said) return { ...sent, status: "coming", saidYesOn: dayOf(reply.on), byInvitation };
  return { ...sent, status: "offered", replyBy: dayOfKey(placeConfirmBy), byInvitation };
}

/** One stored account, read for this list: its standing, its two names, and its address. */
export function accountFactOf(uid: string, data: Record<string, unknown>): AccountFact {
  const email = typeof data.email === "string" ? data.email.trim() : "";
  return { standing: standingUserOf(uid, data), names: accountNamesOf(data), email: email || null };
}

// ---------------------------------------------------------------------------
// The list
// ---------------------------------------------------------------------------

/** Whether this account still meets the bar of `authority`. An account that is gone meets none. */
function standingOf(accounts: EverybodyFacts["accounts"], uid: string, authority: Authority): RoleStanding {
  const account = accounts.get(uid);
  return account && holdsStanding(account.standing, authority) ? "holds" : "lapsed";
}

/**
 * Whether somebody given a session still runs things on the course: the bar
 * the session is given behind (`runsThingsOn`), asked of what was read. An
 * admin or a committee member; the run's track lead, the lead of the
 * programme that names the run (`runLeadUid`, the door's answer) or a
 * facilitator of one of its groups that still meets, each still standing.
 */
function runsThingsHere(facts: EverybodyFacts, uid: string): boolean {
  const account = facts.accounts.get(uid);
  if (!account) return false;
  if (account.standing.role === "admin" || account.standing.role === "committee") return true;
  if (facts.trackLeadUids.includes(uid) && holdsStanding(account.standing, "courseRuns.trackLeadUids")) return true;
  if (facts.runLeadUid !== null && facts.runLeadUid === uid) return true;
  return facts.groups.some(
    (group) => group.facilitatorUids.includes(uid) && holdsStanding(account.standing, "courseGroups.facilitatorUids"),
  );
}

/** The roles each person holds on the course, by uid, in `ROLE_ORDER`. */
function rolesOf(facts: EverybodyFacts): Map<string, HeldRole[]> {
  const roles = new Map<string, HeldRole[]>();
  const add = (uid: string, role: HeldRole) => {
    if (!uid) return;
    const list = roles.get(uid) ?? [];
    list.push(role);
    roles.set(uid, list);
  };
  if (facts.leadUid) add(facts.leadUid, { kind: "lead", from: "term", standing: standingOf(facts.accounts, facts.leadUid, "admissionRounds.leadUid") });
  // An intake's co-leads lead it as the lead does, each held to the co-leads' bar (the lead's).
  for (const uid of leadsOf({ leadUid: null, coLeadUids: facts.coLeadUids })) {
    if (uid === facts.leadUid) continue;
    add(uid, { kind: "lead", from: "term", standing: standingOf(facts.accounts, uid, "admissionRounds.coLeadUids") });
  }
  for (const uid of new Set(facts.reviewerUids)) {
    add(uid, { kind: "reviewer", from: "term", standing: standingOf(facts.accounts, uid, "admissionRounds.reviewerUids") });
  }
  for (const uid of new Set(facts.trackLeadUids)) {
    add(uid, { kind: "track-lead", from: "run", standing: standingOf(facts.accounts, uid, "courseRuns.trackLeadUids") });
  }
  const facilitating = new Map<string, GroupRef[]>();
  for (const group of facts.groups) {
    for (const uid of new Set(group.facilitatorUids)) {
      if (!uid) continue;
      facilitating.set(uid, [...(facilitating.get(uid) ?? []), { id: group.id, name: group.name }]);
    }
  }
  for (const [uid, groups] of facilitating) {
    add(uid, { kind: "facilitator", from: "groups", groups, standing: standingOf(facts.accounts, uid, "courseGroups.facilitatorUids") });
  }
  const groupName = new Map(facts.groups.map((group) => [group.id, group.name] as const));
  const covering = new Map<string, CoverSession[]>();
  for (const cover of facts.covers) {
    const name = groupName.get(cover.groupId);
    if (name === undefined || !cover.byUid) continue;
    const sessions = covering.get(cover.byUid) ?? [];
    sessions.push({ groupId: cover.groupId, groupName: name, weekNumber: cover.weekNumber, occurrence: cover.occurrence, until: cover.until.toISOString() });
    covering.set(cover.byUid, sessions);
  }
  for (const [uid, sessions] of covering) {
    sessions.sort((a, b) => a.weekNumber - b.weekNumber || a.occurrence - b.occurrence || a.groupName.localeCompare(b.groupName, "en"));
    const stands = standingOf(facts.accounts, uid, "courseAttendance.cover.byUid") === "holds" && runsThingsHere(facts, uid);
    add(uid, { kind: "cover", from: "registers", sessions, standing: stands ? "holds" : "lapsed" });
  }
  for (const participant of facts.participants) {
    add(participant.uid, { kind: "participant", from: "application", place: participant.place });
  }
  for (const list of roles.values()) list.sort((a, b) => ROLE_ORDER.indexOf(a.kind) - ROLE_ORDER.indexOf(b.kind));
  return roles;
}

const holds = (roles: readonly HeldRole[], kind: HeldRole["kind"]) =>
  roles.some((role) => role.kind === kind && role.kind !== "participant" && role.standing === "holds");

const placeIn = (roles: readonly HeldRole[]): Place | null => {
  const role = roles.find((each) => each.kind === "participant");
  return role && role.kind === "participant" ? role.place : null;
};

/**
 * THE FILTERS ONE PERSON IS UNDER. One rule, for the counts and for every
 * screen's list:
 *
 *  - Everybody: anybody holding a role on the course (a lapsed one does
 *    not count: the person is listed, marked lapsed, under no filter), an
 *    admin, and a participant who holds a place, has been offered one or has
 *    left. Not somebody who gave a place back or said no to an invitation:
 *    they are listed under `gave-back` alone.
 *  - Participants and Coming: a place said yes to, placed or finished.
 *  - Facilitators, Reviewers, Leads: the role, while it holds.
 *  - Offered: a place or an invitation not answered yet.
 *  - Left: left the run, or taken off it.
 */
export function filtersOf(roles: readonly HeldRole[], isAdmin: boolean): FilterKey[] {
  const place = placeIn(roles);
  const status = place?.status ?? null;
  const staff = roles.some((role) => role.kind !== "participant" && role.standing === "holds");
  const gone = status === "gave-back" || status === "declined";
  // A place withdrawn before it was answered is in no filter: not Everybody, and not the people who gave one back.
  const ended = gone || status === "withdrawn";
  const out: FilterKey[] = [];
  if (isAdmin || staff || (place !== null && !ended)) out.push("everybody");
  if (status === "coming" || status === "placed" || status === "finished") out.push("participants");
  if (holds(roles, "facilitator")) out.push("facilitators");
  if (holds(roles, "reviewer")) out.push("reviewers");
  if (holds(roles, "lead")) out.push("leads");
  if (isAdmin) out.push("admins");
  if (status === "offered" || status === "invited") out.push("offered");
  if (status === "coming" || status === "placed" || status === "finished") out.push("coming");
  if (status === "left" || status === "taken-off") out.push("left");
  if (gone) out.push("gave-back");
  return out;
}

/** Where each place comes among the people taking the course: in a group first (by group), then by where it stands. */
const PLACE_RANK: Record<PlaceStatus, number> = {
  placed: 100,
  finished: 100,
  coming: 300,
  offered: 400,
  invited: 400,
  left: 500,
  "taken-off": 500,
  "gave-back": 600,
  declined: 600,
  withdrawn: 600,
};

/** Where a person comes in the list: who runs the course first, then the people taking it by where their place stands. */
function rankOf(roles: readonly HeldRole[], groupAt: ReadonlyMap<string, number>): number {
  if (roles.some((role) => role.kind === "lead")) return 0;
  if (roles.some((role) => role.kind === "reviewer")) return 1;
  if (roles.some((role) => role.kind === "track-lead" || role.kind === "cover")) return 2;
  if (roles.some((role) => role.kind === "facilitator")) return 3;
  const place = placeIn(roles);
  if (!place) return 9;
  const rank = PLACE_RANK[place.status];
  return rank === 100 ? rank + (place.group ? (groupAt.get(place.group.id) ?? 99) : 99) : rank;
}

/** What the list calls somebody whose account is gone, or holds no name, when no record names them either. */
export const FALLBACK_NAME = "NAISI member";

/**
 * THE NAME ONE READER SEES FOR ONE ACCOUNT, by the one rule (`nameForViewer`,
 * for the reader's role), or `fallback` for an account that is gone. Every
 * name the list and the hub's holders carry is decided here.
 */
export function nameSeenBy(viewer: { role: string }, account: AccountFact | undefined, fallback: string): string {
  return account ? nameForViewer(viewer, account.names, fallback) : fallback;
}

/**
 * THE LIST, for one reader the gate let through (`reader`), with that
 * reader's role deciding which name each person is drawn by. Pure.
 */
export function everybodyView(facts: EverybodyFacts, reader: { kind: EverybodyReader; role: string }): EverybodyView {
  const roles = rolesOf(facts);
  // Who gave a place by hand, by the name this reader is shown; null for an account that is gone. A copy: the
  // facts are never changed.
  for (const [uid, held] of roles) {
    roles.set(
      uid,
      held.map((role) => {
        const byHand = role.kind === "participant" ? role.place.marks.byHand : null;
        if (role.kind !== "participant" || !byHand) return role;
        const account = byHand.byUid ? facts.accounts.get(byHand.byUid) : undefined;
        const by = account ? nameSeenBy({ role: reader.role }, account, FALLBACK_NAME) : null;
        return { ...role, place: { ...role.place, marks: { ...role.place.marks, byHand: { ...byHand, by } } } };
      }),
    );
  }
  const admins = new Set(facts.adminUids.filter(Boolean));
  const recordName = new Map(facts.participants.map((participant) => [participant.uid, participant.nameOnRecord] as const));
  const addresses = ADDRESSES_SHOWN_TO.includes(reader.kind);
  const viewer = { role: reader.role };
  const nameOf = (uid: string) => nameSeenBy(viewer, facts.accounts.get(uid), recordName.get(uid)?.trim() || FALLBACK_NAME);
  const emailOf = (uid: string) => (addresses ? (facts.accounts.get(uid)?.email ?? null) : null);
  const groupAt = new Map(facts.groups.map((group, at) => [group.id, at] as const));

  const people: (PersonOnCourse & { rank: number })[] = [];
  for (const [uid, held] of roles) {
    const isAdmin = admins.has(uid);
    people.push({ uid, name: nameOf(uid), email: emailOf(uid), isAdmin, roles: held, filters: filtersOf(held, isAdmin), rank: rankOf(held, groupAt) });
  }
  people.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));

  const adminList: AdminOnSite[] = [...admins]
    .map((uid) => ({ uid, name: nameOf(uid), email: emailOf(uid) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));

  const counts = Object.fromEntries([...ROLE_FILTERS, ...STATUS_FILTERS].map((key) => [key, 0])) as Record<FilterKey, number>;
  for (const person of people) for (const key of person.filters) counts[key] += 1;
  // An admin with no role on the course is in Everybody and Admins, once. Everybody counts the site admins
  // because the People list's own total does; Participants, the number taking the course, counts none of them.
  for (const uid of admins) {
    if (roles.has(uid)) continue;
    counts.everybody += 1;
    counts.admins += 1;
  }

  return {
    termId: facts.termId,
    intakeId: facts.intakeId,
    termKind: facts.termKind,
    courseName: facts.courseName,
    reader: reader.kind,
    runId: facts.runId,
    people: people.map(({ rank: _rank, ...person }) => person),
    admins: adminList,
    counts,
  };
}

// ---------------------------------------------------------------------------
// The narrow answer the course hub reads
// ---------------------------------------------------------------------------

/** One holder's seat on the run: the group it is in (null: not placed yet), and whether Publish has told them. */
export type HubSeat = { groupId: string | null; told: boolean };

/**
 * WHO HOLDS A PLACE, AND WHERE EACH ONE SITS: what the hub's screens ask of
 * a combined form through `listPlaceHolders`, in that shape (`holders`, by
 * name, the way `placeHoldersOn` sorts them), with each holder's seat on the
 * run beside it. Only holders have a seat here, and only one still on the
 * run: it carries no seat status, so a screen that must tell somebody who
 * left from somebody not placed yet reads the run's seats itself.
 */
export type HubPlaces = {
  holders: PlaceHolder[];
  seats: Map<string, HubSeat>;
};

const byName = (a: PlaceHolder, b: PlaceHolder) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid);

/** The holders among these participants, by the name on their record, sorted as `placeHoldersOn` sorts. */
export function holdersOf(participants: readonly ParticipantFact[]): PlaceHolder[] {
  return participants
    .filter((participant) => placeHolds(participant.place))
    .map((participant) => ({ uid: participant.uid, name: participant.nameOnRecord }))
    .sort(byName);
}
