import type { QuestionSegment } from "@/lib/answers/questionMaths";
import type { CampusList, MainCampus } from "@/lib/courses/campus";
import type { ConfirmTarget } from "./confirmTarget";
import type { AboutYou } from "../../model";
import type { FormQuestionType } from "../formModel";
import type { AnswerValue } from "./model";
import type { Problem } from "./progress";

/**
 * WHAT THE APPLY SCREEN IS GIVEN: fields, listed one by one, and never a
 * stored document. A client component rendered by a page takes these, so
 * nothing the committee wrote about a question (whether reviewers score it)
 * or about a person can ride along in the page's HTML. Types only.
 */

export type QuestionProps = {
  id: string;
  /** The text as segments made on the server, so maths is never drawn in a browser. */
  segments: QuestionSegment[];
  help: string;
  type: FormQuestionType;
  options: string[];
  minWords: number | null;
  maxWords: number | null;
  required: boolean;
  /** A link question that accepts Google Drive and Docs addresses only. Present only when on. */
  googleOnly?: boolean;
};

export type SectionProps = {
  id: string;
  label: string;
  intro: string;
  /** `shared`: the term's, answered once. `own`: this course's. `time`: the course's time question. */
  kind: "shared" | "own" | "time";
  questions: QuestionProps[];
};

export type RankItemProps = {
  intakeId: string;
  name: string;
  /** "sent" with its label, "started", or the one being applied for now. */
  state: "sent" | "started" | "this";
  sentLabel: string | null;
};

export type GridProps = { setId: string; questionId: string; required: boolean } | null;

export type ApplyProps = {
  termId: string;
  intakeId: string;
  course: string;
  term: string;
  /** "Sun 31 Jan, 23:59", or null when the intake has no apply-by instant. */
  applyBy: string | null;
  /** The apply-by instant has passed and the intake is still taking applications. */
  late: boolean;
  /** The account's own About you, shown and never edited here. */
  about: AboutYou;
  /**
   * This account is waiting for approval and its university email is absent or not confirmed: it can send, and
   * what it sends is kept back for a check. Said on Check and send, before sending.
   */
  keptBack: ConfirmTarget | null;
  shared: SectionProps[];
  own: SectionProps[];
  timeSection: SectionProps | null;
  grid: GridProps;
  /** The person's saved answers to this term's shared questions, by question id. */
  keptAnswers: Record<string, AnswerValue>;
  /** "5 Feb 2027" for each saved answer, by question id. */
  savedOn: Record<string, string>;
  /** This application's own answers, by section id then question id. */
  answers: Record<string, Record<string, AnswerValue>>;
  /** The person's usual week, as seven strings of hex. */
  usual: string[];
  /** The person's main campus, kept with their week, or null while they have not said. */
  mainCampus: MainCampus | null;
  /** Where else they can get to on weekdays, and where at weekends, each null while not said. */
  weekdayCampuses: CampusList;
  weekendCampuses: CampusList;
  /** Whether the application exists already. */
  started: boolean;
  /** Courses the person has another application to, for the second-application summary. */
  otherCourses: string[];
  /** Which shared sections were done from saved answers when the page was drawn. */
  filledShared: string[];
  ranking: { needed: boolean; ranked: boolean; items: RankItemProps[] };
  /** Where each section stands, from `computeProgress`, as drawn first. */
  firstProblems: Problem[];
  pending: boolean;
};
