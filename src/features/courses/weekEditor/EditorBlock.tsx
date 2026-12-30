"use client";

import type { ComponentType } from "react";
import { BlockFrame, PublicMarker } from "@/components/ui/EditorParts";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { findBlock } from "@/lib/courses/weekEditor/moves";
import { kindOf, titleOf } from "@/lib/courses/weekEditor/outline";
import { DRAG_WORDS } from "@/lib/courses/weekEditor/words/moves";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import BlockHandle from "./BlockHandle";
import BlockMenu from "./BlockMenu";
import { DropSpot, WasHere, useWeekDrag } from "./WeekDrag";
import { editorKindOf } from "./kindList";
import { chooseIdOf, frameIdOf } from "./kinds/types";
// A statement of its own: the props guard reads `type <Name>Props` in a file as a declaration.
import type { KindProps } from "./kinds/types";
import styles from "./drag.module.css";

/**
 * ONE BLOCK ON THE EDITOR'S PAGE, IN ITS FRAME: the kind's own file draws the
 * block (`kindList.ts`: one file a kind, every other kind through
 * `kinds/other.tsx`), and the frame round it is the one thing chosen. The
 * handle and the block's menu are their own files, handed the week and the
 * store's ways to change it.
 *
 * WHILE SOMETHING IS DRAGGED (`WeekDrag.tsx`): the gap before the block (and
 * after it, when it is the last of its list; inside an empty section, at its
 * foot) draws where a dragged block can land; the block being dragged keeps
 * its place, drawn only as the outline of where it was ("… was here"), and
 * while the keyboard drags it, its handle is drawn on that outline with the
 * focus. Sections are dragged by their handle in the rail, never on the page.
 */
export default function EditorBlock({ block, ctx, sectionNumber = null, inSection = false }: KindProps) {
  const Kind = editorKindOf(block.type).Kind as ComponentType<KindProps>;
  const kindName = kindOf(block.type);
  const label = EDITOR_WORDS.frameLabel(kindName, titleOf(block));
  const dragging = useWeekDrag()?.dragging ?? null;
  const found = dragging ? findBlock(ctx.blocks, block.id) : null;
  const lifted = dragging?.id === block.id;
  const byKeys = lifted && dragging?.via === "keyboard";
  return (
    <>
      {found && <DropSpot view="page" place={{ sectionId: found.sectionId, index: found.index }} />}
      <div className={`${styles.place} ${lifted ? styles.lifted : ""} ${byKeys ? styles.liftedByKeys : ""}`}>
        {lifted && <WasHere block={block} />}
        <BlockFrame
          id={frameIdOf(block.id)}
          chooseId={chooseIdOf(block.id)}
          kindName={kindName}
          label={label}
          chooseLabel={EDITOR_WORDS.chooseLabel(label)}
          selected={ctx.selected === block.id}
          onSelect={() => ctx.select(block.id)}
          handle={block.type === "part" ? null : <BlockHandle blockId={block.id} label={DRAG_WORDS.dragBlock} readOnly={ctx.readOnly} />}
          more={<BlockMenu blockId={block.id} blocks={ctx.blocks} replaceBlocks={ctx.replaceBlocks} select={ctx.select} countsOf={ctx.countsOf} readOnly={ctx.readOnly} />}
          marker={ctx.publicIds.has(block.id) ? <PublicMarker words={EDITOR_WORDS.alsoOnPublic} /> : null}
        >
          <Kind block={block as WeekBlock} ctx={ctx} sectionNumber={sectionNumber} inSection={inSection} />
          {block.type === "part" && block.blocks.length === 0 && <DropSpot view="page" place={{ sectionId: block.id, index: 0 }} />}
        </BlockFrame>
      </div>
      {found && found.index === found.list.length - 1 && <DropSpot view="page" place={{ sectionId: found.sectionId, index: found.list.length }} />}
    </>
  );
}
