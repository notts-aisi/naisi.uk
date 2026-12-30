import { NextResponse } from "next/server";
import { render } from "@react-email/render";
import ApplicationEmail from "@/emails/ApplicationEmail";
import { formPlaceFactsFor } from "@/lib/applications/handover/board";
import {
  loadPublishPlan,
  pressBatch,
  readGroupSessions,
  type PlannedFacilitator,
  type PlannedJoined,
  type PlannedLeft,
  type PlannedMoved,
  type PlannedPerson,
} from "@/lib/courses/allocationPublish";
import type { PreviewEmail, PreviewKind, PublishPreview } from "@/lib/courses/getReady/preview";
import { fullNameOfUser } from "@/lib/courses/programmeLead";
import { PUBLISH_ADMIN_ONLY } from "@/lib/courses/publishWords";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { readIntakeSend } from "@/lib/courses/sendGroups/intake";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { normalizeCourseApplication, rowIsServedTo } from "@/lib/firestore/courseApplications";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { normaliseNotifications, wantsPush } from "@/lib/firestore/notifications";
import { isPushConfigured } from "@/lib/push/config";

/**
 * PUBLISH'S TWO EMAILS, AS EACH PERSON WILL GET THEM, for
 * Publish's own page: who a press emails, by name, and the first email of
 * each kind, drawn exactly as the mail door draws it.
 *
 * THE SAME CALLERS AS PUBLISH, decided the same way: an admin, the lead of
 * the programme that names the run, or one of the run's track leads on a run
 * the application form does not fill (`runStaffingOf`), and nobody the run
 * holds a row from the form for who is not served it (`rowIsServedTo`).
 *
 * THE SAME EMAILS AS A PRESS. The plan is Publish's own (`loadPublishPlan`),
 * read as the press and "Send a test to me" read it, and the people and
 * facilitators named are the ones a press sends to now (`pressBatch`), in
 * the order it sends them. The email shown of each kind is the first one a
 * press would send, the one "Send a test to me" sends its presser, and it is
 * drawn by the template the mail door draws every course email with
 * (`ApplicationEmail`, given the subject, the blocks and the subject again
 * as the preheader, as `sendCourseApplicationEmail` gives them), so its
 * bytes are the email's own. Nothing is sent, stamped or recorded.
 *
 * NO ADDRESS LEAVES: names, the subject and the email's own body, which
 * carries none (a group's page and a programme's page are this site's).
 * Who it is from and where replies go are the mail door's own settings.
 *
 * AND EVERYTHING ELSE THE PRESS DOES, for "What this press sends": the
 * facilitators told who has joined their group, whose email carries a note
 * of our own (and the first such email, when the first person's carries
 * none), who it waits for a choice for, and which of the people have the
 * phone notification that mirrors their email switched on, each read from
 * the same plan and the same batch as the press. And, listed apart from the
 * people told their group for the first time, everybody moved since they
 * were told, with where each is now and the group they were told about, and
 * the first "You’ve moved" and "no longer in" emails.
 */

type Ctx = { params: Promise<{ runId: string }> };

type AnyRecipient = PlannedPerson | PlannedMoved | PlannedFacilitator | PlannedJoined | PlannedLeft;

/** Each person once, in the order given, by the whole name on their account. */
function namesOf(
  recipients: readonly AnyRecipient[],
  fullName: (uid: string, fallback: string) => string,
): PreviewKind["names"] {
  const seen = new Set<string>();
  const names: PreviewKind["names"] = [];
  for (const recipient of recipients) {
    if (seen.has(recipient.uid)) continue;
    seen.add(recipient.uid);
    names.push({ uid: recipient.uid, name: fullName(recipient.uid, recipient.name) });
  }
  return names;
}

async function drawn(
  recipient: AnyRecipient | null,
  fromName: string | undefined,
  fullName: (uid: string, fallback: string) => string,
): Promise<PreviewEmail | null> {
  if (!recipient?.email) return null;
  const { subject, blocks } = recipient.email;
  return {
    to: fullName(recipient.uid, recipient.name),
    subject,
    // The mail door's own: the template's sender name, else the site's.
    from: fromName ?? process.env.SMTP_FROM_NAME ?? "NAISI",
    replyTo: process.env.EMAIL_DEFAULT_REPLY_TO?.trim() || null,
    html: await render(ApplicationEmail({ subject, blocks, preheader: subject })),
  };
}

/** Each kind of people's email in the order a press first sends one, who gets it, and the first one drawn from its own sender. */
async function kindsOf(people: readonly PlannedPerson[], fullName: (uid: string, fallback: string) => string): Promise<NonNullable<PublishPreview["kinds"]>> {
  const order: PlannedPerson["chosen"][] = [];
  for (const person of people) if (!order.includes(person.chosen)) order.push(person.chosen);
  return Promise.all(
    order.map(async (kind) => {
      const of = people.filter((person) => person.chosen === kind);
      const first = of.find((person) => person.email) ?? null;
      return { kind, names: namesOf(of, fullName), email: await drawn(first, first?.fromName, fullName) };
    }),
  );
}

