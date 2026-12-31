"use client";

import { useEffect, useId, useMemo, useRef, useState, type FocusEvent } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { CalmNotice, NearLimit } from "@/components/ui/EditorParts";
import EditorLinkPopover from "@/components/ui/EditorLinkPopover";
import EditorToolbar, { EditorToolMenu, type EditorTool, type EditorToolChoice } from "@/components/ui/EditorToolbar";
import guideStyles from "@/features/courses/guide/guide.module.css";
import Prose from "@/features/courses/weekBlocks/Prose";
import { GUIDE_LIMITS as G } from "@/lib/courses/guide/limits";
import { isReflectionsParagraph } from "@/lib/courses/guide/model";
import { START_HERE_SLOTS, slotWords, type StartHereFacts, type StartHereSlot } from "@/lib/courses/guide/slots";
import { safeLinkUrl } from "@/lib/courses/weekBlocks/prose";
import { SLOT_NODE, measurePage, pastedPageDoc, plainHeadingStart, startHereOut, startHereToEditor, type PageRefusal, type StartHerePage } from "@/lib/courses/weekEditor/coursePageDoc";
import { limitIsNear, type EditorNode } from "@/lib/courses/weekEditor/proseDoc";
import { countsIn, planPaste, readPastedHtml } from "@/lib/courses/weekEditor/pasteDoc";
import { COURSE_PAGE_WORDS, HEADING_WORDS, PAGE_LIMIT_WORDS, coursePagePasteLine } from "@/lib/courses/weekEditor/words/coursePages";
import { PASTE_WORDS } from "@/lib/courses/weekEditor/words/paste";
import { DATE_WORDS } from "@/lib/courses/weekEditor/words/startHereDates";
import { FIELD_WORDS, LIMIT_WORDS, LINK_WORDS, TABLE_WORDS, TOOLBAR_WORDS } from "@/lib/courses/weekEditor/words/text";
import { pageExtensions, type PageClasses, type SlotChips } from "../coursePageSchema";
import { PASTE_EVENT, inTableCell, pasteExtension, pastedSlice, pasteInto, type PasteDetail } from "../pastePlugin";
import { LIMIT_EVENT, LINK_KEY_EVENT, TOOLBAR_KEY_EVENT, VALUE_META } from "../proseSchema";
import { linkRefusalWords } from "../ProseSlot";
import slotStyles from "../ProseSlot.module.css";
import pasteStyles from "../paste.module.css";
import styles from "./startHereWords.module.css";

/** The member's Start here's classes, so words typed read as they will be read. */
const CLASSES: PageClasses = {
  list: guideStyles.list,
  link: guideStyles.inlineLink,
  code: guideStyles.code,
  heading: styles.heading,
  staffLine: styles.staffLine,
  slot: styles.dateChip,
};

/** A minute: how long the line after a paste stays when nothing else takes it away. */
const NOTICE_STAYS_MS = 60_000;

type Level = "heading" | "smaller" | "plain";

/** What each date from the course reads as now, on its chip and in the menu: "First day: Tue 4 Mar", or its plain words. */
export function dateChips(dates: StartHereFacts): Record<StartHereSlot, string> {
  return Object.fromEntries(START_HERE_SLOTS.map((slot) => [slot, DATE_WORDS.chip(DATE_WORDS.names[slot], slotWords(slot, dates))])) as Record<StartHereSlot, string>;
}

/** What the field says when it did not take a change: Start here's limit, in the reader's words for one. */
export function pageRefusalWords(refusal: PageRefusal): string {
  return PAGE_LIMIT_WORDS[refusal.limit](refusal.count, refusal.max);
}

