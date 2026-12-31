import { NextResponse } from "next/server";
import { formPlaceFactsFor } from "@/lib/applications/handover/board";
import { loadPublishPlan, pressBatch, readGroupSessions, recordPublishTest } from "@/lib/courses/allocationPublish";
import { PUBLISH_ADMIN_ONLY, PUBLISH_ONLY_ADMINS, presserOf, refusalFor, refusalsFor } from "@/lib/courses/publishWords";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { answerDayRefusal } from "@/lib/courses/sendGroups/answerEmail";
import { intakeOfRun, readIntakeSend, sendsGroups } from "@/lib/courses/sendGroups/intake";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { sendCourseApplicationEmail, type CourseEmailDelivery } from "@/lib/email/courseApplicationEmails";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { normalizeCourseRun } from "@/lib/firestore/courses";

/**
 * "Send a test to me" on a run's allocation board: the first person's real
 * "your group" email ("Placed on an incubator" on a run an incubator names)
 * and the first facilitator's real "You’re facilitating" email, exactly as a
 * press of Publish would send them now, each marked as a test, to the address
 * on the caller's own session.
 *
 * THE SAME CALLERS AS PUBLISH, decided the same way: an admin, and nobody
 * else. The lead of the programme that names the run and the run's track
 * leads are refused with Publish's own sentence (`PUBLISH_ONLY_ADMINS`)
 * before any application row is read: a test is what unlocks a press, and
 * neither may press. On a run an intake names, that intake's own lead sends
 * its groups, so sends this test too (`sendsGroups`), and the plan is held
 * to the intake's placing board as the press's is. The address is the session's and is
 * never taken from the request, so a test reaches nobody but whoever asked
 * for it. It tells no applicant or facilitator anything, and stamps no
 * enrolment and no marker.
 *
 * A TEST THAT REACHES ITS SENDER IS RECORDED against the run, with the
 * wording it was made from (`recordPublishTest`), and Publish refuses to send
 * until there is one for the wording in force. A test this copy of the site
 * held, or one to an address on the do-not-email list, reached nobody and is
 * not recorded.
 *
 * "The first" is the first a press would send: `pressBatch` puts the people
 * owed an email first and the facilitators after, each in the plan's order.
 * When a press would send nobody of one kind, the test has no email of that
 * kind to show, and sends the other alone. Somebody who gave their place back
 * is owed nothing, so the test never shows their email.
 *
 * TWO MORE, WHEN A PRESS WOULD SEND THEM: the first "Ana has joined Group B"
 * to a facilitator already told about their group, and, when the first
 * person's email carries no note of our own, the first one that does, so
 * whoever presses reads a noted email as its person will.
 *
 * AND TWO MORE FOR A MOVE, WHEN A PRESS WOULD SEND THEM: the first "You’ve
 * moved" to somebody moved since they were told, which is their test as
 * their first email is everybody else's, and the first "Ana is no longer in
 * Group D" to a facilitator of the group they were told about.
 *
 * ONE PEOPLE'S EMAIL OF EACH KIND A PRESS WOULD SEND (`PlannedPerson.chosen`):
 * on a run an intake names, the group email that takes an answer beside the
 * group's own email, when a press would send both, each from its own sender
 * (`PlannedPerson.fromName`). The first is drawn with the day to answer by
 * the dialog carries (`replyBy`), today or later in London, and the test is
 * refused without one; a test of it is recorded as of its words too.
 */

