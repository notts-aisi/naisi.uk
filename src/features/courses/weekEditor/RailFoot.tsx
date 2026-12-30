"use client";

import { afterTheDraw } from "@/components/ui/EditorMenu";
import { NearLimit } from "@/components/ui/EditorParts";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { addSection, roomIn, sectionNumberOf } from "@/lib/courses/weekEditor/moves";
import { MOVE_WORDS } from "@/lib/courses/weekEditor/words/moves";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import { frameIdOf } from "./kinds/types";
import styles from "./RailFoot.module.css";

/**
 * THE FOOT OF THE RAIL, where a section is added: "Add a section", always
 * there. A section added goes after the week's last section, empty and with
 * no title, chosen, with the focus in its title ready to type; the rail
 * follows. A limit that is near at the week's top is said here before it is
 * reached; at it, "Add a section" is off and the line says so.
 *
 * Props: `blocks` (the week as typed); `replaceBlocks(next, select?)` (the
 * store's: the new list, and the block to choose after it); `select(id)`
 * (the page's: choose, bring into view and focus); `readOnly`.
 */
export default function RailFoot({
  blocks,
  replaceBlocks,
  select,
  readOnly,
}: {
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
}) {
  const room = roomIn(blocks, null);
  const full = Boolean(room?.full);
  const add = () => {
    const made = addSection(blocks);
    if (!made) return;
    replaceBlocks(made.blocks, made.id);
    // Its title, found by the name the section's drawing gives it, whatever else the section draws before it.
    const title = EDITOR_WORDS.sectionTitleLabel(sectionNumberOf(made.blocks, made.id));
    afterTheDraw(() => {
      select(made.id);
      const frame = document.getElementById(frameIdOf(made.id));
      [...(frame?.querySelectorAll<HTMLInputElement>("input") ?? [])].find((input) => input.getAttribute("aria-label") === title)?.focus();
    });
  };
  return (
    <div className={styles.foot}>
      {room?.near && <NearLimit words={full ? MOVE_WORDS.fullTop : MOVE_WORDS.nearTop(room.count, room.max)} />}
      <HydratedUiButton
        type="button"
        variant="secondary"
        size="md"
        fullWidth
        leading={
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        }
        disabled={readOnly || full}
        onClick={add}
      >
        {MOVE_WORDS.addSection}
      </HydratedUiButton>
    </div>
  );
}
