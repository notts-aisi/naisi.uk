"use client";

import { NearLimit, PanelHint } from "@/components/ui/EditorParts";
import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import { weekBlocksProblems, type InTheSessionBlock } from "@/lib/courses/weekBlocks/model";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import { IN_THE_SESSION_WORDS } from "@/lib/courses/weekEditor/words/inTheSession";
import ProseSlot from "../ProseSlot";
import type { KindFields, KindProps } from "./types";

/** Where each of In the session's own fields is set, and why (held to the model's type by the compiler and by a guard). */
export const FIELDS: KindFields<InTheSessionBlock> = {
  body: { place: "page", why: "what will happen in the session, typed in place under its heading through the one slot for words with marks" },
  beforeYouCome: {
    place: "page",
    why: "what to do before coming, typed in place under the session's words, starting “Before you come” as the week's reader knows it",
  },
  minutes: { place: "panel", why: "a whole number in the panel, or none (no key); it counts toward the section that holds it" },
  pairs: {
    place: "panel",
    why: "the switch “People work in pairs this week” in the panel; changing it stores the laptop switch too, so the words before you come no longer decide",
  },
  laptop: {
    place: "panel",
    why: "the switch “Bring a laptop” in the panel, offered while the session is in pairs; changing it stores the pairs switch too",
  },
};

/**
 * What the week's own check refuses in what to do before coming, in its own
 * words: the check run on this block alone, less what it says of the same
 * block with nothing there, so only what these words cause is said. Empty
 * while they keep to it.
 */
export function beforeYouComeRefusals(block: InTheSessionBlock): string[] {
  const without = new Set(weekBlocksProblems([{ ...block, beforeYouCome: [] }]));
  return weekBlocksProblems([block]).filter((problem) => !without.has(problem));
}

/**
 * IN THE SESSION ON THE EDITOR'S PAGE, at the top of the week or inside a
 * section, drawn as the member's page draws it (the member's own classes):
 * its heading, "In the session", the session's words, then what to do before
 * coming, each typed in place through the one slot for words with marks.
 * Under what to do before coming, while it can be typed, a quiet staff line
 * says what the week's check asks of it, and the check's own refusal is
 * said there the moment the words break it, as the other slots say theirs.
 * Its minutes are set in its panel (`panels/inTheSession.tsx`). A session in
 * pairs draws each reader's own pair on the member's page; here nobody has
 * one.
 */
export default function InTheSessionKind({ block, ctx }: KindProps<InTheSessionBlock>) {
  return (
    <div className={blockStyles.section}>
      <div className={blockStyles.sectionHead}>
        <h2 className={blockStyles.h2}>{IN_THE_SESSION_WORDS.bodyLabel}</h2>
      </div>
      <ProseSlot
        value={block.body}
        onChange={(body: Prose) => ctx.setBlock(block.id, { ...block, body })}
        label={IN_THE_SESSION_WORDS.bodyLabel}
        holds={{ lists: true, table: true }}
        readOnly={ctx.readOnly}
        className={blockStyles.body}
        placeholder={IN_THE_SESSION_WORDS.bodyPlaceholder}
      />
      <ProseSlot
        value={block.beforeYouCome}
        onChange={(beforeYouCome: Prose) => ctx.setBlock(block.id, { ...block, beforeYouCome })}
        label={IN_THE_SESSION_WORDS.beforeLabel}
        holds={{ lists: true }}
        readOnly={ctx.readOnly}
        className={`${blockStyles.body} ${blockStyles.beforeYouCome}`}
        placeholder={IN_THE_SESSION_WORDS.beforePlaceholder}
      />
      {!ctx.readOnly && (
        <>
          <PanelHint>{IN_THE_SESSION_WORDS.beforeRule}</PanelHint>
          {beforeYouComeRefusals(block).map((problem) => (
            <NearLimit key={problem} words={problem} />
          ))}
        </>
      )}
    </div>
  );
}