type Ctx = { params: Promise<{ runId: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  // The day the dialog would ask people to answer about their group by: the group email that takes an answer names it.
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    raw = null;
  }
  const day = raw && typeof raw === "object" ? (raw as { replyBy?: unknown }).replyBy : undefined;
  const replyBy = typeof day === "string" && isValidDateKey(day) ? day : null;
  if (!actor.email) {
    return NextResponse.json(
      { error: "Your account has no email address on file, so there is nowhere to send a test." },
      { status: 400 },
    );
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  const found = runSnap.exists ? normalizeCourseRun(runSnap.id, runSnap.data() ?? {}) : null;
  // The gate, before the run is answered for: its staff decide
  // (`runStaffingOf`, on the run's own track leads when it is there), so a
  // caller who is not gets the one 403 whether or not the run exists.
  const staffing = await runStaffingOf(db, actor, found ?? { id: runId, trackLeadUids: [] });
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!found) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  const run = found;
  // Only an admin publishes, so only an admin tests it: the test is what
  // unlocks the press. Refused before any application row is read. On a run
  // an intake names, its lead sends its groups, and tests them.
  const intake = await intakeOfRun(db, runId);
  if (!sendsGroups(staffing, intake)) return NextResponse.json({ error: PUBLISH_ONLY_ADMINS }, { status: 403 });

  // The run's rows, each asked who it is served to with the caller's own
  // standing on the run, exactly as Publish reads them: the test is
  // Publish's first emails.
  const appSnap = await db.collection("courseApplications").where("runId", "==", runId).limit(500).get();
  const rows = appSnap.docs.map((d) => normalizeCourseApplication(d.id, d.data() ?? {}));
  const served = rows.filter((a) => rowIsServedTo(a, staffing));
  const accepted = served.filter((a) => a.status === "accepted");
  // As Publish reads it: a card that says "Gave their place back" is nobody
  // the press writes to, so the test never borrows their email either.
  const formPlaces = await formPlaceFactsFor(
    db,
    staffing,
    accepted.filter((a) => a.fromForm !== null),
    await readGroupSessions(db, runId),
  );
  const intakeSend = await readIntakeSend(db, actor, runId, intake);
  const plan = await loadPublishPlan(db, run, {
    accepted,
    adminOnly: served.length < rows.length,
    formPlaces,
    intake: intakeSend,
    groupReplyBy: replyBy,
    signerUid: actor.uid,
  });
  if (plan.adminOnly) return NextResponse.json({ error: PUBLISH_ADMIN_ONLY }, { status: 403 });
  if (plan.refusals.length > 0) {
    // In the words of whoever presses: an admin's, or on a run an intake names, an admin's or its lead's who send groups.
    const reasons = refusalsFor(plan.refusals, presserOf(staffing.isAdmin, intake !== null));
    return NextResponse.json({ error: ["No test was sent.", ...reasons].join(" "), reasons }, { status: 409 });
  }

  const batch = pressBatch(plan);
  // The group email that takes an answer names the day to answer by: without one, or with one gone, no test.
  if (batch.people.some((candidate) => candidate.asks !== null) && (replyBy === null || replyBy < londonDateKey(new Date()))) {
    const reason = refusalFor(answerDayRefusal(replyBy === null ? "missing" : "past", "test"), presserOf(staffing.isAdmin, intake !== null));
    return NextResponse.json({ error: reason, reasons: [reason] }, { status: 409 });
  }
  // The first person's email of each kind a press would send, in the order it sends them.
  const firstOfEach: typeof batch.people = [];
  for (const candidate of batch.people) {
    if (candidate.email && !firstOfEach.some((first) => first.chosen === candidate.chosen)) firstOfEach.push(candidate);
  }
  const person = firstOfEach[0] ?? null;
  const moved = batch.moved.find((candidate) => candidate.email) ?? null;
  const facilitator = batch.facilitators.find((candidate) => candidate.email) ?? null;
  const joined = batch.joined.find((candidate) => candidate.email) ?? null;
  const left = batch.left.find((candidate) => candidate.email) ?? null;
  const notedUids = new Set(plan.outside.filter((entry) => entry.note.state === "noted").map((entry) => entry.uid));
  const noted =
    person && notedUids.has(person.uid)
      ? null
      : (batch.people.find((candidate) => candidate.email && notedUids.has(candidate.uid)) ?? null);
  const letters = [
    ...firstOfEach.flatMap((first) => (first.email ? [{ kind: "allocated" as const, email: first.email, fromName: first.fromName }] : [])),
    ...(noted?.email ? [{ kind: "allocated" as const, email: noted.email, fromName: noted.fromName }] : []),
    ...(moved?.email ? [{ kind: "moved" as const, email: moved.email, fromName: plan.templates.allocated.fromName }] : []),
    ...(facilitator?.email ? [{ kind: "facilitating" as const, email: facilitator.email, fromName: plan.templates.facilitating.fromName }] : []),
    ...(joined?.email ? [{ kind: "joined" as const, email: joined.email, fromName: plan.templates.facilitating.fromName }] : []),
    ...(left?.email ? [{ kind: "left" as const, email: left.email, fromName: plan.templates.facilitating.fromName }] : []),
  ];
  // Each email from its own sender, as a press sends it: each person's from
  // the sender of its own wording (`PlannedPerson.fromName`), "You’ve moved"
  // from the people's template, the facilitators' three from theirs.
  const senderOf = (letter: (typeof letters)[number]) => letter.fromName;
  if (letters.length === 0) {
    return NextResponse.json(
      { error: "Publishing now would send no email, so there is nothing to test." },
      { status: 409 },
    );
  }

  const deliveries: CourseEmailDelivery[] = [];
  try {
    for (const letter of letters) {
      deliveries.push(
        await sendCourseApplicationEmail({
          kind: letter.kind,
          to: actor.email,
          composed: letter.email,
          fromName: senderOf(letter),
          uid: actor.uid,
          runId,
          test: true,
        }),
      );
    }
  } catch (err) {
    console.error("[allocation publish test] send failed", runId, err);
    return NextResponse.json({ error: "That test could not be sent. Try again in a minute." }, { status: 502 });
  }

  // Held or suppressed: nothing reached anybody, so it is not a test.
  const delivery: CourseEmailDelivery = deliveries.includes("held")
    ? "held"
    : deliveries.includes("suppressed")
      ? "suppressed"
      : "sent";
  if (delivery !== "sent") {
    return NextResponse.json({ ok: true, delivery, emails: letters.length, recorded: false });
  }
  try {
    await recordPublishTest(db, runId, actor.uid, plan.wording, firstOfEach.some((first) => first.asks !== null) ? plan.answerWording : null);
  } catch (err) {
    console.error("[allocation publish test] could not record the test", runId, err);
    return NextResponse.json(
      { error: "The test was sent to you, but it could not be recorded. Send it again in a minute." },
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true, delivery, emails: letters.length, recorded: true });
}
