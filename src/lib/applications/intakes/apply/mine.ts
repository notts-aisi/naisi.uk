import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { questionSegments, type QuestionSegment } from "@/lib/answers/questionMaths";
import { own } from "../../keys";
import { INTAKE_APPLICATIONS_COLLECTION, isIdPart } from "../collections";
import type { FormSet } from "../formModel";
import { fitSentAnswers, type SetFit } from "./answerFit";
import { loadApplyContext, readerOf, type ApplyContext } from "./context";
import type { AnswerValue, IntakeApplicationDoc } from "./model";
import { normaliseIntakeApplication } from "./normalise";
import { applySections, askedQuestions } from "./progress";
import { readOutcomeCard, type OutcomeCard } from "./ownOutcome";
import { confirmTargetOf, type ConfirmTarget } from "./confirmTarget";
import { isDeadInvitation, progressOf, readAccount, readOwnState, type Applicant } from "./store";
import { sentLabelOf } from "./view";
import { termRefusesWrites } from "../writable";
import { intakeTaking } from "./window";
import { HAVE_CLOSED } from "./model";
import { holdsAPlace } from "./replyRules";
import { addedSubject } from "../byHand/words";
import type { ShownCrest } from "@/lib/crests/resolve";

/**
 * WHAT A PERSON READS OF THEIR OWN APPLICATIONS: the one line each on
 * `/applications` and the dashboard, and one application's own page.
 *
 * Everything is read by the session's uid. NOTHING HERE READS ANYTHING THE
 * COMMITTEE WROTE: a sent application, one being read and one on hold all
 * read the same, with the one sentence applicants are given while we read
 * (the next package's outcome cards go in the named place on the page, and
 * are not read here).
 */

export type MyApplicationLine = {
  termId: string;
  intakeId: string;
  course: string;
  term: string;
  /** `added`: a place given by hand, which is no application (`via: "hand"`). */
  state: "started" | "sent" | "invited" | "added";
  /**
   * True once a send has written something this person can read (an outcome,
   * or an invitation). The list says "News on your application" and never the
   * outcome itself: that is only on the application's own page. Never for a
   * place given by hand, which is no application (`placeLine`).
   */
  news: boolean;
  /**
   * A place given by hand, while it holds: the email that told them, its subject as a sentence ("You have a place on
   * {course}, {term}."), said on the line in place of "News on your application". Null for every other line, and once
   * the place is given back or has ended (the line then says nothing more, and the page says what happened).
   */
  placeLine: string | null;
  /** An invitation the person has not yet answered, for the dashboard's card; null for every other line. */
  toAnswer: { course: string; term: string } | null;
  /** "5 Feb 2027" when sent. */
  sentLabel: string | null;
  /** Sent and waiting for a check (`KeptBack`): the person's own line says so, never why it is not read. */
  keptBack: boolean;
  /** The "Confirm it now" button's target while it is kept back and the address is not confirmed yet; null otherwise. */
  confirm: ConfirmTarget | null;
  done: number;
  total: number;
  href: string;
};

/** Every per-course application the person has, newest first. A term that has gone is left out. */
export async function listOwnIntakeApplications(db: Firestore, uid: string, now: Date): Promise<MyApplicationLine[]> {
  if (!isIdPart(uid)) return [];
  const snap = await db.collection(INTAKE_APPLICATIONS_COLLECTION).where("uid", "==", uid).get();
  const found: IntakeApplicationDoc[] = [];
  for (const doc of snap.docs) {
    const read = normaliseIntakeApplication(doc.id, doc.data());
    // Another person's document under this uid's field would be a stored bug: never listed.
    if (read && read.uid === uid && !isDeadInvitation(read)) found.push(read);
  }
  found.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
  const reader = readerOf(db);
  const lines: MyApplicationLine[] = [];
  const account = found.some((each) => each.keptBack !== null) ? await readAccount(reader, db, uid) : null;
  for (const application of found) {
    const loaded = await loadApplyContext(db, reader, application.termId, application.intakeId, now);
    if (!loaded.ok) continue;
    const { context } = loaded;
    const progress = progressOf(context, await readOwnState(db, reader, context, uid));
    const invited = application.via === "invitation" && application.result?.outcome === "invitation";
    // A place given by hand: no application, only the place, said on its line as the email that told them said it.
    const byHand = application.via === "hand";
    const sent = application.stage === "sent" && application.wasSent;
    lines.push({
      termId: application.termId,
      intakeId: application.intakeId,
      course: context.entry.name,
      term: context.term.round.label,
      state: invited ? "invited" : byHand ? "added" : application.stage === "sent" ? "sent" : "started",
      // A result that cannot be read is no news: nothing of an outcome is shown for it.
      news: !byHand && (sent || invited) && application.result !== null,
      placeLine: byHand && holdsAPlace(application) ? `${addedSubject(context.entry.name, context.term.round.label)}.` : null,
      toAnswer: invited && application.reply === null ? { course: context.entry.name, term: context.term.round.label } : null,
      sentLabel: application.stage === "sent" && application.sentAt ? sentLabelOf(application.sentAt) : null,
      keptBack: sent && application.keptBack !== null,
      confirm:
        sent && application.keptBack !== null && account
          ? confirmTargetOf(account.about, `/applications/${encodeURIComponent(application.termId)}/${encodeURIComponent(application.intakeId)}`)
          : null,
      done: progress.doneCount,
      total: progress.totalCount,
      href: `/applications/${encodeURIComponent(application.termId)}/${encodeURIComponent(application.intakeId)}`,
    });
  }
  return lines;
}

