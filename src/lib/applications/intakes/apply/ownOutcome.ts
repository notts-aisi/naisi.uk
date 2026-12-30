import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { isId } from "../../keys";
import { loadApplyContext, readerOf } from "./context";
import type { IntakeApplicationDoc } from "./model";
import { mailingListPath } from "@/features/courses/perCourse/applyState";
import { courseApplicationId } from "@/lib/firestore/courseApplications";
import { bookingLinkTarget, meetingWhen, readResult, withdrawnOfferSaid, type ReplyAnswer } from "./outcome";
import { placeByDay } from "./offerDays";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { freeConfirmPath, offersTheWayIn, type PlacingSeat } from "./placing";
import { sentLabelOf } from "./view";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { londonDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { placementWhere } from "@/lib/courses/placementEmail";
import { meetingFromOf } from "@/lib/courses/sessions";
import { groupAnswerWhen } from "@/lib/courses/sendGroups/answerEmail";
import { groupAnswerStateOf, groupWhereOf, type GroupBox, type GroupShown } from "./groupAnswer";
import type { OfferGroup } from "./outcome";
import { movedByAsk, ownOpenGroupAsk } from "./groupAskStore";
import { goByNameOf } from "@/lib/names/staffName";
import { groupFactsOf } from "../byHand/groupFacts";
import { addedSentences } from "../byHand/words";

/**
 * WHAT A PERSON IS TOLD ABOUT THEIR OWN APPLICATION, once something has been
 * sent: the card their application's page draws.
 *
 * It reads the person's OWN record (the `result` a send wrote and the `reply`
 * they gave, both through the fail-closed readers in `./outcome.ts`) and, for a
 * suggestion, the other intake's term and switch, live; for a place, whether
 * they hold a seat in a group they have been told about; and, once a place or
 * an invitation is said yes to, whether the run's groups have gone out, for
 * the way to "Is this still when you're free?". It reads nothing the committee wrote, so
 * `tests/applications-boundary.test.mjs` lets the page import it: what a place
 * promised is copied onto the person's own result when it is sent. A `result`
 * that cannot be read gives NO card.
 *
 * Every field is written out here, one by one: what leaves this file is what
 * the screens may be handed as props, and nothing else of the record does.
 */

/** What the person said, and the day, ready to be put in a sentence. */
export type ReplySaid = {
  answer: ReplyAnswer;
  label: string | null;
  /** The same day as the site says a day in London ("Thu 21 Jan"), for a place's card; null with no day on record. */
  on: string | null;
  /**
   * For "cannot": whether the person's place was really given back (their row
   * on the run is closed), so the card says so only when it is true. Null for
   * every other answer.
   */
  placeGone: boolean | null;
};

/** What the suggested course's button is, read live. */
export type SuggestedCourse = {
  name: string;
  /**
   * `apply`: it takes applications; `tell-me`: not open yet; `next`: no longer
   * taking them; `invited`: it is by invitation and the person's invitation is
   * on its own page; `none`: by invitation and there is nothing of theirs there.
   */
  action: "apply" | "tell-me" | "next" | "invited" | "none";
  /** Where the button goes, or null for `none`. */
  href: string | null;
};

/**
 * An interview's day and time as the site says them in London ("Tue 26 Jan,
 * 2pm"), how it is held, and where: the place as the decider typed it, or the
 * link with where it goes.
 */
export type MeetingShown = {
  when: string;
  mode: "in-person" | "remote";
  place: string;
  link: { text: string; href: string; host: string } | null;
};

/**
 * A place, offered before the groups are made: the first name on the person's application, and the days as the site
 * says them in London. `week1` is when the course starts ("Mon 15 Feb"), null with no first day set; `groupsBy` is the
 * day their group's day, time and campus will be confirmed by, as THEIR place promised it (kept on their own result
 * when it was sent), null when it promised none or once that day has gone; `replyBy` is the day to answer by that was
 * sent with the place, null when it asked for none or once that day has gone (nothing lapses: both choices stay, and
 * the page asks as it does with no day). `inAGroup` is true once they hold a seat in one of the run's groups (staff
 * placed them) and Publish has told them about it: the page then promises no group "by email". `checkFree` is the
 * address of the page that asks whether their week is still right, once they have accepted, exactly while that page
 * opens for them (`offersTheWayIn`); null otherwise.
 */
export type OfferShown = {
  firstName: string;
  week1: string | null;
  groupsBy: string | null;
  replyBy: string | null;
  inAGroup: boolean;
  checkFree: string | null;
};

/**
 * A PLACE THAT NAMES A GROUP, not answered yet, as the person's page draws it: the group as the offer named it (its box,
 * with no facilitator's name: they are shown once the person accepts), the group's id the yes posts back, and whether
 * "I’d like a different group" is offered (another group of the course still meets). That choice only opens the page
 * that asks which groups: nothing is accepted until its ask is sent.
 */
export type OfferedShown = {
  groupId: string;
  box: GroupBox;
  different: boolean;
  /**
   * The group the offer named no longer meets (closed, gone, or not the run's): the page says so in place of the box
   * and the choices (`OFFER_GROUP_GONE`), and offers Decline alone, which still gives the place back.
   */
  gone: boolean;
};

/**
 * `ended` on a place's card: the first sentence of the email the person was sent when staff ended their place
 * (`placeEnded`), word for word, or null while the place stands; a place that ended by their own leave (`leaveRun`)
 * says the same words as one staff recorded as left, though its email was the leave's own. With it the card offers
 * nothing to answer, promises no group, and carries no way to the page that asks when they are free (`checkFree` is
 * null): the ended place wins.
 */
export type OutcomeCard =
  /**
   * `group`: once Send groups has asked them to accept the group their seat is in (and while they hold the place they
   * said yes to), that group as their page shows it and where their answer stands (`./groupAnswer.ts`); null otherwise.
   */
  /**
   * `offered`: a place that NAMED A GROUP and is not answered yet: the group as the offer named it, and the three
   * choices' facts (`OfferedShown`); null otherwise. `namedGroup`: the place named a group, answered or not, so the page
   * keeps the offer's own heading over it.
   */
  | {
      kind: "accept";
      course: string;
      reply: ReplySaid | null;
      offer: OfferShown;
      ended: string | null;
      group: GroupShown | null;
      offered: OfferedShown | null;
      namedGroup: boolean;
    }
  | { kind: "interview"; message: string; link: { href: string; host: string } | null; meeting: MeetingShown | null }
  | { kind: "suggest"; message: string; other: SuggestedCourse | null }
  /** `checkFree`: as a place's (`OfferShown`), once the invitation is accepted. */
  | { kind: "invitation"; course: string; reply: ReplySaid | null; checkFree: string | null; ended: string | null }
  | { kind: "waiting-list"; message: string }
  | { kind: "not-this-time"; message: string }
  | { kind: "decline" }
  /**
   * A place withdrawn before they answered: the first two sentences of the email that told them, with the offer's
   * own days; null when a day it needs cannot be read, and the card then says only that the application is closed.
   * No buttons: nothing is left to answer here. Were the place also ended by staff, the ended sentence in their place.
   */
  | { kind: "withdrawn"; said: string | null }
  /**
   * A place given by hand (`via: "hand"`): the sentences of the email that told them, but its last (`addedSentences`),
   * asking for no answer, and "I can't make it". `reply` is what they said ("cannot" alone fits); `ended` as a place's.
   */
  | { kind: "hand"; course: string; reply: ReplySaid | null; sentences: string[]; ended: string | null };

/** The mailing list's form, recording which course it was for: the Apply button's own address. */
const mailingList = (courseId: string | null) => (courseId ? mailingListPath(courseId) : "/#stay-in-touch");
const applyPage = (termId: string, intakeId: string) => `/apply/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
const ownPage = (termId: string, intakeId: string) => `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;

async function said(db: Firestore, application: IntakeApplicationDoc, runId: string | null): Promise<ReplySaid | null> {
  const reply = application.reply;
  if (!reply) return null;
  let placeGone: boolean | null = null;
  if (reply.answer === "cannot") {
    placeGone = false;
    if (runId && isId(runId) && isIdPart(application.uid)) {
      const row = await db.collection("courseApplications").doc(courseApplicationId(runId, application.uid)).get();
      const data = row.exists ? row.data() : null;
      const from = data?.fromForm as { roundId?: unknown; programmeId?: unknown } | undefined;
      placeGone = data?.status === "withdrawn" && data?.uid === application.uid && from?.roundId === application.termId && from?.programmeId === application.intakeId;
    }
  }
  return { answer: reply.answer, label: reply.at ? sentLabelOf(reply.at) : null, on: reply.at ? londonDayLabel(reply.at) : null, placeGone };
}

/** The suggested intake's own state, for the button. Null when it cannot be read. */
async function suggestedCourse(db: Firestore, uid: string, termId: string, intakeId: string, now: Date): Promise<SuggestedCourse | null> {
  const loaded = await loadApplyContext(db, readerOf(db), termId, intakeId, now);
  if (!loaded.ok) return null;
  const { view, entry } = loaded.context;
  const name = view.name;
  if (view.joinMode === "invitation") {
    if (!isIdPart(uid)) return { name, action: "none", href: null };
    const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get();
    const invited = snap.exists && snap.data()?.via === "invitation" && readResult(snap.data()?.result)?.outcome === "invitation";
    return invited ? { name, action: "invited", href: ownPage(termId, intakeId) } : { name, action: "none", href: null };
  }
  if (view.status === "open" || view.status === "past-deadline") return { name, action: "apply", href: applyPage(termId, intakeId) };
  if (view.status === "draft") return { name, action: "tell-me", href: mailingList(entry.courseId) };
  return { name, action: "next", href: mailingList(entry.courseId) };
}

/** A civil date as the site says it, or null. */
const dayLabel = (key: string | null): string | null => (key ? (formatRunStartShort(key) ?? null) : null);

/**
 * The person's own learner's seat on the run, as placing reads it, whether it is in a group they have been told about,
 * and the seat as stored (`doc`), for what Send groups asked of it.
 */
type OwnSeat = { seat: PlacingSeat | null; inAGroup: boolean; doc: (CourseEnrolmentDoc & { told: boolean }) | null };

const NO_SEAT: OwnSeat = { seat: null, inAGroup: false, doc: null };

/**
 * The person's own seat on the run (`courseEnrolments`, one document, theirs, never shown), a learner's, and whether
 * they hold it in one of the run's groups that they have been told about: taking part or finished, with a group, and
 * told (`placementIsTold`). A seat an admin placed that Publish has not told them about is as no seat in a group:
 * nothing on their page may act on it before Publish has, and Publish is the email their page still promises.
 */
async function ownSeat(db: Firestore, runId: string | null, uid: string): Promise<OwnSeat> {
  if (!runId || !isId(runId) || !isIdPart(uid)) return NO_SEAT;
  const snap = await db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)).get();
  if (!snap.exists) return NO_SEAT;
  const seat = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
  if (seat.uid !== uid || seat.role !== "learner") return NO_SEAT;
  const inAGroup = (seat.status === "active" || seat.status === "completed") && seat.groupId !== null;
  const told = placementIsTold(seat);
  return { seat: { status: seat.status, groupId: seat.groupId }, inAGroup: inAGroup && told, doc: { ...seat, told } };
}

