import { numberWords } from "../stands";
import { dayLabel, groupSizeWords, londonDayOf, partsOf, SESSIONS_WORDS, type SetUpView } from "./model";

/**
 * THE STEPS OF SETTING AN INTAKE UP, each Done, To do or Optional, WORKED OUT
 * FROM WHAT IS STORED and never typed: the guided page's list down its side,
 * the home's checklist while the intake is being set up, and what opening
 * applications waits for. Pure, and safe in a browser.
 *
 * The steps, in order: the course and term, its dates, its places, how people
 * join, who leads and reviews, its questions, its emails and its public page.
 * A copy from another term leaves the dates and the questions to do until
 * somebody says they are right. An intake people join by invitation has no
 * application form, so its questions and emails are optional.
 *
 * WHAT OPENING WAITS FOR is the server's to decide (`updateIntake`); the list
 * here says the same things in the same words, so the page never offers a
 * press the server would refuse without saying why first: an apply-by date,
 * a reviewer, the questions said to be ready, and the confirmation email
 * tested as it is worded now.
 */

export type StepKey = "course" | "dates" | "places" | "joining" | "who" | "questions" | "emails" | "page";

export type StepState = "done" | "to-do" | "optional";

export type SetUpStep = {
  key: StepKey;
  title: string;
  state: StepState;
  /** The short line under the title on the guided page's list. */
  line: string;
  /** The fuller line the home's checklist reads. */
  detail: string;
};

export const STEP_WORDS: Record<StepState, string> = { done: "Done", "to-do": "To do", optional: "Optional" };

/** Everything the dates step asks for is set. */
function datesSet(view: SetUpView): boolean {
  return Boolean(view.opensAt && view.applyBy && view.resultsBy && view.groupsOutOn && view.week1) && partsOf(view.timeline).length > 0;
}

