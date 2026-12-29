import { questionSegments, type QuestionSegment } from "@/lib/answers/questionMaths";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { own } from "../../keys";
import { questionKey } from "../../model";
import { fitSentAnswers } from "../apply/answerFit";
import { applySections } from "../apply/progress";
import { isReviewable, type AnswerValue, type IntakeApplicationDoc } from "../apply/model";
import type { FormQuestionType, FormSet } from "../formModel";
import {
  FLAG_LABEL,
  LEANS,
  LEAN_LABEL,
  READY_TO_LET_THROUGH,
  STAGE_NAMES,
  STAGE_ROW_LABEL,
  type FlagKind,
  type IntakeReviewDoc,
  type Lean,
  type ListedStage,
  type StageName,
} from "./model";
import {
  answerOf,
  answerText,
  applicationScoreOf,
  everyAnswer,
  formatScore,
  reviewScoreOf,
  reviewSections,
  sectionScoreOf,
  type ReviewSection,
} from "./shape";
import { NOT_FINAL_OUTCOMES, type DecideOutcome } from "../decide/model";
import { ordinal } from "./ordinal";
import { stageCounts, stageMatches, stageOf } from "./stage";

/**
 * WHAT LEAVES THE SERVER ABOUT AN INTAKE'S APPLICATIONS, FOR A ROLE. Every
 * field of every payload is chosen here, one by one: nothing is spread from a
 * stored document.
 *
 *  - A REVIEWER's payloads ({@link QueueView}, {@link ReviewerApplicationView})
 *    hold the applicant's name, their answers, and the reviewer's OWN review.
 *    They have no email address, no other reviewer's score, lean, flag or
 *    note, no decision beyond "a decision has been sent", and no assessment.
 *    The keys are not there: they are not nulled.
 *  - A DECIDER's ({@link AllView}, {@link DeciderApplicationView}) add the
 *    address, every submitted review and the decision.
 *
 * Who may read which application is decided by the caller with the shared
 * predicates (`../access.ts`) and handed in as a {@link Gate}; nothing here
 * asks who is calling, and nothing here imports a role predicate.
 *
 * Pure.
 */

/** What the caller's predicates said, one application at a time. */
export type Gate = {
  /** `canReadIntakeApplication`: it is theirs to read, and not their own. */
  read(uid: string): boolean;
  /** `canSeeApplicantEmail`. */
  email(uid: string): boolean;
  /** `canReadOtherReviews`. */
  others(uid: string): boolean;
};

/** Everything read about one application, before anybody is shown any of it. */
export type Facts = {
  application: IntakeApplicationDoc;
  reviews: IntakeReviewDoc[];
  decision: {
    outcome: string | null;
    hold: { reason: string; lookAgainOn: string | null } | null;
    wasSent: boolean;
    unreadable: boolean;
    /** A chosen outcome that is not what was last sent (a final outcome after an interview). */
    pendingSend?: boolean;
    /** A final decision has been sent (or an offer withdrawn), so reviews of it are locked: `reviewsLocked` (`../decide/state.ts`), asked by the loader. */
    reviewsLocked: boolean;
    /** The outcome sent and still open that reviews stay open after (`REVIEWS_STAY_OPEN_AFTER`), or null: `openOutcome` (`../decide/state.ts`). */
    openOutcome: DecideOutcome | null;
    suggestedIntake: { termId: string; intakeId: string } | null;
    interview: { metAt: Date | null };
  } | null;
  /** The place this intake holds in the person's order for the term, 1 first. */
  place: number | null;
  /**
   * A STARTED application's saved answers to the shared questions, by question id, for the section count alone:
   * they are never shown for review, and never searched, until the application is sent. Null when not read.
   */
  savedShared: Record<string, AnswerValue> | null;
};

export type Context = {
  sets: readonly FormSet[];
  intakeId: string;
  reviewsNeeded: number;
  batches: readonly { id: string; label: string; applicantUids: readonly string[] }[];
  /** Names by account id: reviewers', for a decider's screens. */
  names: ReadonlyMap<string, string>;
  courseName: string;
  termLabel: string;
};

