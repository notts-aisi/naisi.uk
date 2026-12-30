"use client";

import { useEffect, useId, useMemo, useRef, useState, type FocusEvent } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { CalmNotice, NearLimit } from "@/components/ui/EditorParts";
import EditorLinkPopover from "@/components/ui/EditorLinkPopover";
import EditorToolbar, { EditorToolMenu, type EditorTool } from "@/components/ui/EditorToolbar";
import Prose, { Runs } from "@/features/courses/weekBlocks/Prose";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { safeLinkUrl, type Prose as ProseData, type Run } from "@/lib/courses/weekBlocks/prose";
import {
  capOf,
  charsOf,
  limitIsNear,
  proseHolds,
  proseOut,
  proseToEditor,
  runsOut,
  runsToEditor,
  whyNotALink,
  type EditorNode,
  type Refusal,
} from "@/lib/courses/weekEditor/proseDoc";
import { pasteRoomOf, pasteWordsTaken, planPaste, readPastedHtml, splitIntoTexts } from "@/lib/courses/weekEditor/pasteDoc";
import type { PasteSplit } from "@/lib/courses/weekEditor/pasteDoc";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { PASTE_WORDS } from "@/lib/courses/weekEditor/words/paste";
import { FIELD_WORDS, LIMIT_WORDS, LINK_WORDS, TABLE_WORDS, TOOLBAR_WORDS } from "@/lib/courses/weekEditor/words/text";
import { clearPasted, markPasted } from "./pastedTogether";
import type { Node as EditorDoc } from "@tiptap/pm/model";
import { inTableCell, PASTE_EVENT, PASTE_UNDO_EVENT, pasteExtension, pastedSlice, pasteInto, refusingRedoTo, undoesPaste, type PasteDetail } from "./pastePlugin";
import { LIMIT_EVENT, LINK_KEY_EVENT, proseExtensions, TOOLBAR_KEY_EVENT, VALUE_META, type ProseClasses } from "./proseSchema";
import styles from "./ProseSlot.module.css";
import pasteStyles from "./paste.module.css";

/** The member page's classes, so words typed read as they will be read. */
const CLASSES: ProseClasses = { list: blockStyles.list, link: blockStyles.inlineLink, code: blockStyles.code };

/**
 * The typed field's attributes: its name, whether it is one line, its class,
 * what it asks for (only while it is empty, so it is never read over words),
 * and the lines that describe it (a limit near, a change not taken).
 */
function attributesOf(label: string, line: boolean, className: string | undefined, asks: string | undefined, describedBy: string): Record<string, string> {
  const words = line ? `${className ?? ""} ${styles.words} ${styles.lineWords}` : `${className ?? blockStyles.body} ${styles.words}`;
  const attributes: Record<string, string> = {
    role: "textbox",
    "aria-label": label,
    "aria-multiline": line ? "false" : "true",
    "aria-describedby": describedBy,
    class: words.trim(),
  };
  if (asks) attributes["aria-placeholder"] = asks;
  return attributes;
}

/** A minute: how long the line after a paste stays when nothing else takes it away. */
const NOTICE_STAYS_MS = 60_000;

/**
 * The line after a paste that brought more than words: its words, the way
 * to put the page back as it was before the paste (none when the paste
 * changed nothing), and the week's blocks as they stood just after it (set
 * on the first drawing after the paste), so any later change takes it away.
 */
type PasteNotice = { words: string; undo: (() => void) | null; blocks: readonly WeekBlock[] | null | undefined };

/**
 * A paste that made new texts, while its line is up: the field's document
 * just before it, the blocks it left, and the way to put the week's blocks
 * back as they were (the field's words are taken back by its own history).
 */
type PastedTexts = { before: EditorDoc; blocks: readonly WeekBlock[]; putBack: () => void };

/** What the field says when it did not take a change: the limit, in the reader of weeks' words. */
export function refusalWords(refusal: Refusal): string {
  return LIMIT_WORDS[refusal.limit](refusal.count, refusal.max);
}

/** Why an address was not set as a link, in a line. */
export function linkRefusalWords(raw: string): string {
  const why = whyNotALink(raw);
  return why === "long" ? LINK_WORDS.tooLong : why === "other" ? LINK_WORDS.cannotLink : LINK_WORDS.notALink;
}

