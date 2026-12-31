import "server-only";
import { own } from "@/lib/applications/keys";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import type { SurveyAnswerDoc } from "@/lib/firestore/surveys";
import { surveyQuestionsOf, type SurveyChoiceQuestion } from "../items";
import { surveyResults } from "../results";
import { CHECK_IN_QUESTION_IDS, READING_OPTIONS, UNCLEAR_ELSE, UNCLEAR_NOTHING } from "../checkIns/template";
import { feedbackViewPath } from "./paths";
import type { FeedbackReader, FeedbackSource, WeekSource } from "./source";
import type { BarView, GroupCheckInRow, ParticipantsWeekView, QuestionView } from "./types";
import {
  FEEDBACK_WORDS,
  READ_MOST_SHORT,
  askedLine,
  askedLinePhone,
  choseTopShortWords,
  choseTopWords,
  namedMostWords,
  ofWords,
  ratingPointWords,
  readMostWords,
  readReportsWords,
  sectionWords,
} from "./words";

/**
 * FROM PARTICIPANTS, ON AN INTAKE'S FEEDBACK TAB: one week of the course's
 * check-ins as its lead and admins read it, built on the server from the
 * week's source (`./source.ts`), and only what the page draws leaves.
 *
 *  - A WEEK IS READ ONLY ONCE IT IS FIXED, whole, for an admin as for the
 *    lead, with ONE SET OF FLOORS: whatever `leadWeekOf` answers. Below its
 *    totals floor the week says how many answered and nothing else; at it,
 *    each choice question as bars with numbers; at its comments floor, the
 *    comments, every group's together, in the order of their words. Nothing
 *    here compares a count with a floor: each part is drawn only when
 *    `leadWeekOf`'s own answer carries it (its totals, its reading share,
 *    its comments).
 *  - THE BARS count the same answers `leadWeekOf` counted, question by
 *    question: a rating 5 down to 1, the reading question's four choices,
 *    and "Was anything unclear?" by the week's sections (an option counts
 *    only among the answers of a check-in that offered it, a section one
 *    section across groups by its id).
 *  - NEVER WHO, AND NEVER WHEN ONE ANSWER CAME. What is handed over is
 *    numbers, the questions' and options' own words, the comments' words and,
 *    for an admin alone, whether each comment came after the admin last
 *    looked at this view. For the lead only the week is ever new: marking one
 *    comment would hint at which group wrote it, since a lead's week arrives
 *    whole.
 *  - AN ADMIN ALSO HAS EACH GROUP'S CHECK-IN, one press away: its group, how
 *    many answered of how many it reached once the week is fixed, and the
 *    way to its results on the admins' own pages.
 */

/** When one person last sent anything to a check-in: their first send, or a later one of questions left blank. */
function sentLast(answer: SurveyAnswerDoc): number {
  let latest = answer.sentAt?.getTime() ?? 0;
  for (const fill of answer.fills) latest = Math.max(latest, fill.sentAt?.getTime() ?? 0);
  return latest;
}

/** Whether something sent at `time` came after the reader's last look (never looked: everything). */
function after(time: number, lastLook: Date | null): boolean {
  return lastLook === null || time > lastLook.getTime();
}

const share = (count: number, of: number) => (of > 0 ? count / of : 0);

/** A rating question across the week: each point from the top down, and how many chose the top two. */
function ratingView(id: string, week: WeekSource): QuestionView | null {
  let question: SurveyChoiceQuestion | null = null;
  const values: number[] = [];
  for (const { survey, answers } of week.sets) {
    const asked = surveyQuestionsOf(survey.items).find((each) => each.id === id) as SurveyChoiceQuestion | undefined;
    if (!asked || asked.type !== "rating" || !asked.rating) continue;
    question ??= asked;
    for (const { answers: given } of answers) {
      const value = own(given, id);
      if (value && value.type === "rating" && Number.isFinite(value.value)) values.push(value.value);
    }
  }
  if (!question?.rating) return null;
  const { max, minLabel, maxLabel } = question.rating;
  const of = values.length;
  const top = values.filter((value) => value >= max - 1).length;
  const bars: BarView[] = [];
  for (let point = max; point >= 1; point -= 1) {
    const count = values.filter((value) => value === point).length;
    bars.push({ label: ratingPointWords(point, (point === max ? maxLabel : point === 1 ? minLabel : "") ?? ""), count, share: share(count, of) });
  }
  return { id, title: question.title, summary: choseTopWords(top, of, max), folded: choseTopShortWords(max), foldedBar: { count: top, of, words: ofWords(top, of) }, bars };
}

