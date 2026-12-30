import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { slotWords } from "@/lib/courses/sessionChange/words";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { courseEnrolmentId, groupAnswerAsked, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import type { SessionUser } from "@/lib/firebase/session";
import { staffNamesFor } from "@/lib/names/load";
import { isId } from "../../keys";
import { canDecide, roleOnIntake } from "../access";
import { isReviewable, type IntakeApplicationDoc } from "../apply/model";
import { meetingWhen } from "../apply/outcome";
import { isIdPart } from "../collections";
import type { IntakeDecisionDoc } from "../review/decision";
import type { IntakeReviewDoc } from "../review/model";
import { applicationScoreOf, formatScore, reviewSections } from "../review/shape";
import { countsOfWorld, type ApplicationsCounts } from "../review/applicationsCounts";
import { joinsByInvitation, loadWorld, readRoleOnIntake } from "../review/world";
import {
  COURSE_REVIEW_PILL,
  DECISION_PILL,
  GIVEN_BY_HAND,
  GROUP_PILL,
  PLACE_PILL,
  courseReviewStandsOf,
  decisionStandsOf,
  groupStandsOf,
  placeStandsOf,
  timingsBy,
  type CourseReviewStands,
  type GroupFacts,
  type DecisionStands,
  type GroupStands,
  type PillTone,
  type PlaceStands,
} from "./offerStands";
import {
  IN_READY_TO_SEND,
  OFFER_COLUMNS,
  appliedOn,
  declinedOnLine,
  decidedNoEmail,
  earlyDecision,
  endedLine,
  invitedOn,
  offersHead,
  onTheWaitingList,
  readAndAverage,
  replyByLine,
  toldGroupLine,
  toldOn,
  wasDueLine,
  type OfferColumn,
} from "./offersWords";
import { countPlaces } from "./places";
import { addedOn } from "../byHand/words";
import { interviewIsOpen, pendingOutcome, waitingListOrder } from "./state";
import { namesFor } from "../../editor/people";
import { NO_NAME } from "../review/project";
import { namedBy } from "./chaseHistory";
import { readWaiting } from "./chaseRead";
import { groupAskViewsOf } from "./groupAsks";
import { openGroupAsksOn } from "../apply/groupAskStore";
import { fromGroup } from "../apply/groupAskWords";
import { withdrawnByLine } from "./chaseWords";
import { offersChaseOf, type OffersChaseView } from "./offersChase";
import { groupEmailUntested } from "./groupChase";
import { PLACE_KEPT, daysNoAnswer } from "./groupChaseWords";
import { groupAskedFrom, readGroupRecords } from "./groupRemind";
import { groupDaysPast } from "./groupWaiting";

/**
 * THE OFFERS VIEW OF ONE INTAKE: everybody whose application the committee
 * reads, a row a person, with the four pills in their one order (Course
 * review, Decision, Place, Group), the line under each name, the head's
 * sentence, the filters, and the waiting list under the table, in its order.
 * Server-rendered, and worked out here: the screen draws what it is handed
 * and chooses which rows to draw.
 *
 * WHO. The intake's deciders alone: an admin, or its lead, never on their own
 * application (`canDecide` leaves it out). Asked in this order, before
 * anything of the intake's applications is read: a view-as session is
 * refused first (nothing is read); a course people join by invitation takes
 * no applications (its term, one document); then the caller's role from the
 * term alone (one document). The intake's reviewer is answered
 * `reviewer` and nothing else; anybody else, a programme of a combined form
 * and an intake that is not there are answered `none`, the one answer.
 *
 * WHAT IS READ. One read of the intake (`loadWorld`: its term and run, its
 * settings, every application, review and decision, the term's rankings),
 * London's today, and the row of views' To review number, the copy the menu
 * keeps for a minute (`reviewCountFor`). The places are counted over the
 * applications that read holds, with the one rule every count of places asks
 * (`countPlaces`), so nothing is read twice. The Group pill's day is the one
 * each person's own place promised them (`result.groupsBy`), never the run's
 * day as it is now, so the run is not asked for it. Once a group is told, the
 * pill names it: the seats of those holding a place on the course the intake
 * names, by id in one read, and their groups by id in one more. Only when a place staff
 * ended is on the page: the names of whoever recorded each, one read of those
 * accounts (`staffNamesFor`, as this reader may see them). Then, for Needs you
 * and its buttons (`./offersChase.ts`): the chase records of the offers
 * waiting for an answer, by id, in one read; the names of whoever chased or
 * withdrew one, in one read; and, only when somebody could be reminded, one
 * range read of the email log over the last 72 hours, of which nothing leaves
 * but who each window of "Remind everyone" reaches.
 *
 * WHAT IS HANDED ON. Names, the words of each pill and its line, an
 * application page's address under the intake's own, and numbers. Never an
 * address, an answer, a review's words, a score but the waiting list's
 * average, a reply's reason or anything kept apart, and nothing of the email
 * log but who a reminder would reach. Nothing is written: the buttons press
 * the deciding routes.
 */

/** A pill as the screen draws it: the kit's tone, its words, the line under it, and whether that line is said strongly. */
export type OfferPill = {
  state: string;
  label: string;
  tone: "neutral" | "warning" | "success" | "danger";
  line: string | null;
  strong: boolean;
  /** A second line under the first: the campus of a group they were told. */
  sub?: string | null;
  /**
   * A line ABOVE the first, said strongly: on the Group pill, "{n} days past the day to answer" once the day to answer about
   * their group by has passed. Drawn by the Offers table alone, the one reader of this pill.
   */
  lead?: string | null;
};

export type OfferRow = {
  uid: string;
  name: string;
  /** Their application's page, where the decide panel is. */
  href: string;
  /** The line under the name. */
  line: string;
  pills: Record<OfferColumn, OfferPill>;
};

export type OffersFilter = { key: OfferColumn; label: string; options: { value: string; label: string }[] };

export type WaitingRow = { uid: string; name: string; position: number; read: string; href: string };

export type OffersView = {
  head: string;
  /** In the order "what needs you first". */
  rows: OfferRow[];
  filters: OffersFilter[];
  /** The waiting list, in its order, first first. */
  waiting: WaitingRow[];
  /** The row of views' numbers, Offers' own among them: how many lines Needs you has. */
  counts: ApplicationsCounts & { offers: number | null };
  /** Needs you, its dialogs and Remind everyone (`./offersChase.ts`). */
  chase: OffersChaseView;
  /** The intake's deciding routes, which the buttons press: `/api/admissions/forms/{term}/programmes/{intake}/decide`. */
  api: string;
};

export type OffersOutcome = { status: "ok"; view: OffersView } | { status: "reviewer" } | { status: "none" };

const TONE: Record<PillTone, OfferPill["tone"]> = { grey: "neutral", amber: "warning", green: "success", red: "danger" };

/** A civil date as a short day ("Tue 26 Jan" form), or null. */
const civilDay = (key: string | null): string | null => (key ? (formatRunStartShort(key) ?? null) : null);
const dayOf = (at: Date | null): string | null => (at ? londonDayLabel(at) : null);

function reviewPill(stands: CourseReviewStands): OfferPill {
  return { state: stands.state, label: COURSE_REVIEW_PILL[stands.state], tone: TONE[stands.tone], line: null, strong: false };
}

function decisionPill(stands: DecisionStands): OfferPill {
  const line = stands.state === "interview" && stands.at ? meetingWhen(stands.at) : null;
  return { state: stands.state, label: DECISION_PILL[stands.state], tone: TONE[stands.tone], line, strong: false };
}

/**
 * `nameOf`: the name of whoever recorded a place staff ended, as this reader sees it, or null. `withdrawnBy`: the name
 * of whoever withdrew an offer, or null.
 */
function placePill(stands: PlaceStands, nameOf: (uid: string | null) => string | null, withdrawnBy: string | null): OfferPill {
  let line: string | null = null;
  let strong = false;
  // Withdrawn: who did it, by the name staff see for each other, and the day.
  if (stands.state === "withdrawn") line = withdrawnByLine(withdrawnBy ?? NO_NAME, stands.on ? londonDayLabel(stands.on) : null);
  else if (stands.state === "emailed" && stands.replyBy) {
    const day = civilDay(stands.replyBy) ?? stands.replyBy;
    line = stands.pastReplyBy ? wasDueLine(day) : replyByLine(day);
    strong = stands.pastReplyBy;
  } else if (stands.state === "declined" && stands.on) {
    line = declinedOnLine(londonDayLabel(stands.on));
  } else if (stands.state === "left" || stands.state === "taken-off") {
    line = endedLine(stands.state, nameOf(stands.byUid), dayOf(stands.on));
  }
  return { state: stands.state, label: PLACE_PILL[stands.state], tone: TONE[stands.tone], line, strong };
}

function groupPill(stands: GroupStands): OfferPill {
  if ("offered" in stands) {
    // An offer that names a group, not answered yet: the group as its send named it, and its campus on the next line.
    const { offered } = stands;
    const line = toldGroupLine(offered.name, offered.when.replace(/, /, " "));
    return { state: stands.state, label: GROUP_PILL[stands.state], tone: TONE[stands.tone], line, strong: false, sub: offered.campus };
  }
  if (stands.state === "asking") {
    // Asked for a different group: "From {group}", and its campus on the next line.
    const { group } = stands;
    return { state: stands.state, label: GROUP_PILL[stands.state], tone: TONE[stands.tone], line: fromGroup(group.name), strong: false, sub: group.campus ? CAMPUS_LABEL[group.campus] : null };
  }
  if (stands.state !== "not-told") {
    // The group they were told, as the board names it ("{group}, {weekdays} {start}"), and its campus on the next line.
    const { group } = stands;
    const line = toldGroupLine(group.name, slotWords(group.weekday, group.startTimeLocal));
    return { state: stands.state, label: GROUP_PILL[stands.state], tone: TONE[stands.tone], line, strong: false, sub: group.campus ? CAMPUS_LABEL[group.campus] : null };
  }
  const day = civilDay(stands.promisedBy);
  return { state: stands.state, label: GROUP_PILL[stands.state], tone: TONE[stands.tone], line: day ? timingsBy(day) : null, strong: false };
}

/**
 * THE GROUP EACH PERSON HOLDING A PLACE WAS TOLD, from their seat on the
 * intake's course: by id, in one read, and their groups by id in one more,
 * only for those holding a place on a course the intake names. A seat that
 * is active, in a group and told answers with that group and whether they
 * were asked to accept it and have not; any other answers nothing.
 */
async function toldGroupsOf(
  db: Firestore,
  runId: string | null,
  uids: readonly string[],
  asking: ReadonlySet<string>,
  /** Filled with each seat read that answered with its group: what a group answer's chase reads of it, with no read more. */
  seatsRead?: Map<string, CourseEnrolmentDoc>,
): Promise<Map<string, NonNullable<GroupFacts["told"]>>> {
  const out = new Map<string, NonNullable<GroupFacts["told"]>>();
  const ids = uids.filter((uid) => isIdPart(uid));
  if (!runId || !isId(runId) || ids.length === 0) return out;
  const seats = (await db.getAll(...ids.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)))))
    .filter((snap) => snap.exists)
    .map((snap) => normalizeCourseEnrolment(snap.id, snap.data() ?? {}))
    .filter((seat) => seat.runId === runId && seat.status === "active" && seat.groupId !== null && isId(seat.groupId) && placementIsTold(seat));
  const groupIds = [...new Set(seats.map((seat) => seat.groupId as string))];
  if (groupIds.length === 0) return out;
  const groups = new Map(
    (await db.getAll(...groupIds.map((id) => db.collection("courseGroups").doc(id))))
      .filter((snap) => snap.exists)
      .map((snap) => normalizeCourseGroup(snap.id, snap.data() ?? {}))
      .filter((group) => group.runId === runId)
      .map((group) => [group.id, group] as const),
  );
  for (const seat of seats) {
    const group = groups.get(seat.groupId as string);
    if (!group || !ids.includes(seat.uid)) continue;
    seatsRead?.set(seat.uid, seat);
    out.set(seat.uid, {
      asked: groupAnswerAsked(seat),
      asking: asking.has(seat.uid),
      group: { name: group.name.trim() || "A group with no name", weekday: group.session.weekday, startTimeLocal: group.session.startTimeLocal, campus: group.campus },
    });
  }
  return out;
}