/**
 * START HERE'S OPENING AND SECTIONS, TYPED WHERE THEY STAND, AS ONE TEXT
 * EDITOR: a heading starts each section. Drawn with the member's Start here's
 * own classes, so the words read as a participant will read them. The text
 * toolbar is a week's (bold, italic, a link, the two lists, a table) with ONE
 * more part last, Heading (Heading, Smaller heading, Plain words: a level 2
 * or 3 heading, or a paragraph again). A heading's words are plain: in a
 * heading the toolbar offers no bold, italic or link, and the editor takes
 * any off (`coursePageSchema`), so nothing is shown that Save would drop.
 * Where the member's page names who
 * reads each person's reflections, a quiet staff line is drawn beside the
 * words, never in them.
 *
 * PASTING FROM A DOCUMENT goes through the week editor's own reading
 * (`readPastedHtml`, `planPaste`): each heading it finds becomes a Heading
 * (the reading keeps no level), lists, tables and links are kept as a week's
 * words keep them, and one calm line under the words says what was kept and
 * left out, with Undo. In a table's cell a paste is one line, as in a week.
 * With the cursor in a heading, the words that join the heading's line are
 * made plain at the paste (`plainHeadingStart`), and the line says so.
 *
 * A DATE FROM THE COURSE is never typed: the toolbar's "Date from the
 * course" (after Heading) offers the five, each with what a participant
 * reads now, and puts the one pressed in where the cursor is, as one piece
 * drawn as its chip ("First day: Tue 4 Mar", or its plain words before the
 * course has the date), through the editor's own change. Backspace takes a
 * chip away whole. Its name in braces typed by hand is one too. What leaves
 * the editor holds the slot's name in braces, never the date the chip shows.
 *
 * Props: `value` and `onChange(next)` (the page's store: the opening and
 * the sections, as `startHereOut` hands them back, only when they changed),
 * `readOnly` (a Save is on its way), `dates` (what each date reads as now,
 * from the course). Words handed in from outside replace the
 * editor's only when they are not what it last handed back, so typing never
 * jumps.
 *
 * NEVER HTML: the document goes in through `startHereToEditor` and comes out
 * through `startHereOut`, the course page's converter. Before the page is
 * live (and on the server) it draws Start here as the member's page does.
 */
