"use client";

import type { ComponentType } from "react";
import { BlockFrame, PublicMarker } from "@/components/ui/EditorParts";
import type { BlockType, WeekBlock } from "@/lib/courses/weekBlocks/model";
import { kindOf, titleOf } from "@/lib/courses/weekEditor/outline";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import BlockHandle from "./BlockHandle";
import BlockMenu from "./BlockMenu";
import LinkBoxKind from "./kinds/linkBox";
import OtherKind from "./kinds/other";
import ReadingKind from "./kinds/reading";
import ReflectionKind from "./kinds/reflection";
import SectionKind from "./kinds/section";
import TaskKind from "./kinds/task";
import TextKind from "./kinds/text";
import WrittenAnswerKind from "./kinds/writtenAnswer";
import { frameIdOf, type KindProps } from "./kinds/types";

/**
 * ONE BLOCK ON THE EDITOR'S PAGE, IN ITS FRAME: the kind's own file draws the
 * block (`kinds/<kind>.tsx`, one file a kind, every other kind through
 * `kinds/other.tsx`), and the frame round it is the one thing chosen. The
 * handle and the block's menu are their own files.
 */
const KINDS: Partial<Record<BlockType, ComponentType<KindProps<never>>>> = {
  part: SectionKind,
  text: TextKind,
  source: ReadingKind,
  reflection: ReflectionKind,
  task: TaskKind,
  linkBox: LinkBoxKind,
  writtenAnswer: WrittenAnswerKind,
};

export default function EditorBlock({ block, ctx, sectionNumber = null, inSection = false }: KindProps) {
  const Kind = (KINDS[block.type] ?? OtherKind) as ComponentType<KindProps>;
  const kindName = kindOf(block.type);
  return (
    <BlockFrame
      id={frameIdOf(block.id)}
      kindName={kindName}
      label={EDITOR_WORDS.frameLabel(kindName, titleOf(block))}
      selected={ctx.selected === block.id}
      onSelect={() => ctx.select(block.id)}
      handle={<BlockHandle blockId={block.id} label={EDITOR_WORDS.frameLabel(kindName, titleOf(block))} readOnly={ctx.readOnly} />}
      more={<BlockMenu blockId={block.id} readOnly={ctx.readOnly} />}
      marker={ctx.publicIds.has(block.id) ? <PublicMarker words={EDITOR_WORDS.alsoOnPublic} /> : null}
    >
      <Kind block={block as WeekBlock} ctx={ctx} sectionNumber={sectionNumber} inSection={inSection} />
    </BlockFrame>
  );
}
