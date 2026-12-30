import { Extension, Node, type AnyExtension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as DocNode } from "@tiptap/pm/model";
import { safeLinkUrl } from "@/lib/courses/weekBlocks/prose";
import { measurePage, pageRefusedBy, startHereFromEditor, type PageMeasure, type PageRefusal } from "@/lib/courses/weekEditor/coursePageDoc";
import type { EditorNode } from "@/lib/courses/weekEditor/proseDoc";
import { LIMIT_EVENT, LINK_KEY_EVENT, TOOLBAR_KEY_EVENT, VALUE_META } from "./proseSchema";

/**
 * WHAT A COURSE PAGE'S TEXT EDITOR MAY HOLD (Start here), AS ITS EXTENSIONS:
 * exactly a week's words (`./proseSchema.ts`: paragraphs with bold, italic
 * and a link `safeLinkUrl` keeps; lists of one line an item; a table of one
 * line a cell; code kept exactly) and ONE thing more, a heading of two levels
 * (Heading and Smaller heading), which starts a section. No quote, strike,
 * underline, inline code, rule or line break; no heading of any other level.
 * A heading's words are plain: a mark that reaches one (a key pressed, words
 * made a heading, a paste) is taken off in the same change
 * (`plainHeadingsPlugin`), so the page never shows what Save would drop.
 *
 * Nothing is turned into anything as it is typed or pasted: the editor is
 * made with its input and paste rules off (`StartHereWords`), so "## " stays
 * words.
 *
 * THE LIMITS: a change that takes the page past any of Start here's limits,
 * or a week's limits inside one part (`PAGE_CAPS`), is not taken, unless
 * nothing already past its limit grows. A change not taken is said to the
 * field round it (`LIMIT_EVENT`, its `detail` the `PageRefusal`). The words
 * put in from outside (`VALUE_META`) are always taken.
 *
 * WHERE THE MEMBER'S PAGE NAMES WHO READS REFLECTIONS (under the first
 * paragraph of a section that opens with a bold "Reflections"), a quiet line
 * for staff is drawn beside the words and is never part of them
 * (`reflectionsMark`).
 *
 * The editor's document leaves only through the course page's converter
 * (`startHereOut`, `startHereFromEditor`); never as HTML.
 */

/** Classes the member's Start here draws words with, so typed words read as they will. */
export type PageClasses = { list: string; link: string; code: string; heading: string; staffLine: string };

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
export function measurePageDoc(doc: DocNode): PageMeasure {
  return measurePage(startHereFromEditor(doc.toJSON() as EditorNode));
}

/** The plugin that stops the page taking more at a limit, and says which limit to `onRefused`. */
export function pageLimitPlugin(onRefused: (refusal: PageRefusal) => void = () => {}): Plugin {
  const seen = new WeakMap<DocNode, PageMeasure>();
  const measured = (doc: DocNode) => {
    let m = seen.get(doc);
    if (!m) {
      m = measurePageDoc(doc);
      seen.set(doc, m);
    }
    return m;
  };
  return new Plugin({
    key: new PluginKey("coursePageLimits"),
    filterTransaction(tr, state) {
      if (!tr.docChanged || tr.getMeta(VALUE_META)) return true;
      const refusal = pageRefusedBy(measured(state.doc), measured(tr.doc));
      if (refusal) onRefused(refusal);
      return refusal === null;
    },
  });
}

/**
 * The plugin that keeps a heading's words plain: after any change, every mark
 * inside a heading is taken off, and a mark waiting to be typed in one is
 * let go, in the same step of the history, so nothing is drawn that the
 * converter would drop (`startHereFromEditor` reads a heading as plain words).
 */
export function plainHeadingsPlugin(): Plugin {
  return new Plugin({
    key: new PluginKey("coursePagePlainHeadings"),
    appendTransaction(transactions, _before, state) {
      if (!transactions.some((tr) => tr.docChanged || tr.storedMarksSet)) return null;
      const tr = state.tr;
      // A heading stands only at the top of the page: never in a list, a table or code.
      state.doc.forEach((node, pos) => {
        if (node.type.name !== "heading") return;
        let marked = false;
        node.forEach((child) => {
          if (child.marks.length > 0) marked = true;
        });
        if (marked) tr.removeMark(pos + 1, pos + node.nodeSize - 1);
      });
      if (state.selection.$from.parent.type.name === "heading" && (state.storedMarks?.length ?? 0) > 0) tr.setStoredMarks([]);
      return tr.docChanged || tr.storedMarksSet ? tr : null;
    },
  });
}