/**
 * The same list, for a screen that also shows something else of the person's
 * (the dashboard's card beside Autumn's): a failure to read it is logged and
 * answers with none, so it can never take the rest of the screen with it.
 */
export async function listOwnIntakeApplicationsOrNone(db: Firestore, uid: string, now: Date): Promise<MyApplicationLine[]> {
  try {
    return await listOwnIntakeApplications(db, uid, now);
  } catch (err) {
    console.warn("[applications] could not read the per-course applications", err);
    return [];
  }
}

// ---------------------------------------------------------------------------
// One application's own page
// ---------------------------------------------------------------------------

export type ReadOnlyQuestion = {
  id: string;
  segments: QuestionSegment[];
  type: "short" | "long" | "choice" | "multi" | "link";
  value: AnswerValue | null;
  /**
   * Present, and true, only on a SENT application whose question changed after it was sent so that the answer (or the
   * lack of one) no longer fits. Then `value` is what was stored as plain text, or null for "No answer".
   */
  changed?: true;
};

export type ReadOnlySection = {
  id: string;
  label: string;
  kind: "about" | "shared" | "own" | "time";
  questions: ReadOnlyQuestion[];
  /** Answers stored under a question this section no longer has, as text. Absent when there are none. */
  unmatched?: string[];
};

export type AboutLine = { label: string; value: string };

export type OwnApplicationPage =
  | { state: "missing" }
  | { state: "none"; course: string; term: string; applyHref: string }
  | {
      state: "started";
      course: string;
      term: string;
      /** The sentence that says this one can no longer be carried on, or null while it can. */
      closed: string | null;
      carryOnHref: string;
      done: number;
      total: number;
      sections: ReadOnlySection[];
    }
  | {
      state: "sent";
      course: string;
      term: string;
      sentLabel: string | null;
      /** Sent and waiting for a check: the page says so in place of the usual line. */
      keptBack: boolean;
      /** The "Confirm it now" button's target while it is kept back and the address is not confirmed yet; null otherwise. */
      confirm: ConfirmTarget | null;
      about: AboutLine[];
      sections: ReadOnlySection[];
      /** Answers whose section is gone, as text. Absent when there are none. */
      strayAnswers?: string[];
      /** Whether a week was sent with it. */
      hadWeek: boolean;
      /** False on a term that refuses writes (archived, or being destroyed): the page draws no access box then. */
      acceptsAccess: boolean;
      /** What a send said to this person, or null while we are reading (and for a result nobody can read). */
      outcome: OutcomeCard | null;
      /** The course's crest as the intake's page shows it (the resolver's answer), or null for the NAISI emblem: drawn beside its name on a place. */
      shownCrest: ShownCrest;
    }
  | {
      /** An invitation to an intake joined by invitation: no application, only the card. */
      state: "invited";
      course: string;
      term: string;
      outcome: OutcomeCard;
    }
  | {
      /** A place given by hand: no application, only the place's card. */
      state: "added";
      course: string;
      term: string;
      outcome: OutcomeCard;
    };

function readOnly(set: FormSet, kind: ReadOnlySection["kind"], valueOf: (id: string) => AnswerValue | undefined, fit?: SetFit): ReadOnlySection {
  return {
    id: set.id,
    label: set.label,
    kind,
    questions: askedQuestions(set).map((question) => {
      const row = fit?.rows.get(question.id);
      return {
        id: question.id,
        segments: questionSegments(question.text),
        type: question.type as ReadOnlyQuestion["type"],
        value: row ? row.text : (valueOf(question.id) ?? null),
        ...(row ? { changed: true as const } : {}),
      };
    }),
    ...(fit && fit.unmatched.length > 0 ? { unmatched: fit.unmatched } : {}),
  };
}

function aboutLines(about: IntakeApplicationDoc["sharedSnapshot"]): AboutLine[] {
  if (!about) return [];
  const a = about.aboutYou;
  const lines: AboutLine[] = [
    { label: "Full name", value: a.fullName },
    { label: "Preferred name", value: a.preferredName },
    { label: "University email", value: a.universityEmail },
    { label: "Course or area of work", value: a.subject },
  ];
  return lines.filter((line) => line.value.trim() !== "");
}

