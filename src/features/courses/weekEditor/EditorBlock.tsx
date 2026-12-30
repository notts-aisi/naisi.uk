"use client";

import type { ComponentType } from "react";
import { BlockFrame, PublicMarker } from "@/components/ui/EditorParts";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { kindOf, titleOf } from "@/lib/courses/weekEditor/outline";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import BlockHandle from "./BlockHandle";
import BlockMenu from "./BlockMenu";
import { editorKindOf } from "./kindList";
import { chooseIdOf, frameIdOf } from "./kinds/types";
// A statement of its own: the props guard reads `type <Name>Props` in a file as a declaration.
import type { KindProps } from "./kinds/types";

/**
 * ONE BLOCK ON THE EDITOR'S PAGE, IN ITS FRAME: the kind's own file draws the
 * block (`kindList.ts`: one file a kind, every other kind through
 * `kinds/other.tsx`), and the frame round it is the one thing chosen. The
 * handle and the block's menu are their own files, handed the week and the
 * store's ways to change it.
 */
export default function EditorBlock({ block, ctx, sectionNumber = null, inSection = false }: KindProps) {
  const Kind = editorKindOf(block.type).Kind as ComponentType<KindProps>;
  const kindName = kindOf(block.type);
  const label = EDITOR_WORDS.frameLabel(kindName, titleOf(block));
  return (
    <BlockFrame
      id={frameIdOf(block.id)}
      chooseId={chooseIdOf(block.id)}
      kindName={kindName}
      label={label}
      chooseLabel={EDITOR_WORDS.chooseLabel(label)}
      selected={ctx.selected === block.id}
      onSelect={() => ctx.select(block.id)}
      handle={<BlockHandle blockId={block.id} label={label} readOnly={ctx.readOnly} />}
      more={<BlockMenu blockId={block.id} blocks={ctx.blocks} replaceBlocks={ctx.replaceBlocks} select={ctx.select} countsOf={ctx.countsOf} readOnly={ctx.readOnly} />}
      marker={ctx.publicIds.has(block.id) ? <PublicMarker words={EDITOR_WORDS.alsoOnPublic} /> : null}
    >
      <Kind block={block as WeekBlock} ctx={ctx} sectionNumber={sectionNumber} inSection={inSection} />
    </BlockFrame>
  );
}