/** The moment of the last send, or null. */
function lastSentAt(decision: IntakeDecisionDoc | null): Date | null {
  return decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1].at : null;
}

/** The line under a name, in the first of these that is true. */
function nameLine(app: IntakeApplicationDoc, decision: IntakeDecisionDoc | null, stands: DecisionStands, waitingAt: number | null): string {
  if (app.via === "hand") return addedOn(dayOf(app.result?.sentAt ?? null));
  // A place (or an invitation) was sent: every place is sent before the groups are made for now.
  if (app.result && (app.result.outcome === "accept" || app.result.outcome === "invitation")) return earlyDecision(dayOf(app.result.sentAt));
  // A place withdrawn before it was answered was an early decision too: the day it was offered.
  if (app.result && app.result.outcome === "withdrawn") return earlyDecision(civilDay(app.result.offeredOn));
  if (decision && !decision.unreadable && pendingOutcome(decision) !== null) return IN_READY_TO_SEND;
  if (waitingAt !== null) return onTheWaitingList(waitingAt);
  if (decision && interviewIsOpen(decision)) return invitedOn(dayOf(decision.interview.invitedAt ?? lastSentAt(decision)));
  if (stands.state === "turned-down" && stands.sent) {
    const on = dayOf(lastSentAt(decision) ?? app.result?.sentAt ?? null);
    return stands.emailed ? toldOn(on) : decidedNoEmail(on);
  }
  return appliedOn(dayOf(app.sentAt));
}

