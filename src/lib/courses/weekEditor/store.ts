import { allBlocks, sanitizeWeekBlocks, weekBlocksProblems, type WeekBlock } from "../weekBlocks/model";
import { blockById } from "./outline";

/**
 * THE WEEK AS THE EDITOR'S PAGE HOLDS IT: one store, a pure reducer.
 *
 * It holds the week as stored (its title, its one-line summary, its blocks
 * and the mark the Save sends back, `saveMarkOf` of those three), the week as
 * typed (its title and its blocks), which block is selected, and whether
 * anything typed is not saved yet. NOTHING TYPED IS SENT UNTIL SAVE: the
 * store only holds; the page sends `saveBodyOf` when Save is pressed, and
 * hands the answer back through `saved`.
 *
 * The summary is not drawn on the page (no member's page shows it); it is
 * sent exactly as it was loaded, and the Weeks tab's settings keep it.
 *
 * The ways in, for the steps that build on the page:
 *  - `setTitle`: the week's title, typed in place.
 *  - `setBlock(id, next)`: one block, at the top or in a section, replaced
 *    where it stands.
 *  - `replaceBlocks(next)`: the whole list (adding, moving, removing).
 *  - `select(id)`: one block at a time, or none.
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

export type EditorState = {
  stored: StoredWeek;
  /** The title as typed. */
  title: string;
  /** The blocks as typed. */
  blocks: WeekBlock[];
  /** The selected block's id, or none. */
  selected: string | null;
  /** Something typed differs from the week as stored. */
  unsaved: boolean;
};

/** An id the Save gave anew, as its answer lists it. */
export type ReMintedId = { from: string; to: string };

/** A Save's answer that the store takes: a week saved, or nothing changed. */
export type SaveAnswer =
  | { saved: true; mark: string; title: string; weekSummary: string; blocks: WeekBlock[]; reminted: readonly ReMintedId[] }
  | { saved: false; mark: string };

export type EditorAction =
  | { type: "setTitle"; title: string }
  | { type: "setBlock"; id: string; next: WeekBlock }
  | { type: "replaceBlocks"; blocks: WeekBlock[] }
  | { type: "select"; id: string | null }
  | { type: "saved"; answer: SaveAnswer }
  | { type: "reopened"; week: StoredWeek };

/** The store as the page opens: what is stored, typed as it is, nothing selected. */
export function openEditor(stored: StoredWeek): EditorState {
  return { stored, title: stored.title, blocks: stored.blocks, selected: null, unsaved: false };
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
  if (selected === null) return null;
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
      const selected = blockById(action.blocks, state.selected) ? state.selected : null;
      return { ...state, blocks: action.blocks, selected, unsaved: differs(state.stored, state.title, action.blocks) };
    }
    case "select":
      return { ...state, selected: action.id === null || blockById(state.blocks, action.id) ? action.id : state.selected };
    case "saved": {
      const answer = action.answer;
      if (!answer.saved) {
        // Nothing changed: what is typed already says what is stored, once read as the server reads it.
        return { ...state, title: state.stored.title, blocks: state.stored.blocks, unsaved: false };
      }
      const stored: StoredWeek = { title: answer.title, summary: answer.weekSummary, blocks: answer.blocks, mark: answer.mark };
      return { stored, title: stored.title, blocks: stored.blocks, selected: followSelection(state.selected, answer.reminted, stored.blocks), unsaved: false };
    }
    case "reopened":
      return { ...openEditor(action.week), selected: blockById(action.week.blocks, state.selected) ? state.selected : null };
  }
}

/** Every block's id, the sections' own included, in order: what the reader keeps or drops. */
function idsIn(blocks: readonly WeekBlock[]): string {
  return allBlocks(blocks)
    .map((block) => block.id)
    .join("\n");
}

/** What a Save sends: the week as typed, its blocks as the reader of weeks stores them. */
export type SaveBody = {
  mark: string;
  title: string;
  summary: string;
  blocks: WeekBlock[];
  confirmTakesOut?: string;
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
  return {
    ok: true,
    body: {
      mark: state.stored.mark,
      title: state.title,
      summary: state.stored.summary,
      blocks,
      ...(confirm ? { confirmTakesOut: confirm } : {}),
    },
  };
}

/** What the page does with a Save's answer. */
export type SaveOutcome =
  /** Saved: hand the answer to the store; say the record's line, ids given anew and times written. */
  | { kind: "saved"; answer: Extract<SaveAnswer, { saved: true }>; summary: string; remintedLine: string | null; timesWritten: string[] }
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
    if (body.saved === true && Array.isArray(body.blocks) && typeof body.title === "string") {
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
        },
        summary,
        remintedLine: typeof body.remintedLine === "string" ? body.remintedLine : null,
        timesWritten,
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
  return { kind: "failed" };
}