/**
 * The way from the person's own page to the one that asks whether their week is still right, for a place they said
 * yes to or an invitation they accepted: its address while that page opens for them (`offersTheWayIn`), else null.
 * A run that is gone, or being destroyed, holds no seat, as the page reads it.
 */
async function wayIn(db: Firestore, application: IntakeApplicationDoc, runId: string | null, known: OwnSeat | null): Promise<string | null> {
  const here = freeConfirmPath(application.termId, application.intakeId);
  if (!runId || !isId(runId)) return offersTheWayIn(application, null) ? here : null;
  const [runSnap, mine] = await Promise.all([db.collection("courseRuns").doc(runId).get(), known ?? ownSeat(db, runId, application.uid)]);
  const run = runSnap.exists ? ((runSnap.data() ?? {}) as Record<string, unknown>) : null;
  if (!run || run.destroying === true) return offersTheWayIn(application, null) ? here : null;
  return offersTheWayIn(application, mine.seat) ? here : null;
}

/** Whether a group of the run other than theirs still meets: one equality, the run's groups. */
async function anotherGroupMeets(db: Firestore, runId: string, groupId: string): Promise<boolean> {
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  return snap.docs.some((doc) => {
    const group = normalizeCourseGroup(doc.id, doc.data() ?? {});
    return group.id !== groupId && group.runId === runId && !group.archived;
  });
}

