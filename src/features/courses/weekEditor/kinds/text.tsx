"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import type { TextBlock } from "@/lib/courses/weekBlocks/model";
import { rolesHeading } from "@/lib/courses/weekEditor/textBlock";
import { TEXT_WORDS } from "@/lib/courses/weekEditor/words/text";
import LineSlot from "../LineSlot";
import ProseSlot from "../ProseSlot";
import { PastedTogether } from "../pastedTogether";
import type { KindFields, KindProps } from "./types";

/**
 * Where each of a Text's fields is set (the declaration the editor's field
 * guard reads).
 */
export const FIELDS: KindFields<TextBlock> = {
  role: {
    place: "panel",
    why: "What it is, in the panel: Why this week, Before the session, or a heading and words. A text inside a section is always words.",
  },
  heading: {
    place: "page",
    why: "Typed in place over the words when the text is a heading and words, or a small heading in a section. Why this week and Before the session carry their own, set with the role; words at the top of a week with no role of their own have none.",
  },
  time: {
    place: "worked out",
    why: "Only Before the session has one, and it is never typed: Save writes it from the minutes set on the blocks due before the session, once all of them have minutes and one changes (settleWeekBlocks); nothing fills it in by itself.",
  },
  body: {
    place: "page",
    why: "Typed in place, with bold, italics, links, the two lists and a table from the text toolbar.",
  },
};

/**
 * A TEXT ON THE EDITOR'S PAGE, drawn as the member's week draws it and typed
 * where it stands: at the top of the week with its heading (Why this week
 * and Before the session carry their own; a heading and words has its
 * heading typed in place) or plain words; inside a section with a small
 * heading, typed in place, when it has one or is chosen. Its words go
 * through `ProseSlot`, handed to the store as typed. A paste from a
 * document into its words splits at each heading into a new Text straight
 * after it (`paste`), and the Texts one paste made are marked together until
 * the next click.
 */
export default function TextKind({ block, ctx, inSection = false }: KindProps<TextBlock>) {
  const slot = (label: string, className?: string, placeholder: string = TEXT_WORDS.askWords) => (
    <ProseSlot
      value={block.body}
      onChange={(body: Prose) => ctx.setBlock(block.id, { ...block, body })}
      label={label}
      holds={{ lists: true, table: true }}
      readOnly={ctx.readOnly}
      className={className}
      placeholder={placeholder}
      paste={{ blockId: block.id, blocks: ctx.blocks, selected: ctx.selected, replaceBlocks: ctx.replaceBlocks }}
    />
  );
  const heading = (placeholder: string) => (
    <LineSlot
      value={block.heading}
      onChange={(next) => ctx.setBlock(block.id, { ...block, heading: next })}
      label={TEXT_WORDS.headingLabel}
      max={ctx.limits.textHeading}
      readOnly={ctx.readOnly}
      placeholder={placeholder}
    />
  );
  if (inSection) {
    const showHeading = block.heading !== "" || ctx.selected === block.id;
    return (
      <PastedTogether id={block.id} className={blockStyles.partText}>
        {showHeading && <h4 className={blockStyles.h4}>{heading(TEXT_WORDS.askSmallHeading)}</h4>}
        {slot(block.heading || TEXT_WORDS.wordsLabel)}
      </PastedTogether>
    );
  }
  if (block.role === "plain")
    return (
      <PastedTogether id={block.id} className={blockStyles.section}>
        {slot(TEXT_WORDS.wordsLabel)}
      </PastedTogether>
    );
  if (block.role === "section") {
    return (
      <PastedTogether id={block.id} className={blockStyles.section}>
        <div className={blockStyles.sectionHead}>
          <h2 className={blockStyles.h2}>{heading(TEXT_WORDS.askHeading)}</h2>
        </div>
        {slot(block.heading || TEXT_WORDS.wordsLabel)}
      </PastedTogether>
    );
  }
  const shown = rolesHeading(block);
  return (
    <div className={blockStyles.section}>
      <div className={blockStyles.sectionHead}>
        <h2 className={blockStyles.h2}>{shown}</h2>
        {block.time && <span className={blockStyles.mono}>{block.time}</span>}
      </div>
      {block.role === "why" ? slot(shown, blockStyles.lede, TEXT_WORDS.askWhy) : slot(shown, blockStyles.body)}
    </div>
  );
}
