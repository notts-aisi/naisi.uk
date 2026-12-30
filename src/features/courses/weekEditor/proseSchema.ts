import { Extension, Node, type AnyExtension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as DocNode } from "@tiptap/pm/model";
import { safeLinkUrl } from "@/lib/courses/weekBlocks/prose";
import {
  capsFor,
  measureProse,
  measureRuns,
  proseFromEditor,
  refusedBy,
  runsFromEditor,
  type EditorNode,
  type ProseMeasure,
  type Refusal,
} from "@/lib/courses/weekEditor/proseDoc";

/**
 * WHAT THE WEEK EDITOR'S TEXT EDITOR MAY HOLD, AS ITS EXTENSIONS: exactly a
 * week's words and nothing more, so nothing typed or pasted can take a shape
 * the week cannot store.
 *
 *  - Paragraphs, with bold, italic and a link (an address `safeLinkUrl`
 *    keeps, never one it refuses, typed, pasted or set). No heading, quote,
 *    strike, underline, inline code, rule or line break.
 *  - Lists of one line an item, when the field holds lists; a table of one
 *    line a cell, when it holds a table; code kept exactly, in any field of
 *    paragraphs. No press or key starts a block of code; one pasted (from a
 *    code editor, or a page's code) comes in as a block of code, kept
 *    exactly, which a week's words can hold.
 *  - A one-line field (`line`) holds one paragraph and takes no Enter.
 *
 * Nothing is turned into anything as it is typed or pasted (no Markdown
 * shortcuts and no address made a link by itself): the editor is made with
 * its input and paste rules off (`ProseSlot`).
 *
 * The limits: a change that takes the words past any limit of the field
 * (`capsFor`) is not taken, unless nothing already past its limit grows, so
 * the field stops taking more at a limit and words can always be cut. A
 * change not taken is said to the slot round the field (`LIMIT_EVENT`, its
 * `detail` the `Refusal`), which says so in words at that moment; what was
 * there stays as it was. The words put in from outside (`VALUE_META`) are
 * always taken.
 *
 * The editor's document leaves only through `proseFromEditor` and
 * `runsFromEditor`; never as HTML.
 */

/**
 * The shape of a field: one line, or paragraphs with lists and a table where
 * it holds them; `offersLists` is whether its toolbar offers lists (a field
 * can hold a stored list it does not offer, and then no key makes one).
 */
export type ProseShape = { line: boolean; lists: boolean; table: boolean; offersLists: boolean };

/** Classes the member's page draws words with, so typed words read as they will. */
export type ProseClasses = { list: string; link: string; code: string };

/**
 * The keys the field answers beyond the marks' (Ctrl or Cmd and K for the
 * link, Alt and F10 for the toolbar) are said to the component as events on
 * the field, which bubble to the slot round it.
 */
export const LINK_KEY_EVENT = "week-editor-link-key";
export const TOOLBAR_KEY_EVENT = "week-editor-toolbar-key";
/** A change the field did not take, said to the slot round it: its `detail` is the `Refusal`. */
export const LIMIT_EVENT = "week-editor-limit";

/** A change marked with this is the stored words put in from outside: always taken. */
export const VALUE_META = "weekEditorValue";

/** A text's document node for a one-line field: one paragraph. */
const OneLineDoc = Node.create({ name: "doc", topNode: true, content: "paragraph" });

/** A list item of one line: what a week's list holds. Enter makes the next item; Shift-Tab takes it out of the list. */
const OneLineListItem = Node.create({
  name: "listItem",
  content: "paragraph",
  defining: true,
  parseHTML() {
    return [{ tag: "li" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["li", HTMLAttributes, 0];
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => this.editor.commands.splitListItem(this.name),
      "Shift-Tab": () => this.editor.commands.liftListItem(this.name),
    };
  },
});

/** How much of each limit a document uses. */
export function measureDoc(doc: DocNode, line: boolean): ProseMeasure {
  const json = doc.toJSON() as EditorNode;
  return line ? measureRuns(runsFromEditor(json)) : measureProse(proseFromEditor(json));
}

/**
 * The plugin that stops a field taking more at a limit, and says which limit
 * to `onRefused` (the field's slot, through `LIMIT_EVENT`, once the field is
 * drawn).
 */
export function limitPlugin(cap: number, line: boolean, onRefused: (refusal: Refusal) => void = () => {}): Plugin {
  const caps = capsFor(cap);
  const seen = new WeakMap<DocNode, ProseMeasure>();
  const measured = (doc: DocNode) => {
    let m = seen.get(doc);
    if (!m) {
      m = measureDoc(doc, line);
      seen.set(doc, m);
    }
    return m;
  };
  return new Plugin({
    key: new PluginKey("weekEditorLimits"),
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta(VALUE_META)) return true;
      const refusal = refusedBy(measured(state.doc), measured(tr.doc), caps);
      if (refusal) onRefused(refusal);
      return refusal === null;
    },
  });
}

/** Every extension of one field, for its shape, its limit and its classes. */
export function proseExtensions(shape: ProseShape, cap: number, classes: ProseClasses): AnyExtension[] {
  const lists = !shape.line && shape.lists;
  const table = !shape.line && shape.table;
  const extensions: AnyExtension[] = [
    StarterKit.configure({
      ...(shape.line ? { document: false as const, trailingNode: false as const } : {}),
      blockquote: false,
      code: false,
      heading: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      hardBreak: false,
      listItem: false,
      listKeymap: lists ? {} : false,
      bulletList: lists ? { HTMLAttributes: { class: classes.list } } : false,
      orderedList: lists ? { HTMLAttributes: { class: classes.list } } : false,
      codeBlock: shape.line ? false : { HTMLAttributes: { class: classes.code } },
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        enableClickSelection: false,
        HTMLAttributes: { class: classes.link, rel: "noopener noreferrer", target: "_blank" },
        isAllowedUri: (url: string) => safeLinkUrl(url) !== null,
      },
    }),
    Extension.create({
      name: "weekEditorKeys",
      priority: 1000,
      addKeyboardShortcuts() {
        const say = (name: string) => {
          this.editor.view.dom.dispatchEvent(new CustomEvent(name, { bubbles: true }));
          return true;
        };
        return {
          "Mod-k": () => say(LINK_KEY_EVENT),
          "Alt-F10": () => say(TOOLBAR_KEY_EVENT),
          // No key starts a block of code; one pasted is kept (see above).
          "Mod-Alt-c": () => true,
          // No key makes a list where the toolbar offers none.
          ...(shape.offersLists ? {} : { "Mod-Shift-8": () => true, "Mod-Shift-7": () => true }),
          ...(shape.line ? { Enter: () => true, "Shift-Enter": () => true } : {}),
        };
      },
      addProseMirrorPlugins() {
        const editor = this.editor;
        return [
          limitPlugin(cap, shape.line, (refusal) => {
            const dom = editor.isDestroyed ? null : (editor.view?.dom as HTMLElement | undefined);
            if (dom && typeof dom.dispatchEvent === "function") dom.dispatchEvent(new CustomEvent(LIMIT_EVENT, { bubbles: true, detail: refusal }));
          }),
        ];
      },
    }),
  ];
  if (shape.line) extensions.push(OneLineDoc);
  if (lists) extensions.push(OneLineListItem);
  if (table) {
    extensions.push(
      Table.configure({ resizable: false, renderWrapper: true, allowTableNodeSelection: false }),
      TableRow,
      TableHeader.extend({ content: "paragraph" }),
      TableCell.extend({ content: "paragraph" }),
    );
  }
  return extensions;
}
