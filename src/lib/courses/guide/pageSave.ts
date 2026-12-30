import { fingerprintOf } from "../weekEdit/model";
import { oneLine, sanitizeProse, sanitizeRuns } from "../weekBlocks/prose";
import { GUIDE_LIMITS as L } from "./limits";
import {
  glossaryProblems,
  sanitizeGlossary,
  sanitizeStartHere,
  startHereProblems,
  type GlossaryDoc,
  type GuideDocName,
  type GuideSection,
  type StartHereDoc,
} from "./model";

/**
 * SAVING START HERE OR THE GLOSSARY FROM THE EDITOR, IN PLACE: what the save
 * route (`PUT /api/courses/runs/[runId]/guide/[doc]/save`) reads from a
 * request and checks before it writes. Pure.
 *
 *  - `guidePageMark`: the mark of a page as stored (or of no page), which the
 *    editor opens on and sends back with its Save. A Save whose mark is not
 *    the stored page's is refused: somebody changed it since.
 *  - `readSentPage`: the page as sent, read as the store reads it but with
 *    nothing cut, its title the stored one (the editor never offers it), so
 *    the check can say what is over a limit rather than lose it.
 *  - `pageProblems`: the model's own check, then that the sanitiser keeps the
 *    page exactly: what is stored is the sanitiser's, never the request's.
 */

/** The most a Save's request can be, in characters: twice the most one page can be stored as. */
export const MAX_PAGE_SAVE_CHARS = 2 * L.storedChars;

/** No cut: the check says what is over a limit. */
const NO_CUT = Number.MAX_SAFE_INTEGER;

export const PAGE_SAVE_WORDS = {
  body: "Send the page as JSON: its words, and the mark of the page as you opened it.",
  tooBig: (max: number) => `That’s more than one page can hold: a save can be at most ${max} characters.`,
  notKept: "Some of what was sent can’t be stored as it is. Open the page again and make the change once more.",
  /** Start here with no words: a Save never empties a page. */
  empty: "Start here has no words yet: write something before you save.",
  destroying: "This run is being destroyed and can’t be edited.",
  /** The intake's lead, saving the Glossary before its own form exists: an admin loads it for now. */
  glossaryByAdmin: "Not saved: only an admin can save the Glossary for now. An admin loads it on the Weeks tab.",
} as const;

/**
 * WHO MAY SAVE WHICH PAGE besides an admin: the intake's lead saves Start
 * here, typed in the editor. The Glossary has no form in the editor yet, so
 * for now only an admin saves it (through the Weeks tab's loader); its form
 * lifts this, here and nowhere else.
 */
export function leadSavesPage(doc: GuideDocName): boolean {
  return doc === "start-here";
}

/** The page as a page names it. */
export const PAGE_NAME: Record<GuideDocName, string> = { "start-here": "Start here", glossary: "The Glossary" };

/** The mark of a page as stored, read through its sanitiser (so the keys beside it are not in it), or of no page. */
export function guidePageMark(doc: StartHereDoc | GlossaryDoc | null): string {
  return fingerprintOf(doc);
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
}

/** A heading's words as one line, nothing cut. */
function headingOf(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
}

/** Start here as sent: the opening, the sections (a heading with no words kept, for the check to name) and the credit line. */
function sentStartHere(raw: Record<string, unknown>, title: string): StartHereDoc {
  const sections: GuideSection[] = (Array.isArray(raw.sections) ? raw.sections : []).map((value) => {
    const section = asRecord(value) ?? {};
    return { heading: headingOf(section.heading), level: section.level === 3 ? 3 : 2, body: sanitizeProse(section.body, NO_CUT) };
  });
  return { title, lead: sanitizeProse(raw.lead, NO_CUT), sections, credit: sanitizeRuns(raw.credit, NO_CUT) };
}

/** The Glossary as sent: the opening, the two column headings, each term and its definition, and what comes after. */
function sentGlossary(raw: Record<string, unknown>, title: string): GlossaryDoc {
  const columns = Array.isArray(raw.columns) ? raw.columns : [];
  return {
    title,
    lead: sanitizeProse(raw.lead, NO_CUT),
    columns: [oneLine(columns[0], NO_CUT), oneLine(columns[1], NO_CUT)],
    terms: (Array.isArray(raw.terms) ? raw.terms : []).map((value) => {
      const entry = asRecord(value) ?? {};
      return { term: sanitizeRuns(entry.term, NO_CUT), definition: sanitizeRuns(entry.definition, NO_CUT) };
    }),
    after: sanitizeProse(raw.after, NO_CUT),
  };
}

export type SentPage = { mark: string; doc: StartHereDoc | GlossaryDoc };

/**
 * A Save's request, read: the mark it was opened on and the page, with the
 * stored title. `{ error }` for a request that is not one.
 */
export function readSentPage(raw: unknown, doc: GuideDocName, title: string): SentPage | { error: string } {
  const body = asRecord(raw);
  const page = asRecord(body?.page);
  if (!body || typeof body.mark !== "string" || body.mark === "" || !page) return { error: PAGE_SAVE_WORDS.body };
  return { mark: body.mark, doc: doc === "start-here" ? sentStartHere(page, title) : sentGlossary(page, title) };
}

/**
 * What stops a page being stored, each in a sentence, or `[]`: the model's
 * own check, and then that the sanitiser keeps the page exactly, so what is
 * stored is the sanitiser's and nothing in it is cut on the way.
 */
export function pageProblems(doc: GuideDocName, page: StartHereDoc | GlossaryDoc): string[] {
  if (doc === "start-here" && (page as StartHereDoc).lead.length === 0 && (page as StartHereDoc).sections.length === 0) return [PAGE_SAVE_WORDS.empty];
  const problems = doc === "start-here" ? startHereProblems(page as StartHereDoc) : glossaryProblems(page as GlossaryDoc);
  if (problems.length > 0) return problems;
  const kept = doc === "start-here" ? sanitizeStartHere(page) : sanitizeGlossary(page);
  return JSON.stringify(kept) === JSON.stringify(page) ? [] : [PAGE_SAVE_WORDS.notKept];
}

/** The page as it is stored: the sanitiser's, which `pageProblems` has held equal to what was sent. */
export function storedPageOf(doc: GuideDocName, page: StartHereDoc | GlossaryDoc): StartHereDoc | GlossaryDoc | null {
  return doc === "start-here" ? sanitizeStartHere(page) : sanitizeGlossary(page);
}
