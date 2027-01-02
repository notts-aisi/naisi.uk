"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import type { PackCaseWire } from "@/app/api/courses/runs/[runId]/packs-and-cases/[blockId]/route";
import type { PredictionAnswer, PredictionAnswers } from "@/lib/courses/predictions/model";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import { SEE_AS_NO_CALENDAR_LINK } from "@/lib/courses/seeItAs/words";
import { parseTimeAnswer, type TimeAnswerView } from "@/lib/courses/timeAnswer/model";
import { savedWords } from "@/lib/courses/timeAnswer/words";
import { answerWords, writtenWords } from "@/lib/courses/writtenAnswers/model";
import type { PageWordRule } from "@/lib/courses/weekBlocks/wordRule";
import type { WrittenAnswerWire } from "@/lib/courses/writtenAnswers/wire";
import { courseProgressId, type CourseProgressDoc, type ProgressItemKind } from "@/lib/firestore/courseProgress";
import type { Answer } from "./excused/api";
import type { SaveReflectionArgs } from "./progressMutations";
import type { TimeAnswerPress } from "./timeAnswer/timeAnswerWrites";
import type { MaterialTicks, TickOutcome } from "./weekly/useMaterialTicks";

/**
 * EVERY WRITE A MEMBER'S WEEK PAGE AND COURSE HOME MAKE, BEHIND ONE
 * INTERFACE (`MemberWrites`).
 *
 * The cards on a week written as blocks (a reflection box, a fill-in box, a
 * task and its Finish, a link box, the written answer's save and its Send, the
 * sealed predictions card, a pack picked or a talk marked ready, the rating
 * and private note under a reading), the notes a group shares, and the cards
 * on the course home (the next session's card: "Can't make it", joining
 * online, a visit cancelled, Add to calendar, asking to be excused and the
 * person's own requests withdrawn or put away; and "Can you make this time
 * most weeks?") each ask `useMemberWrites()` for the write they make, and
 * never make one of their own. Two providers answer:
 *
 *  - THE LIVE ONE (`./memberWritesLive.tsx`, the one module these writes live
 *    behind): today's functions, unchanged, each the route or the one client
 *    write it always was. The member's week page (`WeekView`), the course
 *    home (`RunHome`), Home's card for the next session and the pages of the
 *    person's own requests are drawn inside it
 *    (`tests/see-as-writes-by-construction.test.mjs` holds that every page
 *    drawing such a card has a provider above it).
 *  - "SEE IT AS" (`useSeeAsStore` and `SeeAsWrites`, below): an in-memory
 *    store held in the page's own state. What is typed, ticked, picked, sent
 *    or finished shows as it would, and is gone on reload. It makes no
 *    network call and touches no database: this module imports no write of
 *    any kind (`tests/see-as-writes-by-construction.test.mjs` holds that, for
 *    every module a "See it as" page reaches).
 *
 * `keeps` says which: what is written is kept on the member's own pages, and
 * kept nowhere in "See it as", so the lines that would say "Saved" are drawn
 * only when it is true.
 *
 * Outside either provider (a card drawn on its own, a group's notes on a
 * staff page that offers no box) every write is refused with the card's own
 * words for a write that did not land, and nothing is sent.
 */

/** A box's write: what it holds, on the week it is in. True `keepalive` on the leaving and page-hide paths. */
type BoxWrite = { runId: string; weekId: string; text: string; keepalive: boolean };

/** The written answer's body: its one box, or its labelled boxes. */
export type AnswerBody = { text: string } | { boxes: Record<string, string> };