/**
 * THEIR GROUP, ONCE THEY ARE ASKED TO ACCEPT IT (`./groupAnswer.ts`): the group their seat is in now, read by id with
 * the run it meets on and the accounts of its facilitators (the names they go by, never the person's own), and the
 * days. Null when nothing asks it of them, and when the group or the run cannot be read, no longer meets, or is being
 * destroyed: the card is then the place's own, as before.
 */
async function groupShownOf(
  db: Firestore,
  application: IntakeApplicationDoc,
  runId: string | null,
  seat: (CourseEnrolmentDoc & { told: boolean }) | null,
  now: Date,
): Promise<GroupShown | null> {
  const state = groupAnswerStateOf(application, seat);
  const groupId = seat?.groupId ?? null;
  if (!state || !seat || !groupId || !runId || !isId(runId) || !isId(groupId)) return null;
  const [groupSnap, runSnap] = await Promise.all([db.collection("courseGroups").doc(groupId).get(), db.collection("courseRuns").doc(runId).get()]);
  if (!groupSnap.exists || !runSnap.exists || runSnap.data()?.destroying === true) return null;
  const group = normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {});
  if (group.archived || group.runId !== runId) return null;
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const others = group.facilitatorUids.filter((uid) => uid !== application.uid && isIdPart(uid));
  const accounts = others.length > 0 ? await db.getAll(...others.map((uid) => db.collection("users").doc(uid))) : [];
  const facilitators = accounts.map((snap) => (snap.exists ? goByNameOf(snap.data()) : null)).filter((name): name is string => Boolean(name));
  const from = meetingFromOf(run, group, now);
  const today = londonDateKey(now);
  // An ask of theirs for a different group, while it is open: their page says so over Accept and Decline, with no day to answer by.
  const ask = state === "asked" ? await ownOpenGroupAsk(db, application.uid, runId, seat) : null;
  // Whether another group of the course still meets, while they may still ask for one: else nothing to ask for.
  const anotherGroup = state === "asked" && !ask ? await anotherGroupMeets(db, runId, group.id) : false;
  // Settled for the group they are in now: by their own yes, or by a move to a group they asked for (whose acceptance
  // is the move's own, written at the instant the ask was decided).
  const settledHere = state === "accepted" && seat.groupAcceptedGroupId === group.id;
  const moved = settledHere && seat.groupAcceptedAt ? await movedByAsk(db, application.uid, runId, group.id, seat.groupAcceptedAt) : null;
  // Settled by their yes to the offer that named this group: never asked by a day, the group the offer named.
  const byOffer = settledHere && !moved && seat.groupReplyBy === undefined && application.result?.group?.id === group.id;
  return {
    state,
    groupId: group.id,
    box: {
      name: groupFactsOf(group).name,
      when: groupAnswerWhen(group.session),
      ...groupWhereOf(placementWhere(group.session, null), group.campus),
      facilitators,
      firstSession: from ? dayLabel(from.dateKey) : null,
    },
    replyBy: state === "asked" && !ask && seat.groupReplyBy && seat.groupReplyBy >= today ? dayLabel(seat.groupReplyBy) : null,
    acceptedOn: state === "accepted" && seat.groupAcceptedAt ? londonDayLabel(seat.groupAcceptedAt) : null,
    asking: ask ? { on: ask.askedAt ? londonDayLabel(ask.askedAt) : null } : null,
    anotherGroup,
    settledBy: settledHere ? (moved ? "moving" : byOffer ? "offer" : "accepting") : null,
  };
}

