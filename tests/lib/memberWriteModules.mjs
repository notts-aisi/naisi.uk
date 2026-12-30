/**
 * WHERE A MEMBER'S WEEK PAGE'S WRITES LIVE, for every guard that holds a page
 * to writing nothing: "See it as" (`tests/see-as-writes-by-construction.test.mjs`)
 * and the week editor (`tests/week-editor-writes-guard.test.mjs`) read the
 * same list, so a write module added here is barred from both.
 *
 * The seam (`memberWrites.tsx`) imports no write; the live provider
 * (`memberWritesLive.tsx`) is the one module allowed to write, and draws
 * each write from the modules listed in `WRITE_MODULES`, with what it writes.
 */
export const LIVE_PROVIDER = "src/features/courses/memberWritesLive.tsx";
export const SEAM = "src/features/courses/memberWrites.tsx";

/**
 * Each module the live provider draws a write from, with what it writes. None
 * of them is reachable from a "See it as" page or the week editor's page.
 */
export const WRITE_MODULES = {
  "src/features/courses/weekBlocks/boxWrites.ts":
    "a reflection box, a fill-in box, a task's link and short answer and its Finish, and a link box, each through its route",
  "src/features/courses/weekBlocks/answerWrites.ts": "the written answer, saved as it is typed, and its Send, through their routes",
  "src/features/courses/weekBlocks/predictionsWrites.ts": "the sealed predictions card's answers, and sealing or opening it, through its route",
  "src/features/courses/packsAndCases/picksWrites.ts": "a pack picked or a talk marked ready, through the one route that writes a person's own record",
  "src/features/courses/progressMutations.ts": "the stars and the private note under a reading, the one client write on a person's own row",
  "src/features/courses/weekly/sharedNotesWrites.ts": "a note shared with a group, added or deleted through the shared notes routes",
  "src/features/courses/nextSession/ticketWrites.ts":
    "the presses on a session's card: Can't make it and its way back, joining online and its way back, a visit cancelled, and the person's own calendar link, each through its route",
  "src/features/courses/timeAnswer/timeAnswerWrites.ts":
    "the answer to Can you make this time most weeks, through its route",
  "src/features/courses/excused/api.ts":
    "asking to be excused and withdrawing a week of it, with the request routes' one sender every request press uses",
  "src/features/courses/visitRequest/api.ts":
    "the person's own request to go to another session, withdrawn or a declined one put away, through the excused sender",
  "src/features/courses/moveRequest/api.ts":
    "the person's own request to change group, withdrawn or a declined one put away, through the excused sender",
};