export type MemberWrites = {
  /** What is written is kept: true on the member's own pages, false in "See it as". */
  keeps: boolean;
  putReflection(args: BoxWrite & { promptId: string }): Promise<ExerciseResponseWire>;
  putFillIn(args: BoxWrite & { boxId: string }): Promise<ExerciseResponseWire>;
  putTask(args: { runId: string; weekId: string; taskId: string; linkUrl?: string; text?: string; keepalive: boolean }): Promise<ExerciseResponseWire>;
  putLinkBox(args: { runId: string; weekId: string; boxId: string; linkUrl: string; keepalive: boolean }): Promise<ExerciseResponseWire>;
  /** "Finish the task": when it was first finished (a task asked for again: its latest finish). `askedAt`: the ask the card drew Finish again for. */
  finishTask(args: { runId: string; weekId: string; taskId: string; askedAt?: string }): Promise<string>;
  /** The written answer, saved as it is typed. */
  putAnswer(args: { runId: string; answerId: string; weekId: string; body: AnswerBody; keepalive: boolean }): Promise<ExerciseResponseWire | null>;
  /** The written answer's Send: the answer as its writer reads it now. */
  sendAnswer(args: { runId: string; answerId: string; weekId: string }): Promise<{ written: WrittenAnswerWire }>;
  /** One answer on the sealed predictions card. */
  putPrediction(args: { runId: string; stage: "start" | "now"; questionId: string; value: PredictionAnswer | null; keepalive: boolean }): Promise<PredictionAnswer | null>;
  /** Seal the card, or open it. */
  sealOrOpen(args: { runId: string; action: "seal" | "open" }): Promise<PredictionsView>;
  /** A pack picked, or a talk marked ready. */
  putPick(args: { runId: string; blockId: string; body: Record<string, unknown> }): Promise<PackCaseWire>;
  /** The stars and the private note under a reading ticked. */
  saveReadingNote(args: SaveReflectionArgs): Promise<void>;
  /** A note shared with a group: null when it was taken, else the sentence that says why not. */
  addSharedNote(args: { groupId: string; body: string; weekNumber: number }): Promise<string | null>;
  deleteSharedNote(args: { groupId: string; noteId: string }): Promise<string | null>;
  /** "Can't make it" said on a session's card, or taken back: where they stand now. */
  cantMakeIt(args: { groupId: string; sessionKey: string; cantMakeIt: boolean }): Promise<{ ok: boolean; told?: boolean; error?: string }>;
  /** Joining a session online, or not after all: where they stand now. */
  joiningOnline(args: { groupId: string; sessionKey: string; online: boolean }): Promise<{ ok: boolean; online?: boolean; error?: string }>;
  /** A one-week visit cancelled: the status the card reads (200 when it went through), and the route's kind of refusal. */
  cancelVisit(args: { runId: string; weekNumber: number }): Promise<{ status: number; kind?: unknown }>;
  /**
   * Going to another group's session for a week, on an intake's course: whether it went through, or the route's own
   * sentence; once through, who its emails were for and whether every one went.
   */
  swap(args: { runId: string; weekNumber: number; groupId: string }): Promise<{ ok: boolean; error?: string; told?: string[]; emailed?: boolean }>;
  /** The four choices for one week of theirs, read (the card's own answer is about another week). */
  weekChoices(args: { runId: string; weekNumber: number }): Promise<{ ok: boolean; choices: unknown; error?: string }>;
  /** The person's own calendar link, opened or replaced: whether it was handed back, and what was said. */
  calendarLink(args: { action: "open" | "replace" }): Promise<{ ok: boolean; body: unknown }>;
  /** "Can you make this time most weeks?" answered: the answer as kept, and its line. */
  answerTime(args: { runId: string; body: Record<string, unknown> }): Promise<TimeAnswerPress>;
  /** Asking to be excused from sessions of the group, with why and what they confirmed. */
  askToBeExcused(
    groupId: string,
    sessionKeys: readonly string[],
    reason: string,
    confirmed: { inPerson: boolean; ownOnline: boolean; otherOnline: boolean },
  ): Promise<Answer>;
  /** One week of their own request to be excused, withdrawn while it waits. */
  withdrawExcused(requestId: string, sessionKey: string): Promise<Answer>;
  /** Their own request to go to another group's session, withdrawn while it waits, or a declined one put away. */
  withdrawVisitRequest(requestId: string): Promise<Answer>;
  dismissVisitRequest(requestId: string): Promise<Answer>;
  /** Their own request to change group for good, withdrawn while it waits, or a declined one put away. */
  withdrawMoveRequest(requestId: string): Promise<Answer>;
  dismissMoveRequest(requestId: string): Promise<Answer>;
};

/** A write made with no provider above it: refused, and nothing sent. */
const refused = (): Promise<never> => Promise.reject(new Error(""));

