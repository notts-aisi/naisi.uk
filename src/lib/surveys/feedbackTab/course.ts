import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { loadEverybodyOnIntake } from "@/lib/applications/intakes/everybody/load";
import { anonymousFormLinkFor } from "@/lib/anonymousFeedback/forms";
import { readSourceLandings } from "@/lib/courses/sourceRatings";
import { leadFirstNames } from "@/lib/courses/sessionReports/context";
import type { SessionUser } from "@/lib/firebase/session";
import { isProgrammeAudience, type SurveyDoc } from "@/lib/firestore/surveys";
import { readKeptNaming } from "@/lib/societyFeedback/admin";
import { resultsView, type ResultRow } from "../adminView";
import { chartGroupsOf } from "../charts";
import { surveyQuestionsOf } from "../items";
import { leadSurveysOf } from "../leadTab";
import { listSurveys } from "../repo";
import { templateItems } from "../templates";
import { averagesWords, countsOfWords, lineMovedWords, movedWords } from "../words";
import { COURSE_WORDS, adminLeavingLine, barOfWords, courseAnsweredWords, gaveBackWords, ratedWords, soFarWords } from "./courseWords";
import { switchViewsOf, type FeedbackOpening, type SwitchView } from "./frame";
import { intakeBasePath } from "./paths";
import type { FeedbackReader } from "./source";

/**
 * THE WHOLE COURSE, the third view of an intake's Feedback tab, made on the
 * server once the tab has opened for the reader (`openFeedbackTab`: an admin,
 * or the intake's lead or a co-lead while they stand). What the page is
 * handed, and nothing else:
 *
 *  - BEFORE THE COURSE: the intake's before survey once it has gone out, how
 *    many answered of how many it went to, and the questions the survey at
 *    the end asks again, as totals (its Results, `resultsView`, the lead's
 *    reading: no floor, as today, never a name); the way to every question.
 *  - AFTER THE COURSE: the survey at the end, made or not, sent or not; once
 *    somebody has answered it, each question asked both times beside the
 *    answers from before, as its Results pair them (people who answered both,
 *    counted; never a person). The line about the anonymous form is drawn
 *    only where the course has one.
 *  - HOW EACH READING LANDED: each reading somebody rated on the week pages,
 *    its week, its average of 5 once three have rated it, else how many have
 *    so far (`readSourceLandings`, the retrospective's count and floor).
 *  - ANONYMOUS FEEDBACK that names this course, sent from the foot of any
 *    page: FOR ADMINS ALONE, every kept entry naming it, whatever term the
 *    admins' own page is showing, in that page's order (`readKeptNaming`),
 *    the words and nothing else of an entry. The lead's view has no such
 *    card, and nothing of it is read for the lead.
 *  - WHY PEOPLE GAVE A PLACE BACK OR LEFT: the leaving survey's written
 *    answers, from the first, in the order of their words (never of when
 *    they came). An admin reads each with "Whose is this?", which names its
 *    writer only through the survey's own route, recorded before any name is
 *    read (`SeeWho`); nothing here reads a name. The lead reads the words
 *    alone: no name, no answer's id, no survey id and no way to a name, as
 *    the lead reads them on the survey's own results page and as the leaving
 *    survey tells the person who leaves. Both read how many gave a place back
 *    before the course began (the intake's People list,
 *    `loadEverybodyOnIntake`, its own gate).
 *
 * NEVER HANDED: anybody's name or account (the leads' first names excepted,
 * to an admin, in the line that says who reads), an answer's time or day, an
 * entry's id, or anything the lead may not read when the reader is the lead.
 * Nothing here writes: the page's beacon records the look when the reader
 * leaves (`LookedAtBeacon`), as the moment the page was drawn (`drawnAt`).
 */

type Opened = Extract<FeedbackOpening, { status: "ok" }>;

/** One bar: its words, its count, its length as a share, and "9 of 14" beside it. */
export type CourseBar = { label: string; count: number; share: number; words: string };
/** A question's totals: a group per line of a grid, else one. */
export type CourseQuestion = { id: string; title: string; groups: { heading: string; bars: CourseBar[] }[] };

export type BeforeCard =
  | { state: "not-made" }
  | { state: "not-sent" }
  | { state: "sent"; answered: string; href: string; questions: CourseQuestion[] };

/** One question asked before and at the end, beside each other, in the Results' own words. */
export type CourseChange = {
  id: string;
  title: string;
  lines: string[];
  /** A grid's lines, each in words. */
  rows: { label: string; words: string }[];
  /** A choice question's counts then and now. */
  table: { label: string; before: number; after: number }[];
};