/** The reading question: All, Most, Some, None, drawn only when `leadWeekOf` showed its share. */
function readingView(week: WeekSource, reading: { most: number; of: number }): QuestionView | null {
  let question: SurveyChoiceQuestion | null = null;
  const counts = new Map<string, number>();
  for (const { survey, answers } of week.sets) {
    const asked = surveyQuestionsOf(survey.items).find((each) => each.id === CHECK_IN_QUESTION_IDS.reading) as SurveyChoiceQuestion | undefined;
    if (!asked) continue;
    question ??= asked;
    for (const { answers: given } of answers) {
      const picked = own(given, CHECK_IN_QUESTION_IDS.reading);
      if (picked && picked.type === "choice") counts.set(picked.optionId, (counts.get(picked.optionId) ?? 0) + 1);
    }
  }
  if (!question) return null;
  const labels = new Map((question.options ?? []).map((option) => [option.id, option.label] as const));
  const order = [READING_OPTIONS.all, READING_OPTIONS.most, READING_OPTIONS.some, READING_OPTIONS.none];
  const bars = order.map((id) => ({ label: labels.get(id) ?? "", count: counts.get(id) ?? 0, share: share(counts.get(id) ?? 0, reading.of) }));
  return {
    id: CHECK_IN_QUESTION_IDS.reading,
    title: question.title,
    summary: readMostWords(reading.most, reading.of),
    folded: READ_MOST_SHORT,
    foldedBar: { count: reading.most, of: reading.of, words: ofWords(reading.most, reading.of) },
    bars,
  };
}