/** An offer whose kept group cannot be read: drawn as a group that no longer meets (no box, Decline alone). */
const UNREADABLE_OFFER_GROUP: OfferedShown = {
  groupId: "",
  box: { name: "", when: null, campus: null, room: null, facilitators: [], firstSession: null },
  different: false,
  gone: true,
};

/** Whether staff seated them, before they answered an offer naming `groupId`, in another group of the run. */
const seatedElsewhere = (seat: CourseEnrolmentDoc | null, groupId: string) =>
  seat !== null && seat.status === "active" && seat.groupId !== null && seat.groupId !== groupId;

/**
 * THE GROUP A PLACE NAMED, before they answer, AS IT IS NOW: the group the offer named, read live by id with its run,
 * so a group whose day, time, room or campus changed since the offer is never described as it was (the chases say it
 * the same way); while the run cannot be read, as the offer kept it. No facilitator's name: they are shown once the
 * place is accepted. The way to ask for a different group needs another group of the course that still meets (one
 * equality, the run's groups); the seat its send makes is asked by the offer's own day, or with none the day of the
 * group's first session, passed or not, so there is always one. A group closed since is said on the page as it
 * loads, not only at the press.
 */
async function offeredShown(db: Firestore, runId: string | null, group: OfferGroup, now: Date): Promise<OfferedShown> {
  const onRun = runId !== null && isId(runId) ? runId : null;
  const [snap, runSnap] = onRun ? await Promise.all([db.collection("courseGroups").doc(group.id).get(), db.collection("courseRuns").doc(onRun).get()]) : [null, null];
  const live = snap && snap.exists ? normalizeCourseGroup(snap.id, snap.data() ?? {}) : null;
  const gone = !live || live.runId !== onRun || live.archived;
  const different = !gone && onRun !== null ? await anotherGroupMeets(db, onRun, group.id) : false;
  const run = !gone && runSnap?.exists ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  const from = run && live ? meetingFromOf(run, live, now) : null;
  const box: GroupBox =
    run && live
      ? {
          name: groupFactsOf(live).name,
          when: groupAnswerWhen(live.session),
          ...groupWhereOf(placementWhere(live.session, null), live.campus),
          facilitators: [],
          firstSession: from ? dayLabel(from.dateKey) : dayLabel(group.firstSession),
        }
      : { name: group.name, when: group.when, campus: group.campus, room: group.room, facilitators: [], firstSession: dayLabel(group.firstSession) };
  return { groupId: group.id, box, different, gone };
}