export const NO_NAME = "Somebody with no name set";
const nameOf = (names: ReadonlyMap<string, string>, uid: string) => names.get(uid) ?? NO_NAME;

const dateLabel = (at: Date): string => formatSiteDate(at, { day: "numeric", month: "short", year: "numeric" });

/** A civil date ("2027-02-01") as the screens say a day: "1 Feb 2027". */
const civilLabel = (day: string): string => {
  const at = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? day : dateLabel(at);
};

/** Somebody a decider invited to an invitation-only course, who has applied for nothing. */
const isInvited = (application: IntakeApplicationDoc): boolean => application.via === "invitation" && application.result?.outcome === "invitation";

/** "Sent 5 Feb 2027", "Started 3 Feb 2027", or the bare word when no time is stored. */
export function sentLine(application: IntakeApplicationDoc): string {
  if (isInvited(application)) return application.result?.sentAt ? `Invited ${dateLabel(application.result.sentAt)}` : "Invited";
  if (application.stage === "sent") return application.sentAt ? `Sent ${dateLabel(application.sentAt)}` : "Sent";
  const at = application.updatedAt ?? application.createdAt;
  return at ? `Started ${dateLabel(at)}` : "Started";
}

const submitted = (reviews: readonly IntakeReviewDoc[]) => reviews.filter((review) => review.submittedAt !== null);

// ---------------------------------------------------------------------------
// A reviewer's queue
// ---------------------------------------------------------------------------

export type QueueRow = {
  uid: string;
  name: string;
  sentAt: string | null;
  sentLine: string;
  afterDeadline: boolean;
  place: number | null;
  /** The caller's own review: none yet, saved and not submitted, or submitted. */
  mine: "none" | "saved" | "submitted";
  /** True once a decision on it has been sent: nothing else of a decision leaves. */
  decisionSent: boolean;
};

export type QueueView = {
  kind: "queue";
  left: number;
  total: number;
  /** The one "Review next" opens, or null when nothing is left. */
  next: string | null;
  /** To do first (oldest sent first, then after the apply-by day), then done. */
  rows: QueueRow[];
};

const sentTime = (application: IntakeApplicationDoc) => application.sentAt?.getTime() ?? Number.MAX_SAFE_INTEGER;

/** Search: every word must be in the name, in an answer, or in the address when the caller may see it. */
export function matchesSearch(query: string, parts: { name: string; email: string | null; answers: readonly string[] }): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = [parts.name, ...(parts.email === null ? [] : [parts.email]), ...parts.answers].join("\n").toLowerCase();
  return words.every((word) => hay.includes(word));
}

export function queueFor(reviewerUid: string, facts: readonly Facts[], context: Context, gate: Gate, search = ""): QueueView {
  const sections = reviewSections(context.sets, context.intakeId);
  const rows: { row: QueueRow; time: number; shown: boolean }[] = [];
  for (const fact of facts) {
    const app = fact.application;
    // Only sent applications, and only ones the caller may read.
    if (!isReviewable(app) || !gate.read(app.uid)) continue;
    const searched = matchesSearch(search, { name: app.displayName, email: null, answers: everyAnswer(app, sections) });
    const mineReview = fact.reviews.find((review) => review.reviewerUid === reviewerUid) ?? null;
    rows.push({
      shown: searched,
      time: sentTime(app),
      row: {
        uid: app.uid,
        name: app.displayName,
        sentAt: app.sentAt ? app.sentAt.toISOString() : null,
        sentLine: sentLine(app),
        afterDeadline: app.afterDeadline,
        place: fact.place,
        mine: mineReview ? (mineReview.submittedAt ? "submitted" : "saved") : "none",
        decisionSent: fact.decision?.wasSent === true,
      },
    });
  }
  const order = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    Number(a.row.afterDeadline) - Number(b.row.afterDeadline) || a.time - b.time || a.row.uid.localeCompare(b.row.uid);
  const todo = rows.filter((entry) => entry.row.mine !== "submitted" && !entry.row.decisionSent).sort(order);
  const done = rows.filter((entry) => !todo.includes(entry)).sort(order);
  // The count and "Review next" are of the whole queue, whatever is typed in the search: only the rows are searched.
  return {
    kind: "queue",
    left: todo.length,
    total: rows.length,
    next: todo[0]?.row.uid ?? null,
    rows: [...todo, ...done].filter((entry) => entry.shown).map((entry) => entry.row),
  };
}

