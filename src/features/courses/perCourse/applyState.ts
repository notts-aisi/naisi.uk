import { termCivilDay, termDay } from "@/features/term/termWords";
import type { PublicIntakeStage } from "@/lib/applications/intakes/public";
import { CERTIFICATE_RULE_COMES_WITH_OFFER } from "@/lib/applications/intakes/certificateRuleWords";
import { INVITATION_LABEL } from "./intakeWords";

/**
 * THE APPLY BUTTON'S SIX STATES, AND THE ONE FOR AN INTAKE BY INVITATION.
 *
 * Pure: it is handed the fields it words and decides nothing about a window.
 * Which of `stage`'s five answers an intake is at comes from the public
 * reader (`@/lib/applications/intakes/public`), worked out from the intake's
 * own switch and dates; nothing here is typed by hand per course, and an
 * outcome is never shown (that is the person's own application page).
 *
 * | State | Button | Line under it | Goes to |
 * | --- | --- | --- | --- |
 * | 1 not open yet | Tell me when it opens | Opens [date] | the mailing list, recording the course |
 * | 2 open, nothing started | Apply now | Apply by [date] | the application |
 * | 3 started, not sent | Continue your application | [n] of [n] sections done, apply by [date] | the application |
 * | 4 sent | View your application | Sent [date] | the person's application page |
 * | 5 past the apply-by date, still open | Apply now | Still open, review not guaranteed | the application |
 * | 6 closed | Tell me about the next intake | Applications closed | the mailing list, recording the course |
 *
 * A sent application is read first, whatever the intake's stage: the person
 * applied, and their page is where they go. A closed intake is read second:
 * there is nothing left to continue.
 *
 * The mailing list is the homepage's own form, reached with `?course=<id>`,
 * which the form records in the subscription's `source`
 * (`src/lib/campaign/attribution.ts`). Nobody is added to a new list and no
 * new email is sent.
 *
 * The words are in sentence case. Where the design sets them in capitals, the
 * stylesheet does that.
 */

/** What the course page is told of the person's own application. States 3 and 4 need it. */
export type MyApplication = {
  stage: "started" | "sent";
  sectionsDone: number;
  sectionsTotal: number;
  /** When it was sent, an ISO string, or null. */
  sentAt: string | null;
};

export type ApplyFacts = {
  stage: PublicIntakeStage;
  termId: string;
  intakeId: string;
  courseId: string;
  opensAt: Date | null;
  applyBy: Date | null;
  /** When applicants hear back, a civil date, or null. */
  resultsBy?: string | null;
  /** For an intake by invitation: the words that stand where the button would. Left out, the usual ones. */
  invitationLabel?: string;
  mine: MyApplication | null;
  /** The moment the page is drawn, which decides whether "Hear back by" is still true (`hearBackFor`). */
  now: Date;
};

export type ApplyState = 1 | 2 | 3 | 4 | 5 | 6;

export type ApplyView =
  | { kind: "invitation"; label: string }
  | {
      kind: "action";
      state: ApplyState;
      /** The button's words. */
      label: string;
      /** The same, shortened for the phone's sticky bar. */
      shortLabel: string;
      /** The mono line under it. */
      line: string;
      /** A sentence under the line, or null. */
      note: string | null;
      /** "Hear back by Mon 25 Jan", drawn under the line, or null: only where `hearBackFor` says it is true for the reader. */
      hearBack: string | null;
      /**
       * `CERTIFICATE_RULE_COMES_WITH_OFFER`, one more line of the facts about applying, while the intake
       * can be applied to now or is announced (states 1, 2, 3 and 5); null once applications have closed and for
       * somebody who has sent theirs.
       */
      ruleLine: string | null;
      href: string;
      /** `primary` is the filled button; `quiet` the outlined one. */
      look: "primary" | "quiet";
    };

/**
 * Where the application is. The ids are the raw document ids, not checked
 * ones; the address is safe because each is URL-encoded. (The public reader
 * shows no term or intake whose id is not id-shaped, so none reaches here.)
 */
export function applyPath(termId: string, intakeId: string): string {
  return `/apply/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
}

/** Where the person's own application is read. */
export function myApplicationPath(termId: string, intakeId: string): string {
  return `/applications/${encodeURIComponent(termId)}/${encodeURIComponent(intakeId)}`;
}

/** The mailing list, recording which course it was for. */
export function mailingListPath(courseId: string): string {
  return `/?course=${encodeURIComponent(courseId)}#stay-in-touch`;
}

const day = (at: Date | null): string | null => (at ? termDay(at) : null);

/** "Apply by Sun 18 Oct", or the plain words when no day is set. */
function applyByLine(applyBy: Date | null): string {
  const when = day(applyBy);
  return when ? `Apply by ${when}` : "Applications open";
}

/** A civil date that exists: "2027-02-30" is not one, though a Date would roll it over. */
function isRealCivilDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const at = new Date(Date.UTC(y, mo - 1, d));
  return at.getUTCFullYear() === y && at.getUTCMonth() === mo - 1 && at.getUTCDate() === d;
}

/**
 * "Hear back by Mon 25 Jan" from the intake's civil date, worked out from the
 * date itself and never through an instant a reader's clock could move. Null
 * for no date and for a value that is not a real one.
 */
export function hearBackWords(resultsBy: string | null): string | null {
  if (resultsBy === null || !isRealCivilDate(resultsBy)) return null;
  const when = termCivilDay(resultsBy);
  return when ? `Hear back by ${when}` : null;
}

/** An instant's time, or NaN for a value that is not a readable Date. */
const timeOf = (at: Date | null | undefined): number => (at instanceof Date ? at.getTime() : Number.NaN);