type Ordered = { row: OfferRow; key: (number | string)[] };

/**
 * Where a row stands in "what needs you first", as a list compared item by item:
 *
 *  0. past the day to reply by, with no answer, the earliest due first;
 *  1. emailed a place and not answered, the earliest day to reply by first (none set last);
 *  2. decided and waiting in Ready to send, the earliest decided first;
 *  3. an interview still open (the soonest first), then the waiting list (in its order);
 *  4. nothing decided, the earliest sent first;
 *  5. accepted their place, the earliest answer first;
 *  6. declined their place, a place staff ended (left or taken off), had it withdrawn, or turned down.
 *
 * Then by name, then by account id, so the order never changes between reads.
 */
function orderKey(
  place: PlaceStands,
  stands: DecisionStands,
  decision: IntakeDecisionDoc | null,
  app: IntakeApplicationDoc,
  waitingAt: number | null,
): (number | string)[] {
  const time = (at: Date | null | undefined) => (at ? at.getTime() : Number.MAX_SAFE_INTEGER);
  if (place.state === "emailed" && place.pastReplyBy) return [0, place.replyBy ?? "", 0];
  if (place.state === "emailed") return [1, place.replyBy ?? "9999-99-99", time(place.sentAt)];
  if (decision && !decision.unreadable && pendingOutcome(decision) !== null) return [2, "", time(decision.decidedAt)];
  if (stands.state === "interview" && stands.sent) return [3, "0", time(stands.at)];
  if (waitingAt !== null) return [3, "1", waitingAt];
  if (place.state === "accepted") return [5, "", time(place.on)];
  if (place.state === "declined" || place.state === "left" || place.state === "taken-off" || place.state === "withdrawn" || stands.state === "turned-down") {
    return [
      6,
      "",
      time(place.state === "declined" || place.state === "left" || place.state === "taken-off" || place.state === "withdrawn" ? place.on : lastSentAt(decision)),
    ];
  }
  return [4, "", time(app.sentAt)];
}