// ---------------------------------------------------------------------------
// The deciders' list
// ---------------------------------------------------------------------------

export type DecisionTone = "accent" | "warn" | "neutral";

export type AllRow = {
  uid: string;
  name: string;
  email: string;
  stage: StageName;
  stageLabel: string;
  sentAt: string | null;
  sentLine: string;
  afterDeadline: boolean;
  /** Started applications only: how many sections have an answer. */
  sections: { answered: number; total: number } | null;
  reviews: { done: number; needed: number };
  score: string | null;
  scoreValue: number | null;
  leans: { lean: Lean; label: string; count: number }[];
  flags: { kind: FlagKind; label: string; reason: string; by: string }[];
  flagged: boolean;
  tags: string[];
  decision: { label: string; tone: DecisionTone } | null;
  place: number | null;
  batchIds: string[];
};

export type Filters = {
  stage: StageName | null;
  batch: string | null;
  lean: Lean | null;
  score: "high" | "mid" | "low" | "none" | null;
  late: boolean;
  /** A place (1, 2, ...), or "none" for people who put the course nowhere. */
  ranked: number | "none" | null;
  flagged: boolean;
  search: string;
};

export const NO_FILTERS: Filters = { stage: null, batch: null, lean: null, score: null, late: false, ranked: null, flagged: false, search: "" };

export type AllView = {
  kind: "all";
  counts: Record<ListedStage, number>;
  flaggedCount: number;
  total: number;
  rows: AllRow[];
  batches: { id: string; label: string }[];
  /** The highest place any applicant gave this course (at least 3), for the Ranked filter. */
  maxPlace: number;
  /**
   * "Sent, waiting for a check": applications sent by a waiting account whose university email was absent or not
   * confirmed, kept out of every list, count and tile above. A decider's view carries it; a reviewer's payloads have
   * no such key.
   */
  waiting: WaitingBlock;
};

/** One application waiting for a check, for a decider. */
export type WaitingRow = {
  uid: string;
  name: string;
  email: string;
  sentAt: string | null;
  sentLine: string;
  /** "Email confirmed, ready to let through" once the address is confirmed; else "University email not confirmed" or "No university email". */
  why: string;
  /** Whether the account's university email has been confirmed SINCE it sent, read live from the account. */
  confirmedSince: boolean;
};

export type WaitingBlock = {
  count: number;
  /** How many of them have confirmed their university email since they sent: ready for an admin to let through. */
  ready: number;
  /** Whether the caller may let one through: an admin alone. A lead sees the rows without the button. */
  canLetThrough: boolean;
  rows: WaitingRow[];
};

export const WHY_UNCONFIRMED = "University email not confirmed";
export const WHY_NONE = "No university email";

/** What the deciders' view of the waiting block is told, read from the accounts by the caller. */
export type WaitingInput = {
  /** Whether each waiting person's university email is confirmed NOW, by uid. A person not in it reads as not confirmed. */
  confirmed: ReadonlyMap<string, boolean>;
  /** The waiting people whose account has been turned down in Approvals or is gone: they are in no row and no count of the block. */
  refused?: ReadonlySet<string>;
  canLetThrough: boolean;
};

type Internal = { row: AllRow; fact: Facts; haystack: { name: string; email: string; answers: string[] } };

/**
 * Whether an interview has been held: what turns the Decision pill's "Interview" into "Interview done". One
 * question, so anything else that says where an interview stands says what the row says.
 */
export function interviewHeld(decision: { interview: { metAt: Date | null } }): boolean {
  return Boolean(decision.interview.metAt);
}

/** An outcome's own short words, as the Decision pill says them. */
function outcomeWord(decision: NonNullable<Facts["decision"]>): string | null {
  return decision.outcome === "accept" ? "Accept"
    : decision.outcome === "interview" ? (interviewHeld(decision) ? "Interview done" : "Interview")
    : decision.outcome === "suggest" ? "Suggested another course"
    : decision.outcome === "waiting-list" ? "Waiting list"
    : decision.outcome === "not-this-time" ? "Not this time"
    : decision.outcome === "decline" ? "Declined"
    : decision.outcome === "withdrawn" ? "Offer withdrawn"
    : null;
}