/**
 * A request's press made with no provider above it, or one "See it as" never
 * offers: nothing sent, and answered as a request that did not go through,
 * with no words of its own, so the card says its own.
 */
const unsent = (): Promise<Answer> => Promise.resolve({ ok: false, status: 0, body: null, error: null });

const NO_WRITES: MemberWrites = {
  keeps: true,
  putReflection: refused,
  putFillIn: refused,
  putTask: refused,
  putLinkBox: refused,
  finishTask: refused,
  putAnswer: refused,
  sendAnswer: refused,
  putPrediction: refused,
  sealOrOpen: refused,
  putPick: refused,
  saveReadingNote: refused,
  addSharedNote: refused,
  deleteSharedNote: refused,
  cantMakeIt: refused,
  joiningOnline: refused,
  cancelVisit: refused,
  swap: refused,
  weekChoices: refused,
  calendarLink: refused,
  answerTime: refused,
  askToBeExcused: unsent,
  withdrawExcused: unsent,
  withdrawVisitRequest: unsent,
  dismissVisitRequest: unsent,
  withdrawMoveRequest: unsent,
  dismissMoveRequest: unsent,
};

const MemberWritesContext = createContext<MemberWrites>(NO_WRITES);

/** The writes of the page this card is drawn on. */
export function useMemberWrites(): MemberWrites {
  return useContext(MemberWritesContext);
}

/** Hands `writes` to every card below. The live provider and "See it as" both draw through this. */
export function MemberWritesProvider({ writes, children }: { writes: MemberWrites; children: ReactNode }) {
  return <MemberWritesContext.Provider value={writes}>{children}</MemberWritesContext.Provider>;
}

// ---------------------------------------------------------------------------
// "See it as": the store held in the page
// ---------------------------------------------------------------------------

/**
 * WHAT "SEE IT AS" HOLDS WHILE THE PAGE IS OPEN: the rows a member's boxes
 * would answer with, by item id, and their ticks. Nothing else, and nowhere
 * else: a reload starts again from nothing.
 */
export type SeeAsStore = {
  writes: MemberWrites;
  /** The page's own rows, as a week page hands `BlockWeek` the reader's own. */
  ownRows: {
    byId: ReadonlyMap<string, ExerciseResponseWire>;
    loaded: boolean;
    loading: boolean;
    reload: () => void;
    apply: (row: ExerciseResponseWire) => void;
  };
  ticks: MaterialTicks;
  onTick: (kind: ProgressItemKind, itemId: string, next: boolean) => void;
};

/** What a save under a reading carries that is not what was said: where it goes, and the row as read. */
const NOT_SAID = new Set(["runId", "uid", "weekNumber", "itemKind", "itemId", "current"]);

/** "w03" read as 3, as the routes store a row's week. */
function weekNumberOfId(weekId: string): number {
  const n = Number(weekId.replace(/^w/, ""));
  return Number.isInteger(n) ? n : 0;
}

/** A row as a member's own box answers with one, written now and held in the page. */
function heldRow(weekId: string, itemId: string, fields: Partial<ExerciseResponseWire>): ExerciseResponseWire {
  return {
    id: `${weekId}__${itemId}`,
    weekId,
    weekNumber: weekNumberOfId(weekId),
    exerciseId: itemId,
    responseType: "text",
    text: null,
    linkUrl: null,
    submittedAt: null,
    reviewStatus: "unreviewed",
    reviewerName: null,
    reviewerComment: null,
    reviewedAt: null,
    ...fields,
  };
}

/**
 * The store "See it as" draws a week page or the course home from, held in
 * the page's own state. Every write answers from memory, as the route would,
 * and goes nowhere.
 * `predictions` is the sealed card the page draws, if any: sealing or opening
 * it answers with the card as the route would hand it back. `wordRule` is the
 * course's, as the page's payload carries it: a written answer held here is
 * counted by it, as its route would count it (`writtenWords`).
 */
