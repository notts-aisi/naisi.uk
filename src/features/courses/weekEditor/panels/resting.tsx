"use client";

import { PanelHint, PanelPart } from "@/components/ui/EditorParts";
import { weekMinutesWords } from "@/lib/courses/weekEditor/outline";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import type { ToolProps } from "../tools";
import styles from "../weekEditor.module.css";

/**
 * THE PANEL WITH NOTHING CHOSEN: the week's minutes in all, added up from
 * the sections, and how to choose something. The step that brings the
 * week's settings (Ready and what is still missing, its owner, when it
 * opens) adds them here, in this file alone: it is handed what the top
 * bar's tools are (`ToolProps`).
 */
export default function RestingPanel({ blocks }: ToolProps) {
  return (
    <>
      <PanelPart title={EDITOR_WORDS.minutesInAll}>
        <p className={styles.panelValue}>{weekMinutesWords(blocks)}</p>
        <PanelHint>{EDITOR_WORDS.addedUp}</PanelHint>
      </PanelPart>
      <PanelPart>
        <PanelHint>{EDITOR_WORDS.chooseAnything}</PanelHint>
      </PanelPart>
    </>
  );
}