/**
 * A row's Stage. Once something is sent, "Decision sent" is for a final one:
 * the waiting list, an interview and a withdrawn offer are decided on again
 * later, so the row says the outcome's own short words, as its Decision pill
 * does.
 */
function stageLabelOf(stage: StageName, decision: Facts["decision"]): string {
  if (stage === "decision-sent" && decision && !decision.unreadable && NOT_FINAL_OUTCOMES.includes(decision.outcome as DecideOutcome)) {
    return outcomeWord(decision) ?? STAGE_ROW_LABEL[stage];
  }
  return STAGE_ROW_LABEL[stage];
}

function decisionOf(decision: Facts["decision"], stage: StageName): AllRow["decision"] {
  if (!decision || decision.unreadable) return null;
  if (stage === "on-hold") return { label: "On hold", tone: "warn" };
  const word = outcomeWord(decision);
  if (!word) return null;
  if (stage === "ready-to-send") return { label: `Ready to send · ${word}`, tone: "accent" };
  if (stage === "decision-sent") {
    return { label: word, tone: decision.outcome === "suggest" || decision.outcome === "waiting-list" || decision.outcome === "withdrawn" ? "warn" : "accent" };
  }
  return null;
}

function internalRow(fact: Facts, context: Context, sections: readonly ReviewSection[]): Internal {
  const app = fact.application;
  const subs = submitted(fact.reviews);
  const stage = stageOf({
    applicationStage: app.stage,
    invited: isInvited(app),
    keptBack: app.keptBack !== null,
    reviewsSubmitted: subs.length,
    decision: fact.decision,
  });
  const score = applicationScoreOf(subs, sections);
  const leanCount = new Map<Lean, number>();
  for (const review of subs) if (review.lean) leanCount.set(review.lean, (leanCount.get(review.lean) ?? 0) + 1);
  const flags = subs
    .filter((review) => review.flag)
    .map((review) => ({
      kind: review.flag!.kind,
      label: FLAG_LABEL[review.flag!.kind],
      reason: review.flag!.reason,
      by: nameOf(context.names, review.reviewerUid),
    }));
  const batchIds = context.batches.filter((batch) => batch.applicantUids.includes(app.uid)).map((batch) => batch.id);
  const tags: string[] = [];
  if (fact.place !== null) tags.push(`Ranked ${ordinal(fact.place)}`);
  if (app.afterDeadline) tags.push("After the deadline");
  const lookAgain = fact.decision?.hold?.lookAgainOn;
  if (lookAgain && stage === "on-hold") tags.push(`Look again ${civilLabel(lookAgain)}`);
  let answered: AllRow["sections"] = null;
  if (app.stage !== "sent") {
    // What is saved so far counts, shared answers included. They are counted and never shown.
    const filled = sections.filter((section) =>
      section.questions.some((question) => {
        const given = section.shared ? own(fact.savedShared, question.id) ?? null : answerOf(app, section, question);
        return answerText(given).trim() !== "";
      }),
    ).length;
    answered = { answered: filled, total: sections.length };
    tags.push(`${filled} of ${sections.length} sections`);
  }
  return {
    fact,
    // Only a SENT application's answers are searched: a started application's are drafts, never shown, so never a haystack.
    haystack: { name: app.displayName, email: app.email, answers: app.stage === "sent" ? everyAnswer(app, sections) : [] },
    row: {
      uid: app.uid,
      name: app.displayName,
      email: app.email,
      stage,
      stageLabel: stageLabelOf(stage, fact.decision),
      sentAt: app.sentAt ? app.sentAt.toISOString() : null,
      sentLine: sentLine(app) + (app.afterDeadline && app.stage === "sent" ? " · after the deadline" : ""),
      afterDeadline: app.afterDeadline,
      sections: answered,
      // A started application has nothing to review.
      reviews: { done: subs.length, needed: context.reviewsNeeded },
      score: score === null ? null : formatScore(score),
      scoreValue: score,
      leans: LEANS.filter((lean) => leanCount.has(lean)).map((lean) => ({ lean, label: LEAN_LABEL[lean], count: leanCount.get(lean) ?? 0 })),
      flags,
      flagged: flags.length > 0,
      tags,
      decision: decisionOf(fact.decision, stage),
      place: fact.place,
      batchIds,
    },
  };
}

