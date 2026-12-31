"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CalmNotice, NearLimit } from "@/components/ui/EditorParts";
import { EditorMenuButton, EditorMenuItem, EditorMenuPanel, useMenuDismiss } from "@/components/ui/EditorMenu";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import guideStyles from "@/features/courses/guide/guide.module.css";
import { GUIDE_LIMITS as G } from "@/lib/courses/guide/limits";
import { glossaryToMarkdown } from "@/lib/courses/guide/markdown";
import type { GlossaryTerm } from "@/lib/courses/guide/model";
import { pageProblems } from "@/lib/courses/guide/pageSave";
import { GLOSSARY } from "@/lib/courses/guide/words";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import { runsText, type Prose } from "@/lib/courses/weekBlocks/prose";
import type { GlossaryEditorData } from "@/lib/courses/weekEditor/coursePageData";
import { limitIsNear } from "@/lib/courses/weekEditor/proseDoc";
import { GLOSSARY_EDITOR_WORDS as W } from "@/lib/courses/weekEditor/words/glossary";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import { FIELD_WORDS } from "@/lib/courses/weekEditor/words/text";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import PageFrame, { type PageMenuItem } from "../pageFrame/PageFrame";
import { useSendPageSave } from "../pageFrame/sendPageSave";
import styles from "./glossaryEditor.module.css";

/**
 * A COURSE'S GLOSSARY IN THE EDITOR: the frame every editor page that is not
 * a week has (`PageFrame`: Weeks, the course and term, "Course pages ·
 * Glossary", See it as, the menu, Save), and under it the Glossary drawn as a
 * participant reads it, with the member's Glossary's own classes: the course
 * over "Glossary", its opening typed in place (a week's words: bold, italic,
 * links and lists; no table, since the Glossary's one table is its terms, and
 * no heading, which its stored shape does not hold), then the table of terms,
 * then the words after it typed in place the same way.
 *
 * THE TABLE: its two column headings typed in place, in the editor's one
 * line field (kept for the copy: the member's page draws the terms, not the
 * headings), then each term and what it means typed where they stand, one
 * line each (bold, italic, links), in their stored order, each row with its
 * menu (Move up, Move down, Remove), and "Add a term" at the foot. After
 * Remove the keyboard goes to the next row's menu, else the previous row's,
 * else Add a term. The limits are the guide's own (`GUIDE_LIMITS`), each
 * said once it is near.
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone and sent only when Save is pressed, whole,
 * to the page's Save with the mark it opened on; checked here first by the
 * model's own check (`pageProblems`), so a page the Save would refuse says so
 * without a request. Saved, it is live at once for everybody with a place.
 *
 * THE MENU offers "Copy as Markdown": the Glossary as typed, by the guide's
 * own writer, which the Weeks tab's loader reads back. Nothing is sent.
 */

/** A row of the table as the page holds it: its own key, so a row keeps its fields when it moves. */
type Row = GlossaryTerm & { key: string };

/**
 * Where the keyboard goes once the row `removed` is taken out of `keys` (the rows in order): the key of the next
 * row, whose menu press takes it, else the previous row's, else null for Add a term.
 */
export function focusAfterRemove(keys: readonly string[], removed: string): string | null {
  const at = keys.indexOf(removed);
  if (at < 0) return null;
  return keys[at + 1] ?? keys[at - 1] ?? null;
}

/** A column heading as the store keeps it: one line, its spaces folded. */
function columnOf(typed: string): string {
  return typed.replace(/\s+/g, " ").trim();
}