function compareKeys(a: (number | string)[], b: (number | string)[]): number {
  for (let at = 0; at < Math.max(a.length, b.length); at += 1) {
    const x = a[at];
    const y = b[at];
    if (x === y) continue;
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** Whether the session in hand is an admin viewing the site as somebody: refused before anything is read. */
async function viewingAs(user: SessionUser): Promise<boolean> {
  return markerIsLive(await getImpersonator(), user.uid);
}

export async function loadOffersView(db: Firestore, user: SessionUser, termId: string, intakeId: string, now: Date = new Date()): Promise<OffersOutcome> {
  if (!isId(termId) || !isIdPart(intakeId)) return { status: "none" };
  if (await viewingAs(user)) return { status: "none" };
  // A course people join by invitation takes no applications: it has no offers to show.
  if (await joinsByInvitation(db, termId, intakeId)) return { status: "none" };
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  const opened = await readRoleOnIntake(db, user, termId, intakeId);
  if (!opened) return { status: "none" };
  if (opened.role === "reviewer") return { status: "reviewer" };
  const world = await loadWorld(db, termId, intakeId, now);
  if (!world) return { status: "none" };
  const role = roleOnIntake(user, world.access);
  if (role !== "admin" && role !== "lead") return role === "reviewer" ? { status: "reviewer" } : { status: "none" };

  const entry = world.context.entry;
  const counts = await countsOfWorld(user, world);
  const todayKey = londonDateKey(now);
  const sections = reviewSections(world.context.sets, intakeId);
  const base = `/admin/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}`;
  const pageOf = (uid: string) => `${base}/review/applications/${encodeURIComponent(uid)}`;

  // Every application the committee reads, and every place given by hand (no application: never reviewed), the
  // caller's own left out.
  const mine = world.applications.filter(
    (app) => (isReviewable(app) || app.via === "hand") && canDecide(user, world.access, { termId, intakeId, uid: app.uid }),
  );
  const reviewsOf = new Map<string, IntakeReviewDoc[]>();
  for (const review of world.reviews) reviewsOf.set(review.applicantUid, [...(reviewsOf.get(review.applicantUid) ?? []), review]);
  const decisionOf = (uid: string) => world.decisions.get(uid) ?? null;

  // The waiting list, in its order: the time each was told, earliest first.
  const waitingList = waitingListOrder(mine.map((app) => ({ uid: app.uid, app, decision: decisionOf(app.uid) })));
  const position = new Map(waitingList.map((each, at) => [each.uid, at + 1]));

  // Who recorded each place staff ended, by name as this reader may see it: read only when there is one.
  const places = new Map(mine.map((app) => [app.uid, placeStandsOf(app, todayKey)] as const));
  const enders = [...places.values()].flatMap((place) => ((place.state === "left" || place.state === "taken-off") && place.byUid ? [place.byUid] : []));
  const names: ReadonlyMap<string, { name: string }> = enders.length > 0 ? await staffNamesFor(db, enders, user) : new Map();
  const nameOf = (uid: string | null) => (uid ? (names.get(uid)?.name ?? null) : null);

  // Offers waiting for an answer, with their chase records (by id), and the names of who chased or withdrew one.
  const waiting = await readWaiting(db, user, world);
  const withdrawnBy = new Map<string, string>();
  for (const app of mine) {
    const decision = decisionOf(app.uid);
    const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
    if (app.result?.outcome === "withdrawn" && last?.outcome === "withdrawn" && last.byUid) withdrawnBy.set(app.uid, last.byUid);
  }
  // The group each person holding a place was told, from their seat on the course the intake names.
  const holding = mine.filter((app) => places.get(app.uid)?.state === "accepted").map((app) => app.uid);
  // Their asks for a different group, while open: one read of the run's asks, and their seats by id.
  const asks = await openGroupAsksOn(db, entry.runId ?? null, holding);
  const seatsRead = new Map<string, CourseEnrolmentDoc>();
  const toldGroups = await toldGroupsOf(db, entry.runId ?? null, holding, new Set(asks.keys()), seatsRead);
  // Asked to accept their group and not answered (`groupAskedFrom`), from the seats just read; an ask open says so.
  // Only those with none open wait (the flag, Needs you, Remind). Their group emails' records, by id in one read.
  const groupAsked = await readGroupRecords(
    db,
    entry.runId ?? null,
    mine.flatMap((app) => {
      const each = groupAskedFrom(app, seatsRead.get(app.uid) ?? null, asks.has(app.uid));
      return each ? [each] : [];
    }),
  );
  const groupWaits = new Map(groupAsked.filter((each) => !each.asking).map((each) => [each.app.uid, each] as const));
  const chaseNames = await namesFor(db, [
    ...waiting.flatMap((each) => namedBy(each.record)),
    ...withdrawnBy.values(),
    ...groupAsked.flatMap((each) => namedBy(each.record)),
  ]);

  const ordered: Ordered[] = mine.map((app) => {
    const decision = decisionOf(app.uid);
    const reviews = reviewsOf.get(app.uid) ?? [];
    const decided = app.via === "hand" ? GIVEN_BY_HAND : decisionStandsOf(decision);
    const place = places.get(app.uid) ?? placeStandsOf(app, todayKey);
    // The day this person's own place promised them their group by, as their email and their page say it.
    const group = groupStandsOf({ place, promisedBy: app.result?.groupsBy ?? null, told: toldGroups.get(app.uid) ?? null, offered: app.result?.group ?? null });
    const waitingAt = position.get(app.uid) ?? null;
    const row: OfferRow = {
      uid: app.uid,
      name: app.displayName,
      // A place given by hand has no application to open: its row opens the person's page on the course.
      href: app.via === "hand" ? `${base}/people/${encodeURIComponent(app.uid)}` : pageOf(app.uid),
      line: nameLine(app, decision, decided, waitingAt),
      pills: {
        review: reviewPill(courseReviewStandsOf(reviews)),
        decision: decisionPill(decided),
        place: placePill(place, nameOf, chaseNames.get(withdrawnBy.get(app.uid) ?? "") ?? null),
        group: groupPill(group),
      },
    };
    // Waiting for their group answer: they keep the place ("Place kept"), and once their day has passed, how long.
    const waitsForGroup = groupWaits.get(app.uid);
    if (waitsForGroup) {
      row.pills.place = { ...row.pills.place, line: PLACE_KEPT };
      const past = groupDaysPast(waitsForGroup.replyBy, todayKey);
      if (past !== null) row.pills.group = { ...row.pills.group, lead: daysNoAnswer(past) };
    }
    return { row, key: [...orderKey(place, decided, decision, app, waitingAt), app.displayName.toLocaleLowerCase("en-GB"), app.uid] };
  });
  ordered.sort((a, b) => compareKeys(a.key, b.key));
  const rows = ordered.map((each) => each.row);

  // The head: who has not answered about their place, and the places left counting those waiting in Ready to send.
  // The places left are one number for every reader: every place held and every place waiting to be sent, the reader's
  // own included. Only the number said ready to send is the reader's own Ready to send's, never their own application,
  // as the row beside it counts.
  const unanswered = rows.filter((row) => row.pills.place.state === "emailed").length;
  const held = countPlaces(entry.places, world.applications, { termId, intakeId }).held;
  const placeWaits = (app: IntakeApplicationDoc) => isReviewable(app) && pendingOutcome(decisionOf(app.uid)) === "accept";
  const ready = mine.filter(placeWaits).length;
  const left = entry.places === null ? null : entry.places - held - world.applications.filter(placeWaits).length;
  const head = offersHead(unanswered, left === null ? null : { left, ready });

  // Each filter lists its pill's states, in the order of the pill's own words.
  const filters: OffersFilter[] = OFFER_COLUMNS.map(({ key, label }) => {
    const words: Record<string, string> = key === "review" ? COURSE_REVIEW_PILL : key === "decision" ? DECISION_PILL : key === "place" ? PLACE_PILL : GROUP_PILL;
    return { key, label, options: Object.entries(words).map(([value, word]) => ({ value, label: word })) };
  });

  const waitingRows: WaitingRow[] = waitingList.map((each, at) => {
    const reviews = (reviewsOf.get(each.uid) ?? []).filter((review) => review.submittedAt !== null);
    const score = applicationScoreOf(reviews, sections);
    return {
      uid: each.uid,
      name: each.app.displayName,
      position: at + 1,
      read: readAndAverage(reviews.length, score === null ? null : formatScore(score)),
      href: pageOf(each.uid),
    };
  });

  const askViews = await groupAskViewsOf(db, {
    asks,
    names: new Map(mine.map((app) => [app.uid, app.displayName] as const)),
    runId: entry.runId ?? null,
    termId,
    intakeId,
    now,
  });
  const chase = await offersChaseOf(db, {
    waiting,
    asks: askViews,
    names: chaseNames,
    admin: role === "admin",
    course: entry.name,
    settings: world.settings,
    // A place withdrawn goes back to those left: said as a count only while one is left to count from.
    placesLeft: left !== null && left >= 0 ? left : null,
    waitingFirst: waitingList.length > 0 ? waitingList[0].app.displayName.trim() || null : null,
    now,
    groups: groupAsked,
    // One read, by id, only while somebody waits for their group answer.
    groupUntested: groupWaits.size > 0 ? await groupEmailUntested(db, entry.runId ?? null) : null,
  });
  const api = `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/decide`;
  return {
    status: "ok",
    view: { head, rows, filters, waiting: waitingRows, counts: { ...counts, offers: chase.lines.length > 0 ? chase.lines.length : null }, chase, api },
  };
}