function passes(entry: Internal, f: Filters, allowEmail: boolean): boolean {
  const row = entry.row;
  if (f.stage && !stageMatches(f.stage, row.stage)) return false;
  if (f.batch !== null && !(f.batch === "none" ? row.batchIds.length === 0 : row.batchIds.includes(f.batch))) return false;
  if (f.lean && !row.leans.some((lean) => lean.lean === f.lean)) return false;
  if (f.score) {
    // The band is of the score as it is shown, to one decimal place.
    const v = row.scoreValue === null ? null : Number(formatScore(row.scoreValue));
    const band = v === null ? "none" : v >= 4 ? "high" : v >= 3 ? "mid" : "low";
    if (band !== f.score) return false;
  }
  if (f.late && !row.afterDeadline) return false;
  if (f.ranked !== null && (f.ranked === "none" ? row.place !== null : row.place !== f.ranked)) return false;
  if (f.flagged && !row.flagged) return false;
  return matchesSearch(f.search, { name: entry.haystack.name, email: allowEmail ? entry.haystack.email : null, answers: entry.haystack.answers });
}

/**
 * The deciders' list: every application the caller may read, started ones
 * included. The tiles count the whole intake, whatever the filters say, by
 * the rule the stage filter uses.
 */
export function allFor(
  facts: readonly Facts[],
  context: Context,
  gate: Gate,
  filters: Filters,
  waiting: WaitingInput = { confirmed: new Map(), canLetThrough: false },
): AllView {
  const sections = reviewSections(context.sets, context.intakeId);
  const readable = facts.filter((fact) => gate.read(fact.application.uid)).map((fact) => internalRow(fact, context, sections));
  // The ONE function that works out a stage says which are kept back: they are in no row, count or tile below.
  const entries = readable.filter((entry) => entry.row.stage !== "kept-back");
  const held = readable.filter((entry) => entry.row.stage === "kept-back" && !waiting.refused?.has(entry.row.uid));
  const counts = stageCounts(entries.map((entry) => entry.row.stage));
  const shown = entries
    .filter((entry) => passes(entry, filters, gate.email(entry.row.uid)))
    .sort(
      (a, b) =>
        Number(b.row.flagged) - Number(a.row.flagged) ||
        (a.row.sentAt ?? "9").localeCompare(b.row.sentAt ?? "9") ||
        a.row.uid.localeCompare(b.row.uid),
    );
  return {
    kind: "all",
    counts,
    flaggedCount: entries.filter((entry) => entry.row.flagged).length,
    total: entries.length,
    rows: shown.map((entry) => entry.row),
    batches: context.batches.map((batch) => ({ id: batch.id, label: batch.label })),
    maxPlace: Math.max(3, ...entries.map((entry) => entry.row.place ?? 0)),
    waiting: {
      count: held.length,
      ready: held.filter((entry) => waiting.confirmed.get(entry.row.uid) === true).length,
      canLetThrough: waiting.canLetThrough,
      rows: held
        // Ready to let through first, then the oldest send.
        .sort(
          (a, b) =>
            Number(waiting.confirmed.get(b.row.uid) === true) - Number(waiting.confirmed.get(a.row.uid) === true) ||
            (a.row.sentAt ?? "9").localeCompare(b.row.sentAt ?? "9") ||
            a.row.uid.localeCompare(b.row.uid),
        )
        .map((entry) => ({
          uid: entry.row.uid,
          name: entry.row.name,
          email: gate.email(entry.row.uid) ? entry.row.email : "",
          sentAt: entry.row.sentAt,
          sentLine: sentLine(entry.fact.application),
          why:
            waiting.confirmed.get(entry.row.uid) === true
              ? READY_TO_LET_THROUGH
              : entry.fact.application.keptBack?.email === "none"
                ? WHY_NONE
                : WHY_UNCONFIRMED,
          confirmedSince: waiting.confirmed.get(entry.row.uid) === true,
        })),
    },
  };
}

