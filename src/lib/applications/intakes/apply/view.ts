import { isId, own } from "../../keys";
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { formatRoundDeadline } from "@/lib/admissions/window";
import { questionSegments } from "@/lib/answers/questionMaths";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import { courseEnrolmentId, normalizeCourseEnrolment } from "@/lib/firestore/courseEnrolments";
import { isIdPart } from "../collections";
import type { FormQuestion, FormSet } from "../formModel";
import { loadApplyContext, readerOf, type ApplyContext, type Reader } from "./context";
import type { PlacingSeat } from "./placing";
import type { AnswerValue, IntakeApplicationDoc } from "./model";
import type { ApplyProps, QuestionProps, RankItemProps, SectionProps } from "./props";
import { applySections, askedQuestions, computeProgress } from "./progress";
import { confirmTargetOf, type ConfirmTarget } from "./confirmTarget";
import { addedSubject } from "../byHand/words";
import { applyPageShowsThePlace, placeGoneOf, placeReachedOf } from "./placeCard";
import { keptBackFor, needsRanking, rankedIntakes, rankingCovers, readAccount, readOwnState, type Applicant, type OwnState } from "./store";
import { termRefusesWrites } from "../writable";
import { intakeTaking, type WhyNot } from "./window";

/**
 * WHAT THE APPLY PAGE AND THE APPLICATION PAGE DRAW, worked out on the server
 * from the documents as they are NOW (never from the public course page,
 * which may be half an hour old): the term, the intake's switch and dates,
 * the sections, and the caller's own records.
 *
 * It answers a state for each way a person can arrive, and only the state
 * that carries a form carries a question.
 */

/** "5 Feb 2027". */
export const sentLabelOf = (at: Date): string => formatSiteDate(at, { day: "numeric", month: "short", year: "numeric" });

function questionProps(question: FormQuestion): QuestionProps {
  return {
    id: question.id,
    segments: questionSegments(question.text),
    help: question.help,
    type: question.type,
    options: [...question.options],
    minWords: question.minWords,
    maxWords: question.maxWords,
    required: question.required,
    ...(question.googleOnly === true ? { googleOnly: true } : {}),
  };
}

function sectionProps(set: FormSet, kind: SectionProps["kind"]): SectionProps {
  return {
    id: set.id,
    label: set.label,
    intro: set.intro,
    kind,
    questions: askedQuestions(set).map(questionProps),
  };
}

export type ApplyPage =
  | { state: "missing" }
  /**
   * Somebody holding a place the page shows them (`./placeCard.ts`): its one line, "You have a place on {course},
   * {term}.", and their own page for it. Nothing about an application.
   */
  | { state: "place"; title: string; href: string }
  /**
   * Somebody whose place on this course was given back or has ended, on the course while it takes applications: the
   * page draws one card titled with the sentence their own page says about that place, and "See what’s running".
   * What it is handed is what that sentence is made of: the record's end (`placeEndedWords`), the course as their own
   * page names it, and the day they said they couldn't make it (`saidCannot`), nothing else of the record.
   */
  | { state: "place-gone"; placeEnded: IntakeApplicationDoc["placeEnded"]; course: string; cannotOn: string | null }
  /** Signed in, but the account has no profile yet: it finishes that first. */
  | { state: "no-profile"; course: string; term: string }
  | { state: "unavailable"; course: string; term: string; sentence: string; why: WhyNot | "closed"; opensLabel: string | null; started: boolean; sent: boolean; keptBack: boolean; confirm: ConfirmTarget | null }
  | { state: "form"; props: ApplyProps };

/**
 * The caller's OWN learner's seat on the run the intake names, as placing reads it, or null: no run, no seat, or a
 * seat that is not their learner's. One document, at the id made from the run and the session's uid, read only to say
 * whether it still holds their place (`./placeCard.ts`): its status is kept and nothing else of it, so nothing of it,
 * its group included, reaches the page.
 */