/**
 * WHAT A PLACE STAFF ENDED SAYS on the person's own page: the first sentence of the email they were sent
 * (`personEmailWords` in `src/lib/courses/takeOff/words.ts`, its subject), word for word, with ", as you asked" for a
 * place recorded as left at their request. Null while the place stands.
 */
export function placeEndedWords(application: Pick<IntakeApplicationDoc, "placeEnded">, course: string): string | null {
  const ended = application.placeEnded;
  if (!ended) return null;
  return `Your place on ${course.trim() || "this course"} has ended${ended.how === "left" ? ", as you asked" : ""}.`;
}

/**
 * A PLACE GIVEN BY HAND, as the person's own page says it: what the email that told them said, but its greeting and
 * its last sentence, as it stands now (`addedSentences`): who gave it (their first name, as staff are named to
 * applicants), week 1 while it is to come, and their group once they have been told it, else the day their place
 * promised it by while that is to come. Read from their own record, their own seat, the group it names and the giver's
 * account, each by id.
 */
async function handCard(
  db: Firestore,
  application: IntakeApplicationDoc,
  course: string,
  runId: string | null,
  now: Date,
  week1: string | null,
  ended: string | null,
): Promise<OutcomeCard> {
  const today = londonDateKey(now);
  const reply = await said(db, application, runId);
  const mine = reply?.answer === "cannot" ? NO_SEAT : await ownSeat(db, runId, application.uid);
  const groupId = mine.inAGroup ? mine.seat?.groupId ?? null : null;
  const [groupSnap, giverSnap] = await Promise.all([
    groupId && isId(groupId) ? db.collection("courseGroups").doc(groupId).get() : Promise.resolve(null),
    application.addedByUid ? db.collection("users").doc(application.addedByUid).get() : Promise.resolve(null),
  ]);
  const group = groupSnap?.exists ? normalizeCourseGroup(groupSnap.id, groupSnap.data() ?? {}) : null;
  const sentences = addedSentences({
    who: giverSnap?.exists ? firstWord(goByNameOf(giverSnap.data()) ?? "") : "",
    courseName: course,
    week1: week1 && week1 > today ? dayLabel(week1) : null,
    group: group && !group.archived ? groupFactsOf(group) : null,
    // The day their group is confirmed by, by the one reader every page of the place asks (`placeByDay`).
    groupsBy: group ? null : placeByDay(application.result ? { outcome: application.result.outcome, groupsBy: application.result.groupsBy ?? null } : null, await runGroupsGoOutOn(db, runId), today),
  });
  return { kind: "hand", course, reply, sentences, ended };
}

/** The day the run's groups go out, as its Settings stored it, or null: one addressed read, none with no run. */
async function runGroupsGoOutOn(db: Firestore, runId: string | null): Promise<string | null> {
  if (!runId || !isId(runId)) return null;
  const snap = await db.collection("courseRuns").doc(runId).get();
  return snap.exists ? normalizeCourseRun(snap.id, snap.data() ?? {}).groupsGoOutOn : null;
}

/** The first word of the name on the person's own application: what their page greets them by. */
const firstNameOf = (displayName: string) => displayName.trim().split(/\s+/)[0] ?? "";

/**
 * The card for one application, or null when nothing readable was sent. The
 * caller has already established the application is the person's. `week1` is
 * the intake's first day as its entry says it, for a place's card.
 */
