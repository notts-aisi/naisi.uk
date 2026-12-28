"use client";

import type { ReactNode } from "react";
import { MemberWritesProvider, type MemberWrites } from "./memberWrites";
import { putPick } from "./packsAndCases/picksWrites";
import { saveProgressReflection } from "./progressMutations";
import { finishTask, putFillIn, putLinkBox, putReflection, putTask } from "./weekBlocks/boxWrites";
import { postSend, putAnswer } from "./weekBlocks/answerWrites";
import { putPredictionAnswer, sealOrOpenCard } from "./weekBlocks/predictionsWrites";
import { addSharedNote, deleteSharedNote } from "./weekly/sharedNotesWrites";

/**
 * THE MEMBER'S OWN WEEK PAGE'S WRITES: today's functions, each the route (or
 * the one client write) it always was, handed to every card through
 * `MemberWrites` (`./memberWrites.tsx`). The member's week page is drawn
 * inside this (`WeekView`), and so is a staff page that draws a group's notes.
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
};

export default function LiveMemberWrites({ children }: { children: ReactNode }) {
  return <MemberWritesProvider writes={LIVE}>{children}</MemberWritesProvider>;
}
