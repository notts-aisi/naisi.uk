"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { Prose } from "@/lib/courses/weekBlocks/prose";
import type { TextBlock } from "@/lib/courses/weekBlocks/model";
import ProseSlot from "../ProseSlot";
import type { KindProps } from "./types";

/**
 * A TEXT ON THE EDITOR'S PAGE, as the member's week draws it: at the top of
 * the week with its heading (Why this week, Before the session, a section of
 * the guide's own), or plain paragraphs; inside a section with a small
 * heading when it has one. Its words go through `ProseSlot`, handed to the
 * store as typed once they can be typed.
 */
export default function TextKind({ block, ctx, inSection = false }: KindProps<TextBlock>) {
  const slot = (label: string, className?: string) => (
    <ProseSlot
      value={block.body}
      onChange={(body: Prose) => ctx.setBlock(block.id, { ...block, body })}
      label={label}
      holds={{ lists: true, table: true }}
      readOnly={ctx.readOnly}
      className={className}
    />
  );
  if (inSection) {
    return (
      <div className={blockStyles.partText}>
        {block.heading && <h4 className={blockStyles.h4}>{block.heading}</h4>}
        {slot(block.heading || "Text")}
      </div>
    );
  }
  if (block.role === "plain") return <div className={blockStyles.section}>{slot("Text")}</div>;
  return (
    <div className={blockStyles.section}>
      <div className={blockStyles.sectionHead}>
        <h2 className={blockStyles.h2}>{block.heading}</h2>
        {block.time && <span className={blockStyles.mono}>{block.time}</span>}
      </div>
      {slot(block.heading, block.role === "why" ? blockStyles.lede : blockStyles.body)}
    </div>
  );
}
