"use client";

import { ChoiceOfFewWithOff } from "@/components/ui/EditorChoice";
import { PanelHint, PanelPart } from "@/components/ui/EditorParts";
import type { TextBlock } from "@/lib/courses/weekBlocks/model";
import { canBeWhy, TOP_TEXT_ROLES, withRole, type TopTextRole } from "@/lib/courses/weekEditor/textBlock";
import { TEXT_WORDS } from "@/lib/courses/weekEditor/words/text";
import type { PanelProps } from "./types";

/**
 * Whether this kind has a form of its own in the panel: a Text's is what it
 * is (its words and heading are typed on the page).
 */
export const HAS_FORM = true;

const ROLE_WORDS: Record<TopTextRole, string> = {
  why: TEXT_WORDS.why,
  before: TEXT_WORDS.before,
  section: TEXT_WORDS.headingAndWords,
};

/** The role chosen among the three, or null for words at the top with no role of their own. */
function chosenRole(block: TextBlock): TopTextRole | null {
  return (TOP_TEXT_ROLES as readonly string[]).includes(block.role) ? (block.role as TopTextRole) : null;
}

/**
 * THE PANEL FOR A CHOSEN TEXT: what it is. At the top of a week, one of
 * three: Why this week, Before the session, or a heading and words. A week
 * has one Why this week, so on a second Text that choice is off and says
 * why. Before the session's time is never typed; the panel says exactly
 * when Save writes it. A text inside a section is always words; the panel
 * says so. Nothing here is sent until Save.
 */
export default function TextPanel({ block, blocks, setBlock, readOnly }: PanelProps<TextBlock>) {
  // Inside a section (not one of the week's own blocks), a Text is always words.
  if (!blocks.some((top) => top.id === block.id)) {
    return (
      <PanelPart>
        <PanelHint>{TEXT_WORDS.inSection}</PanelHint>
      </PanelPart>
    );
  }
  const whyOff = canBeWhy(blocks, block) ? null : TEXT_WORDS.whyTaken;
  return (
    <PanelPart>
      <ChoiceOfFewWithOff<TopTextRole>
        label={TEXT_WORDS.whatItIs}
        options={TOP_TEXT_ROLES.map((role) => ({ value: role, label: ROLE_WORDS[role], off: role === "why" ? whyOff : null }))}
        value={chosenRole(block)}
        onChange={(role) => {
          if (role === "why" && whyOff) return;
          setBlock(block.id, withRole(block, role));
        }}
        stacked
        disabled={readOnly}
      />
      <PanelHint>{TEXT_WORDS.oneWhy}</PanelHint>
      <PanelHint>{TEXT_WORDS.beforeTime}</PanelHint>
    </PanelPart>
  );
}
