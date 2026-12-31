"use client";

import { useState } from "react";
import { CalmNotice } from "@/components/ui/EditorParts";
import guideStyles from "@/features/courses/guide/guide.module.css";
import { GUIDE_LIMITS as G } from "@/lib/courses/guide/limits";
import { startHereToMarkdown } from "@/lib/courses/guide/markdown";
import { pageProblems } from "@/lib/courses/guide/pageSave";
import { START_HERE } from "@/lib/courses/guide/words";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import type { Run } from "@/lib/courses/weekBlocks/prose";
import type { StartHerePage } from "@/lib/courses/weekEditor/coursePageDoc";
import type { StartHereEditorData } from "@/lib/courses/weekEditor/coursePageData";
import { COURSE_PAGE_WORDS } from "@/lib/courses/weekEditor/words/coursePages";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import ProseSlot from "../ProseSlot";
import PageFrame, { type PageMenuItem } from "../pageFrame/PageFrame";
import { useSendPageSave } from "../pageFrame/sendPageSave";
import StartHereWords from "./StartHereWords";
import styles from "./startHereEditor.module.css";

/**
 * A COURSE'S START HERE IN THE EDITOR: the frame every editor page that is
 * not a week has (`PageFrame`: Weeks, the course and term, "Course pages ·
 * Start here", See it as, the menu, Save), and under it Start here drawn as a
 * participant reads it, with the member's Start here's own classes: the
 * course over "Start here", then its opening and its sections typed where
 * they stand as one text editor (`StartHereWords`: a heading starts each
 * section), then its credit line typed in place at the foot (one line, with
 * bold, italic and links). The title line is kept as stored and not offered:
 * the member's page never draws it.
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone and sent only when Save is pressed, whole,
 * to the page's Save with the mark it opened on; checked here first by the
 * model's own check (`pageProblems`), so a page the Save would refuse says so
 * without a request. Saved, it is live at once for everybody with a place.
 *
 * THE MENU offers "Copy as Markdown": the page as typed, by the guide's own
 * writer, which the Weeks tab's loader reads back. Put on the clipboard;
 * nothing is sent.
 */
export default function StartHereEditor({ data }: { data: StartHereEditorData }) {
  const [stored, setStored] = useState(data.stored);
  const [page, setPage] = useState<StartHerePage>({ lead: data.stored.lead, sections: data.stored.sections });
  const [credit, setCredit] = useState<Run[]>(data.stored.credit);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [said, setSaid] = useState<{ words: string; lines: string[] } | null>(null);
  const send = useSendPageSave(data.runId, "start-here", START_HERE);

  const typed = { lead: page.lead, sections: page.sections, credit };
  const unsaved = JSON.stringify(typed) !== JSON.stringify({ lead: stored.lead, sections: stored.sections, credit: stored.credit });

  const save = async () => {
    if (saving || !unsaved) return;
    const problems = pageProblems("start-here", { title: stored.title, ...typed });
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

  const menu: PageMenuItem[] = [
    {
      key: "markdown",
      label: READY_WORDS.copyAsMarkdown,
      onPress: async () => {
        try {
          await navigator.clipboard.writeText(startHereToMarkdown({ title: stored.title, ...typed }));
          return READY_WORDS.copied;
        } catch {
          return READY_WORDS.notCopied;
        }
      },
    },
  ];

  return (
    <PageFrame
      data={data}
      pageName={START_HERE}
      unsaved={unsaved}
      saving={saving}
      savedAt={savedAt}
      onSave={() => void save()}
      seeItAsHref={data.seeItAsHref}
      menu={menu}
      notices={said ? <CalmNotice tone="warn" words={said.words} lines={said.lines} /> : null}
    >
      <div className={guideStyles.page}>
        <article className={`${guideStyles.article} ${styles.article}`}>
          <p className={guideStyles.eyebrow}>{data.eyebrow}</p>
          <h1 className={guideStyles.title}>{START_HERE}</h1>
          <StartHereWords value={page} onChange={setPage} readOnly={saving} dates={data.dates} />
          <div className={guideStyles.foot}>
            <ProseSlot
              line
              value={credit}
              onChange={setCredit}
              label={COURSE_PAGE_WORDS.creditLabel}
              readOnly={saving}
              max={G.creditChars}
              placeholder={COURSE_PAGE_WORDS.creditAsks}
            />
          </div>
        </article>
      </div>
    </PageFrame>
  );
}
