"use client";

import blockStyles from "@/features/courses/weekBlocks/blockWeek.module.css";
import type { TextBlock } from "@/lib/courses/weekBlocks/model";
import ProseSlot from "../ProseSlot";
import type { KindProps } from "./types";

/**
 * A TEXT ON THE EDITOR'S PAGE, as the member's week draws it: at the top of
 * the week with its heading (Why this week, Before the session, a section of
 * the guide's own), or plain paragraphs; inside a section with a small
 * heading when it has one. Its words go through `ProseSlot`.
 */
export default function TextKind({ block, inSection = false }: KindProps<TextBlock>) {
  if (inSection) {
    return (
      <div className={blockStyles.partText}>
        {block.heading && <h4 className={blockStyles.h4}>{block.heading}</h4>}
        <ProseSlot value={block.body} label={block.heading || "Text"} holds={{ lists: true, table: true }} />
      </div>
    );
  }
  if (block.role === "plain") {
    return (
      <div className={blockStyles.section}>
        <ProseSlot value={block.body} label="Text" holds={{ lists: true, table: true }} />
      </div>
    );
  }
  return (
    <div className={blockStyles.section}>
      <div className={blockStyles.sectionHead}>
        <h2 className={blockStyles.h2}>{block.heading}</h2>
        {block.time && <span className={blockStyles.mono}>{block.time}</span>}
      </div>
      <ProseSlot value={block.body} label={block.heading} holds={{ lists: true, table: true }} className={block.role === "why" ? blockStyles.lede : blockStyles.body} />
    </div>
  );
}
