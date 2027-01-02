import { NextResponse } from "next/server";
import { weeklySlotWords } from "@/lib/courses/facilitatingEmail";
import { doesTrackLeadWork, runStaffingOf } from "@/lib/courses/runStaffing";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser, type Role } from "@/lib/firebase/session";
import { compareGroupsByMeeting, normalizeCourseGroup } from "@/lib/firestore/courseGroups";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { isEligibleAdmissionsReviewer } from "@/lib/firestore/users";
import { intakeNamingRun } from "@/lib/applications/intakes/placing/intakeRun";
import { availabilityGivenAt, availabilityNeeded, standingHolds } from "@/lib/courses/facilitating/standing";
import { readAvailabilitiesOf, readStandingsOfRun } from "@/lib/courses/facilitating/standingStore";
import { greetedFirstNameOf, sentenceFirstOf } from "@/lib/courses/facilitating/words";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { dayLabel, invitationLive, invitationWasDue } from "@/lib/courses/facilitating/invitation";
import { readInvitationsOfRun } from "@/lib/courses/facilitating/invitationStore";

/**
 * A RUN'S GROUPS, WHO FACILITATES EACH, AND WHO COULD: what the Facilitators
 * view of a programme's Groups tab draws and picks from. Read only; a change
 * goes through the group's own facilitators route.
 *
 * The people are the ones that route will accept: every approved account
 * (member, committee or admin), the same `role in` query it intersects a
 * request with. NAMES, IDS AND ROLES ONLY: never an address, so the lead of a
 * programme, who never sees one, can staff a group. A name here is the
 * account's whole name where it has one (`fullNameOf`): two members who go by
 * the same first name have to be told apart in a list to pick from.
 *
 * WHO MAY READ: somebody who may staff the run's groups (an admin, one of
 * the run's track leads, or the lead of the programme that names it:
 * `doesTrackLeadWork`) AND who may read the member roster at all, which is
 * the tier `firestore.rules` opens `users` to: an admin or SU-recognised
 * committee. A programme's lead always is one. A run's track lead who is a
 * plain member is refused, as the roster is closed to them in the run editor.
 *
 * The roster's tier is decided from the session before anything is read. A
 * run that is not there is a 404 only for somebody who could read a roster
 * anyway.
 *
 * ON A RUN AN INTAKE NAMES, for an admin and the intake's lead alone (not a
 * run's track lead by that alone), the answer also carries `waiting`: the
 * facilitators of the course with NO group yet, from their standing
 * (`src/lib/courses/facilitating/standing.ts`): each one's uid and name, the
 * first name the email asking for their availability greets them by (so its
 * preview greets them as the email will), how they came to facilitate, the
 * day they were added, whether their
 * availability is needed, the day they were last asked and the day they gave
 * it. Never an address, never anything of their week but that day. Every
 * other run, and every other caller, has no `waiting`.
 *
 * On the same runs, for the same two, `invited`: each person invited to
 * facilitate the course who has not said yes and has no group or standing
 * (`src/lib/courses/facilitating/invitation.ts`), by their newest invitation
 * that went: its id, their uid and name, the first name a sentence about them
 * uses ("" for no name at all), the day it was sent, the day to answer by and whether it has passed, whether
 * they said they can't and when, and the email as it went (subject,
 * paragraphs and the button's label, no address and no link), so its reminder
 * is read before it goes. NEVER their answers: nothing of why is here.
 */

type Ctx = { params: Promise<{ runId: string }> };

/** The accounts the facilitators route accepts. */
const ELIGIBLE_ROLES = ["member", "committee", "admin"];

/** One group of the run, as the view draws it. */
export type RunFacilitatorGroup = {
  id: string;
  name: string;
  /** "Tuesdays at 6pm", or null while the group has no day and time. */
  when: string | null;
  /** Who facilitates it now, in the group's own order. */
  facilitators: { uid: string; name: string }[];
};

/** The account's whole name, then the name they go by, then a placeholder. Never an address. */
function fullNameOf(data: Record<string, unknown>): string {
  const profile = (data.profile as Record<string, unknown> | undefined) ?? {};
  const display = typeof data.displayName === "string" ? data.displayName.trim() : "";
  const preferred = typeof profile.preferredName === "string" ? profile.preferredName.trim() : "";
  return display || preferred || "NAISI member";
}

/** Somebody the facilitators route would accept. */
export type FacilitatorCandidate = { uid: string; name: string; role: Role };

/** A facilitator of an intake's course with no group yet, as the list draws them. */
export type WaitingFacilitator = {
  uid: string;
  name: string;
  /**
   * The first name the email asking for their availability greets them by, worked out by the email's own function
   * (`greetedFirstNameOf`): "" when it greets "Hi there,". The preview and its button are drawn from it.
   */
  first: string;
  how: "by-hand" | "invitation" | "application";
  /** The day they became one, as a London day label (`londonDayLabel`), or null. */
  addedOn: string | null;
  /** Added by hand and not yet said when they are free and their main campus since. */
  availabilityNeeded: boolean;
  /** The day they were last emailed to ask, or null. */
  askedOn: string | null;
  /** The day they gave it, or null. */
  givenOn: string | null;
};

export type RunFacilitatorsPayload = {
  groups: RunFacilitatorGroup[];
  people: FacilitatorCandidate[];
  /** On a run an intake names, for an admin and the intake's lead: the facilitators with no group yet. */
  waiting?: WaitingFacilitator[];
  /** On the same runs, for the same two: the people invited to facilitate who have not said yes. */
  invited?: InvitedFacilitator[];
};