export default function StartHereWords({
  value,
  onChange,
  readOnly,
  dates,
}: {
  value: StartHerePage;
  onChange: (next: StartHerePage) => void;
  readOnly: boolean;
  dates: StartHereFacts;
}) {
  const valueKey = JSON.stringify(value);
  const sent = useRef(valueKey);
  const slotRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [link, setLink] = useState<{ address: string; existing: boolean; refused: string | null } | null>(null);
  const [menu, setMenu] = useState<"heading" | "table" | "date" | null>(null);
  const [notTaken, setNotTaken] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ words: string; undo: (() => void) | null } | null>(null);
  const linkId = useId();
  const linesId = useId();
  const nearId = `${linesId}-near`;
  const notTakenId = `${linesId}-not-taken`;

  const chips: SlotChips = dateChips(dates);
  // The dates come with the page and stay as they are while it is open: one editor for them.
  const extensions = useMemo(() => [...pageExtensions(CLASSES, COURSE_PAGE_WORDS.reflectionsLine, dateChips(dates)), pasteExtension()], [dates]);
  const editor = useEditor(
    {
      extensions,
      content: startHereToEditor(value),
      editable: !readOnly,
      immediatelyRender: false,
      enableInputRules: false,
      enablePasteRules: false,
      editorProps: {
        attributes: {
          role: "textbox",
          "aria-label": COURSE_PAGE_WORDS.wordsLabel,
          "aria-multiline": "true",
          "aria-describedby": `${nearId} ${notTakenId}`,
          class: `${guideStyles.body} ${slotStyles.words} ${styles.words}`,
        },
      },
      onUpdate: ({ editor: typed }) => {
        setNotTaken(null);
        setNotice(null);
        const next = startHereOut(typed.getJSON() as EditorNode);
        const key = JSON.stringify(next);
        if (key === sent.current) return;
        sent.current = key;
        onChange(next);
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
            code: e.isActive("codeBlock"),
            level: (e.isActive("heading", { level: 2 }) ? "heading" : e.isActive("heading", { level: 3 }) ? "smaller" : "plain") as Level,
            chosen: !e.state.selection.empty,
            empty: e.isEmpty,
          }
        : null,
  });

  // Words handed in from outside replace the editor's only when they are not what it last handed back.
  useEffect(() => {
    if (!editor || editor.isDestroyed || valueKey === sent.current) return;
    sent.current = valueKey;
    setNotice(null);
    editor.chain().setMeta(VALUE_META, true).setMeta("addToHistory", false).setContent(startHereToEditor(value), { emitUpdate: false }).run();
  }, [editor, valueKey, value]);

  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  // The line after a paste goes by itself after a minute, never while it has the focus.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setInterval(() => {
      if (noticeRef.current?.contains(document.activeElement)) return;
      setNotice(null);
    }, NOTICE_STAYS_MS);
    return () => window.clearInterval(timer);
  }, [notice]);

  const openLink = () => {
    // A heading's words are plain: no link is offered in one.
    if (!editor || readOnly || editor.isActive("heading")) return;
    const href = editor.getAttributes("link").href;
    const existing = typeof href === "string" && href !== "";
    if (!existing && editor.state.selection.empty) return;
    if (existing) editor.chain().extendMarkRange("link").run();
    setMenu(null);
    setLink({ address: existing ? href : "", existing, refused: null });
  };
  const backToWords = () => {
    setLink(null);
    setMenu(null);
    editor?.commands.focus();
  };

  /** A paste from a document: read into a week's words, each heading a Heading, put in where the cursor is. */
  const pasteFromDocument = (html: string) => {
    if (!editor) return;
    const state = editor.state;
    const cell = inTableCell(state);
    const plan = planPaste(readPastedHtml(html), { line: cell, lists: !cell, table: !cell, cap: G.sectionChars }, cell ? null : { place: "week", room: G.maxSections });
    if (plan.refusal) {
      setNotTaken(plan.refusal.moreThan ? PASTE_WORDS.moreChars(plan.refusal.max) : LIMIT_WORDS[plan.refusal.limit](plan.refusal.count, plan.refusal.max));
      return;
    }
    if (plan.nothing) {
      setNotTaken(PASTE_WORDS.nothingTaken);
      return;
    }
    // In a heading, the words that join its line are plain, taken off here and said on the line.
    const inHeading = state.selection.$from.parent.type.name === "heading";
    const landed = inHeading ? plainHeadingStart(plan.into) : { into: plan.into, plain: false };
    const headings = plan.parts?.headings ?? [];
    const linksInto = countsIn(plan.into, headings).links;
    const linksPlanned = linksInto + (plan.parts?.inTexts.links ?? 0);
    const heading = inHeading ? { plain: landed.plain, linksPlanned, linksKept: linksPlanned - linksInto + countsIn(landed.into, headings).links } : null;
    const piece = pastedPageDoc(landed.into, plan.texts);
    const tr = pasteInto(state, (piece.content ?? []).length > 0 ? pastedSlice(state.schema, piece) : null);
    const before = state.doc;
    editor.view.dispatch(tr);
    const after = editor.state.doc;
    // The page's limits did not take it: the field has said which.
    if (tr.docChanged && after === before) return;
    const words = coursePagePasteLine(plan, heading);
    if (!words) return;
    setNotice({
      words,
      undo: tr.docChanged
        ? () => {
            if (!editor.isDestroyed && editor.state.doc === after) editor.commands.undo();
            setNotice(null);
            editor.commands.focus();
          }
        : null,
    });
  };

  // The field's own keys and lines: the link's box, the toolbar, a change not taken, a paste.
  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    const toToolbar = () => toolbarRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
    const refused = (event: Event) => setNotTaken(pageRefusalWords((event as CustomEvent<PageRefusal>).detail));
    const pasted = (event: Event) => {
      if (!editor || editor.isDestroyed || readOnly) return;
      event.preventDefault();
      pasteFromDocument((event as CustomEvent<PasteDetail>).detail.html);
    };
    slot.addEventListener(LINK_KEY_EVENT, openLink);
    slot.addEventListener(TOOLBAR_KEY_EVENT, toToolbar);
    slot.addEventListener(LIMIT_EVENT, refused);
    slot.addEventListener(PASTE_EVENT, pasted);
    return () => {
      slot.removeEventListener(LINK_KEY_EVENT, openLink);
      slot.removeEventListener(TOOLBAR_KEY_EVENT, toToolbar);
      slot.removeEventListener(LIMIT_EVENT, refused);
      slot.removeEventListener(PASTE_EVENT, pasted);
    };
  });

  if (!editor) return <StartHereAsRead value={value} />;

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
  const inList = Boolean(at?.bulletList) || Boolean(at?.orderedList);
  // A heading's words are plain: bold, italic and a link are not offered in one.
  const inHeading = Boolean(at) && at?.level !== "plain";
  const tableDo = (command: "addRowAfter" | "addColumnAfter" | "deleteRow" | "deleteColumn" | "deleteTable") => {
    editor.chain().focus()[command]().run();
    setMenu(null);
  };
  const levelTo = (level: Level) => {
    const chain = editor.chain().focus();
    if (level === "heading") chain.setHeading({ level: 2 }).run();
    else if (level === "smaller") chain.setHeading({ level: 3 }).run();
    else chain.setParagraph().run();
    setMenu(null);
  };
  const LEVEL_WORDS: Record<Level, string> = { heading: HEADING_WORDS.heading, smaller: HEADING_WORDS.smaller, plain: HEADING_WORDS.plain };
  /** A date from the course, put in where the cursor is, as one piece with the marks of the words there: the editor's own change. */
  const putDate = (slot: StartHereSlot) => {
    const { state, view } = editor;
    const type = state.schema.nodes[SLOT_NODE];
    if (type) view.dispatch(state.tr.replaceSelectionWith(type.create({ name: slot }), true).scrollIntoView());
    setMenu(null);
    editor.commands.focus();
  };

  const headingChoice: EditorToolChoice = {
    key: "heading",
    label: HEADING_WORDS.label,
    current: LEVEL_WORDS[at?.level ?? "plain"],
    expanded: menu === "heading",
    // A heading is a line of its own: never inside a list, a table or a block of code.
    disabled: inTable || inList || Boolean(at?.code),
    onPress: () => {
      setLink(null);
      setMenu(menu === "heading" ? null : "heading");
    },
  };
  const dateChoice: EditorToolChoice = {
    key: "date",
    label: DATE_WORDS.menu,
    expanded: menu === "date",
    // A block of code keeps its words as written: no date goes in one.
    disabled: Boolean(at?.code),
    onPress: () => {
      setLink(null);
      setMenu(menu === "date" ? null : "date");
    },
  };
  const tools: EditorTool[] = [
    { key: "bold", label: TOOLBAR_WORDS.bold, icon: "bold", pressed: at?.bold, disabled: inHeading, onPress: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", label: TOOLBAR_WORDS.italic, icon: "italic", pressed: at?.italic, disabled: inHeading, onPress: () => editor.chain().focus().toggleItalic().run() },
    { key: "link", label: TOOLBAR_WORDS.link, icon: "link", pressed: at?.link, disabled: inHeading || (!at?.link && !at?.chosen), onPress: () => (link ? backToWords() : openLink()) },
    {
      key: "bulletList",
      label: TOOLBAR_WORDS.bulletList,
      icon: "bulletList",
      pressed: at?.bulletList,
      ruleBefore: true,
      disabled: inTable || at?.level !== "plain",
      onPress: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      key: "numberedList",
      label: TOOLBAR_WORDS.numberedList,
      icon: "numberedList",
      pressed: at?.orderedList,
      disabled: inTable || at?.level !== "plain",
      onPress: () => editor.chain().focus().toggleOrderedList().run(),
    },
    {
      key: "table",
      label: TOOLBAR_WORDS.table,
      icon: "table",
      pressed: inTable,
      expanded: inTable ? menu === "table" : undefined,
      disabled: !inTable && (inList || at?.level !== "plain"),
      onPress: () => {
        if (inTable) {
          setLink(null);
          setMenu(menu === "table" ? null : "table");
        } else editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
      },
    },
  ];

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
  ) : menu === "heading" ? (
    <EditorToolMenu
      label={HEADING_WORDS.label}
      onClose={backToWords}
      items={[
        { key: "heading", label: HEADING_WORDS.heading, onPress: () => levelTo("heading") },
        { key: "smaller", label: HEADING_WORDS.smaller, onPress: () => levelTo("smaller") },
        { key: "plain", label: HEADING_WORDS.plain, onPress: () => levelTo("plain") },
      ]}
    />
  ) : menu === "date" ? (
    <EditorToolMenu
      label={DATE_WORDS.menu}
      onClose={backToWords}
      items={START_HERE_SLOTS.map((slot) => ({ key: slot, label: chips[slot] ?? DATE_WORDS.names[slot], onPress: () => putDate(slot) }))}
    />
  ) : menu === "table" && inTable ? (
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
    setMenu(null);
  };
  const used = measurePage(value).totalChars;

  return (
    <>
      <div ref={slotRef} className={`${slotStyles.slot} ${styles.slot} ${readOnly ? slotStyles.held : ""}`} onFocus={() => setFocused(true)} onBlur={leave}>
        {focused && !readOnly && (
          <div className={styles.tools}>
            <EditorToolbar label={TOOLBAR_WORDS.toolbar} tools={tools} choice={[headingChoice, dateChoice]} onLeave={backToWords} menu={floating} rootRef={toolbarRef} />
          </div>
        )}
        <EditorContent editor={editor} className={styles.content} />
        {at?.empty && !readOnly && (
          <span className={styles.asks} aria-hidden="true">
            {COURSE_PAGE_WORDS.wordsAsks}
          </span>
        )}
        <div id={nearId}>{!readOnly && limitIsNear(used, G.startHereChars) && <NearLimit words={FIELD_WORDS.nearLimit(used, G.startHereChars)} />}</div>
        {/* Always drawn, so a screen reader hears the line the moment it is put in. */}
        <p id={notTakenId} className={slotStyles.notTaken} role="status">
          {notTaken}
        </p>
      </div>
      {notice && !readOnly && (
        <div ref={noticeRef} className={pasteStyles.notice}>
          <CalmNotice words={notice.words} action={notice.undo ? { label: PASTE_WORDS.undo, onPress: notice.undo } : null} />
        </div>
      )}
    </>
  );
}

