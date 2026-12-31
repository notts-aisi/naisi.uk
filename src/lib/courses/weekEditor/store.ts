import { WEEK_BLOCK_LIMITS } from "../weekBlocks/limits";
import { allBlocks, emptyOutcomeProblem, sanitizeWeekBlocks, weekBlocksProblems, type WeekBlock } from "../weekBlocks/model";
import { EDIT_REFUSAL } from "../weekEdit/words";
import type { ReadingChoice } from "../weekEdit/model";
import { weekIsReady } from "../weekReady";
import { blockById } from "./outline";

/**
 * THE WEEK AS THE EDITOR'S PAGE HOLDS IT: one store, a pure reducer.
 *
 * It holds the week as stored (its title, its one-line summary, its blocks
 * and the mark the Save sends back, `saveMarkOf` of those three), the week as
 * typed (its title and its blocks), what is selected (a block, This week, or
 * nothing), whether anything typed is not saved yet, where the week stands
 * (`facts`: published, ready, its owner), and for each reading whose link
 * changed whether it is the same reading at a new address. NOTHING TYPED IS
 * SENT UNTIL SAVE: the store only holds; the page sends `saveBodyOf` when
 * Save is pressed, and hands the answer back through `saved`.
 *
 * The summary is not drawn on the page (no member's page shows it); it is
 * sent exactly as it was loaded, and the Weeks tab's settings keep it.
 *
 * The ways in, for the steps that build on the page:
 *  - `setTitle`: the week's title, typed in place.
 *  - `setBlock(id, next)`: one block, at the top or in a section, replaced
 *    where it stands.
 *  - `replaceBlocks(next, select?)`: the whole list, for adding, moving,
 *    duplicating and removing alike; `select` chooses a block of the new
 *    list (the one added or copied) in the same step.
 *  - `select(id)`: one block at a time, This week (`THIS_WEEK`), or none.
 *  - `facts(next)`: where the week stands, as a route answered it (marked
 *    ready, published, a new owner), so the page says it at once.
 *  - `chooseReading(id, choice)`: a reading whose link changed is the same
 *    reading at a new address, or a different one (null takes it back); sent
 *    with the next Save as the Save's `readings`.
 *  - `storedElsewhere(week)`: the week's title or summary saved by another
 *    route (the week's settings), with the mark the Save now expects: the
 *    week as stored takes them, and the title as typed follows unless
 *    something else was typed into it.
 *  - `saved(answer)`: the Save's answer. A week saved replaces both the week
 *    as stored and the week as typed with what the server stored, so ids it
 *    gave anew follow; a Save that changed nothing puts the typing back to
 *    the week as stored. A refused Save is never handed here: the typing is
 *    kept as it is.
 *  - `reopened(week)`: the week read again, replacing everything.
 *
 * Pure: no reads, no clock.
 */

export type StoredWeek = {
  title: string;
  summary: string;
  blocks: WeekBlock[];
  /** What a Save sends back to say which week it changes (`saveMarkOf`). */
  mark: string;
};

/**
 * What can be selected besides a block: This week, worked out from the
 * sections. Never a block's id: a block's id starts with a letter or a digit
 * (`isWeekItemId`).
 */
export const THIS_WEEK = "@this-week";

/** Where the week stands, as the page opened it or a route since answered: what Ready and its owner are worked out from. */
export type WeekFacts = {
  /** People read it: a Save goes live at once. */
  published: boolean;
  /** The lead's word that it is finished; it counts only on a published week (`weekIsReady`). */
  ready: boolean;
  /** Who owns it as stored: a helper's account, or null for the course's lead. */
  ownerUid: string | null;
};

/** The week a page opens on before anything says otherwise: not published, not ready, the lead's. */
export const NO_FACTS: WeekFacts = { published: false, ready: false, ownerUid: null };

export type EditorState = {
  stored: StoredWeek;
  /** The title as typed. */
  title: string;
  /** The blocks as typed. */
  blocks: WeekBlock[];
  /** The selected block's id, `THIS_WEEK`, or none. */
  selected: string | null;
  /** Something typed differs from the week as stored. */
  unsaved: boolean;
  /** Where the week stands. */
  facts: WeekFacts;
  /** For each reading whose link changed, by its id: the same reading at a new address, or a different one. */
  readings: Readonly<Record<string, ReadingChoice>>;
};

/** An id the Save gave anew, as its answer lists it. */
export type ReMintedId = { from: string; to: string };

/**
 * A Save's answer that the store takes: a week saved (with the record's id
 * and whether people read the week, `live`), or nothing changed.
 */