/** Somebody invited to facilitate an intake's course, waiting on, or who said they can't. */
export type InvitedFacilitator = {
  inviteId: string;
  uid: string;
  name: string;
  /**
   * The first name a sentence about them uses, as the reminder's own sentences do: the one the email greeted, else the
   * first word of the name the inviter was shown, or "" when their account held no name at all ("this person").
   */
  first: string;
  /** Null while it waits for an answer; "no" once they said they can't this term. */
  answer: "no" | null;
  /** The day it was sent, as a London day label, or null. */
  invitedOn: string | null;
  /** The day to answer by, as the site says a day. */
  replyBy: string;
  /** Past that day with no answer. Nothing lapses on it. */
  wasDue: boolean;
  /** The day they said they can't, or null. */
  saidOn: string | null;
  /** The email as it went, for the reminder's preview: no address and no link. */
  email: { subject: string; paragraphs: string[]; button: string };
};

export async function GET(_req: Request, ctx: Ctx) {
  const { runId } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  // The roster's own tier, from the session alone (firestore.rules: the
  // admin and SU-recognised committee read of `users`).
  if (!isEligibleAdmissionsReviewer(actor)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  const runSnap = await db.collection("courseRuns").doc(runId).get();
  if (!runSnap.exists) {
    return NextResponse.json({ error: "Run not found" }, { status: 404 });
  }
  const run = normalizeCourseRun(runSnap.id, runSnap.data() ?? {});
  const staffing = await runStaffingOf(db, actor, run);
  if (!doesTrackLeadWork(staffing)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // One equality and one `in`, each on one field, so no declared index.
  const [groupSnap, peopleSnap] = await Promise.all([
    db.collection("courseGroups").where("runId", "==", runId).limit(50).get(),
    db.collection("users").where("role", "in", ELIGIBLE_ROLES).get(),
  ]);

  const people: FacilitatorCandidate[] = peopleSnap.docs
    .map((doc) => {
      const data = doc.data() ?? {};
      return { uid: doc.id, name: fullNameOf(data), role: data.role as Role };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));
  const nameOf = new Map(people.map((person) => [person.uid, person.name] as const));
  const greetedOf = new Map(peopleSnap.docs.map((doc) => [doc.id, greetedFirstNameOf(doc.data() ?? {})] as const));

  // The groups that still run, Monday first, as the allocation board orders
  // its columns (`compareGroupsByMeeting`). A facilitator who is no longer an
  // approved account is still shown on their group, so the view can take
  // them off it.
  const groups: RunFacilitatorGroup[] = groupSnap.docs
    .map((doc) => normalizeCourseGroup(doc.id, doc.data() ?? {}))
    .filter((group) => !group.archived)
    .sort(compareGroupsByMeeting)
    .map((group) => ({
      id: group.id,
      name: group.name.trim() || "Untitled group",
      when: weeklySlotWords(group.session),
      facilitators: group.facilitatorUids.map((uid) => ({ uid, name: nameOf.get(uid) ?? "NAISI member" })),
    }));

  const payload: RunFacilitatorsPayload = { groups, people };
  // On a run an intake names, for an admin and the intake's lead: who facilitates the course with no group yet.
  if ((staffing.isAdmin || staffing.leadOf !== null) && (await intakeNamingRun(db, runId)) !== null) {
    const grouped = new Set(groups.flatMap((group) => group.facilitators.map((each) => each.uid)));
    // A co-facilitator is a participant who also reads the facilitators' side: never a facilitator waiting for a group.
    const standings = (await readStandingsOfRun(db, runId)).filter((each) => standingHolds(each) && each.role === "facilitator" && !grouped.has(each.uid));
    const weeks = await readAvailabilitiesOf(db, standings.map((each) => each.uid));
    const day = (at: Date | null) => (at ? londonDayLabel(at) : null);
    payload.waiting = standings
      .map((each) => {
        const week = weeks.get(each.uid) ?? null;
        const given = availabilityGivenAt(each, week);
        return {
          uid: each.uid,
          name: nameOf.get(each.uid) ?? "NAISI member",
          first: greetedOf.get(each.uid) ?? "",
          how: each.how,
          addedOn: day(each.at),
          availabilityNeeded: availabilityNeeded(each, week),
          askedOn: day(each.availabilityAskedAt),
          givenOn: given ? day(new Date(given)) : null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));

    // The people invited, by their newest invitation that went, unless they said yes or facilitate already.
    const facilitating = new Set([...grouped, ...standings.map((each) => each.uid)]);
    const newest = new Map<string, Awaited<ReturnType<typeof readInvitationsOfRun>>[number]>();
    for (const each of (await readInvitationsOfRun(db, runId)).filter(invitationLive)) {
      const held = newest.get(each.uid);
      if (!held || (each.at?.getTime() ?? 0) > (held.at?.getTime() ?? 0)) newest.set(each.uid, each);
    }
    const now = new Date();
    payload.invited = [...newest.values()]
      .filter((each) => each.answer !== "yes" && !facilitating.has(each.uid))
      .map((each) => ({
        inviteId: each.id,
        uid: each.uid,
        name: nameOf.get(each.uid) ?? (each.toName || "NAISI member"),
        // The reminder's own rule (`remindInvitation`): the name the email greeted, else the first word of the name the
        // inviter was shown, else "" for an account with no name at all, never a word of a stand-in.
        first: each.firstName || sentenceFirstOf(each.toName),
        answer: each.answer === "no" ? ("no" as const) : null,
        invitedOn: day(each.at),
        replyBy: dayLabel(each.replyBy),
        wasDue: each.answer === null && invitationWasDue(each, now),
        saidOn: each.answer === "no" ? day(each.answeredAt) : null,
        email: { subject: each.email.subject, paragraphs: [...each.email.paragraphs], button: each.email.button.label },
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "en") || a.uid.localeCompare(b.uid));
  }
  return NextResponse.json(payload);
}
