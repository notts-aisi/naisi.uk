import { Extension } from "@tiptap/react";
import { closeHistory, isHistoryTransaction } from "@tiptap/pm/history";
import { Slice, type Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorNode } from "@/lib/courses/weekEditor/proseDoc";

/**
 * A PASTE WITH FORMATTING, IN A WEEK'S WORDS: the one place the week
 * editor's text editor takes a clipboard's HTML, and what it does with the
 * words that come of it.
 *
 *  - `pasteExtension()`: when a paste carries HTML (a Google Doc, Word, a
 *    web page), the editor's own reading of it is set aside and the HTML is
 *    said to the slot round the field (`PASTE_EVENT`, its `detail` the
 *    `{ html }`), which reads it into a week's words (`pasteDoc.ts`) and puts
 *    them in. The slot takes the paste by calling `preventDefault` on the
 *    event. A paste of plain words (no HTML), or one made with Shift held
 *    (paste as plain words; Shift+Insert is a paste like any other), is
 *    left to the editor: typed as words. So are three pastes the editor
 *    has its own way with, exactly as before: a copy from a text editor
 *    built the same way (`FROM_AN_EDITOR`), read by the field's own schema;
 *    code copied from a code editor (`FROM_A_CODE_EDITOR`), which the
 *    editor's code block takes as one block of code, kept exactly; and
 *    cells copied from a spreadsheet or a table and pasted while the cursor
 *    is in a table's cell (`CELLS`), which the table spreads across its
 *    cells.
 *  - Ctrl or Cmd+Z is said to the slot first (`PASTE_UNDO_EVENT`): while
 *    the line after a paste that made new texts is up, the slot takes it
 *    and does what the line's Undo does, once; otherwise it is the editor's
 *    own undo. And once such a paste is taken back whole, a redo that would
 *    bring back its words without the texts it made is not taken
 *    (`refusingRedoTo`, held in the plugin's own state until the next change
 *    that is not an undo or a redo).
 *  - `pastedSlice(schema, doc)`: the converter's document (`proseToEditor` /
 *    `runsToEditor`) as the piece put in where the cursor is: a first and a
 *    last paragraph join the words they land beside.
 *  - `pasteInto(state, slice)`: the change that puts it in, a step of its
 *    own in the editor's history, so Undo takes back the paste and nothing
 *    typed before it.
 *
 * NEVER MARKUP IN. The HTML only ever reaches `readPastedHtml`, which hands
 * back a week's words; the editor is handed the converter's own document of
 * them, never a string.
 */

/**
 * The mark a text editor of this kind puts on what it copies (a slice of its
 * own document): the week editor itself, the site's other editors, and any
 * text editor built the same way. Left to the editor: its schema holds only
 * what the field holds and checks every link, and it keeps the open ends of
 * what was copied. Nothing is said about such a copy.
 */
const FROM_AN_EDITOR = /\sdata-pm-slice=/;

/**
 * The clipboard type a code editor (VS Code, and the editors built on it)
 * writes beside its words, naming the code's language. The editor's own code
 * block makes one block of code of the plain words, every space kept.
 */
const FROM_A_CODE_EDITOR = "vscode-editor-data";

/**
 * Whether a code editor's mark names a language the way the editor's own
 * code block reads it (JSON with a `mode`), so that block takes the paste.
 * Anything else written under that type (by a page's own copy, say) is not
 * a code editor's copy: the code block's reading of it would throw, so the
 * paste is read like any other.
 */
function namesALanguage(mark: string): boolean {
  try {
    const data: unknown = JSON.parse(mark);
    return typeof data === "object" && data !== null && typeof (data as { mode?: unknown }).mode === "string" && (data as { mode: string }).mode !== "";
  } catch {
    return false;
  }
}

/** A table's cell in the HTML: cells pasted into a table's cell are the table's own to spread across its cells. */
const CELLS = /<t[dh][\s>/]/i;

/** A paste carrying HTML, said to the slot round the field. */
export const PASTE_EVENT = "week-editor-paste";

/** What the slot is told: the clipboard's HTML, to read. */
export type PasteDetail = { html: string };

/** Ctrl or Cmd+Z in the field, said to the slot round it: the slot takes it (by `preventDefault`) to undo a paste whole. */
export const PASTE_UNDO_EVENT = "week-editor-paste-undo";

type EditorDoc = EditorState["doc"];

const PASTE_KEY = new PluginKey<EditorDoc | null>("weekEditorPaste");