export type AfterCard =
  | { state: "not-made" }
  | {
      state: "not-sent" | "sent";
      /** "12 of 30 answered", once it has gone out. */
      answered: string | null;
      /** An admin's way to its questions; null for the lead, who has no page of a survey's questions. */
      questionsHref: string | null;
      /** Every question's results, once it has an answer. */
      resultsHref: string | null;
      /** Null until somebody answers: the page draws what will show here. */
      changes: CourseChange[] | null;
      namesOff: boolean;
      /** Whether the course has its anonymous form, so the line about it is true. */
      form: boolean;
    };

export type ReadingRow = { weekNumber: number; title: string; rated: string | null; soFar: string | null };

export type AnonymousCard = { count: number; entries: string[] };

export type LeavingComment = { text: string; key: string | null };
export type LeavingCard = {
  count: number;
  line: string;
  surveyId: string | null;
  /** Null until somebody has answered; then each written question's answers, in the order of their words. */
  comments: { questionId: string; title: string; items: LeavingComment[] }[] | null;
  gaveBack: string | null;
};

export type WholeCourseView = {
  runId: string;
  reader: FeedbackReader;
  views: SwitchView[];
  before: BeforeCard;
  after: AfterCard;
  /** Null when nobody has rated a reading. */
  readings: ReadingRow[] | null;
  /** For an admin alone; always null for the lead. */
  anonymous: AnonymousCard | null;
  leaving: LeavingCard;
  foot: string;
};

/** The course's own survey of a kind, whether or not it has gone out. */
function ownOf(all: readonly SurveyDoc[], roundId: string, programmeId: string, kind: SurveyDoc["kind"]): SurveyDoc | null {
  return all.find((survey) => survey.kind === kind && isProgrammeAudience(survey.audience, roundId, programmeId)) ?? null;
}

/**
 * The course's survey at the end that the view describes: the one that has
 * gone out (the first in stage and creation order, whose answers the results
 * read), else the newest made. Its questions, its form's line and the way to
 * its questions are all of this one survey, whatever else was made beside it.
 */
function afterOf(sent: readonly SurveyDoc[], all: readonly SurveyDoc[], opened: Opened): SurveyDoc | null {
  return sent.find((each) => each.kind === "after") ?? ownOf(all, opened.roundId, opened.programmeId, "after");
}

/** A question's totals as bars, from its Results. */
function totalsOf(result: ResultRow): CourseQuestion {
  return {
    id: result.id,
    title: result.title,
    groups: chartGroupsOf(result).map((group) => ({
      heading: group.heading,
      bars: group.bars.map((bar) => ({ label: bar.label, count: bar.count, share: bar.percent, words: barOfWords(bar.count, group.of) })),
    })),
  };
}

/** A question asked both times, as its Results say how it changed. */
function changeOf(result: ResultRow): CourseChange | null {
  const change = result.change;
  if (!change) return null;
  const out: CourseChange = { id: result.id, title: result.title, lines: [], rows: [], table: [] };
  if (change.kind === "values") {
    out.lines.push(movedWords(change.both, change.against, change.up, change.same, change.down));
    const averages = change.both > 0 ? averagesWords(change.before, change.after, change.unit) : "";
    if (averages) out.lines.push(averages);
  } else if (change.kind === "lines") {
    out.lines.push(`Averages of the people who answered each line both times (${change.against}).`);
    out.rows = change.rows.map((row) => ({ label: row.label, words: lineMovedWords(row.before, row.after, row.up, row.both) }));
  } else {
    out.lines.push(countsOfWords(change.both, change.against, change.multiple));
    if (change.both > 0) out.table = change.options.map((option) => ({ label: option.label, before: option.before, after: option.after }));
  }
  return out;
}

async function beforeCardOf(db: Firestore, sent: readonly SurveyDoc[], all: readonly SurveyDoc[], opened: Opened, base: string): Promise<BeforeCard> {
  const survey = sent.find((each) => each.kind === "before") ?? null;
  if (!survey) return { state: ownOf(all, opened.roundId, opened.programmeId, "before") ? "not-sent" : "not-made" };
  const view = await resultsView(db, survey, false, { commentsInOrder: "words" });
  // The questions the survey at the end asks again, the same way: its own once it is made, else its template's.
  const after = afterOf(sent, all, opened);
  const mine = surveyQuestionsOf(survey.items);
  const again = new Set(
    surveyQuestionsOf(after ? after.items : templateItems("after", survey.programmeKind, survey.strand))
      .filter((asked) => mine.some((question) => question.id === asked.id && question.type === asked.type))
      .map((asked) => asked.id),
  );
  return {
    state: "sent",
    answered: courseAnsweredWords(view.answers, view.sent),
    href: `${base}/surveys/${encodeURIComponent(survey.id)}`,
    questions: view.answers > 0 ? view.questions.filter((result) => result.kind !== "comments" && again.has(result.id)).map(totalsOf) : [],
  };
}