/** "Was anything unclear?": the week's sections by number, then "Something else" and "Nothing was unclear". */
function unclearView(week: WeekSource): QuestionView | null {
  let title = "";
  const order: string[] = [];
  const labels = new Map<string, string>();
  const counts = new Map<string, number>();
  let of = 0;
  for (const { survey, answers } of week.sets) {
    const asked = surveyQuestionsOf(survey.items).find((each) => each.id === CHECK_IN_QUESTION_IDS.unclear) as SurveyChoiceQuestion | undefined;
    if (!asked) continue;
    title ||= asked.title;
    const offered = new Set<string>();
    for (const option of asked.options ?? []) {
      offered.add(option.id);
      if (labels.has(option.id)) continue;
      labels.set(option.id, option.label);
      order.push(option.id);
    }
    for (const { answers: given } of answers) {
      const picked = own(given, CHECK_IN_QUESTION_IDS.unclear);
      if (!picked || picked.type !== "choices") continue;
      of += 1;
      for (const id of new Set(picked.optionIds)) if (offered.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  if (!title) return null;
  const sections = order.filter((id) => id !== UNCLEAR_ELSE && id !== UNCLEAR_NOTHING);
  const listed = [...sections, ...[UNCLEAR_ELSE, UNCLEAR_NOTHING].filter((id) => labels.has(id))];
  const bars = listed.map((id) => {
    const at = sections.indexOf(id);
    const label = at === -1 ? (labels.get(id) ?? "") : sectionWords(at + 1, labels.get(id) ?? "");
    return { label, count: counts.get(id) ?? 0, share: share(counts.get(id) ?? 0, of) };
  });
  const named = bars
    .filter((_, at) => listed[at] !== UNCLEAR_NOTHING)
    .reduce<BarView | null>((most, bar) => (bar.count > 0 && (!most || bar.count > most.count) ? bar : most), null);
  return {
    id: CHECK_IN_QUESTION_IDS.unclear,
    title,
    summary: FEEDBACK_WORDS.pickAny,
    folded: named ? namedMostWords(named.label) : FEEDBACK_WORDS.pickAny,
    foldedBar: named ? { count: named.count, of, words: ofWords(named.count, of) } : null,
    bars,
  };
}

/**
 * Which of the week's comments came after the reader last looked, question by
 * question, as a count of each comment's words: read through the same
 * results the week's comments were (`surveyResults`, answer by answer), so a
 * comment is counted exactly as it is listed.
 */
function freshComments(week: WeekSource, lastLook: Date | null): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const { survey, answers } of week.sets) {
    for (const answer of answers) {
      if (!after(sentLast(answer), lastLook)) continue;
      for (const result of surveyResults(survey.items, [answer])) {
        if (result.kind !== "comments") continue;
        const counts = out.get(result.id) ?? new Map<string, number>();
        for (const text of result.comments) counts.set(text, (counts.get(text) ?? 0) + 1);
        out.set(result.id, counts);
      }
    }
  }
  return out;
}

/** Whether the week as a whole is new to the reader: fixed after their last look at this view. */
export function weekIsNew(week: Pick<WeekSource, "fixed" | "frozenAt">, lastLook: Date | null): boolean {
  return week.fixed && (lastLook === null || (week.frozenAt !== null && week.frozenAt.getTime() > lastLook.getTime()));
}

/** One week of From participants for this reader. `lastLook` is when they last looked at this view, or null. */
export function participantsWeekOf(
  week: WeekSource,
  input: { roundId: string; programmeId: string; reader: FeedbackReader; lastLook: Date | null },
): ParticipantsWeekView {
  const { reader, lastLook } = input;
  const lead = week.lead;
  const reports = week.reports > 0 ? { href: feedbackViewPath(input.roundId, input.programmeId, "facilitators", week.weekNumber), words: readReportsWords(week.reports) } : null;
  const groups: GroupCheckInRow[] | null =
    reader === "admin"
      ? week.checkIns.map((checkIn) => {
          const set = week.sets.find((each) => each.survey.id === checkIn.id);
          return {
            groupName: checkIn.groupName,
            answered: set ? ofWords(set.answers.length, set.of) : null,
            href: `/admin/surveys/${encodeURIComponent(checkIn.id)}/results`,
          };
        })
      : null;
  const base = { weekNumber: week.weekNumber, reports, groups, questions: [] as QuestionView[], comments: null };
  if (lead.state === "waiting") return { ...base, state: "waiting", line: null, phoneLine: null };
  if (lead.state === "none") return { ...base, state: "none", line: null, phoneLine: null };
  const closedOn = week.closedAt ? londonDayLabel(week.closedAt) : null;
  const line = askedLine(lead.answered, lead.of, closedOn);
  const phoneLine = askedLinePhone(lead.answered, lead.of);
  if (lead.state === "too-few") return { ...base, state: "too-few", line, phoneLine };

  const questions = [
    ratingView(CHECK_IN_QUESTION_IDS.useful, week),
    ratingView(CHECK_IN_QUESTION_IDS.confident, week),
    lead.totals.reading ? readingView(week, lead.totals.reading) : null,
    unclearView(week),
  ].filter((question): question is QuestionView => question !== null);

  let comments: ParticipantsWeekView["comments"] = null;
  if (lead.comments) {
    // An admin alone is told which comments are new; the lead's week arrives whole.
    const fresh = reader === "admin" ? freshComments(week, lastLook) : new Map<string, Map<string, number>>();
    let freshCount = 0;
    const listed = lead.comments.map((question) => {
      const left = new Map(fresh.get(question.id) ?? []);
      return {
        id: question.id,
        title: question.title,
        comments: question.comments.map((text) => {
          const n = left.get(text) ?? 0;
          if (n > 0) left.set(text, n - 1);
          if (n > 0) freshCount += 1;
          return { text, isNew: n > 0 };
        }),
      };
    });
    comments = { total: listed.reduce((sum, question) => sum + question.comments.length, 0), fresh: freshCount, questions: listed };
  }
  return { ...base, state: "shown", line, phoneLine, questions, comments };
}

/** What is new in each week on this view, for the line of weeks: an admin's count of new comments, else the week (0). */
export function participantsNews(source: FeedbackSource, input: { roundId: string; programmeId: string; reader: FeedbackReader; lastLook: Date | null }): Map<number, number> {
  const out = new Map<number, number>();
  for (const week of source.weeks) {
    if (!weekIsNew(week, input.lastLook) && input.reader !== "admin") continue;
    const view = input.reader === "admin" ? participantsWeekOf(week, input) : null;
    const fresh = view?.comments?.fresh ?? 0;
    if (fresh > 0) out.set(week.weekNumber, fresh);
    else if (weekIsNew(week, input.lastLook)) out.set(week.weekNumber, 0);
  }
  return out;
}
