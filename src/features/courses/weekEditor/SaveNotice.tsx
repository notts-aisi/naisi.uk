"use client";

import { CalmNotice } from "@/components/ui/EditorParts";
import { PANEL_WORDS } from "@/lib/courses/weekEdit/pageWords";
import type { WeekEditorData } from "@/lib/courses/weekEditor/pageData";
import type { SaveOutcome } from "@/lib/courses/weekEditor/store";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";

/**
 * WHAT THE PAGE SAYS AFTER SAVE IS PRESSED, under the top bar: the Save's
 * answer (`SaveOutcome`, which keeps everything the route answered, the
 * record's `saveId` and whether the week is `live` among it), or the
 * problems the typing brings, said before anything is sent. The step that
 * tells people about a change adds its offer here, in this file alone.
 */

/** What the page has to say about a Save: its answer, or what stopped it being sent. */
export type Said = { kind: "outcome"; outcome: SaveOutcome } | { kind: "problems"; problems: string[] };

/** One notice: its words, the lines under them, its tone, and whether it offers to read the week again. */
export type Notice = { words: string; lines: string[]; tone: "calm" | "warn"; reopen: boolean };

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
      // the route's own sentence says so; refused by the gate, its sentence is a bare code, so the page's own says it.
      return outcome.signedOut
        ? { words: outcome.error, lines: [EDITOR_WORDS.signedOut], tone: "warn", reopen: false }
        : { words: EDITOR_WORDS.notAllowed, lines: [], tone: "warn", reopen: false };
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

/**
 * Props: `data` (the page's), `said` (the Save's answer, or the problems that
 * stopped it), `unsaved` (something has been typed since: an offer about the
 * Save just made no longer holds), `reopen()` (read the week again, asking
 * first when something is unsaved).
 */
export default function SaveNotice({ said, reopen }: { data: WeekEditorData; said: Said | null; unsaved: boolean; reopen: () => void }) {
  const notice = said ? noticeOfSaid(said) : null;
  if (!notice) return null;
  return (
    <CalmNotice tone={notice.tone} words={notice.words} lines={notice.lines} action={notice.reopen ? { label: PANEL_WORDS.openAgain, onPress: reopen } : null} />
  );
}