export async function GET(req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  if (!runSnap.exists) return NextResponse.json({ error: "Run not found" }, { status: 404 });
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});

  const staffing = await runStaffingOf(db, actor, run);
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // The run's rows, each asked who it is served to with the caller's own
  // standing on the run, exactly as Publish reads them.
  const appSnap = await db.collection("courseApplications").where("runId", "==", runId).limit(500).get();
  const rows = appSnap.docs.map((d) => normalizeCourseApplication(d.id, d.data() ?? {}));
  const served = rows.filter((a) => rowIsServedTo(a, staffing));
  const accepted = served.filter((a) => a.status === "accepted");
  // As Publish reads it: a card that says "Gave their place back" is nobody
  // the press writes to, so their email is never shown either.
  const formPlaces = await formPlaceFactsFor(
    db,
    staffing,
    accepted.filter((a) => a.fromForm !== null),
    await readGroupSessions(db, runId),
  );
  // On a run an intake names, its placing board's facts for this caller, as the press reads them.
  const intake = await readIntakeSend(db, actor, runId);
  // The day the group email that takes an answer is drawn with: the one the dialog holds, when it holds one.
  const day = new URL(req.url).searchParams.get("replyBy");
  const plan = await loadPublishPlan(db, run, {
    accepted,
    adminOnly: served.length < rows.length,
    formPlaces,
    intake,
    groupReplyBy: day && isValidDateKey(day) ? day : null,
    signerUid: actor.uid,
  });
  if (plan.adminOnly) return NextResponse.json({ error: PUBLISH_ADMIN_ONLY }, { status: 403 });

  const batch = pressBatch(plan);
  // The whole name on each account, as the programme's tabs name people.
  const uids = [
    ...new Set([...batch.people, ...batch.moved, ...batch.facilitators, ...batch.joined, ...batch.left].map((recipient) => recipient.uid)),
  ];
  const accounts = uids.length ? await db.getAll(...uids.map((uid) => db.collection("users").doc(uid))) : [];
  const nameByUid = new Map(accounts.filter((snap) => snap.exists).map((snap) => [snap.id, fullNameOfUser(snap.data() ?? {})] as const));
  const fullName = (uid: string, fallback: string) => nameByUid.get(uid) ?? fallback;
  // The courses row of each person's notifications, read as the push mirror
  // reads it: an account that is not there resolves the row's default.
  const accountOf = new Map(accounts.filter((snap) => snap.exists).map((snap) => [snap.id, snap.data() ?? {}] as const));
  const pushOn = (uid: string) => {
    const profile = ((accountOf.get(uid) ?? {}).profile ?? {}) as Parameters<typeof normaliseNotifications>[0];
    return wantsPush(normaliseNotifications(profile), "courses");
  };

  const person = batch.people.find((candidate) => candidate.email) ?? null;
  const moved = batch.moved.find((candidate) => candidate.email) ?? null;
  const facilitator = batch.facilitators.find((candidate) => candidate.email) ?? null;
  const joined = batch.joined.find((candidate) => candidate.email) ?? null;
  const left = batch.left.find((candidate) => candidate.email) ?? null;
  const notedUids = new Set(plan.outside.filter((entry) => entry.note.state === "noted").map((entry) => entry.uid));
  const notedPeople = batch.people.filter((candidate) => notedUids.has(candidate.uid));
  const notedFirst =
    person && notedUids.has(person.uid) ? null : (notedPeople.find((candidate) => candidate.email) ?? null);
  const configured = isPushConfigured();
  const preview: PublishPreview = {
    incubator: plan.incubator,
    people: {
      emails: batch.people.length,
      names: namesOf(batch.people, fullName),
      // From the sender of its own wording, as a press sends it.
      email: await drawn(person, person?.fromName, fullName),
    },
    moved: {
      emails: batch.moved.length,
      names: namesOf(batch.moved, fullName),
      email: await drawn(moved, plan.templates.allocated.fromName, fullName),
    },
    moves: batch.moved.map((recipient) => ({
      uid: recipient.uid,
      name: fullName(recipient.uid, recipient.name),
      to: recipient.groupName.trim() || "a group with no name",
      from: recipient.fromGroupName,
    })),
    facilitators: {
      emails: batch.facilitators.length,
      names: namesOf(batch.facilitators, fullName),
      email: await drawn(facilitator, plan.templates.facilitating.fromName, fullName),
    },
    joined: {
      emails: batch.joined.length,
      names: namesOf(batch.joined, fullName),
      email: await drawn(joined, plan.templates.facilitating.fromName, fullName),
    },
    left: {
      emails: batch.left.length,
      names: namesOf(batch.left, fullName),
      email: await drawn(left, plan.templates.facilitating.fromName, fullName),
    },
    noted: namesOf(notedPeople, fullName),
    notedEmail: await drawn(notedFirst, notedFirst?.fromName, fullName),
    push: {
      configured,
      names: configured ? batch.people.filter((candidate) => pushOn(candidate.uid)).map((candidate) => fullName(candidate.uid, candidate.name)) : [],
    },
    notesNeeded: plan.notesNeeded,
    refusals: plan.refusals,
    // On a run an intake names, one of each kind of email a press would tell people their group with, and who gets it.
    ...(plan.intake ? { kinds: await kindsOf(batch.people, fullName) } : {}),
  };
  return NextResponse.json(preview);
}
