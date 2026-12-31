import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { normaliseAvailability, usualConfirmedSince } from "@/lib/applications/availability/model";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import { usualWeekOnFile } from "@/lib/applications/intakes/apply/timesOnFile";
import { isDecider } from "@/lib/applications/intakes/access";
import { AVAILABILITY_COLLECTION, availabilityId } from "@/lib/applications/intakes/collections";
import type { IntakeEntry } from "@/lib/applications/intakes/model";
import type { CampusAnswer } from "@/lib/courses/campus";
import { facilitatorGuideReader } from "@/lib/courses/facilitatorGuide/access";
import { facilitatorGuidePath } from "@/lib/courses/facilitatorGuide/model";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import { standingUserOf } from "@/lib/courses/programmeLead";
import type { ShownCrest } from "@/lib/crests/resolve";
import type { SessionUser } from "@/lib/firebase/session";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { firstWord } from "@/lib/firestore/applicationEmails";
import { goByNameOf } from "@/lib/names/staffName";
import { courseIsOver, dayLabel, invitationLive, sessionWeeksOf } from "./invitation";
import { readInvitation } from "./invitationStore";

/**
 * THE PAGE AN INVITATION TO FACILITATE OPENS (`/learn/facilitate/invited/<id>`),
 * as one model, for the person invited and nobody else. Anybody else, and an
 * invitation whose email never went, is shown that the page is somebody
 * else's and nothing of the invitation. Their own invitation on a course no
 * longer on the site (its intake or term gone, the intake naming another run,
 * the run gone, being destroyed, completed or cancelled) is closed, in every
 * state, with the course line while there is a course to name.
 *
 * WHAT IT SHOWS: the course and the term; how many weeks have a session and
 * week 1's first day, from the course as it stands now; the sender's line
 * with their name (and "who leads the course" when they lead it); their own
 * saved week and campuses, for the free page's own parts to draw and save;
 * who reads their answers (the lead by name only while the intake's gate lets
 * them read them); and, once answered, what their answer means.
 * Nothing of anybody else, and nothing of their own answers is shown back.
 *
 * After yes, "Open the facilitator guide" only while the guide's own gate
 * admits them (`facilitatorGuideReader`).
 */

/** The page's course line: the course, the term and the course's crest. */
export type InvitationCourseLine = { courseName: string; term: string; shownCrest: ShownCrest };

export type InvitationPageModel =
  | { kind: "not-yours" }
  /** Closed: with the course line, or with none once the intake (or its term) is gone and there is no course to name. */
  | { kind: "closed"; courseLine: InvitationCourseLine | null }
  | {
      kind: "invitation";
      inviteId: string;
      state: "open" | "yes" | "no";
      courseName: string;
      term: string;
      shownCrest: ShownCrest;
      /** How many weeks of the course have a session, or 0 when its weeks are not set up. */
      weeks: number;
      /** Week 1's first day, as the site says a day, or null. */
      from: string | null;
      /** The sender's own line, or "", with their name and whether they lead the course. */
      line: string;
      senderName: string;
      senderLeads: boolean;
      /** The first name of the course's lead, or null where the intake has none. */
      leadFirst: string | null;
      /** Their usual week as stored, their campuses as said, and the day they confirmed it since the invitation, or null. */
      usual: string[];
      campuses: CampusAnswer;
      confirmedOn: string | null;
      /** After yes, the course's facilitator guide while its gate admits them; null otherwise. */
      guideHref: string | null;
    };

/**
 * THE COURSE'S LEADS, the one function every sentence of the invitation that
 * names "the lead" asks: the intake's lead today, by uid.
 */
export function courseLeadUids(entry: Pick<IntakeEntry, "leadUid">): string[] {
  return entry.leadUid ? [entry.leadUid] : [];
}

export async function loadInvitationPage(db: Firestore, actor: SessionUser, inviteId: string, now: Date): Promise<InvitationPageModel> {
  const invitation = await readInvitation(db, inviteId);
  if (!invitation || invitation.uid !== actor.uid || !invitationLive(invitation)) return { kind: "not-yours" };

  const loaded = await loadApplyContext(db, readerOf(db), invitation.termId, invitation.intakeId, now, { withSets: false });
  // Their own invitation, its intake or term gone: closed, with no course line to draw (never "sign in with the account
  // the invitation was sent to", which they are signed in with). The yes is refused the same way.
  if (!loaded.ok) return { kind: "closed", courseLine: null };
  const ctx = loaded.context;
  const head: InvitationCourseLine = { courseName: ctx.entry.name, term: ctx.term.round.label, shownCrest: ctx.view.crest };

  const leads = courseLeadUids(ctx.entry);
  const [runSnap, weekSnap, leadSnap] = await Promise.all([
    db.collection("courseRuns").doc(invitation.runId).get(),
    db.collection(AVAILABILITY_COLLECTION).doc(availabilityId(actor.uid)).get(),
    leads[0] ? db.collection("users").doc(leads[0]).get() : Promise.resolve(null),
  ]);
  const runData = runSnap.exists ? (runSnap.data() ?? {}) : null;
  if (!runData || runData.destroying === true || ctx.entry.runId !== invitation.runId) return { kind: "closed", courseLine: head };
  const run = normalizeCourseRun(runSnap.id, runData);
  // A course that is over (completed or cancelled) has closed too, in every state: its yes is refused the same way.
  if (courseIsOver(run.status)) return { kind: "closed", courseLine: head };

  const stored = weekSnap.exists ? ((weekSnap.data() ?? {}) as Record<string, unknown>) : null;
  const record = normaliseAvailability(stored);
  const confirmedAt = invitation.at ? usualConfirmedSince(record, invitation.at) : null;
  // The lead is named as reading the answers only while the intake's own gate still lets them read them (an admin, or
  // the lead with standing); otherwise the sentence takes its form for an intake with no lead.
  const leadData = leadSnap?.exists ? ((leadSnap.data() ?? {}) as Record<string, unknown>) : null;
  const leadReads =
    leadData !== null &&
    isDecider(standingUserOf(leads[0], leadData), {
      termId: invitation.termId,
      intakeId: invitation.intakeId,
      leadUid: ctx.entry.leadUid,
      reviewerUids: [...ctx.entry.reviewerUids],
    });
  const leadFirst = leadData !== null && leadReads ? firstWord(goByNameOf(leadData) ?? "") || null : null;
  const state = invitation.answer ?? "open";
  const guide = state === "yes" ? await facilitatorGuideReader(db, actor, run.courseId) : null;

  return {
    kind: "invitation",
    inviteId: invitation.id,
    state,
    ...head,
    weeks: sessionWeeksOf(run.weekPlan),
    from: dayLabel(ctx.entry.week1) || null,
    line: invitation.line,
    senderName: invitation.senderName,
    senderLeads: invitation.byUid !== "" && leads.includes(invitation.byUid),
    leadFirst,
    usual: usualWeekOnFile(stored),
    campuses: { mainCampus: record.mainCampus, weekdayCampuses: record.weekdayCampuses, weekendCampuses: record.weekendCampuses },
    confirmedOn: confirmedAt ? londonDayLabel(new Date(confirmedAt)) : null,
    guideHref: guide ? facilitatorGuidePath(guide.courseId) : null,
  };
}
