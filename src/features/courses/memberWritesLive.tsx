"use client";

import type { ReactNode } from "react";
import { askToBeExcused, withdrawExcused } from "./excused/api";
import { MemberWritesProvider, type MemberWrites } from "./memberWrites";
import { dismissMoveRequest, withdrawMoveRequest } from "./moveRequest/api";
import { getWeekChoices, postCalendarLink, postCancelVisit, postCantMakeIt, postJoiningOnline, postSwap } from "./nextSession/ticketWrites";
import { putPick } from "./packsAndCases/picksWrites";
import { saveProgressReflection } from "./progressMutations";
import { postTimeAnswer } from "./timeAnswer/timeAnswerWrites";
import { dismissVisitRequest, withdrawVisitRequest } from "./visitRequest/api";
import { finishTask, putFillIn, putLinkBox, putReflection, putTask } from "./weekBlocks/boxWrites";
import { postSend, putAnswer } from "./weekBlocks/answerWrites";
import { putPredictionAnswer, sealOrOpenCard } from "./weekBlocks/predictionsWrites";
import { addSharedNote, deleteSharedNote } from "./weekly/sharedNotesWrites";

/**
 * THE MEMBER'S OWN PAGES' WRITES: today's functions, each the route (or the
 * one client write) it always was, handed to every card through
 * `MemberWrites` (`./memberWrites.tsx`). The member's week page is drawn
 * inside this (`WeekView`), and so are the course home (`RunHome`), Home's
 * card for the next session, the pages of the person's own requests, and a
 * staff page that draws a group's notes.
 *
 * The one module a "See it as" page must never reach: it is where the writes
 * are. `tests/see-as-writes-by-construction.test.mjs` walks every module a
 * "See it as" page imports and fails on this one, and on any request or
 * database write anywhere among them.
 */
const LIVE: MemberWrites = {
  keeps: true,
  putReflection,
  putFillIn,
  putTask,
  putLinkBox,
  finishTask,
  putAnswer,
  sendAnswer: postSend,
  putPrediction: putPredictionAnswer,
  sealOrOpen: sealOrOpenCard,
  putPick,
  saveReadingNote: saveProgressReflection,
  addSharedNote,
  deleteSharedNote,
  cantMakeIt: postCantMakeIt,
  joiningOnline: postJoiningOnline,
  cancelVisit: postCancelVisit,
  swap: postSwap,
  weekChoices: getWeekChoices,
  calendarLink: postCalendarLink,
  answerTime: postTimeAnswer,
  askToBeExcused,
  withdrawExcused,
  withdrawVisitRequest,
  dismissVisitRequest,
  withdrawMoveRequest,
  dismissMoveRequest,
};

export default function LiveMemberWrites({ children }: { children: ReactNode }) {
  return <MemberWritesProvider writes={LIVE}>{children}</MemberWritesProvider>;
}