export default function GlossaryEditor({ data }: { data: GlossaryEditorData }) {
  const [stored, setStored] = useState(data.stored);
  const [lead, setLead] = useState<Prose>(data.stored.lead);
  const [columns, setColumns] = useState<[string, string]>(data.stored.columns);
  const [rows, setRows] = useState<Row[]>(() => data.stored.terms.map((entry, i) => ({ ...entry, key: `stored-${i}` })));
  const [made, setMade] = useState(0);
  const [after, setAfter] = useState<Prose>(data.stored.after);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [said, setSaid] = useState<{ words: string; lines: string[] } | null>(null);
  const send = useSendPageSave(data.runId, "glossary", "the Glossary");
  // The keyboard after Remove: a row's key, null for Add a term, undefined for nowhere.
  const formId = useId();
  const footRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (focusAfter.current === undefined) return;
    const key = focusAfter.current;
    focusAfter.current = undefined;
    const target = key === null ? footRef.current?.querySelector<HTMLButtonElement>("button") : document.getElementById(`${formId}-menu-${key}`);
    target?.focus();
  }, [rows, formId]);

  const typed = {
    lead,
    columns: [columnOf(columns[0]), columnOf(columns[1])] as [string, string],
    terms: rows.map(({ term, definition }) => ({ term, definition })),
    after,
  };
  const unsaved = JSON.stringify(typed) !== JSON.stringify({ lead: stored.lead, columns: stored.columns, terms: stored.terms, after: stored.after });

  const save = async () => {
    if (saving || !unsaved) return;
    const problems = pageProblems("glossary", { title: stored.title, ...typed });
    if (problems.length > 0) {
      setSaid({ words: problems[0], lines: problems.slice(1) });
      return;
    }
    setSaving(true);
    const outcome = await send({ mark: stored.mark, page: typed });
    setSaving(false);
    if (outcome.kind === "refused") {
      setSaid({ words: outcome.problem, lines: outcome.problems });
      return;
    }
    setSaid(null);
    setStored({ ...stored, ...typed, mark: outcome.mark });
    if (outcome.kind === "saved") setSavedAt(londonClockLabel(new Date()));
  };

  const setRow = (key: string, change: Partial<GlossaryTerm>) => setRows((now) => now.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const move = (key: string, by: -1 | 1) =>
    setRows((now) => {
      const at = now.findIndex((row) => row.key === key);
      const to = at + by;
      if (at < 0 || to < 0 || to >= now.length) return now;
      const next = [...now];
      [next[at], next[to]] = [next[to], next[at]];
      return next;
    });
  const remove = (key: string) => {
    focusAfter.current = focusAfterRemove(rows.map((row) => row.key), key);
    setRows((now) => now.filter((row) => row.key !== key));
  };
  const addTerm = () => {
    setRows((now) => (now.length >= G.maxTerms ? now : [...now, { key: `added-${made}`, term: [], definition: [] }]));
    setMade(made + 1);
  };

  const menu: PageMenuItem[] = [
    {
      key: "markdown",
      label: READY_WORDS.copyAsMarkdown,
      onPress: async () => {
        try {
          await navigator.clipboard.writeText(glossaryToMarkdown({ title: stored.title, ...typed }));
          return READY_WORDS.copied;
        } catch {
          return READY_WORDS.notCopied;
        }
      },
    },
  ];

  const termChars = rows.reduce((n, row) => n + runsText(row.term).length + runsText(row.definition).length, 0);

  return (
    <PageFrame
      data={data}
      pageName={GLOSSARY}
      unsaved={unsaved}
      saving={saving}
      savedAt={savedAt}
      onSave={() => void save()}
      seeItAsHref={data.seeItAsHref}
      menu={menu}
      notices={said ? <CalmNotice tone="warn" words={said.words} lines={said.lines} /> : null}
    >
      <div className={guideStyles.page}>
        <article className={`${guideStyles.wide} ${styles.article}`}>
          <p className={guideStyles.eyebrow}>{data.eyebrow}</p>
          <h1 className={guideStyles.title}>{GLOSSARY}</h1>
          <ProseSlot
            value={lead}
            onChange={setLead}
            label={W.leadLabel}
            readOnly={saving}
            max={G.glossaryLeadChars}
            placeholder={W.leadAsks}
            holds={{ lists: true }}
            className={guideStyles.lede}
          />
          <div className={styles.table}>
            <div className={styles.columns}>
              <LineSlot
                value={columns[0]}
                onChange={(next) => setColumns([next, columns[1]])}
                label={W.firstColumn}
                max={G.column}
                readOnly={saving}
                placeholder={W.termAsks}
                className={styles.column}
              />
              <LineSlot
                value={columns[1]}
                onChange={(next) => setColumns([columns[0], next])}
                label={W.secondColumn}
                max={G.column}
                readOnly={saving}
                placeholder={W.definitionAsks}
                className={styles.column}
              />
            </div>
            <ol className={styles.rows}>
              {rows.map((row, i) => (
                <li key={row.key} className={`${guideStyles.term} ${styles.row}`}>
                  <div className={styles.termField}>
                    <ProseSlot
                      line
                      value={row.term}
                      onChange={(term) => setRow(row.key, { term })}
                      label={W.term(i + 1)}
                      readOnly={saving}
                      max={G.term}
                      placeholder={W.termAsks}
                      className={guideStyles.termName}
                    />
                  </div>
                  <div className={styles.definitionField}>
                    <ProseSlot
                      line
                      value={row.definition}
                      onChange={(definition) => setRow(row.key, { definition })}
                      label={W.definition(i + 1)}
                      readOnly={saving}
                      max={G.definition}
                      placeholder={W.definitionAsks}
                      className={guideStyles.termText}
                    />
                  </div>
                  <RowMenu
                    buttonId={`${formId}-menu-${row.key}`}
                    n={i + 1}
                    first={i === 0}
                    last={i === rows.length - 1}
                    disabled={saving}
                    onMove={(by) => move(row.key, by)}
                    onRemove={() => remove(row.key)}
                  />
                </li>
              ))}
            </ol>
            <div ref={footRef} className={styles.foot}>
              <HydratedUiButton type="button" variant="secondary" size="sm" onClick={addTerm} disabled={saving || rows.length >= G.maxTerms}>
                {W.addTerm}
              </HydratedUiButton>
              {limitIsNear(rows.length, G.maxTerms) && <NearLimit words={W.termsNear(rows.length, G.maxTerms)} />}
              {limitIsNear(termChars, G.glossaryChars) && <NearLimit words={FIELD_WORDS.nearLimit(termChars, G.glossaryChars)} />}
            </div>
          </div>
          <ProseSlot
            value={after}
            onChange={setAfter}
            label={W.afterLabel}
            readOnly={saving}
            max={G.glossaryLeadChars}
            placeholder={W.afterAsks}
            holds={{ lists: true }}
          />
        </article>
      </div>
    </PageFrame>
  );
}

