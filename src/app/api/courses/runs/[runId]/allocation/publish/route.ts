import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { formPlaceFactsFor } from "@/lib/applications/handover/board";
import { sendCourseApplicationEmail, type CourseEmailDelivery } from "@/lib/email/courseApplicationEmails";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import {
  claimFacilitatorEmail,
  claimJoined,
  claimLeft,
  facilitatorEmailFor,
  forgetMoveMarkers,
  joinedEmailFor,
  leftEmailFor,
  loadPublishPlan,
  pressBatch,
  publishTestBlocker,
  readGroupSessions,
  releasePressLock,
  settleFacilitatorEmail,
  settleJoined,
  settleLeft,
  takePressLock,
  type PlannedFacilitator,
  type PlannedJoined,
  type PlannedLeft,
  type PlannedMoved,
  type PlannedPerson,
} from "@/lib/courses/allocationPublish";
import { markPlacementNoteSent } from "@/lib/courses/placementNotes/store";
import {
  emptyPublishReport,
  notesNeededLine,
  PUBLISH_ADMIN_ONLY,
  PUBLISH_ONLY_ADMINS,
  presserOf,
  refusalFor,
  refusalsFor,
  type PublishReport,
} from "@/lib/courses/publishWords";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { intakeOfRun, readIntakeSend, sendsGroups } from "@/lib/courses/sendGroups/intake";
import { answerDayRefusal } from "@/lib/courses/sendGroups/answerEmail";
import { weekWhenTold } from "@/lib/courses/toldWeek";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId } from "@/lib/applications/intakes/collections";
import { SEND_GROUPS_CHANGED, SEND_GROUPS_HELD, sendStoppedWords } from "@/lib/applications/intakes/placing/sendWords";
import { normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { courseEnrolmentId } from "@/lib/firestore/courseEnrolments";
import { courseRunChannel, normalizeCourseRun } from "@/lib/firestore/courses";
import { subscribe } from "@/lib/firestore/subscriptions";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { mirrorCourseDecisionToPush } from "@/lib/push/courseNotifications";

/**
 * Publish the allocation: the moment placements stop being a draft on a board
 * and become the cohort. Everyone placed gets their "your group" email and
 * joins the run's cohort channel, and each facilitator of a group with
 * somebody in it gets "You’re facilitating", once per group.
 *
 * WHO MAY PUBLISH: AN ADMIN, AND NOBODY ELSE, ON A RUN NO INTAKE NAMES. The
 * press emails everybody on the run their group, so it is kept with admins:
 * the run's `trackLeadUids` and the lead of the programme that names the run
 * (`runStaffingOf`), who still place people on the board through the
 * allocate route, are refused with one sentence (`PUBLISH_ONLY_ADMINS`) once
 * they are known to be staff, before the press is held and before any
 * application row is read. Anybody who is not staff of the run at all is
 * refused as before. An admin who also leads the programme publishes as an
 * admin. The plan's own `adminOnly` (a row the form wrote that the caller is
 * not served, `rowIsServedTo`) is kept as a second refusal: an admin is
 * served every row, so it holds nothing today, and it would refuse a press
 * before anything is done.
 *
 * ON A RUN AN INTAKE NAMES THIS IS SEND GROUPS
 * (`src/lib/courses/sendGroups/intake.ts`, `sendsGroups`): the lead of THAT
 * intake presses it as well as an admin.
 * Which intake names the run is asked once (`intakeOfRun`), after the run's
 * staff are known and before anything about its people is read; the run's
 * track leads, the lead of the term's other intake and everybody else are
 * answered exactly as on any other run. The plan is held to the intake's
 * placing board (`readIntakeSend`), so three refusals take the place of the
 * first one below: somebody holding a place in no group and not held back,
 * a group nobody holding a place sits in, and a group that does not meet
 * online with no room, said in one sentence in the board's own clauses
 * (`sendStoppedWords`), with the names of the people not placed. Held back
 * people are not waited for and are never emailed. Nobody on an intake is
 * waited on for a note (refusal 3 never holds there). A seat's first telling
 * there starts it at the first week whose session in its group had not
 * started at the telling, when that is later than the week it had, in the
 * stamp's own write (`weekWhenTold` in `src/lib/courses/toldWeek.ts`).
 *
 * WHAT A PRESS DOES, AND WHAT STOPS IT, is worked out by `loadPublishPlan`
 * (`src/lib/courses/allocationPublish.ts`), the same plan the board's count
 * and "Send a test to me" read, so the three cannot disagree. Every refusal
 * below happens before anything is stamped or sent:
 *
 *  1. "EVERYONE PLACED" IS A PRECONDITION. Publishing refuses (409, with
 *     names) while any accepted applicant lacks an active, grouped
 *     enrolment. Somebody with no seat would silently never be told.
 *     Somebody who has left the run (withdrawn, or removed) is not waited
 *     for, whatever their row on the run's list still says. Somebody placed
 *     who gave their place back on the form is not written to: their card
 *     says "Gave their place back", and the plan leaves them out. Somebody
 *     with no group whose card says it is not waited for either.
 *  2. SO IS "EVERY EMAIL CAN BE WRITTEN". Each person's email and each
 *     facilitator's is composed before anything goes, and publishing refuses
 *     (409) with sentences an admin can act on when one cannot be. NO EMAIL
 *     FROM THIS ROUTE CARRIES AN UNFILLED TOKEN OR A MEETING LINK.
 *  3. SO IS A CHOICE FOR EVERYBODY PLACED OUTSIDE THE TIMES THEY GAVE. A
 *     person this press would tell whose group meets at a time they said
 *     they cannot make (`placedOutsideTheirTimes`, the board's "Not free"
 *     card's own answer) waits until somebody who may publish has saved a
 *     note for them in that group, or "Send without a note"
 *     (`../publish/notes`). Publishing refuses (409, with names) until each
 *     has one. A saved note goes above the details in their email, and is
 *     marked sent once their email went.
 *  4. A TEST FIRST. A press that would send an email is refused until
 *     somebody has sent themselves a test of the wording in force now
 *     ("Send a test to me", the `test` route beside this one). Changing the
 *     wording in Email designs needs a fresh test.
 *  5. THE NUMBER ON THE BUTTON IS A PROMISE. The body says how many emails
 *     the board showed, and the press is refused when that is no longer
 *     what it would send. Send groups (a run an intake names) also says how
 *     many people its button named (`headcount`), and is refused when either
 *     has changed, in its own words.
 *  6. ONE PRESS AT A TIME. A press holds the run while it works
 *     (`takePressLock`), and reads its plan only once it holds it, so two
 *     presses cannot both send to the same people.
 *
 * RE-PUBLISH IS EXPECTED, not an error: late acceptances get placed, someone
 * gets moved, publish runs again and reaches exactly the people owed an
 * email. A person's `enrolment.allocatedEmailAt` is written after their
 * email went, with the group it was about (`toldGroupId`), and a
 * facilitator's marker is claimed before theirs goes and given back if it
 * fails. The run-level `allocationPublishedAt` re-stamps on every publish.
 *
 * SOMEBODY MOVED SINCE THEY WERE TOLD (`movedSinceTold`) IS SENT "You’ve
 * moved", never the first email about a group: a move keeps a told seat told,
 * so they already see their new group, and this tells them what changed. Their
 * stamp is then written again with the group it was about, so they are owed
 * nothing more, and the markers of their time in the groups they moved
 * between are forgotten. A send that fails writes nothing: they are still
 * owed it, and the next press tries again. The facilitators of the group they
 * joined are told who has joined, as for anybody new, and those told about
 * the group they were told about are told who is no longer in it
 * (`left__` markers, claimed like `joined__`), naming only people whose own
 * email went.
 *
 * A FACILITATOR ALREADY TOLD ABOUT A GROUP IS TOLD WHO HAS JOINED IT. After
 * the facilitators' emails, each facilitator who held their marker for a
 * group before this press, of a group in which this press told somebody, is
 * sent one email naming whoever of those people was not announced to them
 * before, claimed person by person (`joined__` markers) so nobody is
 * announced twice, and marked failed if the send fails, so the next press
 * announces them again.
 *
 * A FACILITATOR'S EMAIL COUNTS THE PEOPLE TOLD. The people's emails go
 * first; each facilitator's then says how many in the group have been told
 * by then, those told before and those this press has just told, never one
 * whose send failed, so it matches the names on their roster. It is one of
 * the emails the plan wrote for each number the group can come to. A group
 * nobody in which is told by then keeps its facilitators waiting, and the
 * answer counts their email as still to send.
 *
 * WHAT HAPPENED IS SAID IN FULL: the answer counts what went to people and to
 * facilitators, what this copy of the site held, what the do-not-email list
 * stopped, whose send failed (they are still owed, and the next press tries
 * them) and who has no address. The board turns that into sentences with
 * `publishResultLines`.
 *
 * This mail is TRANSACTIONAL (the recipient is owed it), so it goes to the
 * proven `users.email` directly rather than through the notification
 * preferences. The cohort-channel subscribe beside it is what the later
 * announcement emails fan out over.
 *
 * It is also one of the two moments that PUSH: being placed is an answer the
 * member has been waiting for. The push is mirrored, for each person whose
 * email went, in a second pass after the email loop, respects their
 * `notifications.push.courses` switch, names the course and the group and
 * nothing else (the course alone, for an incubator's people, who are never
 * told about a group), and cannot fail a publish. Facilitators are not
 * pushed.
 *
 * WHAT THE PEOPLE ARE SENT is the plan's: "Placed in a group", or for the
 * people of a run an incubator names, "Placed on an incubator". The lead of
 * the programme that names the run is never sent "You’re facilitating",
 * which they sign; the plan leaves them out of every count.
 */

type Ctx = { params: Promise<{ runId: string }> };

/**
 * Hard cap on the placement pushes, which are sent in a second pass AFTER the
 * email loop and therefore on whatever is left of the same 60s budget once
 * the cap on emails and its pacing sleeps have spent most of it. Each push is
 * one Firestore read plus a POST per enabled device.
 *
 * Recipients past this cap keep their email and their stamp and simply get no
 * notification, and a re-publish will not send it later (the stamp is already
 * written). That is the right way round: the mirror only repeats what the
 * email already said, so losing it costs the member nothing.
 */
const MAX_PUSHES_PER_REQUEST = 50;

const SLEEP_MS = 200;

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * One email this press sends: a person's first about their group, a person's
 * "You’ve moved", a facilitator's, or "who has joined" or "who is no longer
 * in" to a facilitator.
 */
type Letter =
  | { kind: "allocated"; who: PlannedPerson }
  | { kind: "moved"; who: PlannedMoved }
  | { kind: "facilitating"; who: PlannedFacilitator }
  | { kind: "joined"; who: PlannedJoined }
  | { kind: "left"; who: PlannedLeft };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  // The number the board showed on its button, read before any document.
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const emails = raw && typeof raw === "object" ? (raw as { emails?: unknown }).emails : undefined;
  // Send groups' button names people: the number it named, when the page sent one.
  const named = raw && typeof raw === "object" ? (raw as { headcount?: unknown }).headcount : undefined;
  const headcount = typeof named === "number" && Number.isInteger(named) && named >= 0 ? named : null;
  // The day the group email that takes an answer asks its people to answer by, chosen in Send groups' dialog.
  const day = raw && typeof raw === "object" ? (raw as { replyBy?: unknown }).replyBy : undefined;
  const replyBy = typeof day === "string" && isValidDateKey(day) ? day : null;
  if (typeof emails !== "number" || !Number.isInteger(emails) || emails < 0) {
    return NextResponse.json(
      { error: "Say how many emails this press is for. Reload the page and press Publish again." },
      { status: 400 },
    );
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const runRef = db.collection("courseRuns").doc(runId);
  const runSnap = await runRef.get();
  const found = runSnap.exists ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  // The gate, before the run is answered for: its staff decide
  // (`runStaffingOf`, on the run's own track leads when it is there), so a
  // caller who is not gets the one 403 whether or not the run exists.
  const staffing = await runStaffingOf(db, actor, found ?? { id: runId, trackLeadUids: [] });
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!found) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  // Only an admin publishes: the press emails everybody on the run their
  // group. A programme's lead and a run's track lead are told so, before the
  // press is held and before anything about the run's people is read. On a
  // run an intake names, that intake's lead sends its groups too: which
  // intake names the run is asked once, here, from the terms alone.
  const intake = await intakeOfRun(db, runId);
  if (!sendsGroups(staffing, intake)) {
    return NextResponse.json({ error: PUBLISH_ONLY_ADMINS, unplaced: [] }, { status: 403 });
  }

  // ── One press at a time ───────────────────────────────────────────────────
  // Held before the plan is read, so a second press reads what the first one
  // left and cannot send to anybody it told.
  // On a run an intake names the hold may be a place given by hand, not a press, so Send groups says either.
  const lock = await takePressLock(db, runId, actor.uid);
  if (!lock.ok) {
    return NextResponse.json(
      {
        error: intake ? SEND_GROUPS_HELD : "Another press of Publish for this run is still sending. Wait a minute, then reload the page.",
        unplaced: [],
      },
      { status: 409 },
    );
  }

  try {
    // The run read again now the press is held: every email below is worked
    // out from this read. A start date saved before the lock is the one read
    // here, and Course run's details refuse a new one while the lock is held
    // (`saveRunDetails`), so nothing sent can carry a date changed under it.
    const lockedSnap = await runRef.get();
    if (!lockedSnap.exists) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }
    const run = normalizeCourseRun(lockedSnap.id, lockedSnap.data() ?? {});

    // A row the application form put here is served to an admin and to the
    // lead of the programme that names the run (`rowIsServedTo`): a run that
    // holds one this caller is not served is refused below without a word
    // about who is on it. Only an admin reaches here, and is served them all,
    // or on a run an intake names, that intake's lead, served its rows.
    const appSnap = await db.collection("courseApplications").where("runId", "==", runId).limit(500).get();
    const rows = appSnap.docs.map((d) => normalizeCourseApplication(d.id, d.data() ?? {}));
    const served = rows.filter((a) => rowIsServedTo(a, staffing));
    const accepted = served.filter((a) => a.status === "accepted");
    // Whether each person the form put here still holds their place, and
    // which groups their painted week covers, read as the board's cards are
    // (`formPlaceFactsFor`): a card that says "Gave their place back" is
    // nobody this press writes to, and one that says "Not free" waits for a
    // choice. Only that answer comes back, never the week.
    // Read against the run's groups, so the plan knows who is placed outside
    // the times they gave by the board's own reading.
    const formPlaces = await formPlaceFactsFor(
      db,
      staffing,
      accepted.filter((a) => a.fromForm !== null),
      await readGroupSessions(db, runId),
    );
    // On a run an intake names, its placing board's facts, read for this
    // caller now the press is held (null on every other run).
    const intakeSend = await readIntakeSend(db, actor, runId, intake);
    const plan = await loadPublishPlan(db, run, {
      accepted,
      adminOnly: served.length < rows.length,
      formPlaces,
      intake: intakeSend,
      groupReplyBy: replyBy,
      signerUid: actor.uid,
    });
    if (plan.adminOnly) {
      return NextResponse.json({ error: PUBLISH_ADMIN_ONLY, unplaced: [] }, { status: 403 });
    }

    // ── The preconditions ───────────────────────────────────────────────────
    // On a run an intake names, the placing board's three, in its own
    // clauses: the people not placed are named as the first refusal names
    // them. (Its `unplaced` is the board's, so the one below never holds there.)
    const stopped = plan.intake ? sendStoppedWords(plan.intake.stops) : null;
    if (stopped) {
      return NextResponse.json({ error: stopped, unplaced: plan.unplaced }, { status: 409 });
    }
    if (plan.unplaced.length > 0) {
      const n = plan.unplaced.length;
      return NextResponse.json(
        {
          error: `${n} accepted applicant${n === 1 ? " is" : "s are"} not placed in a group yet. Everyone must be placed before allocation can be published.`,
          unplaced: plan.unplaced,
        },
        { status: 409 },
      );
    }
    if (plan.refusals.length > 0) {
      // In the words of whoever presses: an admin's, or on a run an intake names, an admin's or its lead's who send
      // groups, which never say "publish" (its refusal begins as Send groups' other refusals do).
      const reasons = refusalsFor(plan.refusals, presserOf(staffing.isAdmin, intake !== null));
      return NextResponse.json(
        {
          error: [intake ? "Nobody was emailed." : "Nothing was published and nobody was emailed.", ...reasons].join(" "),
          reasons,
          unplaced: [],
        },
        { status: 409 },
      );
    }

    if (plan.notesNeeded.length > 0) {
      return NextResponse.json(
        {
          error: `Nothing was published and nobody was emailed. ${notesNeededLine(plan.notesNeeded)}`,
          notesNeeded: plan.notesNeeded,
          unplaced: [],
        },
        { status: 409 },
      );
    }

    const batch = pressBatch(plan);
    // A press that asks somebody to accept their group asks them by a day: chosen in the dialog, today or later in
    // London. Checked here, from the day the press carries, never as a refusal of the plan (the dialog that chooses
    // it opens only while the plan is refused nothing).
    const asking = batch.people.some((who) => who.asks !== null);
    if (asking && (replyBy === null || replyBy < londonDateKey(new Date()))) {
      const reasons = [refusalFor(answerDayRefusal(replyBy === null ? "missing" : "past", "press"), presserOf(staffing.isAdmin, intake !== null))];
      return NextResponse.json({ error: reasons[0], reasons, unplaced: [] }, { status: 409 });
    }
    if (batch.emails > 0) {
      const untested = publishTestBlocker(plan.test.state);
      if (untested) {
        return NextResponse.json({ error: `Nothing was published. ${untested}`, unplaced: [] }, { status: 409 });
      }
    }
    // On a run an intake names, Send groups' own words, and the people its button named are held to as well.
    if (intake && (batch.emails !== emails || (headcount !== null && batch.headcount !== headcount))) {
      return NextResponse.json({ error: SEND_GROUPS_CHANGED, unplaced: [] }, { status: 409 });
    }
    if (batch.emails !== emails) {
      const would = `${batch.emails} ${batch.emails === 1 ? "email" : "emails"}`;
      return NextResponse.json(
        {
          error: `Nothing was published. Since this page loaded, publishing has come to send ${would}, not ${emails}. Reload the page and check again.`,
          unplaced: [],
        },
        { status: 409 },
      );
    }

    // The publish fact, stamped before the sends: re-publish is allowed and
    // re-stamps. If the process dies mid-send, the stamps and markers record
    // exactly who was reached, and running publish again finishes the job.
    await runRef.update({
      allocationPublishedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    // The day this press asks people to answer about their group by is kept on the intake, for the next press's
    // dialog to open with. Each seat asked gets the same day beside its told stamp, below.
    if (asking && intake && replyBy) {
      await db
        .collection(INTAKE_SETTINGS_COLLECTION)
        .doc(intakeSettingsId(intake.termId, intake.intakeId))
        .set({ groupReplyBy: replyBy, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    }

    const channel = courseRunChannel(runId);
    const actorLabel =
      actor.displayName?.trim() ||
      (staffing.isAdmin ? "Admin" : staffing.leadOf ? "Programme lead" : "Track lead");
    const report: PublishReport = { ...emptyPublishReport(), noAddress: batch.noAddress, more: batch.more };
    const fromName = {
      allocated: plan.templates.allocated.fromName,
      // "You’ve moved" is the people's, from the same sender as their first.
      moved: plan.templates.allocated.fromName,
      facilitating: plan.templates.facilitating.fromName,
      // "Who has joined" and "who is no longer in" are the facilitators' too.
      joined: plan.templates.facilitating.fromName,
      left: plan.templates.facilitating.fromName,
    };
    /** People whose email went, for the push pass below the loop, with the push of an email that asked them something. */
    const placed: { uid: string; groupName: string; push: { title: string; body: string; url: string } | null }[] = [];
    const counted = (letter: Letter, delivery: CourseEmailDelivery) => {
      const side =
        letter.kind === "allocated"
          ? report.people
          : letter.kind === "moved"
            ? (report.moved ??= { sent: 0, held: 0, suppressed: 0 })
            : letter.kind === "facilitating"
              ? report.facilitators
              : letter.kind === "joined"
                ? (report.joined ??= { sent: 0, held: 0, suppressed: 0 })
                : (report.left ??= { sent: 0, held: 0, suppressed: 0 });
      side[delivery] += 1;
    };
    /** Whose email carried a choice made for them: it is spent once their email went. */
    const chosenFor = new Set(plan.outside.filter((entry) => entry.note.state !== "missing").map((entry) => entry.uid));

    // WHO THIS PRESS WRITES TO is the plan's decision, never the request's:
    // the people owed their group's email, then the people moved since they
    // were told, then the facilitators owed theirs, in the order and to the
    // number the board showed.
    const peopleRecipients = batch.people;
    const movedRecipients = batch.moved;
    const facilitatorRecipients = batch.facilitators;
    const joinedRecipients = batch.joined;
    const leftRecipients = batch.left;
    const letters: Letter[] = [
      ...peopleRecipients.map((who): Letter => ({ kind: "allocated", who })),
      ...movedRecipients.map((who): Letter => ({ kind: "moved", who })),
      ...facilitatorRecipients.map((who): Letter => ({ kind: "facilitating", who })),
      ...joinedRecipients.map((who): Letter => ({ kind: "joined", who })),
      ...leftRecipients.map((who): Letter => ({ kind: "left", who })),
    ];
    /** The people this press has told, by group: what each facilitator's email counts. */
    const toldByPress = new Map<string, number>();
    /** The same people by uid: who a "joined" email may name. */
    const toldNow = new Set<string>();
    for (const letter of letters) {
      const { who } = letter;
      // `pressBatch` takes only people with an address and an email written.
      if (!who.to || !who.email) continue;
      let composed = who.email;
      /** The people a "joined" email claimed, to give back if it fails. */
      let announced: PlannedJoined["people"] = [];
      /** The people a "no longer in" email claimed, to give back if it fails. */
      let gone: PlannedLeft["people"] = [];

      if (letter.kind === "left") {
        // Only those whose own email went, or whose announcement failed
        // before, and each claimed before it goes.
        const due = leftEmailFor(letter.who, toldNow, toldByPress.get(who.groupId) ?? 0);
        if (!due) {
          // Nobody moved out of the group was told: the next press that tells them says so.
          report.more += 1;
          continue;
        }
        gone = await claimLeft(db, runId, letter.who, due.people, actor.uid);
        if (gone.length === 0) {
          report.alreadyTold += 1;
          continue;
        }
        const claimed = new Set(gone.map((person) => person.uid));
        const written = leftEmailFor(
          { ...letter.who, people: letter.who.people.filter((person) => claimed.has(person.uid)) },
          toldNow,
          toldByPress.get(who.groupId) ?? 0,
        );
        if (!written) continue;
        composed = written.email;
      } else if (letter.kind === "joined") {
        // Only those whose own email went, and each claimed before it goes.
        const due = joinedEmailFor(letter.who, toldNow, toldByPress.get(who.groupId) ?? 0);
        if (!due) {
          // Nobody new in the group was told: the next press that tells them says so.
          report.more += 1;
          continue;
        }
        announced = await claimJoined(db, runId, letter.who, due.people, actor.uid);
        if (announced.length === 0) {
          report.alreadyTold += 1;
          continue;
        }
        const claimed = new Set(announced.map((person) => person.uid));
        const written = joinedEmailFor(
          { ...letter.who, people: letter.who.people.filter((person) => claimed.has(person.uid)) },
          toldNow,
          toldByPress.get(who.groupId) ?? 0,
        );
        if (!written) continue;
        composed = written.email;
      } else if (letter.kind === "facilitating") {
        // The people's emails are done, so the group's size is known: those
        // told before this press and those it has just told, never somebody
        // whose send failed. The plan wrote the email for that number.
        const written = facilitatorEmailFor(letter.who, toldByPress.get(who.groupId) ?? 0);
        if (!written) {
          // Nobody in the group is told: there is nobody to count yet, so
          // the facilitator waits for the press that tells somebody there.
          report.more += 1;
          continue;
        }
        composed = written;
        // Claimed before it goes: of two presses, only one can send it.
        if (!(await claimFacilitatorEmail(db, runId, letter.who, actor.uid))) {
          report.alreadyTold += 1;
          continue;
        }
      } else if (letter.kind === "allocated") {
        // Channel membership first, then the email that mentions the course.
        // `confirmed: true` via `inboxProven`: this is the account's own
        // sign-in address. Non-fatal: a bookkeeping failure must not block
        // the email the person is owed.
        try {
          await subscribe(db, {
            email: who.to,
            channel,
            audience: "user",
            audienceId: who.uid,
            source: "course-allocation",
            actor: {
              kind: staffing.isAdmin ? "admin" : "member",
              uid: actor.uid,
              label: actorLabel,
            },
            inboxProven: true,
            name: who.name,
          });
        } catch (err) {
          console.warn("[allocation publish] subscribe failed", runId, who.uid, err);
        }
      }

      try {
        const delivery = await sendCourseApplicationEmail({
          kind: letter.kind,
          to: who.to,
          composed,
          // A person's first email goes from the sender its own wording names
          // (`PlannedPerson.fromName`, from the one choice of their email).
          fromName: letter.kind === "allocated" ? letter.who.fromName : fromName[letter.kind],
          uid: who.uid,
          runId,
        });

        if (letter.kind === "allocated" || letter.kind === "moved") {
          // On a run an intake names, a first telling starts the seat at the first week whose session in its group had
          // not started now, when that is later (`weekWhenTold`). A failed read writes no week: the stamp goes regardless.
          const toldWeek =
            letter.kind === "allocated" && intake
              ? await weekWhenTold(db, run, who.uid, who.groupId, new Date()).catch((err) => {
                  console.error("[allocation publish] could not read the first week of a seat told", runId, who.uid, err);
                  return null;
                })
              : null;
          // The stamp goes AFTER the send: it is the once-only guard, so it
          // must record "told", never "tried". A held or a suppressed email
          // is settled too, as decision day settles one: it is not retried.
          // Beside it, the group the email was about: the one the plan read,
          // so a seat moved again while this press ran is owed the next one.
          await db
            .collection("courseEnrolments")
            .doc(courseEnrolmentId(runId, who.uid))
            .update({
              allocatedEmailAt: FieldValue.serverTimestamp(),
              allocatedEmailDelivery: delivery,
              toldGroupId: who.groupId,
              // An email that asked them to accept their group: the day it asked them to answer by, in the same write.
              // A first email is only ever owed to a seat nobody had told (never told, taken off and put back, or
              // moved before it was told), so any day or answer an earlier telling left on it goes, in this write:
              // the seat then reads asked only when THIS email asked, and accepted only once they answer it.
              ...(letter.kind === "allocated"
                ? {
                    groupReplyBy: letter.who.asks?.replyBy ? letter.who.asks.replyBy : FieldValue.delete(),
                    groupAcceptedAt: FieldValue.delete(),
                    groupAcceptedGroupId: FieldValue.delete(),
                  }
                : {}),
              ...(toldWeek ?? {}),
              updatedAt: FieldValue.serverTimestamp(),
            });
          toldNow.add(who.uid);
        }
        if (letter.kind === "moved") {
          // Somebody moved was counted in their new group already: they saw
          // it from the moment they moved. Their time in the groups they
          // moved between is over now that they are told.
          await forgetMoveMarkers(db, letter.who);
        } else if (letter.kind === "allocated") {
          // Stamped, so told: their group's facilitators count them.
          toldByPress.set(who.groupId, (toldByPress.get(who.groupId) ?? 0) + 1);
          // What was chosen for them, a note or none, went with it: spent.
          if (chosenFor.has(who.uid)) {
            await markPlacementNoteSent(db, runId, who.uid).catch((err) => {
              console.error("[allocation publish] could not mark a note sent", runId, who.uid, err);
            });
          }
          // Owed the mirror push only when the email really went. Recorded
          // here and sent after the loop, never inside it: see the pass below.
          if (delivery === "sent") placed.push({ uid: who.uid, groupName: who.groupName, push: letter.who.asks?.push ?? null });
        } else if (letter.kind === "facilitating") {
          await settleFacilitatorEmail(db, letter.who, delivery);
        } else if (letter.kind === "joined") {
          await settleJoined(db, announced, delivery);
        } else if (letter.kind === "left") {
          await settleLeft(db, gone, delivery);
        }
        counted(letter, delivery);
        await sleep(SLEEP_MS);
      } catch (err) {
        // Per recipient: one bad address must not strand the rest. Nothing
        // records them as told, so the next press tries them again: a person
        // moved since they were told stays told, and owed "You’ve moved".
        console.error("[allocation publish] send failed", runId, letter.kind, who.uid, err);
        if (letter.kind === "facilitating") {
          await settleFacilitatorEmail(db, letter.who, "failed").catch((release) => {
            console.error("[allocation publish] could not give a facilitator's claim back", runId, who.uid, release);
          });
        } else if (letter.kind === "joined") {
          await settleJoined(db, announced, "failed").catch((release) => {
            console.error("[allocation publish] could not give a joined claim back", runId, who.uid, release);
          });
        } else if (letter.kind === "left") {
          await settleLeft(db, gone, "failed").catch((release) => {
            console.error("[allocation publish] could not give a no-longer-in claim back", runId, who.uid, release);
          });
        }
        report.failed.push(who.name);
      }
    }

    // THE PLACEMENT PUSH PASS, over the people this press emailed.
    //
    // Deliberately not inside the loop above. There, each push added a serial
    // Firestore read and an un-timed HTTPS POST per device to a body already
    // spending SLEEP_MS per recipient under a 60s request budget, so a slow
    // push service could eat the budget the EMAILS need. Out here every email
    // and every once-only stamp is already written, so a request that dies
    // mid-pass loses only a mirror of something already sent.
    //
    // Hanging the pass off the stamps keeps the exactly-once property: a
    // re-publish only reaches the newly stamped.
    //
    // Awaited, because Cloud Run may reap work that outlives the response. The
    // mirror never throws, and with no VAPID configuration it returns before
    // doing any I/O at all.
    for (const { uid, groupName, push } of placed.slice(0, MAX_PUSHES_PER_REQUEST)) {
      // The group email that takes an answer has its own words, to the person's own application page.
      if (push) {
        await mirrorCourseDecisionToPush(uid, push);
        continue;
      }
      await mirrorCourseDecisionToPush(uid, {
        title: "You've got a place",
        // `groupName` is a group's name: committee-authored text, not member
        // text, so it is interpolated rather than passed through MemberText.
        // An incubator's people are never told about a group, and their
        // email names none, so neither does the push that mirrors it.
        body: plan.incubator
          ? `${run.courseTitle}: the details are in your email.`
          : `${run.courseTitle}: you're in ${groupName}. The details are in your email.`,
        url: `/learn/${encodeURIComponent(runId)}`,
      });
    }

    return NextResponse.json({ ok: true, report, unplaced: [] });
  } finally {
    await releasePressLock(db, runId, lock.token).catch((err) => {
      console.error("[allocation publish] could not release the run", runId, err);
    });
  }
}
