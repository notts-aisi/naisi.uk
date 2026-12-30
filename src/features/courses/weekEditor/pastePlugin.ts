import { Extension } from "@tiptap/react";
import { closeHistory } from "@tiptap/pm/history";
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
 *    (paste as plain words), is left to the editor: typed as words. So is
 *    a copy from a text editor (`FROM_AN_EDITOR`), read by the field's own
 *    schema as before.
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
 * own document). Words copied inside the week editor, or from another of the
 * site's editors, are left to the editor: its schema holds only what the
 * field holds, it keeps the open ends of what was copied, and they come from
 * no document, so there is nothing to say about them.
 */
const FROM_AN_EDITOR = /\sdata-pm-slice=/;

/** A paste carrying HTML, said to the slot round the field. */
export const PASTE_EVENT = "week-editor-paste";

/** What the slot is told: the clipboard's HTML, to read. */
export type PasteDetail = { html: string };

/** The extension that hands a paste with HTML to the slot. Shift held (paste as plain words) leaves it to the editor. */
export function pasteExtension() {
  return Extension.create({
    name: "weekEditorPaste",
    priority: 1001,
    addProseMirrorPlugins() {
      let plain = false;
      return [
        new Plugin({
          key: new PluginKey("weekEditorPaste"),
          props: {
            handleKeyDown(_view, event) {
              plain = event.shiftKey;
              return false;
            },
            handleDOMEvents: {
              keyup(_view, event) {
                plain = event.shiftKey;
                return false;
              },
            },
            handlePaste(view, event) {
              if (plain) return false;
              const html = event.clipboardData?.getData("text/html") ?? "";
              if (!html.trim() || FROM_AN_EDITOR.test(html)) return false;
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
