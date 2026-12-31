import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import WeekEmail from "@/emails/WeekEmail";
import { notReadyHeldWords, unpublishedHeldWords } from "@/features/courses/registerEndingWords";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { weekOpensTo } from "@/lib/courses/weekOpens";
import { memberExplainerOn } from "@/lib/courses/explainers/model";
import { readRunExplainers } from "@/lib/courses/explainers/readers";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { earlierWeeksNotDone } from "@/lib/courses/groupWeekWork/earlier";
import { nextWeekChangeLine } from "@/lib/courses/sessionChange/model";
import { resolveSessions, sessionInstants, type ResolvedSession } from "@/lib/courses/sessions";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekTaskNeeds } from "@/lib/courses/weekBlocks/thisWeekRows";
import { blockWeekAsks, legacyWeekAsks } from "@/lib/courses/weekEmails/model";
import {
  missingWeekOpenValues,
  thisWeekEmailWords,
  weekOpenEmailWords,
  type WeekOpenFacts,
  type WeekOpenValue,
} from "@/lib/courses/weekEmails/words";
import { dispatchSends } from "@/lib/email/dispatch";
import {
  resolveNoticeAudience,
  type CohortAudience,
  type CohortRecipient,
} from "@/lib/email/courseFacilitatorEmails";
import {
  courseNudgeSessionWhere,
  courseWeekUrl,
  groupNudgeMarkerId,
  weekOpenPlace,
} from "@/lib/email/courseNudgeEmail";
import { sendNotice } from "@/lib/email/notice";
import { firstWord } from "@/lib/firestore/applicationEmails";
import type { CoursesConfig } from "@/lib/firestore/config";
import { campusForWeek, sessionModeForWeek, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { courseEnrolmentId, normalizeCourseEnrolment, placementIsTold, visitInWeek, type CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { differsByWeek } from "@/lib/courses/groupsByWeek";
import { copyGroupIdFor } from "@/lib/courses/weekCopy";

/**
 * "WEEK N IS OPEN", TO ONE GROUP: the one place it is resolved, claimed and
 * sent, whichever lane sends it. It is the group's email about one of its
 * sessions: the week, when and where the group meets, what the week asks
 * for, and a button to its page (the words are
 * `src/lib/courses/weekEmails/words.ts`).
 *
 * Two lanes send it, and exactly one of them is live at a time:
 *
 *  - THE PUSH. A facilitator pushing the register after a session sends the
 *    group the email about its next session, 6 or 7 days before it. That is
 *    how it goes while the `courses-next-week-email` job is switched off.
 *  - THE SCHEDULE. With that job switched on, the email goes 6 days before
 *    each session at 9am in London (the group's first included), whatever
 *    happens to the register, and pushing (now "Finish the register") emails
 *    nobody.
 *
 * ── A NOTICE ────────────────────────────────────────────────────────────────
 * It reaches everybody holding a place in the group whose group has gone
 * out (in the group for the session's week, `groupForWeek`, which with no
 * record of groups by week is the group they are in now), whatever they
 * unsubscribed from (`resolveNoticeAudience`), says why
 * above its words, carries no unsubscribe link, and goes by email alone,
 * through the notice lane's door (`sendNotice`, surface `course-week`). It is
 * the people running the programme telling the people on it what this week
 * is; it used to be optional mail, and is not any more.
 *
 * ── THE TWO NEVER BOTH SEND ─────────────────────────────────────────────────
 * Two things hold it, and either alone would:
 *
 *  1. THE SWITCH. Both lanes read the job's own switch through one function
 *     (`nextWeekEmailIsScheduled`). The push sends only while it is off; the
 *     tick runs the job only while it is on.
 *  2. ONE MARKER. Both claim the SAME document, `courseNudges/gnudge__{runId}
 *     __{groupId}__{slotStartKey}[-occurrence]`, with `.create()`, before the
 *     first message goes. A switch flipped between a push and a tick finds the
 *     claim already taken and sends nothing.
 *
 * The marker lives in `courseNudges` rather than `schedulerMarkers` on
 * purpose, although one lane is a tick: the claim has to be ONE document that
 * a human press and a tick both aim at, and `courseNudges` is where the human
 * lane's claim has always lived.
 *
 * ── CLAIM BEFORE SEND ───────────────────────────────────────────────────────
 * Everything the email needs (the week, the audience) is read BEFORE the
 * claim, so a failure there leaves nothing claimed and the next attempt
 * starts clean. After the claim only the transport can fail, and a missed
 * email is recovered by an admin's per-group resend, which forces over the
 * claim and records that it did.
 *
 * ── WHOLE OR NOT AT ALL ─────────────────────────────────────────────────────
 * `whole: true` (the schedule, and any resend once the schedule is on) holds
 * the group's email when a fact it carries is empty (the group's day and
 * time, the week's title, what the week asks for) and says which, rather
 * than sending it without. `whole: false` is the push lane as it has always
 * been: a missing fact drops its words. A room not booked yet holds neither:
 * the email goes with "Room to be confirmed" in a line of its own, and so
 * does a room that holds a link, which is never printed as one; then the
 * outcome says so (`roomHoldsLink`), and the schedule puts a card on the
 * boards of the programme's lead and the admins to put it right.
 *
 * ── SOMEBODY VISITING FOR ONE WEEK: NEVER TWO, AND ONE WHEREVER POSSIBLE ────
 * Each group's email goes once, to the people due at its session when it
 * goes, and a visit can be arranged or called off between two groups' sends.
 * So a person's email of a week is also claimed once ACROSS THE RUN'S GROUPS:
 * a marker per person and week (`weekOpenPersonMarkerId`, in `courseNudges`
 * beside the group's), created with `.create()` as the group's is, just
 * before their message goes. A send leaves out anybody whose marker another
 * group's send made, when either that send or this one finds them on a
 * visit that week; a marker of the same group (its second session of the
 * week, an admin's resend) never stops anybody, and neither does one made
 * with no visit in play, so with no visit anywhere every send goes to
 * exactly whom it always did.
 *
 * Somebody visiting is in the host's audience for the week (`groupForWeek`)
 * AND in the audience of the group they belong to that week
 * (`belongingToo`), so whichever of the two sends reaches them first is the
 * one they get, and it is always about the session they go to: the host's
 * day, time and place, with the week's title and what it asks read from the
 * copy they work in, their own group's (`copyGroupIdFor`), never the host's.
 * When that copy is not published (or, sent whole, misses a value), the week
 * is not open for them yet: they are left out of that send, counted as
 * skipped and claimed by nobody, and the next send that reaches them once it
 * is published is theirs. When no send comes after, they get none. A visit
 * whose host no longer meets, or has no dated session that week, is read in
 * their own group's send as their own group's session.
 *
 * ── AN EARLIER WEEK NOT DONE ────────────────────────────────────────────────
 * Each person's email adds one line for any earlier week of theirs that is
 * not done, whose session has passed and which they had joined by then
 * (`earlierWeeksNotDone`), read before the claim with everything else, each
 * week judged on the copy that person reads it on (for somebody moved here
 * mid-term, the old group's copy of a week spent there). A read of it that
 * fails leaves the line out rather than hold the group's email.
 *
 * ── WHAT A PRESS WOULD DO, SAID BEFORE IT ───────────────────────────────────
 * The register's page says what pressing its button emails before anybody
 * presses (`previewNextWeekEmails`, through `src/lib/courses/pushEmail.ts`).
 * It asks the very decision the send makes (`prepareNextWeekEmail`), so the
 * page and the press cannot disagree about who is emailed, or why nobody is.
 */

/** Who is sending, recorded on the marker. */
export type NextWeekEmailSender =
  | { kind: "push"; uid: string }
  | { kind: "schedule"; jobId: string };

export type NextWeekEmailOutcome = {
  /** Emails that went. */
  sent: number;
  /** Recipients dropped along the way: no address, suppressed, failed. */
  skipped: number;
  /** True when this send went over a claim somebody had already taken. */
  forced: boolean;
  /**
   * Why nothing went, when nothing did; null when mail went. Never an error:
   * each is a complete outcome a caller can put in front of a person.
   */
  reason: string | null;
  /** Which of the reasons, for a caller that branches on it. */
  held:
    | "no-date"
    | "unpublished"
    | "not-ready"
    | "missing"
    | "refused"
    | "nobody"
    | "had"
    | "claimed"
    | null;
  /** The empty values that held a whole email. Empty otherwise. */
  missing: WeekOpenValue[];
  /**
   * Present, and true, when mail went for a session whose room holds a link:
   * it said "Room to be confirmed", and the schedule tells the programme's
   * lead and the admins, who used to be told by holding it.
   */
  roomHoldsLink?: true;
  /**
   * Present, and true, when an admin's Resend was offered over a state of the
   * week's email that has moved on since (`ResendOffered`): nothing was sent.
   */
  movedOn?: true;
};

/**
 * WHAT A RESEND WAS OFFERED OVER, as the register's page was shown it: the
 * week's email not claimed (a hold since put right, so the press is its first
 * send), or claimed with `forceCount` resends on its claim (a claim the
 * page's own press just made, which went to fewer people than it said). The
 * send compares it with the claim as stored, inside its own claim, and sends
 * nothing when the two differ: somebody else sent it, a second tab did, or a
 * retry after an answer that never arrived. A register of an intake's course
 * sends it; a Resend that sends none (the grid's) is exactly as before.
 */
export type ResendOffered = { claimed: false } | { claimed: true; forceCount: number };

/** The most resends a claim can carry that a page's offer may name. */
const MAX_OFFERED_FORCES = 1000;

/** A request's `offered`, or null when it is not one. */
export function resendOfferedOf(raw: unknown): ResendOffered | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { claimed, forceCount, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return null;
  if (claimed === false) return forceCount === undefined ? { claimed: false } : null;
  if (claimed !== true) return null;
  return typeof forceCount === "number" && Number.isInteger(forceCount) && forceCount >= 0 && forceCount <= MAX_OFFERED_FORCES ? { claimed: true, forceCount } : null;
}

/** How many resends a stored claim carries: 0 where it records none. */
function forceCountOf(marker: Record<string, unknown> | undefined): number {
  return typeof marker?.forceCount === "number" ? marker.forceCount : 0;
}

/**
 * This lane's voice in the shared audience derivation. The advice names the
 * GROUP: the ceiling is counted on this group's places.
 */
const LANE = {
  logTag: "courses week open email",
  overCapAdvice: "split the group",
} as const;

/**
 * ALREADY_EXISTS out of `.create()`. The Admin SDK surfaces the raw gRPC
 * status (6); the string forms are accepted because the emulator and some
 * transport paths report the canonical name instead.
 */
function isAlreadyExists(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 6 || code === "already-exists" || code === "ALREADY_EXISTS";
}

/** The marker for one group's email about one session, or null with no dates. */
export function nextWeekEmailMarkerId(
  runId: string,
  groupId: string,
  session: Pick<ResolvedSession, "slotStartKey" | "occurrence">,
): string | null {
  if (!session.slotStartKey) return null;
  return groupNudgeMarkerId(runId, groupId, session.slotStartKey, session.occurrence);
}

/** What one group's email would say, and whether it can go. */
export type NextWeekEmailReading = {
  published: boolean;
  /**
   * An intake of a per-course term names the run: the email is the pointer
   * to the current week (`thisWeekEmailWords`), and goes only for a week the
   * one function opens to people taking part (`weekOpensTo`: marked ready).
   */
  perCourse: boolean;
  /** The week opens to people taking part (`weekOpensTo`): marked ready on a per-course term, published elsewhere. */
  opens: boolean;
  /** The facts it carries that are empty, of the ones a whole email needs. */
  missing: WeekOpenValue[];
  /** Everything it says, but the greeting. */
  facts: WeekOpenFacts;
  week: Awaited<ReturnType<typeof resolveWeekDoc>>["week"];
  /** The session is in a room and its room holds a link: the email says "Room to be confirmed". */
  roomHoldsLink: boolean;
};

/**
 * Read what one group's email about `session` would carry: the week as this
 * group sees it (its own copy when it has one), whether that week is
 * published, every fact the email says, and which of them are empty.
 *
 * AN EXPLAINER an admin scheduled at the start of the session is read here,
 * when the email is built, so the line goes only in an email that has not
 * gone yet. It is never a value a whole email waits for, and a read of it
 * that fails leaves the line out rather than hold the group's email: each
 * person's ticket says it either way.
 */
export async function readNextWeekEmail(
  db: Firestore,
  args: {
    run: CourseRunDoc;
    group: CourseGroupDoc;
    session: ResolvedSession;
    feedbackUrl: string;
    appUrl: string;
    /**
     * The group whose copy of the week the email's words are read from, when
     * it is not the session's group's: a visitor's own group's
     * (`copyGroupIdFor`). Everything about the session is the session's
     * group's either way.
     */
    copyGroupId?: string;
    /** Whether an intake of a per-course term names the run, when the caller has read it; read here otherwise. */
    perCourse?: boolean;
  },
): Promise<NextWeekEmailReading> {
  const { run, group, session } = args;
  const perCourse = args.perCourse ?? (await runNamedByIntake(db, run.id));
  // Asked beside the week, and waited for after it.
  const explainersRead = readRunExplainers(db, run.id).catch((err: unknown) => {
    console.error("[courses week open email] explainers could not be read", run.id, err);
    return [];
  });
  const { week } = await resolveWeekDoc(db, run.id, args.copyGroupId ?? group.id, session.weekId);
  const explainers = await explainersRead;
  const sessions = resolveSessions(run, group);
  const blocks = week && isBlockWeek(week) ? week.blocks : null;
  // Whether a room is owed, by the same place the line is printed from
  // (`weekOpenPlace` prints `where` exactly as below), so the two agree.
  const place = weekOpenPlace(session.session, sessionModeForWeek(group, session.weekId), campusForWeek(group, session.weekId));
  const facts: WeekOpenFacts = {
    courseTitle: run.courseTitle,
    weekNumber: session.weekNumber,
    weekTitle: week?.title ?? "",
    sessionAt: sessionInstants(session).startsAt,
    where: courseNudgeSessionWhere(session.session, sessionModeForWeek(group, session.weekId), campusForWeek(group, session.weekId)),
    first: sessions[0]?.sessionKey === session.sessionKey,
    // A cancelled session's email says it is off, why, and when the group
    // meets next, in place of when and where it meets; the session after one
    // says it covers both weeks (`nextWeekChangeLine`).
    cancelled: session.cancelled,
    change: nextWeekChangeLine(sessions, group, session),
    asks: blocks ? blockWeekAsks(blocks, weekTaskNeeds(blocks)) : week ? legacyWeekAsks(week) : [],
    weekUrl: courseWeekUrl(args.appUrl, run.id, session.weekNumber),
    feedbackUrl: args.feedbackUrl,
    staysOpen: blocks !== null,
    explainer: memberExplainerOn(explainers, group.id, session.sessionKey),
  };
  // In a room, with none booked yet (its room empty, or holding a link that
  // is never printed as one): the email goes and says so. Not for a session
  // held online, nor a group that meets online.
  facts.roomToBeConfirmed = !session.cancelled && place.roomToBeConfirmed;
  const missing = week ? missingWeekOpenValues(facts) : [];
  // Whether the week opens to people taking part, by the one function: on a per-course term the RUN's own week,
  // where ready lives, marked ready; elsewhere the week as this group reads it, published, as before.
  const opens = perCourse
    ? weekOpensTo((await resolveWeekDoc(db, run.id, null, session.weekId)).week, "participant", true)
    : Boolean(week?.published);
  return { published: Boolean(week?.published), perCourse, opens, missing, facts, week, roomHoldsLink: !session.cancelled && place.roomHoldsLink };
}

/**
 * One person's claim on the email of one week of the run, across every group
 * (`wkopen__`): construct-only, never parsed. A prefix of its own, so it can
 * collide with neither a group's claim nor the send throttle in the same
 * collection; `runId` is stored on it, so destroying a run takes it.
 */
export function weekOpenPersonMarkerId(runId: string, uid: string, weekId: string): string {
  return `wkopen__${runId}__${uid}__${weekId}`;
}

/**
 * Whether a person's claim on a week, as stored, says they have had its email
 * from ANOTHER group's send in a way that stands: that send, or this one,
 * found them on a one-week visit that week. A claim of this group (its second
 * session of the week, a resend) never does; nor does one made with no visit
 * in play, so that with no visit anywhere nothing changes.
 */
function hadItElsewhere(claim: Record<string, unknown> | undefined, groupId: string, visitingNow: boolean): boolean {
  if (!claim || claim.groupId === groupId) return false;
  return claim.visit === true || visitingNow;
}

/** Who one group's email goes to, each with the words they are sent: decided before anything is claimed. */
type RecipientsPlan = {
  recipients: CohortRecipient[];
  readingOf: Map<string, NextWeekEmailReading>;
  /** Who has a one-week visit in the email's week: said on their claim. */
  visiting: Set<string>;
  /** Left out because the copy they work in is not ready (unpublished, or a value missing). */
  skipped: number;
  /** Left out because they had the week's email from another group's send (`hadItElsewhere`). */
  hadIt: number;
};

/**
 * WHO OF THE GROUP'S AUDIENCE THIS SEND REACHES, AND WITH WHICH WORDS, read
 * only: the send and the register's preview both ask it, so the count on the
 * button is the count that goes. Everybody is on the group's own reading but
 * somebody whose weeks differ (a one-week visit, a record of groups by week),
 * whose place is read by id: their copy of the week, and for somebody
 * visiting ANOTHER group that week, the host's session. Then each person's
 * claim on the week is read, and whoever had it from another group's send is
 * left out (`hadItElsewhere`).
 */
async function planRecipients(
  db: Firestore,
  args: {
    run: CourseRunDoc;
    group: CourseGroupDoc;
    session: ResolvedSession;
    reading: NextWeekEmailReading;
    members: readonly CohortRecipient[];
    whole: boolean;
    config: CoursesConfig;
    appUrl: string;
  },
): Promise<RecipientsPlan> {
  const { run, group, session } = args;
  const out: RecipientsPlan = { recipients: [], readingOf: new Map(), visiting: new Set(), skipped: 0, hadIt: 0 };
  const uids = args.members.map((member) => member.uid);
  if (uids.length === 0) return out;
  const [placeSnaps, claimSnaps] = await Promise.all([
    db.getAll(...uids.map((uid) => db.collection("courseEnrolments").doc(courseEnrolmentId(run.id, uid)))),
    db.getAll(...uids.map((uid) => db.collection("courseNudges").doc(weekOpenPersonMarkerId(run.id, uid, session.weekId)))),
  ]);
  // Only a place whose weeks differ: everybody else reads the group's own email.
  const places = new Map<string, CourseEnrolmentDoc>();
  for (const snap of placeSnaps) {
    if (!snap.exists) continue;
    const place = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
    // Only a place Publish has told (every recipient's is: the notice audience asks it too).
    if (place.uid && placementIsTold(place) && differsByWeek(place)) places.set(place.uid, place);
  }
  const claims = new Map<string, Record<string, unknown>>();
  for (const snap of claimSnaps) if (snap.exists) claims.set(snap.id, (snap.data() ?? {}) as Record<string, unknown>);

  // The groups somebody here visits that week: the session they go to is theirs.
  const hostIds = [
    ...new Set(
      [...places.values()].map((place) => visitInWeek(place, session.weekNumber)?.groupId ?? "").filter((id) => id && id !== group.id && !id.includes("/")),
    ),
  ];
  const hosts = new Map<string, CourseGroupDoc>();
  for (const snap of hostIds.length ? await db.getAll(...hostIds.map((id) => db.collection("courseGroups").doc(id))) : []) {
    if (!snap.exists) continue;
    const host = normalizeCourseGroup(snap.id, snap.data() ?? {});
    if (!host.archived && host.runId === run.id) hosts.set(host.id, host);
  }

  // Each email's words, read once per session and copy.
  const readings = new Map<string, Promise<NextWeekEmailReading | null>>();
  const readingFor = (sessionGroup: CourseGroupDoc, at: ResolvedSession, copy: string): Promise<NextWeekEmailReading | null> => {
    if (sessionGroup.id === group.id && copy === group.id) return Promise.resolve(args.reading);
    const key = `${sessionGroup.id}|${at.sessionKey}|${copy}`;
    let reading = readings.get(key);
    if (!reading) {
      reading = readNextWeekEmail(db, {
        run,
        group: sessionGroup,
        session: at,
        feedbackUrl: args.config.weeklyFeedbackUrl,
        appUrl: args.appUrl,
        copyGroupId: copy,
        perCourse: args.reading.perCourse,
      }).then((own) => (own.week && own.published && own.opens && !(args.whole && own.missing.length > 0) ? own : null));
      readings.set(key, reading);
    }
    return reading;
  };

  for (const member of args.members) {
    const place = places.get(member.uid);
    const visit = place ? visitInWeek(place, session.weekNumber) : null;
    if (hadItElsewhere(claims.get(weekOpenPersonMarkerId(run.id, member.uid, session.weekId)), group.id, visit !== null)) {
      out.hadIt += 1;
      continue;
    }
    const copy = (place ? copyGroupIdFor(place, session.weekNumber, place.groupId) : null) ?? group.id;
    // Visiting another group that week: the host's session, while it meets and has one dated.
    const host = visit && visit.groupId !== group.id ? (hosts.get(visit.groupId) ?? null) : null;
    const hostSession = host ? (resolveSessions(run, host).find((each) => each.weekNumber === session.weekNumber && each.dateKey !== "") ?? null) : null;
    const own = host && hostSession ? await readingFor(host, hostSession, copy) : await readingFor(group, session, copy);
    if (!own) {
      out.skipped += 1;
      continue;
    }
    out.readingOf.set(member.uid, own);
    out.recipients.push(member);
    if (visit) out.visiting.add(member.uid);
  }
  return out;
}

/**
 * Claim one person's email of the week for this group's send, just before it
 * goes: true when it is theirs to send, false when another group's send
 * already claimed it in a way that stands (`hadItElsewhere`).
 */
async function claimPersonWeek(
  db: Firestore,
  args: { run: CourseRunDoc; group: CourseGroupDoc; session: ResolvedSession; uid: string; visiting: boolean; now: Date },
): Promise<boolean> {
  const ref = db.collection("courseNudges").doc(weekOpenPersonMarkerId(args.run.id, args.uid, args.session.weekId));
  try {
    await ref.create({
      kind: "week-open-person",
      runId: args.run.id,
      uid: args.uid,
      groupId: args.group.id,
      weekNumber: args.session.weekNumber,
      weekId: args.session.weekId,
      sessionKey: args.session.sessionKey,
      visit: args.visiting,
      sentAt: args.now,
    });
    return true;
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
    const claim = (await ref.get()).data();
    return !hadItElsewhere(claim as Record<string, unknown> | undefined, args.group.id, args.visiting);
  }
}

/** An outcome in which nothing went, and why. */
function heldOutcome(
  held: NextWeekEmailOutcome["held"],
  reason: string,
  extra: Partial<NextWeekEmailOutcome> = {},
): NextWeekEmailOutcome {
  return { sent: 0, skipped: 0, forced: false, reason, held, missing: [], ...extra };
}

/** One group's email once nothing stops it: what it says and who it goes to, nothing claimed yet. */
type PreparedEmail = {
  ready: true;
  markerId: string;
  reading: NextWeekEmailReading;
  /** Who it goes to, and with which words (`planRecipients`, of the people `resolveNoticeAudience` answers). */
  plan: RecipientsPlan;
  skipped: number;
};

/**
 * EVERYTHING `sendNextWeekEmail` DECIDES BEFORE IT CLAIMS, and nothing it
 * does after: read only. Whether the email can go (a date to key its claim
 * on, a published week, every fact when it goes whole, a group small enough
 * for one send, somebody to send it to) and, when it can, what it says and
 * who it goes to. The send and the register's preview below both ask this,
 * so the register's page cannot say a press emails people the press would
 * not email.
 */
async function prepareNextWeekEmail(
  db: Firestore,
  args: {
    run: CourseRunDoc;
    group: CourseGroupDoc;
    session: ResolvedSession;
    /** Who is asking: the push's words for an unpublished week say what to do next. */
    lane: NextWeekEmailSender["kind"];
    whole: boolean;
    config: CoursesConfig;
    appUrl: string;
    /** The group's audience for a week, for a caller asking about several of its sessions; read here otherwise. */
    audience?: (weekNumber: number) => Promise<CohortAudience>;
  },
): Promise<{ ready: false; outcome: NextWeekEmailOutcome } | PreparedEmail> {
  const { run, group, session } = args;
  const markerId = nextWeekEmailMarkerId(run.id, group.id, session);
  if (!markerId) {
    // The marker id is keyed on the session's slot. Without dates there is no
    // key, and a send with no once-only marker is one that can repeat.
    return {
      ready: false,
      outcome: heldOutcome("no-date", "This group has no dates set, so no reminder could be sent."),
    };
  }

  const reading = await readNextWeekEmail(db, {
    run,
    group,
    session,
    feedbackUrl: args.config.weeklyFeedbackUrl,
    appUrl: args.appUrl,
  });

  // Read BEFORE anything is claimed: an unpublished week is a reason to wait,
  // and claiming first would silence the email for good. The push says only
  // what happened here: who marks the week ready depends on who pressed, so
  // the push route adds that sentence (`unpublishedPushWords`).
  if (!reading.week || !reading.published) {
    return {
      ready: false,
      outcome: heldOutcome(
        "unpublished",
        args.lane === "push"
          ? unpublishedHeldWords(session.weekNumber)
          : `Week ${session.weekNumber} isn't published yet, so its email is waiting.`,
      ),
    };
  }
  // On a course of a per-course term the email goes only for a week marked ready (`weekOpensTo`): a week
  // published and not ready waits, as an unpublished one does, and the words say which.
  if (!reading.opens) {
    return {
      ready: false,
      outcome: heldOutcome(
        "not-ready",
        args.lane === "push"
          ? notReadyHeldWords(session.weekNumber)
          : `Week ${session.weekNumber} isn’t marked ready yet, so its email is waiting.`,
      ),
    };
  }
  if (args.whole && reading.missing.length > 0) {
    return {
      ready: false,
      outcome: heldOutcome(
        "missing",
        `Week ${session.weekNumber}’s email to ${group.name || "this group"} is held: a value it uses is empty.`,
        { missing: reading.missing },
      ),
    };
  }

  // SCOPED TO THIS GROUP INSIDE the derivation: the recipient ceiling has to
  // be counted on the group being mailed, not on the whole run. FOR THE
  // SESSION'S WEEK: the people whose group that week is this one
  // (`groupForWeek`), so somebody moved from a later week hears about their
  // old group's session, and their new group's from the week they move; and
  // the people who belong to it that week while visiting another group's
  // session (`belongingToo`: see the header). With no record of groups by
  // week and no visit, the people in the group now.
  const audience = args.audience
    ? await args.audience(session.weekNumber)
    : await resolveNoticeAudience(db, run.id, LANE, { groupId: group.id, weekNumber: session.weekNumber, belongingToo: true });
  if (audience.refusal) {
    return { ready: false, outcome: heldOutcome("refused", audience.refusal, { skipped: audience.skipped }) };
  }
  if (audience.members.length === 0) {
    // Deliberately does NOT claim: a group nobody in it can be emailed today
    // (nobody told their group yet) must not lose the email for whoever can
    // be tomorrow.
    return {
      ready: false,
      outcome: heldOutcome(
        "nobody",
        "Nobody in this group is set up to receive email, so none was sent.",
        { skipped: audience.skipped },
      ),
    };
  }
  // Who of them this send reaches, with which words (`planRecipients`).
  const plan = await planRecipients(db, {
    run,
    group,
    session,
    reading,
    members: audience.members,
    whole: args.whole,
    config: args.config,
    appUrl: args.appUrl,
  });
  if (plan.recipients.length === 0) {
    // Everybody it would reach works in a copy of the week not open yet (it
    // waits for them, as for an unpublished week), or has had the week's
    // email from another group's send. Nothing is claimed, so a copy
    // published later still sends.
    return {
      ready: false,
      outcome:
        plan.skipped > 0
          ? heldOutcome("unpublished", `Week ${session.weekNumber}’s email is waiting: the copy of the week the people it would reach work in isn’t published yet.`, { skipped: audience.skipped + plan.skipped })
          : heldOutcome("had", `Everybody this email would reach has already had week ${session.weekNumber}’s email from another group, so none was sent.`, { skipped: audience.skipped }),
    };
  }
  return { ready: true, markerId, reading, plan, skipped: audience.skipped + plan.skipped };
}

/** What a press of a register's button would do with the group's email about one session. */
export type NextWeekEmailPreview =
  /** It goes, to this many people. */
  | { goes: true; emails: number }
  /** It does not go, and why: the reason `sendNextWeekEmail` would answer with. */
  | { goes: false; why: Exclude<NextWeekEmailOutcome["held"], null> };

/**
 * WHAT PUSHING A REGISTER WOULD DO with the group's email about each of
 * `sessions`, worked out now and sent to nobody: the push's own decision
 * (`prepareNextWeekEmail`, with the push's rule that an empty fact drops its
 * words rather than holding the email), then whether the email has already
 * gone, because the push's claim is a create and a claim already taken sends
 * nothing. Read only: nothing is claimed, nothing is sent. The group's
 * audience is read once for every session asked about.
 */
export async function previewNextWeekEmails(
  db: Firestore,
  args: {
    run: CourseRunDoc;
    group: CourseGroupDoc;
    sessions: readonly ResolvedSession[];
    config: CoursesConfig;
    appUrl: string;
  },
): Promise<Map<string, NextWeekEmailPreview>> {
  const { run, group } = args;
  const out = new Map<string, NextWeekEmailPreview>();
  if (args.sessions.length === 0) return out;
  // Read once a week asked about: each session's email is for the people in
  // the group that week.
  const audiences = new Map<number, Promise<CohortAudience>>();
  const audienceOnce = (weekNumber: number) => {
    let audience = audiences.get(weekNumber);
    if (!audience) {
      audience = resolveNoticeAudience(db, run.id, LANE, { groupId: group.id, weekNumber, belongingToo: true });
      audiences.set(weekNumber, audience);
    }
    return audience;
  };
  for (const session of args.sessions) {
    if (out.has(session.sessionKey)) continue;
    const prepared = await prepareNextWeekEmail(db, {
      run,
      group,
      session,
      lane: "push",
      // The push's rule while it sends the email (`whole: scheduled` in the
      // push route, and this is only asked while the schedule is off).
      whole: false,
      config: args.config,
      appUrl: args.appUrl,
      audience: audienceOnce,
    });
    if (!prepared.ready) {
      const { held } = prepared.outcome;
      out.set(session.sessionKey, { goes: false, why: held ?? "refused" });
      continue;
    }
    const claimed = (await db.collection("courseNudges").doc(prepared.markerId).get()).exists;
    out.set(
      session.sessionKey,
      claimed ? { goes: false, why: "claimed" } : { goes: true, emails: prepared.plan.recipients.length },
    );
  }
  return out;
}

/**
 * Send one group its email about `session`, once.
 *
 * The caller has already decided the email is due: the push because a
 * register was pushed with the schedule off, the schedule because the session
 * is inside its window, an admin because they asked for a resend. This
 * function decides only whether it CAN go (`prepareNextWeekEmail`, which the
 * register's preview asks too), and makes sure it goes once.
 */
export async function sendNextWeekEmail(args: {
  db: Firestore;
  run: CourseRunDoc;
  group: CourseGroupDoc;
  /** The session the email is about: the group's next one. */
  session: ResolvedSession;
  /** The register whose push sent it, when a push did. Stored on the marker. */
  pushedSessionKey: string | null;
  by: NextWeekEmailSender;
  /** Send over a claim that is already taken, recording the force. Admins only. */
  force: boolean;
  /**
   * With `force`, what the Resend was offered over (`ResendOffered`): it
   * sends only while the claim is stored as the page saw it. Absent, a force
   * goes over whatever claim is there, as it always has.
   */
  offered?: ResendOffered | null;
  /** Hold the email when a fact it carries is empty, rather than send it without. */
  whole: boolean;
  config: CoursesConfig;
  now: Date;
  appUrl: string;
}): Promise<NextWeekEmailOutcome> {
  const { db, run, group, session } = args;
  const prepared = await prepareNextWeekEmail(db, {
    run,
    group,
    session,
    lane: args.by.kind,
    whole: args.whole,
    config: args.config,
    appUrl: args.appUrl,
  });
  if (!prepared.ready) return prepared.outcome;
  const { markerId, reading, plan } = prepared;
  let skipped = prepared.skipped;
  const recipients = plan.recipients;
  const readingOf = plan.readingOf;
  // Each person's earlier weeks not done, read BEFORE the claim; a read that
  // fails leaves the line out of everybody's email rather than hold it.
  const earlier = await earlierWeeksNotDone(db, {
    run,
    group,
    weekNumber: session.weekNumber,
    uids: recipients.map((recipient) => recipient.uid),
    now: args.now,
  }).catch((err: unknown) => {
    console.error("[courses week open email] earlier weeks could not be read", group.id, err);
    return new Map<string, number[]>();
  });

  // ── THE CLAIM ────────────────────────────────────────────────────────────
  const markerRef = db.collection("courseNudges").doc(markerId);
  let forced = false;
  // What a Resend was offered over, compared inside the claim (`ResendOffered`).
  const offered = args.force && args.by.kind === "push" ? (args.offered ?? null) : null;
  const movedOn = () => heldOutcome("claimed", "This group has already had the reminder for its next session.", { skipped, movedOn: true });
  if (offered?.claimed === true && args.by.kind === "push") {
    // OFFERED OVER A CLAIM: read and recorded in one transaction, and only
    // while the claim carries the resends the page saw. A second tab, a
    // second admin or a retry after a lost answer finds one more and sends
    // nothing; two presses at once cannot both record theirs. It creates
    // nothing: the claim it compares was made by a standalone create.
    const resend = {
      forceCount: FieldValue.increment(1),
      lastForcedAt: args.now,
      lastForcedByUid: args.by.uid,
      forces: FieldValue.arrayUnion({
        uid: args.by.uid,
        at: args.now,
        recipientCount: recipients.length,
        forcedOverMarkerId: markerRef.id,
      }),
    };
    const recorded = await db.runTransaction(async (tx) => {
      const snap = await tx.get(markerRef);
      if (!snap.exists || forceCountOf(snap.data()) !== offered.forceCount) return false;
      tx.update(markerRef, resend);
      return true;
    });
    if (!recorded) return movedOn();
    forced = true;
    console.warn(
      "[courses week open email] FORCED re-send of a claimed group email",
      run.id,
      group.id,
      session.sessionKey,
      args.by.uid,
      recipients.length,
    );
  } else {
    try {
      await markerRef.create({
        kind: "group-week-nudge",
        runId: run.id,
        groupId: group.id,
        // The slot is the KEY; the rest is stored so the document reads as
        // something a person can interpret.
        slotStartKey: session.slotStartKey,
        sessionKey: session.sessionKey,
        weekNumber: session.weekNumber,
        weekId: session.weekId,
        pushedSessionKey: args.pushedSessionKey,
        // Which lane sent it: a push names the person, the schedule its job.
        via: args.by.kind,
        sentAt: args.now,
        sentByUid: args.by.kind === "push" ? args.by.uid : null,
        sentByJob: args.by.kind === "schedule" ? args.by.jobId : null,
        recipientCount: recipients.length,
        // A resend records itself here (`forces`), so a second send to a group
        // is always on the record afterwards.
        forceCount: 0,
        forces: [],
      });
    } catch (err) {
      if (!isAlreadyExists(err)) throw err;
      if (!args.force || args.by.kind !== "push") {
        // Another push, or the schedule, already claimed this group's email
        // about this session.
        return heldOutcome(
          "claimed",
          "This group has already had the reminder for its next session.",
          { skipped },
        );
      }
      // Offered over no claim: another send took it since the page was shown,
      // so this press would be a second email. Nothing is sent.
      if (offered) return movedOn();
      // ── THE PER-GROUP RESEND ───────────────────────────────────────────────
      // AUDIT FIRST, then send. The marker is UPDATED, never deleted: the record
      // of the first send survives the second.
      forced = true;
      await markerRef.update({
        forceCount: FieldValue.increment(1),
        lastForcedAt: args.now,
        lastForcedByUid: args.by.uid,
        forces: FieldValue.arrayUnion({
          uid: args.by.uid,
          at: args.now,
          recipientCount: recipients.length,
          forcedOverMarkerId: markerRef.id,
        }),
      });
      console.warn(
        "[courses week open email] FORCED re-send of a claimed group email",
        run.id,
        group.id,
        session.sessionKey,
        args.by.uid,
        recipients.length,
      );
    }
  }

  const actorUid = args.by.kind === "push" ? args.by.uid : args.by.jobId;
  let sent = 0;
  // Bounded concurrency: `dispatchSends` keeps a group's send inside the
  // request and tick time limits.
  await dispatchSends(recipients, async (recipient) => {
    // Their own claim on the week, across the run's groups: another group's
    // send can have reached them since the plan was read.
    // Only a claim somebody already holds stops their message; a claim that
    // cannot be written is logged and the message goes, as it did before
    // there were claims, so a failed write never loses anybody their email.
    let theirs = true;
    try {
      theirs = await claimPersonWeek(db, { run, group, session, uid: recipient.uid, visiting: plan.visiting.has(recipient.uid), now: args.now });
    } catch (err) {
      console.error("[courses week open email] a person's claim on the week could not be written; sending all the same", group.id, recipient.uid, err);
    }
    if (!theirs) return;
    // The placeholder-free name: "" drops the greeting rather than addressing
    // somebody as "NAISI member".
    // On a course of a per-course term, the pointer to the current week, in its own words (`thisWeekEmailWords`).
    const wordsOf = reading.perCourse ? thisWeekEmailWords : weekOpenEmailWords;
    const words = wordsOf((readingOf.get(recipient.uid) ?? reading).facts, firstWord(recipient.ownName), {
      earlierNotDone: earlier.get(recipient.uid) ?? [],
    });
    try {
      // ONE address. One message. Never an array, never a Cc.
      await sendNotice({
        to: recipient.address,
        subject: words.subject,
        surface: "course-week",
        actorUid,
        referenceId: run.id,
        render: (marker) => WeekEmail({ words, notice: marker }),
      });
      sent += 1;
    } catch (err) {
      // Uid only: an address must not reach the logs.
      console.error("[courses week open email] send failed", group.id, recipient.uid, err);
      skipped += 1;
    }
  });

  return { sent, skipped, forced, reason: null, held: null, missing: [], ...(reading.roomHoldsLink ? { roomHoldsLink: true as const } : {}) };
}