/** The uids a filter picks out, for "Make a batch from the filter": sent applications only. */
export function uidsMatching(facts: readonly Facts[], context: Context, gate: Gate, filters: Filters): string[] {
  const sections = reviewSections(context.sets, context.intakeId);
  return facts
    .filter((fact) => isReviewable(fact.application) && gate.read(fact.application.uid))
    .map((fact) => internalRow(fact, context, sections))
    .filter((entry) => passes(entry, filters, gate.email(entry.row.uid)))
    .map((entry) => entry.row.uid);
}

// ---------------------------------------------------------------------------
// One application
// ---------------------------------------------------------------------------

export type QuestionView = {
  id: string;
  key: string;
  segments: QuestionSegment[];
  help: string;
  type: FormQuestionType;
  options: string[];
  scored: boolean;
  answer: AnswerValue | null;
  /**
   * Present, and true, only when the question changed after the application was sent so that its answer (or its lack
   * of one) no longer fits. Then `answer` is what was stored, as plain text, or null for "No answer". Absent otherwise.
   */
  changed?: true;
  myScore: number | null;
  myNote: string;
};

export type SectionView = {
  id: string;
  label: string;
  intro: string;
  shared: boolean;
  /** The caller's own section score, worked out. */
  score: string | null;
  myNote: string;
  questions: QuestionView[];
  /** Answers stored under a question this section no longer has, as text. Absent when there are none. */
  unmatched?: string[];
};

export type MyReviewView = {
  lean: Lean | null;
  candidateNote: string;
  flag: { kind: FlagKind; reason: string } | null;
  submitted: boolean;
  /** Overall, worked out. */
  score: string | null;
};

export type AboutView = { preferredName: string; status: string; statusOther: string; subject: string; expectedGraduation: string; motivation: string; interests: string };

export type ReviewerApplicationView = {
  uid: string;
  name: string;
  sentLine: string;
  afterDeadline: boolean;
  place: number | null;
  courseName: string;
  term: string;
  about: AboutView | null;
  sections: SectionView[];
  /** Answers whose section is gone, as text. Absent when there are none. */
  strayAnswers?: string[];
  mine: MyReviewView;
  /** The application has been sent. A started one shows no answers and takes no review. */
  sent: boolean;
  /** Reviews can change until a FINAL decision on this application is sent, and not after an offer withdrawn: the loader's `reviewsLocked`. */
  canChange: boolean;
  /** Something has been sent about it, final or not. */
  decisionSent: boolean;
};

export type OtherReviewView = {
  reviewerUid: string;
  name: string;
  score: string | null;
  lean: Lean | null;
  leanLabel: string | null;
  flag: { kind: FlagKind; label: string; reason: string } | null;
  candidateNote: string;
  scores: Record<string, number>;
  notes: Record<string, string>;
  sectionNotes: Record<string, string>;
};

export type DeciderApplicationView = ReviewerApplicationView & {
  email: string;
  stage: StageName;
  /** Everybody's submitted reviews. */
  others: OtherReviewView[];
  decision: { label: string; tone: DecisionTone } | null;
  /**
   * The outcome sent and still open that reviews stay open after (`REVIEWS_STAY_OPEN_AFTER`), for the line above a review that stays open
   * after it, or null. A decider's alone: a reviewer's payload says nothing of a decision but that one was sent.
   */
  openOutcome: DecideOutcome | null;
};

const aboutOf = (application: IntakeApplicationDoc): AboutView | null => {
  const about = application.sharedSnapshot?.aboutYou;
  if (!about) return null;
  // The university address is an address: it is not in a reviewer's page.
  return {
    preferredName: about.preferredName,
    status: about.status,
    statusOther: about.statusOther,
    subject: about.subject,
    expectedGraduation: about.expectedGraduation,
    motivation: about.motivation,
    interests: about.interests,
  };
};