export type SaveAnswer =
  | { saved: true; mark: string; title: string; weekSummary: string; blocks: WeekBlock[]; reminted: readonly ReMintedId[]; saveId: string; live: boolean }
  | { saved: false; mark: string };

export type EditorAction =
  | { type: "setTitle"; title: string }
  | { type: "setBlock"; id: string; next: WeekBlock }
  | { type: "replaceBlocks"; blocks: WeekBlock[]; select?: string | null }
  | { type: "select"; id: string | null }
  | { type: "facts"; facts: Partial<WeekFacts> }
  | { type: "chooseReading"; id: string; choice: ReadingChoice | null }
  | { type: "storedElsewhere"; week: { title: string; summary: string; mark: string } }
  | { type: "saved"; answer: SaveAnswer }
  | { type: "reopened"; week: StoredWeek; facts?: WeekFacts };

/** The store as the page opens: what is stored, typed as it is, nothing selected. */
export function openEditor(stored: StoredWeek, facts: WeekFacts = NO_FACTS): EditorState {
  return { stored, title: stored.title, blocks: stored.blocks, selected: null, unsaved: false, facts, readings: {} };
}

/** Where the week stands on the Weeks tab, worked out as `weekReadiness` works it out: Ready, Draft or Empty. */
export function weekStateOf(state: Pick<EditorState, "facts" | "stored">): "ready" | "draft" | "empty" {
  if (weekIsReady(state.facts)) return "ready";
  return state.stored.blocks.length === 0 ? "empty" : "draft";
}

/** Whether `id` can be selected in `blocks`: a block of the week, or This week. */
function selectable(blocks: readonly WeekBlock[], id: string | null): boolean {
  return id === THIS_WEEK || blockById(blocks, id) !== null;
}

/** Whether the typed title and blocks differ from the week as stored. */
function differs(stored: StoredWeek, title: string, blocks: readonly WeekBlock[]): boolean {
  return stored.title !== title || JSON.stringify(stored.blocks) !== JSON.stringify(blocks);
}

/** One block replaced where it stands, at the top or inside a section; the list unchanged when no block has the id. */
export function replaceBlock(blocks: readonly WeekBlock[], id: string, next: WeekBlock): WeekBlock[] {
  return blocks.map((block) => {
    if (block.id === id) return next;
    if (block.type === "part" && block.blocks.some((child) => child.id === id)) {
      return { ...block, blocks: block.blocks.map((child) => (child.id === id ? (next as typeof child) : child)) };
    }
    return block;
  });
}

/** The selection after a Save: followed to its new id where the server gave one, and dropped when the block is gone. */
function followSelection(selected: string | null, reminted: readonly ReMintedId[], blocks: readonly WeekBlock[]): string | null {
  if (selected === null || selected === THIS_WEEK) return selected;
  const moved = reminted.find((entry) => entry.from === selected);
  const id = moved ? moved.to : selected;
  return blockById(blocks, id) ? id : null;
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "setTitle":
      return { ...state, title: action.title, unsaved: differs(state.stored, action.title, state.blocks) };
    case "setBlock": {
      const blocks = replaceBlock(state.blocks, action.id, action.next);
      return { ...state, blocks, unsaved: differs(state.stored, state.title, blocks) };
    }
    case "replaceBlocks": {
      const wanted = action.select === undefined ? state.selected : action.select;
      const selected = wanted === null || selectable(action.blocks, wanted) ? wanted : null;
      return { ...state, blocks: action.blocks, selected, unsaved: differs(state.stored, state.title, action.blocks) };
    }
    case "select":
      return { ...state, selected: action.id === null || selectable(state.blocks, action.id) ? action.id : state.selected };
    case "facts":
      return { ...state, facts: { ...state.facts, ...action.facts } };
    case "chooseReading": {
      const readings: Record<string, ReadingChoice> = { ...state.readings };
      delete readings[action.id];
      if (action.choice !== null) readings[action.id] = action.choice;
      return { ...state, readings };
    }
    case "storedElsewhere": {
      const titleTyped = state.title !== state.stored.title;
      const stored: StoredWeek = { ...state.stored, title: action.week.title, summary: action.week.summary, mark: action.week.mark };
      const title = titleTyped ? state.title : stored.title;
      return { ...state, stored, title, unsaved: differs(stored, title, state.blocks) };
    }
    case "saved": {
      const answer = action.answer;
      if (!answer.saved) {
        // Nothing changed: what is typed already says what is stored, once read as the server reads it.
        return { ...state, title: state.stored.title, blocks: state.stored.blocks, unsaved: false, readings: {} };
      }
      const stored: StoredWeek = { title: answer.title, summary: answer.weekSummary, blocks: answer.blocks, mark: answer.mark };
      return {
        stored,
        title: stored.title,
        blocks: stored.blocks,
        selected: followSelection(state.selected, answer.reminted, stored.blocks),
        unsaved: false,
        facts: { ...state.facts, published: answer.live },
        readings: {},
      };
    }
    case "reopened":
      return { ...openEditor(action.week, action.facts ?? state.facts), selected: selectable(action.week.blocks, state.selected) ? state.selected : null };
  }
}