async function ownSeatOn(db: Firestore, reader: Reader, runId: string | null, uid: string): Promise<PlacingSeat | null> {
  if (!runId || !isId(runId) || !isIdPart(uid)) return null;
  const snap = await reader.doc(db.collection("courseEnrolments").doc(courseEnrolmentId(runId, uid)));
  if (!snap.exists) return null;
  const found = normalizeCourseEnrolment(snap.id, snap.data() ?? {});
  if (found.uid !== uid || found.runId !== runId || found.role !== "learner") return null;
  return { status: found.status, groupId: null };
}

/**
 * The page for a SIGNED-IN, not view-as, not rejected caller. The caller's
 * records are read after the intake's own state, and only when there is a form
 * to draw or a place to point them at.
 */
export async function loadApplyPage(db: Firestore, user: Applicant, termId: string, intakeId: string, now: Date): Promise<ApplyPage> {
  const reader = readerOf(db);
  const loaded = await loadApplyContext(db, reader, termId, intakeId, now);
  if (!loaded.ok) return { state: "missing" };
  const { context: ctx } = loaded;
  const [state, account, seat] = await Promise.all([
    readOwnState(db, reader, ctx, user.uid),
    readAccount(reader, db, user.uid),
    ownSeatOn(db, reader, ctx.entry.runId, user.uid),
  ]);
  const taking = intakeTaking(ctx.view, now);
  const applyPath = `/apply/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
  // A place the page shows them, whatever the course takes now: the one decision is `applyPageShowsThePlace`, of their
  // record and of their own seat on the run, since a seat they left, were taken off or finished holds nothing.
  if (state.application && applyPageShowsThePlace(placeReachedOf(state.application, seat))) {
    return {
      state: "place",
      title: `${addedSubject(ctx.entry.name, ctx.term.round.label)}.`,
      href: `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`,
    };
  }
  // A place that no longer holds (`placeGoneOf`: given by hand, an offer or an accepted invitation, given back, ended,
  // or left with the seat that held it) is no application waiting to be read. A course that is a draft or takes no
  // applications now answers it as it answers somebody with no application here, which is true for them. A course
  // taking applications answers as it did: the form drawn for somebody with none would refuse their first save, since
  // their record is at its address, and none of the page's other words is true for them.
  const application = state.application && placeGoneOf(state.application, seat) !== null ? null : state.application;
  // An intake that was never switched on is not named to somebody with no application to it.
  if (ctx.entry.applications === "draft" && !application) return { state: "missing" };
  // One rule for a term that takes nothing: archived, or being destroyed.
  const closedTerm = termRefusesWrites(ctx.stored) !== null;
  if (!taking.ok || closedTerm) {
    return {
      state: "unavailable",
      course: ctx.entry.name,
      term: ctx.term.round.label,
      sentence: taking.ok ? "This term is closed." : taking.sentence,
      why: taking.ok ? "closed" : taking.why,
      opensLabel: ctx.view.opensAt ? formatRoundDeadline(ctx.view.opensAt) : null,
      started: application !== null,
      sent: application?.wasSent === true,
      keptBack: application?.keptBack != null,
      confirm: application?.keptBack != null ? confirmTargetOf(account.about, applyPath) : null,
    };
  }
  // A place given back or ended, on a course taking applications: none of the page's other words is true for them, so
  // one card, titled with the sentence their own page says about that place (ended: "Your place on {course} has
  // ended."; given back: "You told us you can’t make it on {day}."). Only theirs: it is read off their own record.
  // A place whose seat they left with the record still holding it has no such sentence on their page, and reads as before.
  const gone = state.application && application === null ? state.application : null;
  if (gone && (gone.placeEnded || gone.reply?.answer === "cannot")) {
    return {
      state: "place-gone",
      placeEnded: gone.placeEnded,
      course: ctx.entry.shortName?.trim() || ctx.entry.name,
      cannotOn: gone.reply?.answer === "cannot" && gone.reply.at ? sentLabelOf(gone.reply.at) : null,
    };
  }
  if (state.application?.wasSent) {
    return {
      state: "unavailable",
      course: ctx.entry.name,
      term: ctx.term.round.label,
      sentence: "",
      why: "closed",
      opensLabel: null,
      started: true,
      sent: true,
      keptBack: state.application.keptBack !== null,
      confirm: state.application.keptBack !== null ? confirmTargetOf(account.about, applyPath) : null,
    };
  }
  // The card is for somebody with no profile AND no application of their own here; one who has one sees it as before.
  if (!account.joined && !state.application) return { state: "no-profile", course: ctx.entry.name, term: ctx.term.round.label };
  return { state: "form", props: formProps(ctx, state, account, user, taking.late) };
}

function formProps(
  ctx: ApplyContext,
  state: OwnState,
  account: Awaited<ReturnType<typeof readAccount>>,
  user: Applicant,
  late: boolean,
): ApplyProps {
  const sections = applySections(ctx.sets, ctx.intakeId);
  const progress = computeProgress({
    sections,
    answers: state.application?.answers ?? {},
    sharedHeld: state.saved.answers,
    week: state.week,
    mainCampus: state.mainCampus,
    needsRanking: needsRanking(state),
    ranked: rankingCovers(state.ranking, [ctx.intakeId, ...state.others.keys()]),
  });
  const heldShared: Record<string, AnswerValue> = {};
  const savedOn: Record<string, string> = {};
  for (const set of sections.shared) {
    for (const question of askedQuestions(set)) {
      const entry = own(state.saved.answers, question.id);
      if (!entry) continue;
      heldShared[question.id] = entry.value;
      if (entry.updatedAt) savedOn[question.id] = sentLabelOf(entry.updatedAt);
    }
  }
  // "Filled in from your saved answers" is said only of answers saved BEFORE this application was started,
  // so a first application never tells somebody that their own typing was filled in for them. A save that
  // starts an application and the answer in it land in the same moment, so a little margin is allowed.
  const startedAt = state.application?.createdAt ?? null;
  const beforeStart = (at: Date | null) => startedAt === null || (at !== null && at.getTime() < startedAt.getTime() - 5000);
  const filledShared = progress.steps
    .filter((step) => step.kind === "shared" && step.done && step.setId !== null)
    .filter((step) => {
      const set = sections.shared.find((each) => each.id === step.setId);
      return (set ? askedQuestions(set) : []).every((question) => {
        const entry = own(state.saved.answers, question.id);
        return entry === undefined || beforeStart(entry.updatedAt);
      });
    })
    .map((step) => step.setId as string);
  const items: RankItemProps[] = rankedIntakes(ctx, state).map((id) => {
    const other = state.others.get(id);
    const entry = own(ctx.term.programmes, id);
    return {
      intakeId: id,
      name: entry?.shortName || entry?.name || id,
      state: id === ctx.intakeId ? "this" : other?.wasSent ? "sent" : "started",
      sentLabel: other?.wasSent && other.sentAt ? sentLabelOf(other.sentAt) : null,
    };
  });
  return {
    termId: ctx.termId,
    intakeId: ctx.intakeId,
    course: ctx.entry.name,
    term: ctx.term.round.label,
    applyBy: ctx.view.applyBy ? formatRoundDeadline(ctx.view.applyBy) : null,
    late,
    about: account.about,
    keptBack:
      keptBackFor({ role: account.role, about: account.about }) !== null
        ? confirmTargetOf(account.about, `/apply/${encodeURIComponent(ctx.termId)}/${encodeURIComponent(ctx.intakeId)}`)
        : null,
    shared: sections.shared.map((set) => sectionProps(set, "shared")),
    own: sections.own.map((set) => sectionProps(set, "own")),
    timeSection: sections.timeSet ? sectionProps(sections.timeSet, "time") : null,
    grid: sections.grid ? { setId: sections.grid.setId, questionId: sections.grid.question.id, required: sections.grid.question.required } : null,
    keptAnswers: heldShared,
    savedOn,
    answers: state.application?.answers ?? {},
    usual: state.week,
    mainCampus: state.mainCampus,
    weekdayCampuses: state.weekdayCampuses,
    weekendCampuses: state.weekendCampuses,
    started: state.application !== null,
    otherCourses: [...state.others.keys()].map((id) => own(ctx.term.programmes, id)?.shortName || own(ctx.term.programmes, id)?.name || id),
    filledShared,
    ranking: {
      needed: needsRanking(state),
      ranked: rankingCovers(state.ranking, [ctx.intakeId, ...state.others.keys()]),
      items,
    },
    firstProblems: progress.blockers,
    pending: user.role === "pending",
  };
}