/** One application for a reader of it. Null when the caller may not read it: the caller answers "not found". */
export function oneFor(
  viewerUid: string,
  fact: Facts,
  context: Context,
  gate: Gate,
): ReviewerApplicationView | DeciderApplicationView | null {
  const app = fact.application;
  // An application kept back for a check is opened by nobody: not a reviewer, and not a decider either (the
  // deciders see it as a row of the waiting block, which says why).
  if (app.keptBack !== null) return null;
  if (app.stage !== "sent" && !gate.others(app.uid)) return null;
  if (!gate.read(app.uid)) return null;
  const sections = reviewSections(context.sets, context.intakeId);
  const mine = fact.reviews.find((review) => review.reviewerUid === viewerUid) ?? null;
  // The answers as the questions stand now: what no longer fits is marked, and nothing that was sent is dropped.
  const fit = app.stage === "sent" ? fitSentAnswers(app, applySections(context.sets, context.intakeId)) : null;
  // A started application's answers are not shown for review until it is sent.
  const sectionViews: SectionView[] = (app.stage === "sent" ? sections : []).map((section) => {
    const score = sectionScoreOf(mine, section);
    const setFit = fit ? (section.shared ? fit.shared : fit.own).get(section.id) : undefined;
    return {
      id: section.id,
      label: section.label,
      intro: section.intro,
      shared: section.shared,
      score: score === null ? null : formatScore(score),
      myNote: own(mine?.sectionNotes, section.id) ?? "",
      ...(setFit && setFit.unmatched.length > 0 ? { unmatched: setFit.unmatched } : {}),
      questions: section.questions.map((question) => {
        const key = questionKey(section.id, question.id);
        const row = setFit?.rows.get(question.id);
        return {
          id: question.id,
          key,
          segments: questionSegments(question.text),
          help: question.help,
          type: question.type,
          options: [...question.options],
          scored: question.scored,
          answer: row ? row.text : answerOf(app, section, question),
          ...(row ? { changed: true as const } : {}),
          myScore: own(mine?.scores, key) ?? null,
          myNote: own(mine?.notes, key) ?? "",
        };
      }),
    };
  });
  const overall = reviewScoreOf(mine, sections);
  const decisionSent = fact.decision?.wasSent === true;
  // The loader's answer to the one question (`reviewsLocked`): open until a final decision is sent.
  const locked = fact.decision?.reviewsLocked === true;
  const base: ReviewerApplicationView = {
    uid: app.uid,
    name: app.displayName,
    sentLine: sentLine(app) + (app.afterDeadline && app.stage === "sent" ? " · after the deadline" : ""),
    afterDeadline: app.afterDeadline,
    place: fact.place,
    courseName: context.courseName,
    term: context.termLabel,
    about: aboutOf(app),
    sections: sectionViews,
    ...(fit && fit.strays.length > 0 ? { strayAnswers: fit.strays } : {}),
    mine: {
      lean: mine?.lean ?? null,
      candidateNote: mine?.candidateNote ?? "",
      flag: mine?.flag ? { kind: mine.flag.kind, reason: mine.flag.reason } : null,
      submitted: mine?.submittedAt != null,
      score: overall === null ? null : formatScore(overall),
    },
    sent: app.stage === "sent",
    canChange: app.stage === "sent" && !locked,
    decisionSent,
  };
  if (!gate.others(app.uid)) return base;
  const subs = submitted(fact.reviews);
  const stage = stageOf({ applicationStage: app.stage, invited: isInvited(app), keptBack: false, reviewsSubmitted: subs.length, decision: fact.decision });
  return {
    ...base,
    email: app.email,
    stage,
    decision: decisionOf(fact.decision, stage),
    openOutcome: locked ? null : (fact.decision?.openOutcome ?? null),
    others: subs.map((review) => {
      const score = reviewScoreOf(review, sections);
      return {
        reviewerUid: review.reviewerUid,
        name: nameOf(context.names, review.reviewerUid),
        score: score === null ? null : formatScore(score),
        lean: review.lean,
        leanLabel: review.lean ? LEAN_LABEL[review.lean] : null,
        flag: review.flag ? { kind: review.flag.kind, label: FLAG_LABEL[review.flag.kind], reason: review.flag.reason } : null,
        candidateNote: review.candidateNote,
        scores: { ...review.scores },
        notes: { ...review.notes },
        sectionNotes: { ...review.sectionNotes },
      };
    }),
  };
}

export { STAGE_NAMES, ordinal };