/**
 * Where the quiet line about reflections goes: just after the first
 * paragraph, under a heading, whose first words are bold and open with
 * "Reflections" (as the member's page finds it, `reflectionsLineAt`). Null
 * when there is none.
 */
export function reflectionsLineEnd(doc: DocNode): number | null {
  let seenHeading = false;
  let at: number | null = null;
  doc.forEach((node, offset) => {
    if (at !== null) return;
    if (node.type.name === "heading") {
      seenHeading = true;
      return;
    }
    if (!seenHeading || node.type.name !== "paragraph") return;
    const first = node.firstChild;
    if (!first || !first.isText || !first.marks.some((mark) => mark.type.name === "bold")) return;
    if (/^reflections\b/i.test((first.text ?? "").trim())) at = offset + node.nodeSize;
  });
  return at;
}

/** The quiet staff line, drawn beside the words where the member's page names who reads reflections. Never part of the words. */
function reflectionsMark(words: string, className: string): Plugin {
  return new Plugin({
    key: new PluginKey("coursePageReflections"),
    props: {
      decorations(state) {
        const at = reflectionsLineEnd(state.doc);
        if (at === null) return null;
        const line = () => {
          const el = document.createElement("p");
          el.className = className;
          el.contentEditable = "false";
          el.textContent = words;
          return el;
        };
        return DecorationSet.create(state.doc, [Decoration.widget(at, line, { side: -1, key: "reflections", ignoreSelection: true })]);
      },
    },
  });
}

/** Every extension of a course page's one text editor. */
export function pageExtensions(classes: PageClasses, reflectionsWords: string): AnyExtension[] {
  return [
    StarterKit.configure({
      blockquote: false,
      code: false,
      heading: { levels: [2, 3], HTMLAttributes: { class: classes.heading } },
      horizontalRule: false,
      strike: false,
      underline: false,
      hardBreak: false,
      listItem: false,
      listKeymap: {},
      bulletList: { HTMLAttributes: { class: classes.list } },
      orderedList: { HTMLAttributes: { class: classes.list } },
      codeBlock: { HTMLAttributes: { class: classes.code } },
      link: {
        openOnClick: false,
        autolink: false,
        linkOnPaste: false,
        enableClickSelection: false,
        HTMLAttributes: { class: classes.link, rel: "noopener noreferrer", target: "_blank" },
        isAllowedUri: (url: string) => safeLinkUrl(url) !== null,
      },
    }),
    OneLineListItem,
    Table.configure({ resizable: false, renderWrapper: true, allowTableNodeSelection: false }),
    TableRow,
    TableHeader.extend({ content: "paragraph" }),
    TableCell.extend({ content: "paragraph" }),
    Extension.create({
      name: "coursePageKeys",
      priority: 1000,
      addKeyboardShortcuts() {
        const say = (name: string) => {
          this.editor.view.dom.dispatchEvent(new CustomEvent(name, { bubbles: true }));
          return true;
        };
        return {
          "Mod-k": () => say(LINK_KEY_EVENT),
          "Alt-F10": () => say(TOOLBAR_KEY_EVENT),
          // No key starts a block of code; one pasted is kept.
          "Mod-Alt-c": () => true,
        };
      },
      addProseMirrorPlugins() {
        const editor = this.editor;
        return [
          pageLimitPlugin((refusal) => {
            const dom = editor.isDestroyed ? null : (editor.view?.dom as HTMLElement | undefined);
            if (dom && typeof dom.dispatchEvent === "function") dom.dispatchEvent(new CustomEvent(LIMIT_EVENT, { bubbles: true, detail: refusal }));
          }),
          reflectionsMark(reflectionsWords, classes.staffLine),
          plainHeadingsPlugin(),
        ];
      },
    }),
  ];
}
