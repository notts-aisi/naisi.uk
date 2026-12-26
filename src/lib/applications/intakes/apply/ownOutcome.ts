import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { INTAKE_APPLICATIONS_COLLECTION, intakeApplicationId, isIdPart } from "../collections";
import { isId } from "../../keys";
import { loadApplyContext, readerOf } from "./context";
import type { IntakeApplicationDoc } from "./model";
import { mailingListPath } from "@/features/courses/perCourse/applyState";
import { courseApplicationId } from "@/lib/firestore/courseApplications";
import { bookingLinkTarget, meetingWhen, readResult, type ReplyAnswer } from "./outcome";
import { sentLabelOf } from "./view";

/**
 * WHAT A PERSON IS TOLD ABOUT THEIR OWN APPLICATION, once something has been
 * sent: the card their application's page draws.
 *
 * It reads the person's OWN record (the `result` a send wrote and the `reply`
 * they gave, both through the fail-closed readers in `./outcome.ts`) and, for a
 * suggestion, the other intake's term and switch, live. It reads nothing the
 * committee wrote, so `tests/applications-boundary.test.mjs` lets the page
 * import it. A `result` that cannot be read gives NO card.
 *
 * Every field is written out here, one by one: what leaves this file is what
 * the screens may be handed as props, and nothing else of the record does.
 */

/** What the person said, and the day, ready to be put in a sentence. */
export type ReplySaid = {
  answer: ReplyAnswer;
  label: string | null;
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

export type OutcomeCard =
  | { kind: "accept"; course: string; reply: ReplySaid | null }
  | { kind: "interview"; message: string; link: { href: string; host: string } | null; meeting: MeetingShown | null }
  | { kind: "suggest"; message: string; other: SuggestedCourse | null }
  | { kind: "invitation"; course: string; reply: ReplySaid | null }
  | { kind: "waiting-list"; message: string }
  | { kind: "not-this-time"; message: string }
  | { kind: "decline" };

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
  return { answer: reply.answer, label: reply.at ? sentLabelOf(reply.at) : null, placeGone };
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

/**
 * The card for one application, or null when nothing readable was sent. The
 * caller has already established the application is the person's.
 */
export async function readOutcomeCard(
  db: Firestore,
  application: IntakeApplicationDoc,
  course: string,
  runId: string | null,
  now: Date,
): Promise<OutcomeCard | null> {
  const result = application.result;
  if (!result) return null;
  switch (result.outcome) {
    case "accept":
      return { kind: "accept", course, reply: await said(db, application, runId) };
    case "invitation":
      return { kind: "invitation", course, reply: await said(db, application, runId) };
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
  }
}