export function useSeeAsStore(runId: string, weekNumber: number, predictions: PredictionsView | null = null, wordRule: PageWordRule = "combined"): SeeAsStore {
  const [rows, setRows] = useState<ReadonlyMap<string, ExerciseResponseWire>>(new Map());
  const [ticked, setTicked] = useState<ReadonlyMap<string, CourseProgressDoc>>(new Map());
  // The rows as last applied, for a write that builds on what is held (a task's link kept when its
  // answer changes): read by the writes, never while drawing.
  const held = useRef<ReadonlyMap<string, ExerciseResponseWire>>(new Map());
  // The sealed card as last handed to the page, and what has been typed on each of its two cards: read by its writes.
  const card = useRef<{ view: PredictionsView | null; start: PredictionAnswers; now: PredictionAnswers }>({
    view: predictions,
    start: { ...(predictions?.start.answers ?? {}) },
    now: { ...(predictions?.now?.answers ?? {}) },
  });

  const apply = useCallback((row: ExerciseResponseWire) => {
    const next = new Map(held.current);
    next.set(row.exerciseId, row);
    held.current = next;
    setRows(next);
  }, []);

  const tick = useCallback(
    async (itemKind: ProgressItemKind, itemId: string, next: boolean): Promise<TickOutcome> => {
      setTicked((prev) => {
        const out = new Map(prev);
        const was = prev.get(itemId);
        const at = new Date();
        out.set(itemId, {
          ...(was ?? {
            id: courseProgressId(runId, "", itemId),
            runId,
            uid: "",
            weekNumber,
            itemKind,
            itemId,
            hasPublicComment: false,
          }),
          completed: next,
          ...(next ? { completedAt: at } : { completedAt: undefined }),
          updatedAt: at,
        });
        return out;
      });
      return { saved: true };
    },
    [runId, weekNumber],
  );

  const writes = useMemo<MemberWrites>(() => {
    const now = () => new Date().toISOString();
    // `keptShapes` is always empty here: "See it as" starts from nobody's rows and the week cannot change under it, so no words are ever kept from before a box changed.
    const written = (row: ExerciseResponseWire | undefined): WrittenAnswerWire =>
      row?.written ?? { boxes: null, words: 0, firstSentAt: null, sentAt: null, editedAt: null, savedAt: null, opened: null, reopened: null, feedback: null, keptShapes: [] };
    return {
      keeps: false,
      putReflection: async (args) => heldRow(args.weekId, args.promptId, { kind: "reflection", text: args.text, savedAt: now() }),
      putFillIn: async (args) => heldRow(args.weekId, args.boxId, { kind: "fillIn", text: args.text, savedAt: now() }),
      putTask: async (args) => {
        const was = held.current.get(args.taskId);
        return heldRow(args.weekId, args.taskId, {
          kind: "task",
          linkUrl: args.linkUrl !== undefined ? args.linkUrl.trim() || null : (was?.linkUrl ?? null),
          text: args.text !== undefined ? args.text.trim() || null : (was?.text ?? null),
          finishedAt: was?.finishedAt ?? null,
          savedAt: now(),
        });
      },
      putLinkBox: async (args) => heldRow(args.weekId, args.boxId, { kind: "linkBox", linkUrl: args.linkUrl.trim() || null, savedAt: now() }),
      finishTask: async (args) => held.current.get(args.taskId)?.finishedAt ?? now(),
      putAnswer: async (args) => {
        const was = held.current.get(args.answerId);
        const boxes = "boxes" in args.body ? args.body.boxes : null;
        const text = "text" in args.body ? args.body.text : null;
        const at = now();
        const before = written(was);
        return heldRow(args.weekId, args.answerId, {
          text,
          submittedAt: was?.submittedAt ?? null,
          written: {
            ...before,
            boxes,
            words: boxes ? answerWords("", boxes, wordRule) : writtenWords(text ?? "", wordRule),
            savedAt: at,
            editedAt: before.firstSentAt ? at : null,
          },
        });
      },
      sendAnswer: async (args) => {
        const before = written(held.current.get(args.answerId));
        const at = now();
        return { written: { ...before, firstSentAt: before.firstSentAt ?? at, sentAt: at } };
      },
      // The sealed card: each answer kept on its card in the page, and sealing or opening answered as the route would.
      putPrediction: async (args) => {
        const answers = { ...card.current[args.stage] };
        if (args.value === null) delete answers[args.questionId];
        else answers[args.questionId] = args.value;
        card.current = args.stage === "start" ? { ...card.current, start: answers } : { ...card.current, now: answers };
        return args.value;
      },
      sealOrOpen: async ({ action }) => {
        const { view, start, now: again } = card.current;
        if (!view) throw new Error("");
        const at = now();
        const next: PredictionsView =
          action === "seal"
            ? // Sealed, its answers are never handed back on the week it was sealed in.
              { ...view, canWrite: false, start: { state: "sealed", answers: {}, sealedAt: at } }
            : {
                ...view,
                canWrite: false,
                now: { answers: { ...again }, openedAt: at },
                opened: view.start.sealedAt ? { answers: { ...start }, sealedAt: view.start.sealedAt, openedAt: at } : null,
                openedAt: at,
              };
        card.current = { ...card.current, view: next };
        return next;
      },
      putPick: async (args) => {
        const { weekId, packId, ready: marked } = args.body;
        return {
          blockId: args.blockId,
          weekId: typeof weekId === "string" ? weekId : "",
          packId: typeof packId === "string" ? packId : null,
          caseId: null,
          ready: marked === true,
        };
      },
      // The stars and the note, laid over the tick they are under, as the page would read them back.
      saveReadingNote: async (args) => {
        // What was said under the reading, whatever it is, as one full row: what is left out is cleared, as a save does.
        const said = Object.fromEntries(Object.entries(args).filter(([key]) => !NOT_SAID.has(key)));
        setTicked((prev) => {
          const out = new Map(prev);
          const was = prev.get(args.itemId) ?? args.current;
          if (was) {
            const { id, runId: run, uid, weekNumber: week, itemKind, itemId, completed, completedAt, hasPublicComment } = was;
            out.set(args.itemId, { id, runId: run, uid, weekNumber: week, itemKind, itemId, completed, completedAt, hasPublicComment, ...said, updatedAt: new Date() });
          }
          return out;
        });
      },
      // A group's notes are never drawn in "See it as".
      addSharedNote: () => Promise.reject(new Error("")),
      deleteSharedNote: () => Promise.reject(new Error("")),
      // The session card is drawn with no answers (nobody has said anything), so none of its own presses is offered.
      cantMakeIt: refused,
      joiningOnline: refused,
      cancelVisit: refused,
      swap: refused,
      weekChoices: refused,
      // Each person gets their own calendar link; "See it as" makes none, and says so where the link would be.
      calendarLink: async () => ({ ok: false, body: { error: SEE_AS_NO_CALENDAR_LINK } }),
      // The time question, answered as the route would answer it, and kept nowhere but the card.
      answerTime: async ({ body }) => {
        const parsed = parseTimeAnswer(body);
        if (!parsed.ok) return { ok: false, error: parsed.error };
        const asked = parsed.value;
        const answer: TimeAnswerView =
          asked.kind === "mostWeeks"
            ? { kind: "mostWeeks", reason: null, alternatives: null, sessionKeys: [...asked.sessionKeys] }
            : { kind: asked.kind, reason: asked.reason, alternatives: asked.alternatives };
        return { ok: true, answer, message: savedWords(asked.kind) };
      },
      // Nobody's requests are drawn, so none of these is offered.
      askToBeExcused: unsent,
      withdrawExcused: unsent,
      withdrawVisitRequest: unsent,
      dismissVisitRequest: unsent,
      withdrawMoveRequest: unsent,
      dismissMoveRequest: unsent,
    };
  }, [wordRule]);

  const byItemId = ticked as Map<string, CourseProgressDoc>;
  const ticks = useMemo<MaterialTicks>(
    () => ({
      isDone: (itemId) => ticked.get(itemId)?.completed === true,
      tick,
      toggle: async (itemKind, itemId, next) => (await tick(itemKind, itemId, next)).saved,
      byItemId,
      canTick: true,
      loading: false,
      error: null,
    }),
    [byItemId, tick, ticked],
  );

  return {
    writes,
    ownRows: { byId: rows, loaded: true, loading: false, reload: () => {}, apply },
    ticks,
    onTick: (kind, itemId, next) => {
      void tick(kind, itemId, next);
    },
  };
}

/** The cards below write into `store`, in the page, and nowhere else. */
export function SeeAsWrites({ store, children }: { store: SeeAsStore; children: ReactNode }) {
  return <MemberWritesProvider writes={store.writes}>{children}</MemberWritesProvider>;
}