/** Every block's id, the sections' own included, in order: what the reader keeps or drops. */
function idsIn(blocks: readonly WeekBlock[]): string {
  return allBlocks(blocks)
    .map((block) => block.id)
    .join("\n");
}

/**
 * What a Save sends: the week as typed, its blocks as the reader of weeks
 * stores them. Everything the Save route takes (`parseSaveBody`):
 * `readings` only when a reading's link changed and somebody said which
 * reading it is.
 */
export type SaveBody = {
  mark: string;
  title: string;
  summary: string;
  blocks: WeekBlock[];
  confirmTakesOut?: string;
  readings?: Record<string, ReadingChoice>;
};

/**
 * The Save's body from the week as typed, or what stops it being stored,
 * said before anything is sent (a problem the typing brings, in the paste's
 * checks' own words, `weekBlocksProblems`). The blocks go as the reader of weeks stores
 * them (`sanitizeWeekBlocks`), so the Save never refuses them for being
 * written differently; the mark is the week's as it was opened (or last
 * saved); the summary is sent exactly as it was loaded. With `confirm`, the
 * mark the one question came with, for the yes.
 */
export function saveBodyOf(state: EditorState, confirm: string | null = null): { ok: true; body: SaveBody } | { ok: false; problems: string[] } {
  // The checks are asked of the blocks as typed: the reader drops what it cannot keep (a section with no
  // title), so asked of what it reads they would find nothing. Only a problem the typing brings stops it, as
  // the Save itself refuses only those: a week stored with one still saves.
  const already = new Set(weekBlocksProblems(state.stored.blocks));
  const problems = weekBlocksProblems(state.blocks).filter((problem) => !already.has(problem));
  if (problems.length > 0) return { ok: false, problems };
  // Whatever the reader would still drop is sent as typed, never quietly left out: the Save refuses it in its own words.
  const read = sanitizeWeekBlocks(state.blocks);
  const blocks = idsIn(read) === idsIn(state.blocks) ? read : state.blocks;
  // A choice about a reading the week no longer holds is not sent.
  const readings = Object.fromEntries(Object.entries(state.readings).filter(([id]) => blockById(state.blocks, id) !== null));
  return {
    ok: true,
    body: {
      mark: state.stored.mark,
      title: state.title,
      summary: state.stored.summary,
      blocks,
      ...(confirm ? { confirmTakesOut: confirm } : {}),
      ...(Object.keys(readings).length > 0 ? { readings } : {}),
    },
  };
}

/**
 * WHETHER A REFUSAL OF WHAT IS TYPED IS STILL TRUE of `blocks`: one of the
 * checks the typing is held to (`weekBlocksProblems`, the Save's own on the
 * page, and `emptyOutcomeProblem`) still says it of them. A page says such a
 * refusal only while this holds, so it goes as soon as its cause does.
 */
export function stillTypedProblem(words: string, blocks: readonly WeekBlock[]): boolean {
  try {
    return emptyOutcomeProblem(blocks) === words || weekBlocksProblems(blocks).includes(words);
  } catch {
    return false;
  }
}

/**
 * A REFUSAL OF WHAT IS TYPED AS IT NOW READS of `blocks`, or null once its
 * cause is gone. An empty line of the outcomes is said while ANY line is
 * empty, as the lines now stand (`emptyOutcomeProblem`), so its number
 * follows a line taken out or moved; any other is said as it was, while the
 * typing's checks still say it (`stillTypedProblem`). A page that keeps the
 * refusal lets it go once this is null, so it never comes back by itself.
 */
export function typedProblemNow(words: string, blocks: readonly WeekBlock[]): string | null {
  if (!saysAnEmptyOutcome(words)) return stillTypedProblem(words, blocks) ? words : null;
  try {
    return emptyOutcomeProblem(blocks);
  } catch {
    return null;
  }
}