/**
 * WORDS WITH MARKS, TYPED WHERE THEY STAND: a text's words, a section's
 * framing, a reading's note. Drawn with the member page's own classes, so
 * they read as a participant will read them, and typed in place: click the
 * words and type. Bold, italic and a link (and the two lists and a table
 * where the field holds them) come from the text toolbar over the words
 * while they are being typed, or the keyboard (Ctrl or Cmd with B, I and K;
 * Alt and F10 to reach the toolbar). Every caller hands it the words, the
 * way to hand back what is typed, and whether anything can be typed.
 *
 * Props (unchanged from the drawing it replaces):
 *  - `value` and `onChange(next)`: the words as the store holds them, and
 *    the way to hand back the words as typed (the store's `setBlock`). With
 *    `line`, one line of `Run`s (a reading's note); without, `Prose`.
 *  - `label`: its name to assistive technology.
 *  - `readOnly`: somebody else holds the week, or a Save is on its way:
 *    it reads, and cannot be typed in.
 *  - `max`: the most it holds, in characters (none: the week's own limit
 *    for its shape). It says how near it is before it gets there; a change
 *    that would go past this or any other limit of a week's words (a paste,
 *    a press, a key) is not taken, and the field says so at that moment, in
 *    a line tied to it, with what was there left as it was.
 *  - `placeholder`: what to write, shown when nothing is.
 *  - `holds`: what the field may hold beyond paragraphs and marks: `lists`,
 *    `table` (never with `line`). Words already stored in a shape the field
 *    does not hold are kept exactly; the toolbar offers only what it holds.
 *  - `className`: the class of the words' box, the member page's `body`
 *    when none is given (`lede` for Why this week).
 *  - `paste` (added; none by default, never with `line`): a Text's own words
 *    hand it, so a paste from a document splits at each heading into a new
 *    Text straight after this one (`PasteSplit`). Without it a pasted
 *    heading is kept as bold words.
 *
 * PASTING FROM A DOCUMENT: a paste carrying HTML (a Google Doc, Word, a web
 * page) is read into a week's words (`src/lib/courses/weekEditor/pasteDoc.ts`)
 * and put in through the converter's document; what it kept and left out is
 * said in one calm line under the field, with Undo, which goes after the
 * next change or a minute (never while it has the focus). Ctrl or Cmd+Z
 * straight after a paste that made new texts does what Undo does, once, and
 * no redo then brings back half of it. What the line counts is counted again
 * from the field's own words once the editor has taken the paste. A paste no
 * field could hold, or one with nothing a week's words can hold, puts
 * nothing in and says so in the line for what was not taken. Nothing is
 * stored until Save. A paste of plain words is typed as words, with no line.
 *
 * NEVER HTML. What is typed leaves through the converter
 * (`src/lib/courses/weekEditor/proseDoc.ts`) and the reader of weeks
 * (`proseOut`, `runsOut`), and is handed to `onChange` only when the words
 * changed. Words handed in from outside (a Save's answer, the week opened
 * again) replace what is in the field only when they differ from what it
 * last handed back, so typing never jumps.
 *
 * Before the page is live (and on the server) it draws the words as the
 * member's page does, read only. Nothing written, read only, draws nothing,
 * as the member's page draws nothing for no words.
 */
