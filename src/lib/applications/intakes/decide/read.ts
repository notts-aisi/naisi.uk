import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { isReviewable } from "../apply/model";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { isValidDateKey, londonDateKey, londonWallClockOf } from "@/lib/courses/weekPlan";
import { compareGroupsByMeeting, normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { readGroupsGoOut } from "@/lib/courses/groupsGoOutRead";
import { formatRunStartShort } from "@/lib/courses/window";
import type { OfferDays } from "../apply/offerDays";
import { accessOfIntake } from "../review/world";
import { countPlaces } from "./places";
import type { SessionUser } from "@/lib/firebase/session";
import { namesFor } from "../../editor/people";
import { isId } from "../../keys";
import { canDecide, canReadAssessment, roleOnIntake } from "../access";
import { assessmentBlockOf, currentFingerprint, type AssessmentBlock } from "./assess";
import { INTAKE_DECISIONS_COLLECTION } from "../staffCollections";
import { INTAKE_SETTINGS_COLLECTION, intakeApplicationId, intakeSettingsId } from "../collections";
import { isIdPart } from "../collections";
import { sharedInboxAddress } from "../testDestination";
import { NO_NAME } from "../review/project";
import { applicationScoreOf, formatScore, reviewSections } from "../review/shape";
import { normaliseIntakeSettings } from "../normalise";
import type { IntakeSettingsDoc } from "../model";
import { loadWorld, readRoleOnIntake } from "../review/world";
import type { Answer } from "../review/read";
import { drawOutcome } from "@/lib/email/intakeOutcome";
import { INTAKE_APPLICATIONS_COLLECTION } from "../collections";
import { finalWasSent, holdsAPlace, interviewIsOpen, lastSentOutcome, onWaitingListSince, pendingOutcome, waitingListIsOpen, withdrawalIsOpen } from "./state";
import { offerHistory } from "./chaseHistory";
import { chaseRefOf, offerReach, sendMarkOf } from "./chaseFacts";
import {
  ANSWERED_NO_RESEND,
  ENDED_NO_RESEND,
  EMAIL_KIND_OF,
  NOT_FOUND_ERROR,
  ONLY_THE_INVITED_COURSES_DECIDERS,
  OUTCOME_LABEL,
  SECOND_PLACE_ADMIN_ONLY,
  SENT_BEFORE_A_COPY,
  testFirst,
  type DecideOutcome,
} from "./model";
import { groupPlaceRefusalNow, placeDaysNow, type PlaceDays } from "./placeDays";
import { groupOfferDays, liveGroupOf, notMeeting, offerGroupChoices, offerGroupNow, type OfferGroupChoice } from "./offerGroup";
import { seatsOfOpenOffers } from "../placing/openOfferSeats";
import { RUNS_COLLECTION, readRun } from "../../handover/run";
import type { DecisionSend } from "../review/decision";
import { normaliseIntakeApplication } from "../apply/normalise";
import { outcomeTestStanding } from "./outcomeTest";
import { firstNameOf } from "./sendOne";
import { OUTCOME_EMAIL_KINDS, OUTCOME_KIND_LABEL, YOUR_OWN_MESSAGE_GOES_HERE, meetingWhen, type OutcomeEmailKind, type OutcomeLines } from "./words";
import { own } from "../../keys";
import { alongsideOf, isSecondPlaceBeside } from "../heldAlongside";
import { OFFERS_WAIT_FOR_CERTIFICATE_RULE, SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE } from "../certificateRuleWords";
import { offersWaitForCertificateRule } from "../offerHold";

/**
 * THE READS BEHIND READY TO SEND, ON HOLD AND INTERVIEWS: deciders only (an
 * admin, or this intake's lead), every field chosen here. A caller with no
 * role, a reviewer, the lead of another intake and the applicant are told
 * "Not found". Staff only. Somebody on the waiting list is in none of the
 * three lists until something is decided for them again: then it waits in
 * Ready to send like any decision.
 */

const day = (at: Date | null) => (at ? formatSiteDate(at, { day: "numeric", month: "short", year: "numeric" }) : null);
const civil = (value: string | null) => {
  if (!value) return null;
  const at = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? value : day(at);
};
const notFound = (): { ok: false; status: 404; error: string } => ({ ok: false, status: 404, error: NOT_FOUND_ERROR });

export type ReadyRow = {
  uid: string;
  name: string;
  firstName: string;
  outcome: DecideOutcome;
  outcomeLabel: string;
  /** The email this sends, or null for a decline. */
  kind: OutcomeEmailKind | null;
  kindLabel: string | null;
  decidedBy: string;
  decidedOn: string | null;
  /** The kind's test is current for this intake. A decline needs none. */
  tested: boolean;
  /** This accept, or this suggestion of an invitation-only course, is a second place this term. */
  secondPlace: boolean;
  /**
   * The caller may send it: false for a lead on a second place, and for a suggestion of a course people join by
   * invitation (which IS an invitation to it) when the caller is neither an admin nor that course's own lead, the
   * refusal the send itself would give.
   */
  mayPress: boolean;
  /** Not the caller's to send because it invites somebody to a course they do not lead: the send's own refusal, said on the row. */
  notTheirs: string | null;
  /** A place that cannot go yet, in the sentence its send would be refused with (no day for groups to go out, or the day to reply by gone). */
  blocked: string | null;
  /** The course a second place's email is about: the invited course for an invitation, else this one. */
  secondPlaceCourse: string;
  /** The second place is an INVITATION to an invitation-only course, to be accepted on its page. */
  secondPlaceInvitation: boolean;
  /** After an interview: the notes of the meeting. */
  afterInterview: boolean;
  /** The pill's words, as the board draws them: "Accepted", "Let’s talk", "Another course: [name]", "Waiting list", "Not this time", "Declined". */
  pill: string;
  /** The row's second line: who decided it and when, or "Own message written" for a Let’s talk. */
  byLine: string;
  /** The email is the Invitation to another, invitation-only course, whose own test it needs: that course's name when it is not tested. */
  needsTestOn: string | null;
  /** A place that names one of the intake's groups that still meets (`ReadyView.groups`): its id; null for none. */
  groupId: string | null;
};

export type HoldRow = {
  uid: string;
  name: string;
  reason: string;
  lookAgainOn: string | null;
  /** "Look again 1 Feb 2027" or "No date set". */
  when: string;
  /** The application's score so far, or "No reviews". */
  score: string;
  heldBy: string;
};

/** A decision that was sent and whose email did not go: it can be sent again from its row. */
/**
 * A sent decision whose email did not go, offered "Send the email again". `notTheirs` is the sentence the resend would
 * be refused with, and then the row offers no button: an invitation to a course the caller may not invite to (it is
 * that course's to send), a second place to the intake's lead (an admin's alone), or a place the person has already
 * answered on their page. Null otherwise.
 */
export type EmailNotSentRow = { uid: string; name: string; kindLabel: string; notTheirs: string | null };

export type InterviewRow = {
  uid: string;
  name: string;
  invitedOn: string | null;
  /** The interview's own day and time in London ("Tue 26 Jan, 3pm"), or null for one sent with a booking link. */
  when: string | null;
  metOn: string | null;
  notes: string;
  finalChosen: boolean;
};

export type TestRow = { kind: OutcomeEmailKind; label: string; state: "none" | "stale" | "fresh"; waiting: number };

export type ReadyView = {
  role: "admin" | "lead";
  course: string;
  term: string;
  ready: ReadyRow[];
  onHold: HoldRow[];
  interviews: InterviewRow[];
  tests: TestRow[];
  /** Sent decisions whose email did not go. */
  emailNotSent: EmailNotSentRow[];
  /** How many of the listed rows "Send n now" would send. */
  sendable: number;
  /** The society's shared inbox, which a test can be sent to beside the decider's own address, or null when none is set. */
  sharedInbox: string | null;
  /** The day places sent from now ask to be answered by: the stored day ("2027-01-22") and how the site says it, or nulls. */
  replyBy: { key: string | null; label: string | null };
  /** Why no place can go now, in the one sentence a send of one would be refused with; null while places can go. */
  placesBlocked: string | null;
  /**
   * Offers of a place are held by the hosting config (`../offerHold.ts`): `placesBlocked` then says why, and a second
   * place's message cannot be sent either, so the screen turns its button off before the press.
   */
  offersHeld: boolean;
  /** The intake's groups a place may name, as the decide panel lists them; empty with none. */
  groups: OfferGroupChoice[];
  /** The day groups go out has passed, so a place must name one of them. */
  groupRequired: boolean;
};

/**
 * Who a place on this intake would be a SECOND place for: everybody holding a place on another intake of the term
 * that a place here is a second place beside (`isSecondPlaceBeside`, with the intakes this one's settings say a place
 * may be held beside), from every application of the term.
 */
async function placeHolders(db: Firestore, termId: string, intakeId: string, settings: IntakeSettingsDoc | null): Promise<Set<string>> {
  const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("termId", "==", termId).get();
  const held = new Set<string>();
  for (const doc of snap.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    if (read && holdsAPlace(read) && isSecondPlaceBeside({ termId, intakeId }, read, alongsideOf(settings))) held.add(read.uid);
  }
  return held;
}

/** Whether the caller decides on this intake (an admin, or its lead), asked of the term alone before anything of the intake is read. */
async function isDeciderOn(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<boolean> {
  const opened = await readRoleOnIntake(db, user, termId, intakeId);
  return opened !== null && (opened.role === "admin" || opened.role === "lead");
}

export async function readReadyToSend(db: Firestore, user: SessionUser, termId: string, intakeId: string): Promise<Answer<ReadyView>> {
  if (!isId(termId) || !isIdPart(intakeId)) return notFound();
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  if (!(await isDeciderOn(db, user, termId, intakeId))) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  const role = roleOnIntake(user, world.access);
  if (role !== "admin" && role !== "lead") return notFound();
  const held = await placeHolders(db, termId, intakeId, world.settings);
  const names = await namesFor(db, [...world.decisions.values()].flatMap((d) => [d.decidedByUid ?? ""]));
  const settings = world.settings;
  const sections = reviewSections(world.context.sets, intakeId);
  const inviteSettings = await invitedCoursesSettings(db, termId, world.context.term.programmes, world.decisions.values());
  const ready: ReadyRow[] = [];
  const onHold: HoldRow[] = [];
  const interviews: InterviewRow[] = [];
  const emailNotSent: EmailNotSentRow[] = [];
  const rawDecisions = await rawDecisionDocs(db, termId, intakeId);
  // Whether a place can go now: the day groups go out, as the intake's run stores it, and the day to reply by.
  const groupsGoOutOn = await groupsGoOutOf(db, world.context.entry.runId);
  const placeDays = daysNow(world.settings, world.context.entry.week1, groupsGoOutOn, new Date());
  // WHILE OFFERS ARE HELD (`../offerHold.ts`) no place can go, whatever its days: every place's row says so, its
  // Send is off and "Send n now" leaves it, before anybody presses.
  const offersHeld = offersWaitForCertificateRule();
  const placesBlocked = offersHeld ? OFFERS_WAIT_FOR_CERTIFICATE_RULE : placeDays.ok ? null : placeDays.error;
  // A PLACE THAT NAMES A GROUP: the intake's groups that still meet, each with its places left, as the decide panel
  // lists them; a place naming one is refused only for what such a place asks (the day to reply by, week 1).
  const [runGroupsNow, seatedIn] = await Promise.all([
    runGroupsOf(db, world.context.entry.runId),
    seatsOfOpenOffers(db, world.context.entry.runId, world.applications),
  ]);
  const groups = offerGroupChoices(runGroupsNow, world.applications, world.settings?.peoplePerGroup ?? null, "", seatedIn);
  const groupBlocked = offersHeld
    ? OFFERS_WAIT_FOR_CERTIFICATE_RULE
    : groupPlaceRefusalNow({ replyBy: world.settings?.offerReplyBy ?? null, week1: world.context.entry.week1 }, new Date());
  const todayKey = londonDateKey(new Date());
  // The chase records of the places whose own email did not go, by id in one read (only when there is one): a place a
  // reminder or a more time has since reached is not offered again (`offerReach`, the resend's own answer).
  const chased = await chasedPlaces(db, world.context.entry.runId, world.applications.flatMap((app) => {
    const decision = world.decisions.get(app.uid);
    if (!decision || decision.unreadable || decision.sent.length === 0) return [];
    const at = decision.sent.length - 1;
    if (decision.sent[at].outcome !== "accept") return [];
    const send = `s${decision.reversals.length}_${at}`;
    const mark = sendMarkOf(own(rawDecisions, app.uid) ?? null, send);
    return mark && (mark.doneAt || mark.outcome === "went") ? [] : [{ uid: app.uid, send, mark }];
  }));
  for (const app of world.applications) {
    const decision = world.decisions.get(app.uid);
    if (!decision || !isReviewable(app) || !canDecide(user, world.access, { termId, intakeId, uid: app.uid })) continue;
    const by = (uid: string | null) => (uid ? (names.get(uid) ?? NO_NAME) : NO_NAME);
    if (decision.unreadable) continue;
    // A reversal's email that did not go is offered again too, with the message the admin wrote kept on its entry.
    // A reversal of a decline sent nothing and keeps no message, so it is never listed.
    if (decision.sent.length === 0 && decision.reversals.length > 0) {
      const n = decision.reversals.length;
      const raw = own(rawDecisions, app.uid);
      const marks = raw ? own(raw, "emails") : undefined;
      const mark = marks && typeof marks === "object" ? (own(marks as Record<string, unknown>, `r${n}`) as Record<string, unknown> | undefined) : undefined;
      if (decision.reversals[n - 1].message && !(mark && typeof mark === "object" && (mark.doneAt || mark.outcome === "went"))) {
        emailNotSent.push({ uid: app.uid, name: app.displayName, kindLabel: OUTCOME_KIND_LABEL.reversal, notTheirs: null });
      }
    }
    if (decision.hold && !decision.wasSent) {
      const score = applicationScoreOf(world.reviews.filter((review) => review.applicantUid === app.uid), sections);
      onHold.push({
        uid: app.uid,
        name: app.displayName,
        reason: decision.hold.reason,
        lookAgainOn: civil(decision.hold.lookAgainOn),
        when: decision.hold.lookAgainOn ? `Look again ${civil(decision.hold.lookAgainOn)}` : "No date set",
        score: score === null ? "No reviews" : formatScore(score),
        heldBy: by(decision.decidedByUid),
      });
      continue;
    }
    // An interview still open: the waiting list, the other sent outcome that is not final, is not an interview.
    if (interviewIsOpen(decision)) {
      interviews.push({
        uid: app.uid,
        name: app.displayName,
        invitedOn: day(decision.interview.invitedAt),
        when: decision.meeting ? meetingWhen(decision.meeting.at) : null,
        metOn: day(decision.interview.metAt),
        notes: decision.interview.notes,
        finalChosen: pendingOutcome(decision) !== null,
      });
    }
    // A sent decision whose email did not go is offered again from its row.
    if (decision.sent.length > 0) {
      const at = decision.sent.length - 1;
      const raw = own(rawDecisions, app.uid);
      const entry = raw && Array.isArray(raw.sent) ? (raw.sent[at] as Record<string, unknown> | undefined) : undefined;
      const marks = raw ? own(raw, "emails") : undefined;
      const mark = marks && typeof marks === "object" ? own(marks as Record<string, unknown>, `s${decision.reversals.length}_${at}`) : undefined;
      const lastOutcome = decision.sent[at].outcome;
      const invited = lastOutcome === "suggest" ? inviteTarget(world.context.term.programmes, app.result?.suggestedIntake ?? null) : null;
      // An interview sent with a day and a time went as the Interview email; one sent with a booking link, the Let’s talk.
      // A withdrawal went as its own kind, "Offer withdrawn".
      const sentKind =
        lastOutcome === "withdrawn"
          ? "withdrawn"
          : lastOutcome === "interview" && app.result?.meeting
          ? "interview"
          : lastOutcome
            ? kindFor(lastOutcome as DecideOutcome, entry?.second === true, inviteTarget(world.context.term.programmes, app.result?.suggestedIntake ?? null))
            : null;
      if (sentKind && !(mark && typeof mark === "object" && ((mark as Record<string, unknown>).doneAt || (mark as Record<string, unknown>).outcome === "went")) && !chased.has(app.uid)) {
        // An invitation a suggestion made is sent again by whoever may invite to that course, as it was sent at first.
        const invitedEntry = invited ? own(world.context.term.programmes, invited.intakeId) : undefined;
        const mayResend =
          invited === null || (invitedEntry !== undefined && canDecide(user, accessOfIntake(termId, invited.intakeId, invitedEntry), { termId, intakeId: invited.intakeId, uid: app.uid }));
        // Refused as the resend refuses it: the invited course's, then a second place an admin's alone, then a place staff
        // ended, then a place answered.
        const notTheirs = !mayResend
          ? ONLY_THE_INVITED_COURSES_DECIDERS
          : entry?.second === true && role !== "admin"
            ? SECOND_PLACE_ADMIN_ONLY
            : app.placeEnded !== null
              ? ENDED_NO_RESEND
              : lastOutcome === "accept" && (app.reply !== null || app.replyWasGiven)
                ? ANSWERED_NO_RESEND
                : offersHeld && (lastOutcome === "accept" || invited !== null)
                  ? SENT_OFFERS_WAIT_FOR_CERTIFICATE_RULE
                  : null;
        emailNotSent.push({ uid: app.uid, name: app.displayName, kindLabel: OUTCOME_KIND_LABEL[sentKind], notTheirs });
      }
    }
    const pending = pendingOutcome(decision);
    if (pending === null) continue;
    const outcome = pending as DecideOutcome;
    const target = outcome === "suggest" ? inviteTarget(world.context.term.programmes, decision.suggestedIntake) : null;
    // A suggestion of an invitation-only course IS an invitation, so it is a second place when the person holds one elsewhere.
    const second = (outcome === "accept" || target !== null) && held.has(app.uid);
    const kind = kindFor(outcome, second, target);
    const targetSettings = target ? own(inviteSettings, target.intakeId) : undefined;
    const tested =
      kind === null ||
      (target ? targetSettings !== undefined && outcomeTestStanding(second ? "second-place" : "invitation", targetSettings).state === "fresh" : settings !== null && outcomeTestStanding(kind, settings).state === "fresh");
    const suggestedName = decision.suggestedIntake ? (own(world.context.term.programmes, decision.suggestedIntake.intakeId)?.name ?? "") : "";
    // A suggestion of a course joined by invitation IS an invitation to it: only an admin or that course's own lead sends it.
    const targetEntry = target ? own(world.context.term.programmes, target.intakeId) : undefined;
    const theirs =
      target === null || (targetEntry !== undefined && canDecide(user, accessOfIntake(termId, target.intakeId, targetEntry), { termId, intakeId: target.intakeId, uid: app.uid }));
    // The group this place names, while it is one that still meets; one that has closed since refuses its send.
    const named = outcome === "accept" && !second && decision.groupId ? decision.groupId : null;
    const groupId = named && groups.some((group) => group.id === named) ? named : null;
    ready.push({
      uid: app.uid,
      name: app.displayName,
      firstName: app.displayName.trim().split(/\s+/)[0] ?? "",
      outcome,
      outcomeLabel: OUTCOME_LABEL[outcome],
      kind,
      kindLabel: kind ? OUTCOME_KIND_LABEL[kind] : null,
      decidedBy: by(decision.decidedByUid),
      decidedOn: day(decision.decidedAt),
      tested,
      secondPlace: second,
      secondPlaceCourse: target ? target.name : world.context.entry.name,
      secondPlaceInvitation: target !== null,
      mayPress: (!second || role === "admin") && theirs,
      notTheirs: theirs ? null : ONLY_THE_INVITED_COURSES_DECIDERS,
      // A suggestion of a course joined by invitation is an invitation, held as a place is while offers are held.
      blocked: outcome !== "accept" ? (target !== null && offersHeld ? OFFERS_WAIT_FOR_CERTIFICATE_RULE : null) : groupId ? groupBlocked : named ? notMeeting(null) : placesBlocked,
      groupId,
      afterInterview: lastSentOutcome(decision) === "interview",
      pill: PILL[outcome](suggestedName),
      byLine: outcome === "interview" ? "Own message written" : `Decided by ${by(decision.decidedByUid)}${decision.decidedAt ? `, ${day(decision.decidedAt)}` : ""}`,
      needsTestOn: target && !tested ? target.name : null,
    });
  }
  const tests: TestRow[] = OUTCOME_EMAIL_KINDS.map((kind) => ({
    kind,
    label: OUTCOME_KIND_LABEL[kind],
    state: settings ? outcomeTestStanding(kind, settings).state : "none",
    // An Invitation made by a suggestion needs the invited course's own test, so it is not counted on this one.
    waiting: kind === "invitation" ? 0 : ready.filter((row) => row.kind === kind && !(kind === "second-place" && row.outcome === "suggest")).length,
  }));
  return {
    ok: true,
    value: {
      role,
      course: world.context.entry.name,
      term: world.context.term.round.label,
      ready,
      onHold,
      interviews,
      tests,
      emailNotSent,
      sendable: ready.filter((row) => row.tested && row.mayPress && !row.secondPlace && row.blocked === null).length,
      sharedInbox: sharedInboxAddress(),
      replyBy: { key: world.settings?.offerReplyBy ?? null, label: dayOfKey(world.settings?.offerReplyBy ?? null) },
      placesBlocked,
      offersHeld,
      groups,
      groupRequired: groups.length > 0 && Boolean(groupsGoOutOn && isValidDateKey(groupsGoOutOn) && groupsGoOutOn < todayKey),
    },
  };
}

/** The run's groups, by when they meet (one equality on one field), or none with no run. */
async function runGroupsOf(db: Firestore, runId: string | null): Promise<CourseGroupDoc[]> {
  if (!runId || !isId(runId)) return [];
  const snap = await db.collection("courseGroups").where("runId", "==", runId).get();
  return snap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => group.runId === runId)
    .sort(compareGroupsByMeeting);
}

/** A civil date as the site says it ("Fri 22 Jan"), or null. */
function dayOfKey(key: string | null): string | null {
  return key ? (formatRunStartShort(key) ?? null) : null;
}

/** The day the intake's groups go out, as its run stores it, or null with no run or no day. */
async function groupsGoOutOf(db: Firestore, runId: string | null): Promise<string | null> {
  return runId ? readGroupsGoOut(db, runId) : null;
}

/**
 * The days a place sent NOW would carry, or the sentence its send would be refused with, asked in the send's own
 * order (`./placeDays.ts`): the day to reply by set for offers, never one already gone; then the day groups go out,
 * which the place promises.
 */
function daysNow(settings: Pick<IntakeSettingsDoc, "offerReplyBy"> | null, week1: string | null, groupsGoOutOn: string | null, now: Date): PlaceDays {
  return placeDaysNow({ replyBy: settings?.offerReplyBy ?? null, week1, groupsGoOutOn }, now);
}

/**
 * A place's email as it would go to this person now, for the panel's confirm; null when it cannot be drawn (a copy of
 * the site that does not know its own address), so the panel is still read and its press is refused as a send would be.
 */
function placeEmailFor(
  termId: string,
  intakeId: string,
  course: string,
  term: string,
  settings: Pick<IntakeSettingsDoc, "outcomeWording"> | null,
  displayName: string,
  days: OfferDays,
): PreviewView | null {
  try {
    const drawn = drawOutcome({
      kind: "accept",
      to: "",
      termId,
      intakeId,
      course,
      term,
      message: "",
      bookingLink: "",
      otherCourse: "",
      wording: settings?.outcomeWording.accept ?? null,
      firstName: firstNameOf(displayName),
      offer: days,
    });
    return previewOf(drawn.lines);
  } catch {
    return null;
  }
}

/** An email as drawn, as a screen shows it: its words and nothing of where it goes. */
function previewOf(lines: OutcomeLines): PreviewView {
  return {
    subject: lines.subject,
    greeting: lines.greeting ?? null,
    first: lines.received,
    paragraphs: lines.paragraphs,
    button: lines.button,
    signOff: lines.signOff ?? null,
    link: lines.linkLabel,
    offer: lines.offer
      ? { promise: lines.offer.promise, ...(lines.offer.box ? { box: lines.offer.box } : {}), answerBy: lines.offer.answerBy, choices: lines.offer.choices.map((choice) => choice.label) }
      : null,
  };
}

/** The pill each outcome wears on Ready to send, in the board's words. */
const PILL: Record<DecideOutcome, (other: string) => string> = {
  accept: () => "Accepted",
  interview: () => "Let’s talk",
  suggest: (other) => (other ? `Another course: ${other}` : "Another course"),
  "waiting-list": () => "Waiting list",
  "not-this-time": () => "Not this time",
  decline: () => "Declined",
};

/** The email kind a decision sends: a second place's, the Invitation when the suggested course is by invitation, or its own. */
function kindFor(outcome: DecideOutcome, second: boolean, invitedTo: { intakeId: string; name: string } | null): OutcomeEmailKind | null {
  if (second) return "second-place";
  if (outcome === "suggest" && invitedTo) return "invitation";
  return EMAIL_KIND_OF[outcome];
}

/** The suggested intake when it is by invitation: a suggestion of it is an invitation. */
function inviteTarget(
  programmes: Record<string, { name: string; joinMode: string }>,
  suggested: { termId: string; intakeId: string } | null,
): { intakeId: string; name: string } | null {
  if (!suggested) return null;
  const entry = own(programmes, suggested.intakeId);
  return entry && entry.joinMode === "invitation" ? { intakeId: suggested.intakeId, name: entry.name } : null;
}

/** The settings of every invitation-only intake this term's waiting suggestions name: their Invitation test is theirs. */
async function invitedCoursesSettings(
  db: Firestore,
  termId: string,
  programmes: Record<string, { name: string; joinMode: string }>,
  decisions: Iterable<{ suggestedIntake: { termId: string; intakeId: string } | null }>,
): Promise<Record<string, IntakeSettingsDoc>> {
  const wanted = new Set<string>();
  for (const decision of decisions) {
    const target = inviteTarget(programmes, decision.suggestedIntake);
    if (target) wanted.add(target.intakeId);
  }
  const out: Record<string, IntakeSettingsDoc> = {};
  for (const intakeId of wanted) {
    const snap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
    if (snap.exists) out[intakeId] = normaliseIntakeSettings(snap.id, snap.data());
  }
  return out;
}

/**
 * WHO ON THIS INTAKE WAS SENT THEIR PLACE AS A SECOND PLACE IN THE TERM: the
 * mark the send writes on the decision (`second` on the last thing sent, when
 * that was an accept), for this intake's deciders alone, asked of the term
 * before anything of the intake is read. Answers account ids and nothing else
 * of any decision; nobody else is answered anybody. Never another intake's.
 */
export async function readSecondPlacesSent(
  db: Firestore,
  user: SessionUser,
  termId: string,
  intakeId: string,
  /** Only these applicants' decisions, read by their ids: the people sent a place. Every decision of the intake when left out. */
  uids?: readonly string[],
): Promise<Set<string>> {
  if (!isId(termId) || !isIdPart(intakeId)) return new Set();
  if (!(await isDeciderOn(db, user, termId, intakeId))) return new Set();
  const raw = uids === undefined ? await rawDecisionDocs(db, termId, intakeId) : await rawDecisionDocsOf(db, termId, intakeId, uids);
  const out = new Set<string>();
  for (const [uid, stored] of Object.entries(raw)) {
    const sent = Array.isArray(stored.sent) ? stored.sent : [];
    const last = sent[sent.length - 1] as Record<string, unknown> | undefined;
    if (last && last.outcome === "accept" && last.second === true && stored.termId === termId && stored.intakeId === intakeId) out.add(uid);
  }
  return out;
}

/** These applicants' decision documents on this intake as stored, by applicant, each read by its own id in one read. */
async function rawDecisionDocsOf(db: Firestore, termId: string, intakeId: string, uids: readonly string[]): Promise<Record<string, Record<string, unknown>>> {
  const wanted = [...new Set(uids.filter((uid) => isIdPart(uid)))];
  const out: Record<string, Record<string, unknown>> = {};
  if (wanted.length === 0) return out;
  const snaps = await db.getAll(...wanted.map((uid) => db.collection(INTAKE_DECISIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid))));
  for (const snap of snaps) {
    const uid = snap.id.split("__").pop() ?? "";
    if (snap.exists && isIdPart(uid)) out[uid] = (snap.data() ?? {}) as Record<string, unknown>;
  }
  return out;
}

