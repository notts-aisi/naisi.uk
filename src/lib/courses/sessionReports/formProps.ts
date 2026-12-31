import type { HowWord, ReportMention } from "@/lib/firestore/courseSessionReports";

/**
 * WHAT A REPORT IN TWO PARTS HANDS ITS FORM, typed once for the server loader
 * that builds it (`./page.ts`) and the form in the browser that draws it
 * (`src/features/courses/report/TwoPartReportForm.tsx`). Types alone, so the
 * browser's code reaches nothing of the server's.
 */

/** One person who came, as part one lists them: the register's name, and what it says beside them. */
export type MentionPerson = {
  uid: string;
  name: string;
  firstName: string;
  /** The register has them down as having joined online. */
  online: boolean;
  /** The group a visitor belongs to that week, "" for one of the group's own. */
  from: string;
};

/**
 * The session (who came and what the register says beside each, who was not
 * here, who reads it) and the writer's own report so far. Nothing beyond what
 * the form draws and sends.
 */
export type TwoPartFormProps = {
  session: {
    groupId: string;
    sessionKey: string;
    weekNumber: number;
    /** Every lead's first name, the lead first; empty with no lead who stands: "The admins read this." */
    leadFirstNames: string[];
    people: MentionPerson[];
    /** The names of the people the register has down as not here. */
    notHere: string[];
    /** False while the register is not finished: the people listed are those down as here so far. */
    registerFinished: boolean;
    /** "You can change it until week 4’s session, Tue 24 Nov at 6pm." */
    changeUntil: string;
  };
  writer: {
    /** Whether this writer notes people (part one). False: the form opens at the questions. */
    mayNote: boolean;
    mentions: ReportMention[];
    /** Part one saved, "Nobody this week" included. */
    mentionsSaved: boolean;
    howWord: HowWord | null;
    forLead: string;
    wantsHand: boolean | null;
    handNote: string;
    /** Part two sent. */
    sent: boolean;
  };
};