export default function ProseSlot(
  props: {
    label: string;
    readOnly: boolean;
    max?: number;
    placeholder?: string;
    className?: string;
  } & (
    | { line?: false; value: ProseData; onChange: (next: ProseData) => void; holds?: { lists?: boolean; table?: boolean }; paste?: PasteSplit | null }
    | { line: true; value: Run[]; onChange: (next: Run[]) => void; holds?: never; paste?: never }
  ),
) {
  const { label, readOnly, max, placeholder, className, value } = props;
  const line = props.line === true;
  const cap = capOf(line, max);
  const offersLists = !line && Boolean(props.holds?.lists);
  const offersTable = !line && Boolean(props.holds?.table);
  // What the stored words hold that the field does not offer: it only ever grows while the field is drawn, so
  // taking out the last stored list or table never rebuilds the editor mid-typing; words put in from outside
  // that hold more widen it (what is typed can never hold more than the editor already does).
  const [held, setHeld] = useState(() => (line ? { lists: false, table: false } : proseHolds(value as ProseData)));
  const holdsNow = line ? held : proseHolds(value as ProseData);
  if ((holdsNow.lists && !held.lists) || (holdsNow.table && !held.table)) setHeld({ lists: held.lists || holdsNow.lists, table: held.table || holdsNow.table });
  const lists = offersLists || held.lists || holdsNow.lists;
  const table = offersTable || held.table || holdsNow.table;
  const valueKey = JSON.stringify(value);
  const chars = charsOf(value, line);

  const sent = useRef(valueKey);
  const slotRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [link, setLink] = useState<{ address: string; existing: boolean; refused: string | null } | null>(null);
  const [tableMenu, setTableMenu] = useState(false);
  const [notTaken, setNotTaken] = useState<string | null>(null);
  const [notice, setNotice] = useState<PasteNotice | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const heldBack = useRef<{ body: ProseData | null } | null>(null);
  // Ctrl or Cmd+Z straight after a paste that made new texts takes the whole paste back, as the line's Undo does, once.
  const pasteUndo = useRef<(() => void) | null>(null);
  const pastedTexts = useRef<PastedTexts | null>(null);
  const blocksNow = useRef<readonly WeekBlock[] | null>(null);
  const split = props.line ? null : (props.paste ?? null);
  // The line after a paste goes with the next change to the week: its blocks are not the ones the paste left.
  if (notice && split) {
    if (notice.blocks === undefined) setNotice({ ...notice, blocks: split.blocks });
    else if (notice.blocks !== split.blocks) setNotice(null);
  }
  const linkId = useId();
  const linesId = useId();
  const nearId = `${linesId}-near`;
  const notTakenId = `${linesId}-not-taken`;
  const describedBy = `${nearId} ${notTakenId}`;

  const extensions = useMemo(() => [...proseExtensions({ line, lists, table, offersLists }, cap, CLASSES), pasteExtension()], [line, lists, table, offersLists, cap]);

  const editor = useEditor(
    {
      extensions,
      content: line ? runsToEditor(value as Run[]) : proseToEditor(value as ProseData),
      editable: !readOnly,
      immediatelyRender: false,
      enableInputRules: false,
      enablePasteRules: false,
      editorProps: { attributes: attributesOf(label, line, className, value.length === 0 ? placeholder : undefined, describedBy) },
      onUpdate: ({ editor: typed, transaction }) => {
        // A change was taken: the line about the last one not taken has done its work, and so has the line after a paste.
        setNotTaken(null);
        setNotice(null);
        const doc = typed.getJSON() as EditorNode;
        const next = props.line ? runsOut(doc, cap) : proseOut(doc, cap);
        const key = JSON.stringify(next);
        // Any change ends the paste's own undo. The editor's own undo taking the field's words back to just before a
        // paste that made new texts (the browser's Edit menu) takes the texts away too, as the line's Undo does; any
        // other change that leaves the same words (everything chosen and deleted, a cut) is an edit, and they stay.
        const pasted = pastedTexts.current;
        pastedTexts.current = null;
        pasteUndo.current = null;
        if (pasted && pasted.blocks === blocksNow.current && undoesPaste(transaction, typed.state.doc, pasted.before)) {
          sent.current = key;
          pasted.putBack();
          return;
        }
        if (key === sent.current) return;
        sent.current = key;
        // A paste that splits at headings hands these words to the store itself, with the Texts it makes.
        if (heldBack.current) {
          heldBack.current.body = next as ProseData;
          return;
        }
        if (props.line) props.onChange(next as Run[]);
        else props.onChange(next as ProseData);
      },
    },
    [extensions],
  );

  const at = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            link: e.isActive("link"),
            bulletList: e.isActive("bulletList"),
            orderedList: e.isActive("orderedList"),
            table: e.isActive("table"),
            chosen: !e.state.selection.empty,
            empty: e.isEmpty,
          }
        : null,
  });

  // Words handed in from outside replace the field's only when they are not what it last handed back.
  useEffect(() => {
    if (!editor || editor.isDestroyed || valueKey === sent.current) return;
    sent.current = valueKey;
    setNotice(null);
    editor
      .chain()
      .setMeta(VALUE_META, true)
      .setMeta("addToHistory", false)
      .setContent(line ? runsToEditor(value as Run[]) : proseToEditor(value as ProseData), { emitUpdate: false })
      .run();
  }, [editor, valueKey, value, line]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  // The blocks as drawn, for the field's own Undo to tell whether anything has changed them since a paste.
  useEffect(() => {
    blocksNow.current = split?.blocks ?? null;
  });
  // The line gone (any change, a minute, Undo): the paste's own undo goes with it.
  useEffect(() => {
    if (notice) return;
    pastedTexts.current = null;
    pasteUndo.current = null;
  }, [notice]);

  // The line after a paste goes by itself after a minute, never while it has the focus.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setInterval(() => {
      if (noticeRef.current?.contains(document.activeElement)) return;
      setNotice(null);
    }, NOTICE_STAYS_MS);
    return () => window.clearInterval(timer);
  }, [notice]);

  const asks = at?.empty ?? value.length === 0 ? placeholder : undefined;
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setOptions({ editorProps: { attributes: attributesOf(label, line, className, asks, describedBy) } });
  }, [editor, label, line, className, asks, describedBy]);

  const openLink = () => {
    if (!editor || readOnly) return;
    const href = editor.getAttributes("link").href;
    const existing = typeof href === "string" && href !== "";
    if (!existing && editor.state.selection.empty) return;
    if (existing) editor.chain().extendMarkRange("link").run();
    setTableMenu(false);
    setLink({ address: existing ? href : "", existing, refused: null });
  };
  const backToWords = () => {
    setLink(null);
    setTableMenu(false);
    editor?.commands.focus();
  };
  /**
   * A paste from a document: read into a week's words, put in where the
   * cursor is through the converter's document, and in a Text's words split
   * at each heading into new Texts straight after it. What it kept and left
   * out is said under the field, with Undo.
   */
  const pasteFromDocument = (html: string) => {
    if (!editor) return;
    const state = editor.state;
    const cell = inTableCell(state);
    const splitting = cell ? null : split;
    const plan = planPaste(
      readPastedHtml(html),
      { line: line || cell, lists: lists && !cell, table: table && !cell, cap },
      splitting ? pasteRoomOf(splitting.blocks, splitting.blockId) : null,
    );
    if (plan.refusal) {
      // Refused before it was read to its end: more than the most, with no count, since how much it would make is not known.
      setNotTaken(plan.refusal.moreThan ? PASTE_WORDS.moreChars(plan.refusal.max) : refusalWords(plan.refusal));
      return;
    }
    if (plan.nothing) {
      setNotTaken(PASTE_WORDS.nothingTaken);
      return;
    }
    const first = plan.into[0];
    const into = plan.into.length === 0 ? null : line ? runsToEditor(first?.type === "p" ? first.runs : []) : proseToEditor(plan.into);
    const tr = pasteInto(state, into ? pastedSlice(state.schema, into) : null);
    const before = state.doc;
    // The field's own words, as a week's: the line counts what was kept from them, before the paste and once the editor has taken it.
    const wordsOf = (doc: EditorNode): ProseData => (line ? [{ type: "p", runs: runsOut(doc, cap) }] : proseOut(doc, cap));
    const had = wordsOf(before.toJSON() as EditorNode);
    const shown = (undo: (() => void) | null) => {
      const words = pasteWordsTaken(plan, had, wordsOf(editor.getJSON() as EditorNode));
      if (words) setNotice({ words, undo, blocks: split ? undefined : null });
    };
    // Undo takes the paste back out of the field's history, only while nothing has changed the field since.
    const takeBack = (after: typeof before) => {
      if (!editor.isDestroyed && editor.state.doc === after) editor.commands.undo();
    };

    if (plan.texts.length === 0 || !splitting) {
      editor.view.dispatch(tr);
      const after = editor.state.doc;
      // The field's limits did not take it: the field has said which.
      if (tr.docChanged && after === before) return;
      shown(
        tr.docChanged
          ? () => {
              takeBack(after);
              setNotice(null);
              editor.commands.focus();
            }
          : null,
      );
      return;
    }

    // In a Text's words, at headings: the words before the first heading go in here, and a new Text for each heading
    // after it. The field's words are handed to the store with the new Texts, in one change, not on their own.
    let body = value as ProseData;
    if (tr.docChanged) {
      const held: { body: ProseData | null } = { body: null };
      heldBack.current = held;
      try {
        editor.view.dispatch(tr);
      } finally {
        heldBack.current = null;
      }
      // The field's limits did not take it: the field has said which.
      if (editor.state.doc === before) return;
      body = held.body ?? body;
    }
    const made = splitIntoTexts(splitting.blocks, splitting.blockId, body, plan.texts);
    if (!made) return;
    const was = { blocks: splitting.blocks as WeekBlock[], selected: splitting.selected };
    const after = editor.state.doc;
    splitting.replaceBlocks(made.blocks, splitting.blockId);
    markPasted(made.ids);
    // The page as it was before the paste: the week's blocks (ids and all) and the block chosen. A redo of the field's
    // words alone would then be half a paste, so none is taken.
    const putBack = () => {
      splitting.replaceBlocks(was.blocks, was.selected);
      clearPasted();
      setNotice(null);
      if (tr.docChanged)
        queueMicrotask(() => {
          if (!editor.isDestroyed) editor.view.dispatch(refusingRedoTo(editor.state, after));
        });
    };
    // The line's Undo, and Ctrl or Cmd+Z while the line is up: the field's words through its history, then the blocks.
    const undoPaste = () => {
      pastedTexts.current = null;
      pasteUndo.current = null;
      if (tr.docChanged) takeBack(after);
      putBack();
      editor.commands.focus();
    };
    pastedTexts.current = { before, blocks: made.blocks, putBack };
    pasteUndo.current = undoPaste;
    shown(undoPaste);
  };

  // The field's own keys: Ctrl or Cmd and K opens the link's box; Alt and F10 goes to the toolbar.
  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const toToolbar = () => toolbarRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    const refused = (event: Event) => setNotTaken(refusalWords((event as CustomEvent<Refusal>).detail));
    const pasted = (event: Event) => {
      if (!editor || editor.isDestroyed || readOnly) return;
      event.preventDefault();
      pasteFromDocument((event as CustomEvent<PasteDetail>).detail.html);
    };
    // Ctrl or Cmd+Z while the line after a paste that made new texts is up: the line's Undo.
    const undoAsked = (event: Event) => {
      const undo = pasteUndo.current;
      if (!undo) return;
      event.preventDefault();
      undo();
    };
    slot.addEventListener(LINK_KEY_EVENT, openLink);
    slot.addEventListener(TOOLBAR_KEY_EVENT, toToolbar);
    slot.addEventListener(LIMIT_EVENT, refused);
    slot.addEventListener(PASTE_EVENT, pasted);
    slot.addEventListener(PASTE_UNDO_EVENT, undoAsked);
    return () => {
      slot.removeEventListener(LINK_KEY_EVENT, openLink);
      slot.removeEventListener(TOOLBAR_KEY_EVENT, toToolbar);
      slot.removeEventListener(LIMIT_EVENT, refused);
      slot.removeEventListener(PASTE_EVENT, pasted);
      slot.removeEventListener(PASTE_UNDO_EVENT, undoAsked);
    };
  });

  if (!editor) {
    // Not live yet: the words as the member's page draws them.
    if (value.length === 0) {
      if (readOnly) return null;
      return (
        <div className={`${styles.slot} ${styles.empty} ${line ? styles.lineSlot : ""}`}>
          <p className={`${line ? "" : blockStyles.body} ${styles.words}`}>{placeholder && <span className={styles.asks}>{placeholder}</span>}</p>
        </div>
      );
    }
    if (line) {
      return (
        <span className={className}>
          <Runs runs={value as Run[]} linkClassName={blockStyles.inlineLink} />
        </span>
      );
    }
    return (
      <Prose
        prose={value as ProseData}
        className={className ?? blockStyles.body}
        listClassName={blockStyles.list}
        linkClassName={blockStyles.inlineLink}
        tableClassName={blockStyles.table}
        codeClassName={blockStyles.code}
      />
    );
  }

  const empty = at?.empty ?? value.length === 0;
  const setLinkTo = () => {
    if (!link) return;
    const href = safeLinkUrl(link.address.trim());
    if (!href) {
      setLink({ ...link, refused: linkRefusalWords(link.address) });
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    setLink(null);
  };
  const takeLinkOff = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    setLink(null);
  };
  const inTable = Boolean(at?.table);
  const tableDo = (command: "addRowAfter" | "addColumnAfter" | "deleteRow" | "deleteColumn" | "deleteTable") => {
    editor.chain().focus()[command]().run();
    setTableMenu(false);
  };

  const tools: EditorTool[] = [
    { key: "bold", label: TOOLBAR_WORDS.bold, icon: "bold", pressed: at?.bold, onPress: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", label: TOOLBAR_WORDS.italic, icon: "italic", pressed: at?.italic, onPress: () => editor.chain().focus().toggleItalic().run() },
    {
      key: "link",
      label: TOOLBAR_WORDS.link,
      icon: "link",
      pressed: at?.link,
      disabled: !at?.link && !at?.chosen,
      onPress: () => (link ? backToWords() : openLink()),
    },
  ];
  if (offersLists) {
    tools.push(
      {
        key: "bulletList",
        label: TOOLBAR_WORDS.bulletList,
        icon: "bulletList",
        pressed: at?.bulletList,
        ruleBefore: true,
        disabled: inTable,
        onPress: () => editor.chain().focus().toggleBulletList().run(),
      },
      {
        key: "numberedList",
        label: TOOLBAR_WORDS.numberedList,
        icon: "numberedList",
        pressed: at?.orderedList,
        disabled: inTable,
        onPress: () => editor.chain().focus().toggleOrderedList().run(),
      },
    );
  }
  if (offersTable) {
    tools.push({
      key: "table",
      label: TOOLBAR_WORDS.table,
      icon: "table",
      ruleBefore: !offersLists,
      pressed: inTable,
      expanded: inTable ? tableMenu : undefined,
      disabled: !inTable && (Boolean(at?.bulletList) || Boolean(at?.orderedList)),
      onPress: () => {
        if (inTable) {
          setLink(null);
          setTableMenu(!tableMenu);
        } else editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
      },
    });
  }

  const floating = link ? (
    <EditorLinkPopover
      id={`${linkId}-link`}
      address={link.address}
      onAddress={(address) => setLink({ ...link, address, refused: null })}
      existing={link.existing}
      refusal={link.refused}
      newTab={!/^mailto:/i.test(link.address.trim())}
      words={LINK_WORDS}
      onSet={setLinkTo}
      onTakeOff={takeLinkOff}
      onClose={backToWords}
    />
  ) : tableMenu && inTable ? (
    <EditorToolMenu
      label={TABLE_WORDS.menu}
      onClose={backToWords}
      items={[
        { key: "row", label: TABLE_WORDS.addRow, onPress: () => tableDo("addRowAfter") },
        { key: "column", label: TABLE_WORDS.addColumn, onPress: () => tableDo("addColumnAfter") },
        { key: "removeRow", label: TABLE_WORDS.removeRow, onPress: () => tableDo("deleteRow") },
        { key: "removeColumn", label: TABLE_WORDS.removeColumn, onPress: () => tableDo("deleteColumn") },
        { key: "removeTable", label: TABLE_WORDS.removeTable, onPress: () => tableDo("deleteTable") },
      ]}
    />
  ) : null;

  const leave = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocused(false);
    setLink(null);
    setTableMenu(false);
  };

  const field = (
    <div
      ref={slotRef}
      className={`${styles.slot} ${empty && !readOnly ? styles.empty : ""} ${line ? styles.lineSlot : ""} ${readOnly ? styles.held : ""}`}
      hidden={readOnly && empty}
      onFocus={() => setFocused(true)}
      onBlur={leave}
    >
      {focused && !readOnly && (
        <div className={styles.tools}>
          <EditorToolbar label={TOOLBAR_WORDS.toolbar} tools={tools} onLeave={backToWords} menu={floating} rootRef={toolbarRef} />
        </div>
      )}
      <EditorContent editor={editor} className={styles.content} />
      {empty && !readOnly && placeholder && (
        <span className={styles.asksOver} aria-hidden="true">
          {placeholder}
        </span>
      )}
      <div id={nearId}>{!readOnly && limitIsNear(chars, cap) && <NearLimit words={FIELD_WORDS.nearLimit(chars, cap)} />}</div>
      {/* Always drawn, so a screen reader hears the line the moment it is put in. */}
      <p id={notTakenId} className={styles.notTaken} role="status">
        {notTaken}
      </p>
    </div>
  );
  if (!notice || readOnly) return field;
  // Under the field, outside it: pressing Undo is not leaving the words for the toolbar.
  return (
    <>
      {field}
      <div ref={noticeRef} className={pasteStyles.notice}>
        <CalmNotice words={notice.words} action={notice.undo ? { label: PASTE_WORDS.undo, onPress: notice.undo } : null} />
      </div>
    </>
  );
}