async function afterCardOf(db: Firestore, sent: readonly SurveyDoc[], all: readonly SurveyDoc[], opened: Opened, base: string): Promise<AfterCard> {
  const made = afterOf(sent, all, opened);
  if (!made) return { state: "not-made" };
  const questionsHref = opened.reader === "admin" ? `/admin/surveys/${encodeURIComponent(made.id)}/questions` : null;
  const survey = sent.includes(made) ? made : null;
  // The form is set up for the course while it takes answers: only that it does is kept, never its link.
  const form = (await anonymousFormLinkFor(db, made.id, opened.now)) !== null;
  if (!survey) return { state: "not-sent", answered: null, questionsHref, resultsHref: null, changes: null, namesOff: false, form };
  const view = await resultsView(db, survey, false, { commentsInOrder: "words" });
  const answeredAny = view.answers > 0;
  return {
    state: "sent",
    answered: courseAnsweredWords(view.answers, view.sent),
    questionsHref,
    resultsHref: answeredAny ? `${base}/surveys/${encodeURIComponent(survey.id)}` : null,
    changes: answeredAny ? view.questions.flatMap((result) => changeOf(result) ?? []) : null,
    namesOff: view.namesOff,
    form,
  };
}

function readingsOf(landed: Awaited<ReturnType<typeof readSourceLandings>>["landed"]): ReadingRow[] | null {
  if (landed.length === 0) return null;
  return landed.map((source) => ({
    weekNumber: source.weekNumber,
    title: source.title,
    rated: source.average === null ? null : ratedWords(source.average, source.ratings),
    soFar: source.average === null ? soFarWords(source.ratings) : null,
  }));
}

/**
 * Anonymous feedback naming this course, for an admin: every kept entry that
 * names it, whatever term the admins' own page is showing, its words alone,
 * in the order that page lists them.
 */
async function anonymousOf(db: Firestore, opened: Opened, now: Date): Promise<AnonymousCard> {
  const days = await readKeptNaming(db, { roundId: opened.roundId, programmeId: opened.programmeId }, now);
  const entries = days.flatMap((day) => day.entries.map((entry) => entry.words));
  return { count: entries.length, entries };
}

async function leavingOf(db: Firestore, sent: readonly SurveyDoc[], opened: Opened, user: SessionUser, now: Date): Promise<LeavingCard> {
  const admin = opened.reader === "admin";
  const survey = sent.find((each) => each.kind === "leaving") ?? null;
  const [view, leads, everybody] = await Promise.all([
    survey ? resultsView(db, survey, false, { commentsInOrder: "words", keys: admin }) : Promise.resolve(null),
    admin ? leadFirstNames(db, opened.runId) : Promise.resolve([] as string[]),
    loadEverybodyOnIntake(db, user, opened.roundId, opened.programmeId, now),
  ]);
  const count = view?.answers ?? 0;
  const gave =
    everybody.status === "ok"
      ? everybody.view.people.filter((person) => person.roles.some((role) => role.kind === "participant" && role.place.status === "gave-back")).length
      : 0;
  // The lead and an admin alike read the words from the first answer; only an admin is handed each answer's key.
  const comments = view !== null && count > 0
    ? view.questions.flatMap((result) =>
        result.kind === "comments" && result.comments.length > 0
          ? [
              {
                questionId: result.id,
                title: result.title,
                items: result.comments.map((text, at) => ({ text, key: admin ? (view.commentKeys?.[result.id]?.[at] ?? null) : null })),
              },
            ]
          : [],
      )
    : null;
  return {
    count,
    line: admin ? adminLeavingLine(leads) : COURSE_WORDS.leadLeavingLine,
    surveyId: admin && survey ? survey.id : null,
    comments,
    gaveBack: gave > 0 ? gaveBackWords(gave) : null,
  };
}

export async function wholeCoursePage(db: Firestore, opened: Opened, user: SessionUser): Promise<WholeCourseView> {
  const now = opened.now;
  const base = intakeBasePath(opened.roundId, opened.programmeId);
  const all = await listSurveys(db);
  const sent = leadSurveysOf(all, opened.roundId, opened.programmeId);
  const [before, after, landings, anonymous, leaving] = await Promise.all([
    beforeCardOf(db, sent, all, opened, base),
    afterCardOf(db, sent, all, opened, base),
    readSourceLandings(db, opened.runId),
    opened.reader === "admin" ? anonymousOf(db, opened, now) : Promise.resolve(null),
    leavingOf(db, sent, opened, user, now),
  ]);
  return {
    runId: opened.runId,
    reader: opened.reader,
    views: switchViewsOf(opened.roundId, opened.programmeId, null),
    before,
    after,
    readings: readingsOf(landings.landed),
    anonymous,
    leaving,
    foot: COURSE_WORDS.foot,
  };
}