/**
 * The change that tells the field a paste has been taken back whole: no
 * redo may put back `doc` (its words just after that paste) until the next
 * change that is not an undo or a redo. It changes no words and is not a
 * step in the history.
 */
export function refusingRedoTo(state: EditorState, doc: EditorDoc): Transaction {
  return state.tr.setMeta(PASTE_KEY, doc).setMeta("addToHistory", false);
}

/**
 * Whether a change is the editor's own undo taking the field's words back to
 * `before` (its document just before a paste that made new texts): the
 * browser's Edit menu, or the undo command. Only that takes the paste back
 * whole. Any other change that happens to leave the same words (everything
 * chosen and deleted, a cut, a paste over exactly the pasted words) is an
 * edit like any other, and the new texts stay.
 */
export function undoesPaste(tr: Transaction, doc: EditorDoc, before: EditorDoc): boolean {
  return isHistoryTransaction(tr) && doc.eq(before);
}

/** Ctrl or Cmd and Z, with no Shift or Alt: undo, as the editor's own keys have it. */
function undoKey(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z";
}

/** Shift held for a paste of plain words; Shift+Insert is a paste, not that. */
function asPlainWords(event: KeyboardEvent): boolean {
  return event.shiftKey && event.key !== "Insert";
}

/** The extension that hands a paste with HTML to the slot. Shift held (paste as plain words) leaves it to the editor. */
export function pasteExtension() {
  return Extension.create({
    name: "weekEditorPaste",
    priority: 1001,
    addProseMirrorPlugins() {
      let plain = false;
      return [
        new Plugin<EditorDoc | null>({
          key: PASTE_KEY,
          state: {
            init: (): EditorDoc | null => null,
            apply(tr, redoTo: EditorDoc | null): EditorDoc | null {
              const told = tr.getMeta(PASTE_KEY) as EditorDoc | undefined;
              if (told !== undefined) return told;
              return tr.docChanged && !isHistoryTransaction(tr) ? null : redoTo;
            },
          },
          // A redo that would put back only the words of a paste taken back whole is not taken: it would be half a paste.
          filterTransaction(tr, state) {
            const redoTo = PASTE_KEY.getState(state);
            return !(redoTo && tr.docChanged && isHistoryTransaction(tr) && tr.doc.eq(redoTo));
          },
          props: {
            handleKeyDown(view, event) {
              plain = asPlainWords(event);
              if (!undoKey(event)) return false;
              const asked = new CustomEvent(PASTE_UNDO_EVENT, { bubbles: true, cancelable: true });
              view.dom.dispatchEvent(asked);
              return asked.defaultPrevented;
            },
            handleDOMEvents: {
              keyup(_view, event) {
                plain = asPlainWords(event);
                return false;
              },
            },
            handlePaste(view, event) {
              if (plain) return false;
              const html = event.clipboardData?.getData("text/html") ?? "";
              if (!html.trim() || FROM_AN_EDITOR.test(html)) return false;
              if (namesALanguage(event.clipboardData?.getData(FROM_A_CODE_EDITOR) ?? "")) return false;
              if (CELLS.test(html) && inTableCell(view.state)) return false;
              const said = new CustomEvent<PasteDetail>(PASTE_EVENT, { bubbles: true, cancelable: true, detail: { html } });
              view.dom.dispatchEvent(said);
              return said.defaultPrevented;
            },
          },
        }),
      ];
    },
  });
}

/** The converter's document as the piece a paste puts in: a first and a last paragraph join the words beside them. */
export function pastedSlice(schema: Schema, doc: EditorNode): Slice {
  const content = schema.nodeFromJSON(doc).content;
  const openStart = content.firstChild?.type.name === "paragraph" ? 1 : 0;
  const openEnd = content.lastChild?.type.name === "paragraph" ? 1 : 0;
  return new Slice(content, openStart, openEnd);
}

/** The change a paste makes: the piece where the cursor is (or the chosen words taken away), a step of its own in the history. */
export function pasteInto(state: EditorState, slice: Slice | null): Transaction {
  const tr = slice ? state.tr.replaceSelection(slice) : state.tr.deleteSelection();
  return closeHistory(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
}

/** Whether the cursor is in a table's cell, where words are one line. */
export function inTableCell(state: EditorState): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const name = $from.node(depth).type.name;
    if (name === "tableCell" || name === "tableHeader") return true;
  }
  return false;
}
