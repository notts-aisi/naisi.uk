"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { SaveState } from "@/components/ui/SavedFlash";
import { saveIntakeRequest } from "@/features/courses/intakeMutations";

/**
 * Setting an intake up, from the browser: every change goes through the
 * intake's own route (`PUT …/programmes/[intakeId]/intake`), which asks who is
 * calling and what they may change, and the page is drawn again from the
 * server once it lands. A refusal arrives as the server's own sentence.
 */

export type SaveLine = { state: SaveState; at: number | null; error: string | null };

const IDLE: SaveLine = { state: "idle", at: null, error: null };

/**
 * One part of the page, saved on its own: its save line ("Saving…", "Saved
 * 4:10pm", or the server's sentence) and the press that sends a change.
 * Answers whether it landed, so a form can close.
 */
export function useIntakeSave(termId: string, intakeId: string) {
  const router = useRouter();
  const [line, setLine] = useState<SaveLine>(IDLE);
  const save = useCallback(
    async (body: Record<string, unknown>): Promise<boolean> => {
      setLine({ state: "saving", at: null, error: null });
      try {
        await saveIntakeRequest(termId, intakeId, body);
        setLine({ state: "saved", at: Date.now(), error: null });
        router.refresh();
        return true;
      } catch (err) {
        setLine({ state: "error", at: null, error: err instanceof Error ? err.message : "That did not save. Try again." });
        return false;
      }
    },
    [router, termId, intakeId],
  );
  const fail = useCallback((error: string) => setLine({ state: "error", at: null, error }), []);
  const clear = useCallback(() => setLine(IDLE), []);
  return { line, save, fail, clear };
}