/** Before the page is live: Start here as the member's page draws it, read only, the staff line where the member's names who reads. */
function StartHereAsRead({ value }: { value: StartHerePage }) {
  // The first section with a bold Reflections paragraph, as the member's page finds it.
  const lined = value.sections.findIndex((section) => section.body.some(isReflectionsParagraph));
  return (
    <div className={`${guideStyles.body} ${styles.words}`}>
      <Prose prose={value.lead} className={guideStyles.lede} listClassName={guideStyles.list} linkClassName={guideStyles.inlineLink} codeClassName={guideStyles.code} />
      {value.sections.map((section, index) => {
        const Heading = section.level === 3 ? "h3" : "h2";
        const at = index === lined ? section.body.findIndex(isReflectionsParagraph) : -1;
        const parts = at >= 0 ? [section.body.slice(0, at + 1), section.body.slice(at + 1)] : [section.body];
        return (
          <div key={index}>
            <Heading className={styles.heading}>{section.heading}</Heading>
            <Prose prose={parts[0]} className={guideStyles.flow} listClassName={guideStyles.list} linkClassName={guideStyles.inlineLink} codeClassName={guideStyles.code} />
            {at >= 0 && <p className={styles.staffLine}>{COURSE_PAGE_WORDS.reflectionsLine}</p>}
            {parts[1] && <Prose prose={parts[1]} className={guideStyles.flow} listClassName={guideStyles.list} linkClassName={guideStyles.inlineLink} codeClassName={guideStyles.code} />}
          </div>
        );
      })}
    </div>
  );
}