/** Whether `words` is the sentence for an empty line of the outcomes, whichever line it names. */
function saysAnEmptyOutcome(words: string): boolean {
  for (let line = 1; line <= WEEK_BLOCK_LIMITS.maxOutcomes; line += 1) if (EDIT_REFUSAL.emptyOutcome(line) === words) return true;
  return false;
}

/** What the page does with a Save's answer. */
export type SaveOutcome =
  /**
   * Saved: hand the answer to the store; say the record's line, ids given
   * anew and times written. `saveId` is the record's id and `live` whether
   * people read the week: what telling people about the change is asked with.
   */
  | {
      kind: "saved";
      answer: Extract<SaveAnswer, { saved: true }>;
      summary: string;
      remintedLine: string | null;
      timesWritten: string[];
      saveId: string;
      live: boolean;
    }
  /** Nothing changed: the route's sentence, and any time it put back. */
  | { kind: "nothing"; answer: Extract<SaveAnswer, { saved: false }>; summary: string; timesWritten: string[] }
  /** The one question: ask, then send again with the mark it came with. */
  | { kind: "asks"; error: string; question: string; takeOut: string; keep: string; confirm: string }
  /** Somebody else holds the week: their name and since when, and the lock's sentence. */
  | { kind: "held"; error: string; holder: { name: string; since: string } }
  /** The week changed since it was opened. */
  | { kind: "stale"; error: string }
  /** Refused for what was sent, in the route's sentence. */
  | { kind: "refused"; error: string }
  /**
   * Refused for who is asking: signed out (401), or no longer an admin or the
   * course's lead (403). The route's sentence, and the way on that keeps
   * what was typed: reading the week again would lose it.
   */
  | { kind: "stopped"; error: string; signedOut: boolean }
  /** It never reached the site, and the browser is offline. */
  | { kind: "offline" }
  /** Anything else. */
  | { kind: "failed" };

type Raw = Record<string, unknown>;

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []);

/**
 * A Save's answer, read: `status` null for a request that never came back
 * (`online` says whether the browser thinks it is connected). Every sentence
 * shown is the route's own; nothing is reworded here.
 */
export function saveOutcomeOf(status: number | null, raw: unknown, online = true): SaveOutcome {
  if (status === null) return online ? { kind: "failed" } : { kind: "offline" };
  const body: Raw = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Raw) : {};
  const error = typeof body.error === "string" ? body.error : "";
  if (status === 200 && typeof body.mark === "string") {
    const summary = typeof body.summary === "string" ? body.summary : "";
    const timesWritten = strings(body.timesWritten);
    if (body.saved === true && Array.isArray(body.blocks) && typeof body.title === "string" && typeof body.saveId === "string") {
      const reminted = Array.isArray(body.reminted)
        ? body.reminted.flatMap((entry): ReMintedId[] => {
            const each = entry as Raw;
            return typeof each?.from === "string" && typeof each?.to === "string" ? [{ from: each.from, to: each.to }] : [];
          })
        : [];
      return {
        kind: "saved",
        answer: {
          saved: true,
          mark: body.mark,
          title: body.title,
          weekSummary: typeof body.weekSummary === "string" ? body.weekSummary : "",
          blocks: body.blocks as WeekBlock[],
          reminted,
          saveId: body.saveId,
          live: body.live === true,
        },
        summary,
        remintedLine: typeof body.remintedLine === "string" ? body.remintedLine : null,
        timesWritten,
        saveId: body.saveId,
        live: body.live === true,
      };
    }
    if (body.saved === false) return { kind: "nothing", answer: { saved: false, mark: body.mark }, summary, timesWritten };
    return { kind: "failed" };
  }
  if (status === 409 && Array.isArray(body.takesOut) && typeof body.confirm === "string") {
    return {
      kind: "asks",
      error,
      question: typeof body.question === "string" ? body.question : error,
      takeOut: typeof body.takeOut === "string" ? body.takeOut : "",
      keep: typeof body.keep === "string" ? body.keep : "",
      confirm: body.confirm,
    };
  }
  const holder = body.holder as Raw | undefined;
  if (status === 409 && holder && typeof holder.name === "string" && typeof holder.since === "string") {
    return { kind: "held", error, holder: { name: holder.name, since: holder.since } };
  }
  if (status === 409 && "changed" in body && error) return { kind: "stale", error };
  if ((status === 400 || status === 409 || status === 404) && error) return { kind: "refused", error };
  if ((status === 401 || status === 403) && error) return { kind: "stopped", error, signedOut: status === 401 };
  return { kind: "failed" };
}