/** One application read back to its owner, for the page at `/applications/<term>/<intake>`. */
export async function loadOwnApplicationPage(
  db: Firestore,
  user: Applicant,
  termId: string,
  intakeId: string,
  now: Date,
): Promise<OwnApplicationPage> {
  const reader = readerOf(db);
  const loaded = await loadApplyContext(db, reader, termId, intakeId, now);
  if (!loaded.ok) return { state: "missing" };
  const ctx: ApplyContext = loaded.context;
  const state = await readOwnState(db, reader, ctx, user.uid);
  const application = state.application;
  const applyHref = `/apply/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
  // An intake that was never switched on is not named to somebody with no application to it.
  if (!application && ctx.entry.applications === "draft") return { state: "missing" };
  if (!application) return { state: "none", course: ctx.entry.name, term: ctx.term.round.label, applyHref };
  const sections = applySections(ctx.sets, ctx.intakeId);

  // An invitation to an intake joined by invitation: the person has no application, so there is
  // nothing to read back, only what they were sent. A result nobody can read is no invitation.
  if (application.via === "invitation") {
    const outcome = await readOutcomeCard(db, application, ctx.entry.name, ctx.entry.runId, now, ctx.entry.week1, ctx.entry.shortName);
    if (!outcome || outcome.kind !== "invitation") return { state: "missing" };
    return { state: "invited", course: ctx.entry.name, term: ctx.term.round.label, outcome };
  }

  // A place given by hand: no application either, only the place. A result nobody can read is no place shown.
  if (application.via === "hand") {
    const outcome = await readOutcomeCard(db, application, ctx.entry.name, ctx.entry.runId, now, ctx.entry.week1, ctx.entry.shortName);
    if (!outcome || outcome.kind !== "hand") return { state: "missing" };
    return { state: "added", course: ctx.entry.name, term: ctx.term.round.label, outcome };
  }

  if (application.stage === "sent" && application.wasSent) {
    const snapshot = application.sharedSnapshot;
    const shared = snapshot?.answers ?? {};
    const ownOf = (setId: string) => (id: string) => own(own(application.answers, setId), id);
    // The answers as the questions stand now: what no longer fits is marked, and nothing that was sent is dropped.
    const fit = fitSentAnswers(application, sections);
    const read: ReadOnlySection[] = [
      ...sections.shared.map((set) => readOnly(set, "shared", (id) => own(shared, id), fit.shared.get(set.id))),
      ...sections.own.map((set) => readOnly(set, "own", ownOf(set.id), fit.own.get(set.id))),
      ...(sections.timeSet ? [readOnly(sections.timeSet, "time", ownOf(sections.timeSet.id), fit.own.get(sections.timeSet.id))] : []),
    ];
    return {
      state: "sent",
      course: ctx.entry.name,
      term: ctx.term.round.label,
      sentLabel: application.sentAt ? sentLabelOf(application.sentAt) : null,
      keptBack: application.keptBack !== null,
      confirm:
        application.keptBack !== null
          ? confirmTargetOf((await readAccount(reader, db, user.uid)).about, `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`)
          : null,
      about: aboutLines(snapshot),
      sections: read.filter((section) => section.questions.length > 0),
      ...(fit.strays.length > 0 ? { strayAnswers: fit.strays } : {}),
      hadWeek: snapshot?.availability !== null && snapshot?.availability !== undefined,
      acceptsAccess: termRefusesWrites(ctx.stored) === null,
      outcome: await readOutcomeCard(db, application, ctx.entry.name, ctx.entry.runId, now, ctx.entry.week1, ctx.entry.shortName),
      shownCrest: ctx.view.crest,
    };
  }

  const progress = progressOf(ctx, state);
  const taking = intakeTaking(ctx.view, now);
  const ownOf = (setId: string) => (id: string) => own(own(application.answers, setId), id);
  const read: ReadOnlySection[] = [
    ...sections.shared.map((set) => readOnly(set, "shared", (id) => own(state.saved.answers, id)?.value)),
    ...sections.own.map((set) => readOnly(set, "own", ownOf(set.id))),
    ...(sections.timeSet ? [readOnly(sections.timeSet, "time", ownOf(sections.timeSet.id))] : []),
  ];
  return {
    state: "started",
    course: ctx.entry.name,
    term: ctx.term.round.label,
    closed: taking.ok ? null : taking.why === "closed" || taking.why === "not-yet" ? taking.sentence : HAVE_CLOSED,
    carryOnHref: applyHref,
    done: progress.doneCount,
    total: progress.totalCount,
    sections: read.filter((section) => section.questions.length > 0),
  };
}