function taughtWeeks(view: SetUpView): number {
  return partsOf(view.timeline).reduce((sum, part) => sum + part.to - part.from + 1, 0);
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "Opens Mon 4 Jan, apply by Sun 24 Jan, decisions by Fri 29 Jan, groups out on Wed 3 Feb. Week 1 from Mon 8 Feb, for 8 weeks." */
function datesDetail(view: SetUpView): string {
  const first = [
    view.opensAt ? `Opens ${londonDayOf(view.opensAt)}` : null,
    view.applyBy ? `apply by ${londonDayOf(view.applyBy)}` : null,
    view.resultsBy ? `decisions by ${dayLabel(view.resultsBy)}` : null,
    view.groupsOutOn ? `groups out on ${dayLabel(view.groupsOutOn)}` : null,
  ].filter((part): part is string => part !== null);
  const weeks = taughtWeeks(view);
  const second = view.week1 ? `Week 1 from ${dayLabel(view.week1)}${weeks > 0 ? `, for ${plural(weeks, "week", "weeks")}` : ""}.` : null;
  const opening = first.length > 0 ? `${first.join(", ").replace(/^./, (c) => c.toUpperCase())}.` : null;
  return [opening, second].filter(Boolean).join(" ") || "No dates are set yet.";
}

export function stepsOf(view: SetUpView): SetUpStep[] {
  const invitation = view.joinMode === "invitation";
  const copied = view.startedFrom !== null;

  const datesDone = datesSet(view) && (!copied || view.checked.dates);
  const placesDone = view.places !== null && view.peoplePerGroup !== null;
  const whoDone = view.lead !== null && (invitation || view.reviewers.length > 0);
  const questionsDone = view.checked.questions;
  const emailsDone = view.confirmation === "fresh";

  const placesLine =
    view.places === null ? "No places set yet" : `${plural(view.places, "place", "places")}${view.peoplePerGroup !== null ? `, groups of up to ${view.peoplePerGroup}` : ""}`;
  const whoLine = view.lead
    ? `${view.lead.name} leads, ${view.reviewers.length === 0 ? "no reviewers yet" : plural(view.reviewers.length, "reviewer", "reviewers")}`
    : `Nobody leads yet, ${view.reviewers.length === 0 ? "no reviewers yet" : plural(view.reviewers.length, "reviewer", "reviewers")}`;
  const questionsCount = plural(view.questions.questions, "question", "questions");
  const otherEmails = view.outcomeEmailsUntested;

  return [
    {
      key: "course",
      title: "Course and term",
      state: "done",
      line: `${view.name}, ${view.termLabel}`,
      detail: `${view.name}, in ${view.termLabel}`,
    },
    {
      key: "dates",
      title: "Dates",
      state: datesDone ? "done" : "to-do",
      line: datesDone ? `Opens ${londonDayOf(view.opensAt)}` : copied && datesSet(view) ? "Check these are right" : "Set the dates",
      detail: datesDetail(view),
    },
    {
      key: "places",
      title: "Places",
      state: placesDone ? "done" : "to-do",
      line: placesLine,
      detail:
        view.places === null
          ? "No places set yet."
          : `${plural(view.places, "place", "places")}${view.peoplePerGroup !== null ? `, ${groupSizeWords(view.peoplePerGroup).toLowerCase()} in a group` : ""}. ${SESSIONS_WORDS[view.sessionsMode]}.`,
    },
    {
      key: "joining",
      title: "How people join",
      state: "done",
      line: invitation ? "By invitation" : "By application",
      detail: invitation ? "By invitation" : "They apply, and reviewers read each application",
    },
    {
      key: "who",
      title: "Who",
      state: whoDone ? "done" : "to-do",
      line: whoLine,
      detail: `${view.lead ? `${view.lead.name} leads.` : "Nobody leads yet."} ${
        view.reviewers.length === 0
          ? invitation
            ? "Nobody reviews: people join by invitation."
            : "Nobody is down to review yet."
          : `${plural(view.reviewers.length, "person reviews", "people review")} applications.`
      }`,
    },
    {
      key: "questions",
      title: "Questions",
      state: invitation ? "optional" : questionsDone ? "done" : "to-do",
      line: copied ? `${questionsCount} from ${view.startedFrom?.termLabel}` : questionsCount,
      detail: questionsDone
        ? `${questionsCount}, said to be ready.`
        : `${copied ? `${questionsCount} from ${view.startedFrom?.termLabel}` : questionsCount}. Read them through, then say they’re ready.`,
    },
    {
      key: "emails",
      title: "Emails",
      state: invitation ? "optional" : emailsDone ? "done" : "to-do",
      line: emailsDone ? "The confirmation email is tested" : "Test the confirmation email",
      detail: emailsDone
        ? otherEmails > 0
          ? `The confirmation email is tested. The other ${otherEmails} each need a test before they’re first sent.`
          : "Every email is tested as it is worded now."
        : `Send yourself the confirmation email before you open.${otherEmails > 0 ? ` The other ${otherEmails} each need a test before they’re first sent.` : ""}`,
    },
    {
      key: "page",
      title: "The public page",
      state: "optional",
      line: "See a preview",
      detail: "Preview it before anybody else can see the dates",
    },
  ];
}

/** "3 of 8 steps done": the steps done, of every step that is not optional. */
export function doneCount(steps: readonly SetUpStep[]): { done: number; of: number } {
  return { done: steps.filter((step) => step.state === "done").length, of: steps.length };
}

/** One thing opening applications waits for: the step it is in, and what to do, in the words the foot and the server's refusal share. */
export type Waiting = { key: StepKey; title: string; todo: string };

/**
 * What opening applications waits for, in order. The server asks the same of
 * the intake it reads (`openingWaitsFor` in `../write.ts` answers with these
 * words); an intake that has been open before waits for none of the new ones.
 */
export function waitingToOpen(view: {
  applyBy: string | null;
  reviewers: readonly unknown[];
  checked: { questions: boolean };
  confirmation: SetUpView["confirmation"];
  joinMode: SetUpView["joinMode"];
}): Waiting[] {
  if (view.joinMode === "invitation") return [];
  const out: Waiting[] = [];
  if (view.applyBy === null) out.push({ key: "dates", title: "Dates", todo: "set the apply-by date." });
  if (view.reviewers.length === 0) out.push({ key: "who", title: "Who", todo: "choose at least one reviewer." });
  if (!view.checked.questions) out.push({ key: "questions", title: "Questions", todo: "say they’re ready." });
  if (view.confirmation !== "fresh") out.push({ key: "emails", title: "Emails", todo: "test the confirmation email." });
  return out;
}

/** "3 steps to do before you can open applications" */
export function waitingTitle(count: number): string {
  return `${count} ${count === 1 ? "step" : "steps"} to do before you can open applications`;
}

/** "Five steps to do first:" */
export function stepsFirstWords(count: number): string {
  const n = numberWords(count);
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${count === 1 ? "step" : "steps"} to do first:`;
}

/** "After that, people can apply from Mon 4 Jan, 9am. Nobody is emailed." */
export function afterOpeningWords(opensAt: string | null, now: Date, label: (iso: string) => string | null): string {
  const later = opensAt && new Date(opensAt).getTime() > now.getTime() ? label(opensAt) : null;
  return later ? `After that, people can apply from ${later}. Nobody is emailed.` : "After that, people can apply straight away. Nobody is emailed.";
}
