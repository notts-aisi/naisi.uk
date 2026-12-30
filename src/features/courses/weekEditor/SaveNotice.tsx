"use client";

import { useState } from "react";
import { CalmNotice } from "@/components/ui/EditorParts";
import TellDialog from "@/features/applications/weeks/edit/TellDialog";
import { PANEL_WORDS, TELL_PAGE } from "@/lib/courses/weekEdit/pageWords";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import type { SaveOutcome } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import TestCopyLine from "./TestCopyLine";

/**
 * WHAT THE PAGE SAYS AFTER SAVE IS PRESSED, under the top bar: the Save's
 * answer (`SaveOutcome`, which keeps everything the route answered, the
 * record's `saveId` and whether the week is `live` among it), or the
 * problems the typing brings, said before anything is sent. Above it, on the
 * test copy of the site only, the one staff line about where weeks are
 * finished (`TestCopyLine`).
 *
 * TELLING PEOPLE IS ALWAYS ASKED, NEVER DONE: after a Save of a published
 * week, and only while nothing has been typed since, the notice reads
 * "Saved. Tell people about it?" with "Tell people about it", which opens the
 * Weeks tab's own dialog (`TellDialog`, Nobody to start, its preview and its
 * send through the `tell` route, which tells only about the newest save of a
 * published week). No dialog opens by itself, and a Save of a week nobody
 * reads yet offers nothing.
 */

/** What the page has to say about a Save: its answer, or what stopped it being sent. */
export type Said = { kind: "outcome"; outcome: SaveOutcome } | { kind: "problems"; problems: string[] };

/** One notice: its words, the lines under them, its tone, and whether it offers to read the week again. */
export type Notice = { words: string; lines: string[]; tone: "calm" | "warn"; reopen: boolean };

/**
 * The Save route's gate's whole sentence for somebody it no longer admits
 * (`weekEditGate`): a bare code, so the page says what happened in its own
 * words. Every other refusal of who is asking has a sentence of its own (an
 * admin who started a view-as session in another tab, above all), and that
 * sentence is shown as the route wrote it.
 */
export const GATE_REFUSAL = "Forbidden";

/** What a Save's answer says on the page, or null for a Save with nothing to add. */
export function noticeOf(outcome: SaveOutcome): Notice | null {
  switch (outcome.kind) {
    case "saved": {
      const lines = [...(outcome.remintedLine ? [outcome.remintedLine] : []), ...outcome.timesWritten];
      return lines.length > 0 ? { words: lines[0], lines: lines.slice(1), tone: "calm", reopen: false } : null;
    }
    case "nothing":
      return { words: outcome.summary, lines: outcome.timesWritten, tone: "calm", reopen: false };
    case "held":
    case "stale":
    case "refused":
      return { words: outcome.error, lines: [], tone: "warn", reopen: true };
    case "stopped":
      // Reading the week again would lose what was typed, and would not save it: the way on keeps it. Signed out,
      // the route's own sentence says so; refused by the gate, its sentence is a bare code, so the page's own says it;
      // refused with a sentence of the route's own (a view-as session, left by signing in again), that sentence, with
      // the same way on as signed out.
      if (outcome.error === GATE_REFUSAL && !outcome.signedOut) return { words: EDITOR_WORDS.notAllowed, lines: [], tone: "warn", reopen: false };
      return { words: outcome.error, lines: [EDITOR_WORDS.signedOut], tone: "warn", reopen: false };
    case "offline":
      return { words: EDITOR_WORDS.offline, lines: [], tone: "warn", reopen: false };
    case "failed":
      return { words: EDITOR_WORDS.failed, lines: [], tone: "warn", reopen: false };
    case "asks":
      return null;
  }
}

/** What is said for what was said: an answer's notice, or the first problem with the rest under it. */
export function noticeOfSaid(said: Said): Notice | null {
  if (said.kind === "outcome") return noticeOf(said.outcome);
  return { words: said.problems[0] ?? "", lines: said.problems.slice(1), tone: "warn", reopen: false };
}

/** The save the page may offer to tell people about: a Save of a published week, with nothing typed since; else null. */
export function tellableSaveOf(said: Said | null, unsaved: boolean): string | null {
  if (unsaved || said?.kind !== "outcome" || said.outcome.kind !== "saved" || !said.outcome.live) return null;
  return said.outcome.saveId;
}

/**
 * Props: `data` (the page's), `said` (the Save's answer, or the problems that
 * stopped it), `unsaved` (something has been typed since: an offer about the
 * Save just made no longer holds), `reopen()` (read the week again, asking
 * first when something is unsaved).
 */
export default function SaveNotice({ data, said, unsaved, reopen }: { data: WeekEditorData; said: Said | null; unsaved: boolean; reopen: () => void }) {
  const { runId, weekId } = data;
  const [telling, setTelling] = useState<string | null>(null);
  // The saves people were told about in this sitting: the offer is not made again for one of them.
  const [told, setTold] = useState<readonly string[]>([]);
  const notice = said ? noticeOfSaid(said) : null;
  const tellable = tellableSaveOf(said, unsaved);
  const offer = tellable !== null && !told.includes(tellable) ? tellable : null;
  return (
    <>
      <TestCopyLine shown={data.testCopy === true} />
      {offer ? (
        <CalmNotice
          words={TELL_PAGE.titleAfterSave}
          lines={notice ? [notice.words, ...notice.lines] : []}
          action={telling === offer ? null : { label: TELL_PAGE.tellFromHistory, onPress: () => setTelling(offer) }}
        />
      ) : (
        notice && (
          <CalmNotice tone={notice.tone} words={notice.words} lines={notice.lines} action={notice.reopen ? { label: PANEL_WORDS.openAgain, onPress: reopen } : null} />
        )
      )}
      {telling && (
        <TellDialog
          runId={runId}
          weekId={weekId}
          saveId={telling}
          afterSave
          onClose={() => setTelling(null)}
          onTold={() => setTold((now) => [...now, telling])}
        />
      )}
    </>
  );
}