export async function readOutcomeCard(
  db: Firestore,
  application: IntakeApplicationDoc,
  course: string,
  runId: string | null,
  now: Date,
  week1: string | null = null,
  /** The course's short name, as the email that ended a place names it; the course's name where it has none. */
  shortName: string | null = null,
): Promise<OutcomeCard | null> {
  const result = application.result;
  if (!result) return null;
  const ended = placeEndedWords(application, shortName?.trim() || course);
  if (application.via === "hand") return result.outcome === "accept" ? handCard(db, application, course, runId, now, week1, ended) : null;
  switch (result.outcome) {
    case "accept": {
      // The days THIS place was sent with, from the person's own result: the day their group was promised by and the
      // day to answer by, each said only while it is still to come.
      const today = londonDateKey(now);
      const reply = await said(db, application, runId);
      const mine = reply?.answer === "cannot" ? NO_SEAT : await ownSeat(db, runId, application.uid);
      return {
        kind: "accept",
        course,
        reply,
        offer: {
          firstName: firstNameOf(application.displayName),
          week1: dayLabel(week1),
          // The day their group is confirmed by, by the one reader "Your session" and the confirm page ask
          // (`placeByDay`): the offer's own day while it is to come, else the run's day groups go out.
          groupsBy: placeByDay({ outcome: result.outcome, groupsBy: result.groupsBy ?? null }, await runGroupsGoOutOn(db, runId), today),
          replyBy: result.replyBy && result.replyBy >= today ? dayLabel(result.replyBy) : null,
          inAGroup: mine.inAGroup,
          // A place staff ended is the ended sentence alone: no way to the page that asks when they are free.
          checkFree: !ended && reply?.answer === "coming" ? await wayIn(db, application, runId, mine) : null,
        },
        ended,
        // Their group, once they are asked to accept it: a place staff ended shows the ended sentence alone.
        group: !ended && reply?.answer === "coming" ? await groupShownOf(db, application, runId, mine.doc, now) : null,
        // A place that named a group and waits for their answer: the group as it was sent, and its three choices.
        // The seat wins: somebody staff seated in another group before they answered is offered the place alone. A kept
        // group that cannot be read is said as a group that no longer meets, with Decline alone.
        offered:
          ended || reply
            ? null
            : result.group
              ? seatedElsewhere(mine.doc, result.group.id)
                ? null
                : await offeredShown(db, runId, result.group, now)
              : application.resultGroupUnreadable
                ? UNREADABLE_OFFER_GROUP
                : null,
        namedGroup: Boolean(result.group),
      };
    }
    case "invitation": {
      const reply = await said(db, application, runId);
      // A place staff ended is the ended sentence alone: no way to the page that asks when they are free.
      return { kind: "invitation", course, reply, checkFree: !ended && reply?.answer === "accepted" ? await wayIn(db, application, runId, null) : null, ended };
    }
    case "interview": {
      const target = result.bookingLink ? bookingLinkTarget(result.bookingLink) : null;
      const meeting = result.meeting;
      const where = meeting && meeting.mode === "remote" ? bookingLinkTarget(meeting.link) : null;
      return {
        kind: "interview",
        message: result.message,
        link: target ? { href: target.href, host: target.host } : null,
        meeting: meeting
          ? {
              when: meetingWhen(meeting.at),
              mode: meeting.mode,
              place: meeting.mode === "in-person" ? meeting.place : "",
              link: where ? { text: meeting.link, href: where.href, host: where.host } : null,
            }
          : null,
      };
    }
    case "waiting-list":
      return { kind: "waiting-list", message: result.message };
    case "suggest": {
      const ref = result.suggestedIntake;
      let other: SuggestedCourse | null = null;
      if (ref && isId(ref.termId)) {
        try {
          other = await suggestedCourse(db, application.uid, ref.termId, ref.intakeId, now);
        } catch (err) {
          console.warn("[applications] could not read the suggested course", err);
        }
      }
      return { kind: "suggest", message: result.message, other };
    }
    case "not-this-time":
      return { kind: "not-this-time", message: result.message };
    case "decline":
      return { kind: "decline" };
    case "withdrawn": {
      // An ended place's sentence wins, as on a place's own card. A withdrawn result and an ended place are never on one
      // application (a place is ended only while it is held, and an ended place is never withdrawn): this holds if they were.
      if (ended) return { kind: "withdrawn", said: ended };
      const offered = dayLabel(result.offeredOn);
      const due = dayLabel(result.replyBy);
      return { kind: "withdrawn", said: offered && due ? withdrawnOfferSaid(course, offered, due) : null };
    }
  }
}