/** This intake's decision documents as stored, by applicant, for the few fields their reader does not carry. */
async function rawDecisionDocs(db: Firestore, termId: string, intakeId: string): Promise<Record<string, Record<string, unknown>>> {
  const snap = await db.collection(INTAKE_DECISIONS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get();
  const out: Record<string, Record<string, unknown>> = {};
  for (const doc of snap.docs) {
    const uid = doc.id.split("__").pop() ?? "";
    if (isIdPart(uid)) out[uid] = (doc.data() ?? {}) as Record<string, unknown>;
  }
  return out;
}

export type PreviewView = {
  subject: string;
  /** "Hi Bea,", for the kinds that greet; null for the rest. */
  greeting: string | null;
  first: string;
  paragraphs: string[];
  button: { label: string; href: string } | null;
  /** The last line, for the kinds that are signed off; null for the rest. */
  signOff: string | null;
  link: string;
  /**
   * A place's promise (its day apart, as the email draws it in bold), its day to answer by, and the words of its two
   * choices; null for every other kind.
   */
  offer: { promise: { before: string; day: string; after: string } | null; box?: string[]; answerBy: string | null; choices: string[] } | null;
};

/** A read that can also be refused because what it would draw cannot be drawn now: a place with no day to promise. */
export type OfferAnswer<T> = Answer<T> | { ok: false; status: 409; error: string };

/**
 * The email exactly as that person would get it, for a decider. No address is in it. A place is drawn with the days
 * it would carry if it went now; while it could not go (no day for groups to go out, or the day to reply by gone),
 * the answer is the sentence its send would be refused with.
 */
export async function readPreview(db: Firestore, user: SessionUser, termId: string, intakeId: string, uid: string): Promise<OfferAnswer<PreviewView>> {
  if (!isIdPart(uid)) return notFound();
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  if (!(await isDeciderOn(db, user, termId, intakeId))) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  if (!canDecide(user, world.access, { termId, intakeId, uid })) return notFound();
  const decision = world.decisions.get(uid);
  const pending = decision && !decision.unreadable ? pendingOutcome(decision) : null;
  if (!decision || pending === null) return notFound();
  const app = world.applications.find((each) => each.uid === uid) ?? null;
  const outcome = pending as DecideOutcome;
  const target = outcome === "suggest" ? inviteTarget(world.context.term.programmes, decision.suggestedIntake) : null;
  const held = outcome === "accept" || target ? await placeHolders(db, termId, intakeId, world.settings) : new Set<string>();
  const second = (outcome === "accept" || target !== null) && held.has(uid);
  const kind = kindFor(outcome, second, target);
  if (!kind) return notFound();
  const other = decision.suggestedIntake ? own(world.context.term.programmes, decision.suggestedIntake.intakeId) : undefined;
  const invitedSettings = target ? (await invitedCoursesSettings(db, termId, world.context.term.programmes, [decision]))[target.intakeId] : undefined;
  let offer: OfferDays | null = null;
  if (kind === "accept" && decision.groupId) {
    // A PLACE THAT NAMES A GROUP: the email that will go, its box drawn as its send would keep the group now, and
    // refused only for what that send asks (the group still meets and can be dated, the day to reply by, week 1).
    const entry = world.context.entry;
    const runId = entry.runId && isId(entry.runId) ? entry.runId : null;
    const runRead = runId ? readRun(runId, (await db.collection(RUNS_COLLECTION).doc(runId).get()).data()) : null;
    const group = runRead && runId && isId(decision.groupId) ? liveGroupOf(await db.collection("courseGroups").doc(decision.groupId).get(), runId) : null;
    if (!runRead || !group) return { ok: false, status: 409, error: notMeeting(null) };
    const kept = offerGroupNow(runRead.run, group, new Date());
    if (!kept.ok) return { ok: false, status: 409, error: kept.error };
    const refused = groupPlaceRefusalNow({ replyBy: world.settings?.offerReplyBy ?? null, week1: entry.week1 }, new Date());
    if (refused) return { ok: false, status: 409, error: refused };
    offer = groupOfferDays(kept.group, entry.week1, world.settings?.offerReplyBy ?? null);
  } else if (kind === "accept") {
    const days = daysNow(world.settings, world.context.entry.week1, await groupsGoOutOf(db, world.context.entry.runId), new Date());
    if (!days.ok) return { ok: false, status: 409, error: days.error };
    offer = days.days;
  }
  const drawn = drawOutcome({
    kind,
    to: "",
    termId,
    intakeId: target ? target.intakeId : intakeId,
    course: target ? target.name : world.context.entry.name,
    term: world.context.term.round.label,
    // A second place's words are the admin's own, written when they send it.
    message: kind === "second-place" ? YOUR_OWN_MESSAGE_GOES_HERE : kind === "invitation" ? "" : decision.message,
    bookingLink: outcome === "interview" ? decision.bookingLink : "",
    otherCourse: other?.name ?? "",
    wording: target && (kind === "invitation" || kind === "second-place") ? (invitedSettings?.outcomeWording[kind] ?? null) : (world.settings?.outcomeWording[kind] ?? null),
    firstName: app ? firstNameOf(app.displayName) : "",
    offer,
  });
  return { ok: true, value: previewOf(drawn.lines) };
}

// ---------------------------------------------------------------------------
// One application's decide panel
// ---------------------------------------------------------------------------

export type PanelView = {
  /** Decide, hold, clear and send: an admin or this intake's lead. Reversal and a second place's send: admins alone. */
  role: "admin" | "lead";
  /** Nothing sent; an interview sent and open; on the waiting list and open; an offer withdrawn and open; something final sent. */
  state: "open" | "interview-sent" | "waiting-list" | "withdrawn" | "sent";
  /** What is chosen and waiting, or what was last sent when nothing waits. */
  outcome: DecideOutcome | null;
  waiting: boolean;
  hold: { reason: string; lookAgainOn: string | null } | null;
  message: string;
  bookingLink: string;
  suggestedIntakeId: string | null;
  interview: { invitedOn: string | null; metOn: string | null; notes: string };
  /**
   * The open interview's day and time in London ("Tue 26 Jan, 3pm"), with the London day and clock the dialog changes
   * them from, how and where; null for one sent with a booking link, and when none is open.
   */
  meeting: { when: string; day: string; time: string; mode: "in-person" | "remote"; place: string; link: string } | null;
  /** The day they were put on the waiting list, while they are on it; null otherwise. */
  waitingListOn: string | null;
  /**
   * What happened to the latest offer since it was sent, each with who and when: each reminder, each more time, and
   * its withdrawal with the team's reason. Empty for anything else.
   */
  history: string[];
  /**
   * Whether the last send's email went: true when the address took it, false when it did not (held, suppressed or
   * refused, or not yet finished), null when nothing has been sent.
   */
  lastEmailWent: boolean | null;
  /** "Invite to interview" may be pressed: nothing final has been sent, and no interview is open that they have met at. */
  mayInvite: boolean;
  /** How many sends the decision holds now: the dialog sends it back, so a press from an older screen is refused. */
  sends: number;
  /** The Interview email has been tested for this intake as it is worded now, so an invitation can go. */
  interviewTested: boolean;
  /** The society's shared inbox, which a test can be sent to, or null when none is set. */
  sharedInbox: string | null;
  /** Accepting this person would be a second place this term. */
  secondPlace: boolean;
  /** The other intakes of the term, for "Suggest another course". */
  intakes: { id: string; name: string; invitationOnly: boolean }[];
  /** What was last sent, as the reversal asks about it. */
  sentLine: string | null;
  reversals: number;
  /** The name on their application, for the interview dialog's title. */
  name: string;
  firstName: string;
  course: string;
  term: string;
  /**
   * Offering a place, while one could be chosen here: the places left after this one (null with no number set), the
   * places waiting in Ready to send, the day a place sent now asks to be answered by, the Accepted email's test, why
   * a place could not go now, and the email as it would go to this person. Null once something final has been sent,
   * and after an interview until they have met.
   */
  offer: {
    placesLeft: number | null;
    ready: number;
    replyBy: string | null;
    /** The Accepted email's test, while it counts: its day, and whether it was the caller's. */
    tested: { on: string | null; byYou: boolean } | null;
    /** The refusal a send would give for want of that test, or null. */
    untested: string | null;
    /** The refusal a send would give for want of a day to promise, or because the day to reply by has gone, or null. */
    blocked: string | null;
    email: PreviewView | null;
    /**
     * A place may name a group: the intake's run's groups that still meet, each as the choice says it with its places
     * left (open offers naming it counted), the one this decision names, whether one must be named (the day groups
     * go out has passed), and what a place naming one would be refused with now (it promises no day). Empty while
     * the run has no group that meets. Each group carries the email a place naming it would be now (`email`, null when
     * it cannot be drawn), which the confirm shows once it is chosen.
     */
    groups: (OfferGroupChoice & { email: PreviewView | null })[];
    groupId: string | null;
    groupRequired: boolean;
    blockedWithGroup: string | null;
  } | null;
  /**
   * A place that was sent: the day it asked to be answered by ("Fri 22 Jan", or null when it asked for none), and
   * whether "Read the email" has an email to show (`readSentOffer`): the copy kept when it went, or for a place sent
   * before copies were kept, the email drawn from today's words. Null for anything else.
   */
  sentOffer: { replyBy: string | null; readable: boolean } | null;
  /** Pangram's check and Claude's read, and when and by whom each was last run. PRESENT FOR AN ADMIN ALONE: the key is absent from everybody else's payload. */
  assessment?: AssessmentBlock;
};

/** The decide panel of one application, for a decider. Everybody else, and the applicant themselves, is told "Not found". */
export async function readDecisionPanel(db: Firestore, user: SessionUser, termId: string, intakeId: string, uid: string): Promise<Answer<PanelView>> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return notFound();
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  if (!(await isDeciderOn(db, user, termId, intakeId))) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  const role = roleOnIntake(user, world.access);
  if ((role !== "admin" && role !== "lead") || !canDecide(user, world.access, { termId, intakeId, uid })) return notFound();
  const app = world.applications.find((each) => each.uid === uid);
  if (!app || !isReviewable(app)) return notFound();
  const decision = world.decisions.get(uid) ?? null;
  const held = await placeHolders(db, termId, intakeId, world.settings);
  const waiting = decision && !decision.unreadable ? pendingOutcome(decision) : null;
  const last = decision && decision.sent.length > 0 ? decision.sent[decision.sent.length - 1] : null;
  const state: PanelView["state"] =
    !decision || !decision.wasSent
      ? "open"
      : finalWasSent(decision)
        ? "sent"
        : waitingListIsOpen(decision)
          ? "waiting-list"
          : withdrawalIsOpen(decision)
            ? "withdrawn"
            : "interview-sent";
  const meeting = decision && interviewIsOpen(decision) ? decision.meeting : null;
  const since = onWaitingListSince(decision);
  const raw = decision ? (await db.collection(INTAKE_DECISIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get()).data() : undefined;
  // Whether the last send's email went, read off its marker as Ready to send reads it.
  let lastEmailWent: boolean | null = null;
  if (decision && decision.sent.length > 0) {
    const marks = raw ? own(raw as Record<string, unknown>, "emails") : undefined;
    const mark = marks && typeof marks === "object" ? own(marks as Record<string, unknown>, `s${decision.reversals.length}_${decision.sent.length - 1}`) : undefined;
    const record = mark && typeof mark === "object" ? (mark as Record<string, unknown>) : null;
    lastEmailWent = Boolean(record && (record.doneAt || record.outcome === "went"));
  }
  // The admin-only block is built only for an admin: for anybody else the key is never there.
  let assessment: AssessmentBlock | undefined;
  if (canReadAssessment(user, world.access, { termId, intakeId, uid })) {
    const current = currentFingerprint({ app, entry: world.context.entry, term: world.context.term }, world.context.sets, intakeId);
    assessment = await assessmentBlockOf(db, intakeId, (raw as Record<string, unknown> | undefined)?.assessment, current);
  }
  const outcome = (waiting ?? (decision?.wasSent ? lastSentOutcome(decision) : decision?.outcome ?? null)) as DecideOutcome | null;
  // Offering a place, where one could be chosen: as the panel's own choices allow it.
  const mayOffer = state === "open" || state === "waiting-list" || state === "withdrawn" || (state === "interview-sent" && decision?.interview.metAt != null);
  let offer: PanelView["offer"] = null;
  if (mayOffer) {
    const entry = world.context.entry;
    const held = countPlaces(entry.places, world.applications, { termId, intakeId, exceptUid: uid }).held;
    const ready = world.applications.filter((each) => each.uid !== uid && pendingOutcome(world.decisions.get(each.uid) ?? null) === "accept").length;
    const groupsGoOutOn = await groupsGoOutOf(db, entry.runId);
    const days = daysNow(world.settings, entry.week1, groupsGoOutOn, new Date());
    const runGroups = await runGroupsOf(db, entry.runId);
    // Each group's email, as a place naming it would go to this person now: what the confirm shows once it is chosen.
    const runRead = runGroups.length > 0 && entry.runId ? readRun(entry.runId, (await db.collection(RUNS_COLLECTION).doc(entry.runId).get()).data()) : null;
    const seatedIn = await seatsOfOpenOffers(db, entry.runId, world.applications);
    const groups = offerGroupChoices(runGroups, world.applications, world.settings?.peoplePerGroup ?? null, uid, seatedIn).map((choice) => {
      const doc = runGroups.find((group) => group.id === choice.id);
      const kept = doc && runRead ? offerGroupNow(runRead.run, doc, new Date()) : null;
      const email =
        kept && kept.ok
          ? placeEmailFor(termId, intakeId, entry.name, world.context.term.round.label, world.settings, app.displayName, groupOfferDays(kept.group, entry.week1, world.settings?.offerReplyBy ?? null))
          : null;
      return { ...choice, email };
    });
    const today = londonDateKey(new Date());
    const standing = world.settings ? outcomeTestStanding("accept", world.settings) : ({ state: "none" } as const);
    const fresh = standing.state === "fresh" ? standing : null;
    offer = {
      placesLeft: entry.places === null ? null : entry.places - held - ready - 1,
      ready,
      replyBy: dayOfKey(world.settings?.offerReplyBy ?? null),
      tested: fresh ? { on: fresh.at ? londonDayLabel(fresh.at) : null, byYou: fresh.byUid === user.uid } : null,
      untested: fresh ? null : testFirst(OUTCOME_KIND_LABEL.accept),
      // While offers are held (`../offerHold.ts`) the panel's Send now is off, with the sentence beside it.
      blocked: offersWaitForCertificateRule() ? OFFERS_WAIT_FOR_CERTIFICATE_RULE : days.ok ? null : days.error,
      email: days.ok ? placeEmailFor(termId, intakeId, entry.name, world.context.term.round.label, world.settings, app.displayName, days.days) : null,
      groups,
      groupId: decision && !decision.wasSent && waiting === "accept" && groups.some((group) => group.id === decision.groupId) ? decision.groupId : null,
      groupRequired: groups.length > 0 && Boolean(groupsGoOutOn && isValidDateKey(groupsGoOutOn) && groupsGoOutOn < today),
      blockedWithGroup: offersWaitForCertificateRule()
        ? OFFERS_WAIT_FOR_CERTIFICATE_RULE
        : groupPlaceRefusalNow({ replyBy: world.settings?.offerReplyBy ?? null, week1: entry.week1 }, new Date()),
    };
  }
  // A place that was sent: its own day to reply by, and whether "Read the email" has an email to show.
  let sentOffer: PanelView["sentOffer"] = null;
  if (state === "sent" && last?.outcome === "accept" && app.result?.outcome === "accept" && decision) {
    const entry = world.context.entry;
    const needsDay = !last.copy && !last.groupsBy;
    const shown = sentPlaceEmail(
      {
        termId,
        intakeId,
        courseName: entry.name,
        term: world.context.term.round.label,
        week1: entry.week1,
        settings: world.settings,
        displayName: app.displayName,
        result: app.result,
        last,
        second: sentSecond(raw as Record<string, unknown> | undefined, decision.sent.length - 1),
      },
      needsDay ? await groupsGoOutOf(db, entry.runId) : null,
    );
    sentOffer = { replyBy: dayOfKey(app.result.replyBy), readable: shown !== null };
  }
  return {
    ok: true,
    value: {
      role,
      state,
      outcome: outcome && (outcome as string) in OUTCOME_LABEL ? outcome : null,
      waiting: waiting !== null,
      hold: decision && !decision.wasSent && decision.hold ? { reason: decision.hold.reason, lookAgainOn: civil(decision.hold.lookAgainOn) } : null,
      message: decision?.message ?? "",
      bookingLink: decision?.bookingLink ?? "",
      suggestedIntakeId: decision?.suggestedIntake?.intakeId ?? null,
      interview: { invitedOn: day(decision?.interview.invitedAt ?? null), metOn: day(decision?.interview.metAt ?? null), notes: decision?.interview.notes ?? "" },
      meeting: meeting
        ? { when: meetingWhen(meeting.at), day: londonWallClockOf(meeting.at).dateKey, time: londonWallClockOf(meeting.at).hhmm, mode: meeting.mode, place: meeting.place, link: meeting.link }
        : null,
      waitingListOn: since ? day(since) : null,
      history: decision ? await offerHistory(db, world.context.entry.runId, uid, decision) : [],
      lastEmailWent,
      mayInvite: state === "open" || state === "waiting-list" || state === "withdrawn" || (state === "interview-sent" && !decision?.interview.metAt),
      sends: decision?.sent.length ?? 0,
      interviewTested: world.settings !== null && outcomeTestStanding("interview", world.settings).state === "fresh",
      sharedInbox: sharedInboxAddress(),
      secondPlace: held.has(uid),
      intakes: world.context.term.programmeIds
        .filter((id) => id !== intakeId)
        .flatMap((id) => {
          const entry = own(world.context.term.programmes, id);
          return entry ? [{ id, name: entry.name, invitationOnly: entry.joinMode === "invitation" }] : [];
        }),
      sentLine: last && last.outcome ? `${OUTCOME_LABEL[last.outcome as DecideOutcome] ?? "Sent"}${last.at ? `, ${day(last.at)}` : ""}` : null,
      reversals: decision?.reversals.length ?? 0,
      name: app.displayName,
      firstName: firstNameOf(app.displayName),
      course: world.context.entry.name,
      term: world.context.term.round.label,
      offer,
      sentOffer,
      ...(assessment ? { assessment } : {}),
    },
  };
}

/**
 * "READ THE EMAIL", as a decider reads it: the email a place's send kept, its subject and plain-text part exactly as
 * they went (`kept`); or, for a place sent before the site kept a copy of each one, the email drawn from today's words
 * with the days that send stored (or, with none stored, the days the intake gives now), under the one line that says
 * so. No address is in either.
 */
export type SentEmailView = { kept: true; subject: string; text: string } | { kept: false; note: string; email: PreviewView };

/**
 * A sent place's email as "Read the email" shows it, or null when there is nothing to show: a place sent before the
 * site kept a copy, with no day for its groups stored on the send or set on the intake now, cannot be drawn.
 */
function sentPlaceEmail(
  input: {
    termId: string;
    intakeId: string;
    courseName: string;
    term: string;
    week1: string | null;
    settings: Pick<IntakeSettingsDoc, "outcomeWording"> | null;
    displayName: string;
    result: { message: string; replyBy: string | null };
    last: DecisionSend;
    second: boolean;
  },
  groupsGoOutOn: string | null,
): SentEmailView | null {
  const { last } = input;
  if (last.copy) return { kept: true, subject: last.copy.subject, text: last.copy.text };
  const kind: OutcomeEmailKind = input.second ? "second-place" : "accept";
  const groupsBy = last.groupsBy ?? (groupsGoOutOn && isValidDateKey(groupsGoOutOn) ? groupsGoOutOn : null);
  if (kind === "accept" && !groupsBy) return null;
  try {
    const drawn = drawOutcome({
      kind,
      to: "",
      termId: input.termId,
      intakeId: input.intakeId,
      course: input.courseName,
      term: input.term,
      message: input.result.message,
      bookingLink: "",
      otherCourse: "",
      wording: input.settings?.outcomeWording[kind] ?? null,
      firstName: firstNameOf(input.displayName),
      offer:
        kind === "accept"
          ? { week1: dayOfKey(last.week1 ?? input.week1) ?? "", groupsBy: dayOfKey(groupsBy) ?? "", replyBy: dayOfKey(last.replyBy ?? input.result.replyBy) ?? "" }
          : null,
    });
    return { kept: false, note: SENT_BEFORE_A_COPY, email: previewOf(drawn.lines) };
  } catch {
    return null;
  }
}

/** Whether a send entry, as stored, is a second place's. */
function sentSecond(raw: Record<string, unknown> | undefined, at: number): boolean {
  const entry = raw && Array.isArray(raw.sent) ? (raw.sent[at] as Record<string, unknown> | undefined) : undefined;
  return entry?.second === true;
}

/**
 * "READ THE EMAIL": a place's email as that person was sent it, for the intake's deciders alone (an admin, or its
 * lead): the copy its send kept, or for a place sent before copies were kept, the email drawn from today's words under
 * the line that says so (`SentEmailView`). Everybody else, the applicant included, is told "Not found", and so is
 * anything that is not a place sent, or an older place that cannot be drawn. No address is in it.
 */
export async function readSentOffer(db: Firestore, user: SessionUser, termId: string, intakeId: string, uid: string): Promise<Answer<SentEmailView>> {
  if (!isId(termId) || !isIdPart(intakeId) || !isIdPart(uid)) return notFound();
  // The role is asked of the term alone, BEFORE the intake's applications, reviews, decisions and rankings are read.
  if (!(await isDeciderOn(db, user, termId, intakeId))) return notFound();
  const world = await loadWorld(db, termId, intakeId);
  if (!world) return notFound();
  if (!canDecide(user, world.access, { termId, intakeId, uid })) return notFound();
  const app = world.applications.find((each) => each.uid === uid);
  const decision = world.decisions.get(uid) ?? null;
  if (!app || !app.result || app.result.outcome !== "accept" || !decision || decision.unreadable || decision.sent.length === 0) return notFound();
  const at = decision.sent.length - 1;
  const last = decision.sent[at];
  if (last.outcome !== "accept") return notFound();
  const raw = (await db.collection(INTAKE_DECISIONS_COLLECTION).doc(intakeApplicationId(termId, intakeId, uid)).get()).data();
  const entry = world.context.entry;
  const needsDay = !last.copy && !last.groupsBy;
  const shown = sentPlaceEmail(
    {
      termId,
      intakeId,
      courseName: entry.name,
      term: world.context.term.round.label,
      week1: entry.week1,
      settings: world.settings,
      displayName: app.displayName,
      result: app.result,
      last,
      second: sentSecond(raw, at),
    },
    needsDay ? await groupsGoOutOf(db, entry.runId) : null,
  );
  return shown ? { ok: true, value: shown } : notFound();
}

/**
 * Of places whose own email did not go, the account ids a reminder or a more time has since reached (`offerReach`
 * "chased"), from their chase records read by id in one read. None read when there is none to ask about.
 */
async function chasedPlaces(
  db: Firestore,
  runId: string | null,
  places: readonly { uid: string; send: string; mark: Record<string, unknown> | null }[],
): Promise<Set<string>> {
  const out = new Set<string>();
  if (!runId || !isId(runId) || places.length === 0) return out;
  const snaps = await db.getAll(...places.map((place) => chaseRefOf(db, runId, place.uid, place.send)));
  snaps.forEach((snap, at) => {
    const place = places.at(at);
    const stored = snap.exists ? ((snap.data() ?? {}) as Record<string, unknown>) : null;
    if (place && offerReach(place.mark, stored) === "chased") out.add(place.uid);
  });
  return out;
}
