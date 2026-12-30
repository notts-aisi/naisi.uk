"use client";

import { useCallback, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { EditorMenuButton, EditorMenuGroup, EditorMenuItem, EditorMenuNote, EditorMenuPanel, EditorMenuRule, afterTheDraw, announce, useMenuDismiss } from "@/components/ui/EditorMenu";
import { useHydrated } from "@/hooks/useHydrated";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import { duplicate, duplicateOff, findBlock, moreIdOf, moveBy, moveTargets, moveToSection, movedWords, remove, takenOutIdOf } from "@/lib/courses/weekEditor/moves";
import { COPY_WORDS, MOVE_WORDS } from "@/lib/courses/weekEditor/words/moves";
import styles from "./BlockMenu.module.css";
import { useCopyPage } from "./WeekDrag";
import { chooseIdOf, frameIdOf } from "./kinds/types";

/** Once the page has drawn the week again: bring a block into view, give its own press the focus (which names its kind and title), and say `said`. */
function afterwards(blockId: string, said: string | null) {
  afterTheDraw(() => {
    document.getElementById(frameIdOf(blockId))?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    document.getElementById(chooseIdOf(blockId))?.focus({ preventScroll: true });
    if (said) announce(said);
  });
}

/**
 * "MORE FOR THIS BLOCK": the chosen block's menu, at the top of its frame
 * (shown while the block is chosen).
 *
 *  - Move to: every other section by its number, a section that cannot take
 *    the block off with why (full; or, for a written answer people have
 *    sent, due another way than they sent it against), and the line that
 *    everybody's work goes too (a move keeps every id). Not offered for a
 *    block that cannot sit in a section, or in a week with no other section.
 *    Offered only to a block in a section: a block at the week's top moves up
 *    and down, so no move made here is one way.
 *  - Move up, Move down: inside its section, off at the ends; the focus
 *    stays on the moved block, and where it is now is said to a screen
 *    reader ("Moved up: N of M in section S").
 *  - An item that is off is still reached by the keyboard, its reason read
 *    with it.
 *  - Copy to another week: the course's other week and its section; the
 *    copy is saved into that week at once, through its own Save
 *    (`CopyToWeek.tsx`). Drawn only on the editor's page, which knows the
 *    course's weeks; off where the course has no other week.
 *  - Duplicate: a copy straight after it, every id inside it new, nobody's
 *    work with it, chosen. Off for a kind a week holds once, or a full place.
 *  - Remove: it goes from the page at once. Nothing is asked here and
 *    nothing is stored until Save, which asks first when anybody answered
 *    it; where it stood the add line says so, with Put it back as last saved.
 *
 * A section's menu ("More for this section") is Move up and Move down among
 * the sections, and Remove, which takes its blocks with it.
 *
 * Props: `blockId`; `blocks` (the week as typed); `replaceBlocks(next,
 * select?)` (the store's: every move, copy and removal is one new list, and
 * the block to choose after it); `select(id)` (the store's choice alone);
 * `countsOf(id)` (how many people have done something with a block);
 * `readOnly`.
 */
export default function BlockMenu({
  blockId,
  blocks,
  replaceBlocks,
  select,
  countsOf,
  readOnly,
}: {
  blockId: string;
  blocks: readonly WeekBlock[];
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  countsOf: (blockId: string) => BlockCounts;
  readOnly: boolean;
}) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const copyPage = useCopyPage();
  const root = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useMenuDismiss(root, open, close);
  const found = findBlock(blocks, blockId);
  if (!found) return null;
  const section = found.block.type === "part";
  const menuId = `${moreIdOf(blockId)}-menu`;

  const done = (next: WeekBlock[], choose: string, said: string | null) => {
    setOpen(false);
    replaceBlocks(next, choose);
    select(choose);
    afterwards(choose, said);
  };
  const moveTo = (sectionId: string) => {
    const next = moveToSection(blocks, blockId, sectionId);
    if (next) done(next, blockId, movedWords(next, blockId, "to"));
  };
  const step = (by: -1 | 1) => {
    const next = moveBy(blocks, blockId, by);
    if (next) done(next, blockId, movedWords(next, blockId, by < 0 ? "up" : "down"));
  };
  const copy = () => {
    const made = duplicate(blocks, blockId);
    if (made) done(made.blocks, made.id, null);
  };
  const takeOut = () => {
    // Where the focus goes once it is gone: its Put it back where the page says one, or the block beside it.
    const beside = found.list[found.index + 1] ?? found.list[found.index - 1] ?? null;
    const near = beside ? beside.id : found.sectionId;
    setOpen(false);
    replaceBlocks(remove(blocks, blockId), null);
    afterTheDraw(() => {
      const back = document.getElementById(takenOutIdOf(blockId))?.querySelector<HTMLButtonElement>("button");
      if (back) back.focus();
      else if (near) document.getElementById(chooseIdOf(near))?.focus();
    });
  };

  const targets = section ? null : moveTargets(blocks, blockId, (id) => countsOf(id).sent);
  const up = moveBy(blocks, blockId, -1) !== null;
  const down = moveBy(blocks, blockId, 1) !== null;
  const copyOff = section ? null : duplicateOff(blocks, blockId);

  // A press here is the menu's own: the frame round it does not choose its block again over what the press chose.
  const keepThePress = (event: MouseEvent<HTMLDivElement>) => event.stopPropagation();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    document.getElementById(moreIdOf(blockId))?.focus();
  };

  return (
    <div ref={root} className={styles.menu} onClick={keepThePress} onKeyDown={onKeyDown}>
      <EditorMenuButton
        id={moreIdOf(blockId)}
        label={section ? MOVE_WORDS.moreForSection : MOVE_WORDS.moreForBlock}
        open={open}
        controls={menuId}
        disabled={readOnly || !hydrated}
        onPress={() => setOpen((was) => !was)}
      />
      {open && (
        <EditorMenuPanel id={menuId} label={section ? MOVE_WORDS.moreForSection : MOVE_WORDS.moreForBlock} align="right">
          {targets && (
            <>
              <EditorMenuGroup name={MOVE_WORDS.moveTo}>
                {targets.map((target) => (
                  <EditorMenuItem
                    key={target.sectionId}
                    name={MOVE_WORDS.section(target.number)}
                    line={target.off === "full" ? MOVE_WORDS.fullSection : target.off === "due" ? MOVE_WORDS.dueOffLine : null}
                    disabled={target.off !== null}
                    onPress={() => moveTo(target.sectionId)}
                  />
                ))}
              </EditorMenuGroup>
              {targets.some((target) => target.off === "due") && <EditorMenuNote>{MOVE_WORDS.dueOff}</EditorMenuNote>}
              <EditorMenuNote>{MOVE_WORDS.workGoesToo}</EditorMenuNote>
              <EditorMenuRule />
            </>
          )}
          <EditorMenuItem name={MOVE_WORDS.moveUp} disabled={!up} onPress={() => step(-1)} />
          <EditorMenuItem name={MOVE_WORDS.moveDown} disabled={!down} onPress={() => step(1)} />
          <EditorMenuRule />
          {!section && copyPage && (
            <EditorMenuItem
              name={COPY_WORDS.copyToAnotherWeek}
              line={copyPage.weeks.some((week) => week.weekId !== copyPage.weekId) ? null : COPY_WORDS.noOtherWeek}
              disabled={!copyPage.weeks.some((week) => week.weekId !== copyPage.weekId)}
              onPress={() => {
                setOpen(false);
                // The dialog gives the focus back to what had it: the menu's own press, which stays.
                document.getElementById(moreIdOf(blockId))?.focus();
                copyPage.copy(found.block);
              }}
            />
          )}
          {!section && (
            <EditorMenuItem
              name={MOVE_WORDS.duplicate}
              line={copyOff === "heldOnce" ? MOVE_WORDS.heldOnce : copyOff === "full" ? (found.sectionId ? MOVE_WORDS.fullSection : MOVE_WORDS.fullTop) : null}
              disabled={copyOff !== null}
              onPress={copy}
            />
          )}
          <EditorMenuItem name={MOVE_WORDS.remove} onPress={takeOut} />
        </EditorMenuPanel>
      )}
    </div>
  );
}