/**
 * "HEAR BACK BY {DAY}", ONLY WHERE IT IS TRUE FOR THE READER, decided here
 * and nowhere else. Applications are rolling, so the apply-by instant is not a
 * close, and the day decisions are promised by is for the applications sent
 * by then. So the day is told while the apply-by instant is still ahead (an
 * application sent at that very instant is on time, as the send marks it),
 * to anybody; and after it only to a person whose own application was sent at
 * or before it. After it, a visitor, somebody with nothing started, somebody
 * with a draft and somebody who sent later are told no day. With no apply-by
 * instant set, the day is told as it always was.
 *
 * Null for no day, for a day that is not a real one, and for a clock reading
 * that is not a time (a page that cannot say when it is promises nothing).
 */
export function hearBackFor(
  resultsBy: string | null,
  reader: { applyBy: Date | null; now: Date; sentAt: Date | null },
): string | null {
  const words = hearBackWords(resultsBy);
  if (words === null || reader.applyBy === null) return words;
  const by = timeOf(reader.applyBy);
  const now = timeOf(reader.now);
  if (Number.isNaN(by) || Number.isNaN(now)) return null;
  if (now <= by) return words;
  const sent = timeOf(reader.sentAt);
  return !Number.isNaN(sent) && sent <= by ? words : null;
}

export function applyView(facts: ApplyFacts): ApplyView {
  const { stage, mine } = facts;
  if (stage === "invitation") return { kind: "invitation", label: facts.invitationLabel?.trim() || INVITATION_LABEL };

  const hearBack = hearBackFor(facts.resultsBy ?? null, {
    applyBy: facts.applyBy,
    now: facts.now,
    sentAt: mine?.stage === "sent" && mine.sentAt ? new Date(mine.sentAt) : null,
  });
  const apply = applyPath(facts.termId, facts.intakeId);
  const interest = mailingListPath(facts.courseId);

  if (mine?.stage === "sent") {
    const sent = mine.sentAt ? termDay(new Date(mine.sentAt)) : null;
    return {
      kind: "action",
      state: 4,
      label: "View your application",
      shortLabel: "View",
      line: sent ? `Sent ${sent}` : "Sent",
      note: null,
      hearBack: null,
      ruleLine: null,
      href: myApplicationPath(facts.termId, facts.intakeId),
      look: "quiet",
    };
  }

  if (stage === "closed") {
    return {
      kind: "action",
      state: 6,
      label: "Tell me about the next intake",
      shortLabel: "Tell me",
      line: "Applications closed",
      note: null,
      hearBack: null,
      ruleLine: null,
      href: interest,
      look: "quiet",
    };
  }

  if (stage === "not-open") {
    const opens = day(facts.opensAt);
    return {
      kind: "action",
      state: 1,
      label: "Tell me when it opens",
      shortLabel: "Tell me",
      line: opens ? `Opens ${opens}` : "Opens soon",
      note: null,
      hearBack,
      ruleLine: CERTIFICATE_RULE_COMES_WITH_OFFER,
      href: interest,
      look: "quiet",
    };
  }

  // The intake is open, before its apply-by date or after it.
  const late = stage === "past-apply-by";
  if (mine?.stage === "started") {
    const done = `${mine.sectionsDone} of ${mine.sectionsTotal} sections done`;
    return {
      kind: "action",
      state: 3,
      label: "Continue your application",
      shortLabel: "Continue",
      line: late ? `${done} · Still open` : `${done} · ${applyByLine(facts.applyBy)}`,
      note: null,
      hearBack,
      ruleLine: CERTIFICATE_RULE_COMES_WITH_OFFER,
      href: apply,
      look: "primary",
    };
  }

  if (late) {
    const by = day(facts.applyBy);
    return {
      kind: "action",
      state: 5,
      label: "Apply now",
      shortLabel: "Apply",
      line: "Still open · Review not guaranteed",
      note: by
        ? `We read late applications when we can. Applying by ${by} was the safe bet.`
        : "We read late applications when we can.",
      hearBack,
      ruleLine: CERTIFICATE_RULE_COMES_WITH_OFFER,
      href: apply,
      look: "primary",
    };
  }

  return {
    kind: "action",
    state: 2,
    label: "Apply now",
    shortLabel: "Apply",
    line: applyByLine(facts.applyBy),
    note: "You’ll make an account so your answers save as you go.",
    hearBack,
    ruleLine: CERTIFICATE_RULE_COMES_WITH_OFFER,
    href: apply,
    look: "primary",
  };
}

/**
 * The closing band's button: "Apply for <course>" where the top button reads
 * "Apply now" (states 2 and 5), and the state's own words otherwise.
 */
export function footLabel(view: Extract<ApplyView, { kind: "action" }>, courseName: string): string {
  return (view.state === 2 || view.state === 5) && courseName.trim() ? `Apply for ${courseName.trim()}` : view.label;
}

/** The words over a closing band for a state: its heading and the line under it. */
export function closingWords(view: Extract<ApplyView, { kind: "action" }>): { title: string; sub: string } {
  switch (view.state) {
    case 1:
      return { title: "Not open yet.", sub: "Get the emails and we’ll say when applications open." };
    case 4:
      return { title: "You’ve applied.", sub: "You can read your application any time." };
    case 6:
      return { title: "Applications are closed.", sub: "Get the emails to hear about the next intake." };
    default:
      return {
        title: "Ready to apply?",
        sub: "Your answers save as you go, and the general ones carry over if you apply for another course.",
      };
  }
}
