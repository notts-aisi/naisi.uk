/**
 * WHAT AN INTAKE'S FEEDBACK TAB HANDS ITS PAGES, as types alone: what each
 * view's loader builds on the server and the page draws, so a component that
 * runs in the browser can name a shape without reaching a server module.
 * Every field here is a number, a word drawn on the page, an address on this
 * site or a mark; none is a person's account, name or the time of one
 * answer (`tests/feedback-tab.test.mjs` walks what the loaders hand over).
 */
import type { RunReportView } from "@/lib/courses/sessionReports/readers";

/** One bar: its words, its count, and its length as a share of the people who answered the question. */
export type BarView = { label: string; count: number; share: number };

export type QuestionView = {
  id: string;
  title: string;
  /** "9 of 12 chose 4 or 5", "8 of 12 did most or all of it", or "People could choose more than one section". */
  summary: string;
  /** The phone's line for the question folded: "Chose 4 or 5", "Did most or all of it", "Named most: …". */
  folded: string;
  /** The phone's one bar for the question folded. */
  foldedBar: { count: number; of: number; words: string } | null;
  bars: BarView[];
};

export type CommentView = { text: string; isNew: boolean };
export type CommentsQuestionView = { id: string; title: string; comments: CommentView[] };

/** An admin's way to one group's check-in. */
export type GroupCheckInRow = { groupName: string; answered: string | null; href: string };

export type ParticipantsWeekView = {
  weekNumber: number;
  /** "waiting": not fixed yet; "none": fixed with no check-in; "too-few": below the totals floor; "shown". */
  state: "waiting" | "none" | "too-few" | "shown";
  /** Under the heading: how many of the people asked answered, and when it closed. */
  line: string | null;
  phoneLine: string | null;
  /** The way to this week's reports, while it has any. */
  reports: { href: string; words: string } | null;
  questions: QuestionView[];
  /** Null below the comments floor. */
  comments: { total: number; fresh: number; questions: CommentsQuestionView[] } | null;
  /** For an admin alone; null for the lead. */
  groups: GroupCheckInRow[] | null;
};

/** One report on From facilitators, as its card draws it. */
export type ReportCardView =
  | {
      kind: "two-part";
      id: string;
      /** The element id a link to this one report lands on (`reportAnchorId`). */
      anchorId: string;
      /** The writer, by the names rule for the reader. */
      writerName: string;
      groupName: string;
      /** "Spring Tuesdays · Sent Tue 9 Feb, 9:30pm". */
      sent: string;
      isNew: boolean;
      wantsHand: boolean;
      /** How it went, in its words ("Well"), or "" when not said. */
      how: string;
      /** "Anything {lead} should know?", naming every lead who stands (the lead, then the co-leads). */
      knowLabel: string;
      forLead: string;
      /** Whether a hand was asked for, with what would help; null when the question was not answered. */
      hand: { wanted: boolean; note: string } | null;
      /** A named place, empty here: where "Follow up", or the line it puts in Needs you, is drawn. */
      followUpSlot: null;
    }
  | {
      /** An older report of the eight questions: today's card, whole. */
      kind: "eight";
      id: string;
      anchorId: string;
      isNew: boolean;
      wantsHand: false;
      report: RunReportView;
      followUpSlot: null;
    };

/** A session of the week that has ended with no report on it. */
export type NotInCard = {
  groupId: string;
  /** Which of the group's sessions that week: a group that meets twice may have one in and one not. */
  sessionKey: string;
  /** Its facilitators, by the names rule for the reader, else the group's name. */
  title: string;
  groupName: string;
  /** "Spring Thursdays · Met on Thu 11 Feb, 6pm." */
  met: string;
  /** A named place, empty here: where the group's reminder line and Remind are drawn. */
  remindSlot: null;
};

export type FacilitatorsWeekView = {
  weekNumber: number;
  /** "1 of 2 reports are in. 1 facilitator wants a hand.", or null for a week with nothing to say yet. */
  line: string | null;
  /** How many of the week's sessions have a report in, of how many meet that week. */
  counts: { in: number; of: number };
  /** The way to this view of the week, for a phone's rows under From participants. */
  href: string;
  cards: ReportCardView[];
  notIn: NotInCard[];
};