/**
 * A row's menu: Move up, Move down, Remove, in the kit's editor menu; the focus back on its press after a move.
 * After Remove the row and its press are gone, and the form puts the keyboard where it goes (`focusAfterRemove`).
 */
function RowMenu({
  buttonId,
  n,
  first,
  last,
  disabled,
  onMove,
  onRemove,
}: {
  buttonId: string;
  n: number;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const menuId = `${buttonId}-list`;
  const close = useCallback(() => setOpen(false), []);
  useMenuDismiss(root, open, close);
  const label = W.rowMenu(n);
  const backToButton = () => document.getElementById(buttonId)?.focus();
  const press = (act: () => void) => {
    setOpen(false);
    act();
    backToButton();
  };
  const closeOnEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    backToButton();
  };
  return (
    <span ref={root} className={styles.menu} onKeyDown={closeOnEscape}>
      <EditorMenuButton id={buttonId} label={label} open={open} controls={menuId} disabled={disabled} onPress={() => setOpen((now) => !now)} />
      {open && (
        <EditorMenuPanel id={menuId} label={label} align="right">
          <EditorMenuItem name={W.moveUp} disabled={first} onPress={() => press(() => onMove(-1))} />
          <EditorMenuItem name={W.moveDown} disabled={last} onPress={() => press(() => onMove(1))} />
          <EditorMenuItem
            name={W.remove}
            onPress={() => {
              setOpen(false);
              onRemove();
            }}
          />
        </EditorMenuPanel>
      )}
    </span>
  );
}
