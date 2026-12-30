"use client";

import { useCallback, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { EditorAddLine, EditorAddLineNote } from "@/components/ui/EditorAddLine";
import { afterTheDraw, useMenuDismiss } from "@/components/ui/EditorMenu";
import { NearLimit } from "@/components/ui/EditorParts";
import { useHydrated } from "@/hooks/useHydrated";
import type { BlockType, WeekBlock } from "@/lib/courses/weekBlocks/model";
import type { BlockCounts } from "@/lib/courses/weekEdit/counts";
import { addBlock, addMenuOf, putBack, putBackOff, roomIn, sectionNumberOf, takenOut, takenOutIdOf, takenOutLine, type Room } from "@/lib/courses/weekEditor/moves";
import { MOVE_WORDS } from "@/lib/courses/weekEditor/words/moves";
import AddMenu from "./AddMenu";
import styles from "./AddLine.module.css";
import { kindHasForm } from "./kindList";

/** What a near limit says at a place, or nothing while it is not near. */
function limitWords(room: Room | null, inSection: boolean): string | null {
  if (!room?.near) return null;
  if (room.full) return inSection ? MOVE_WORDS.fullSection : MOVE_WORDS.fullTop;
  return inSection ? MOVE_WORDS.nearSection(room.count, room.max) : MOVE_WORDS.nearTop(room.count, room.max);
}

/**
 * THE SPACE WHERE A BLOCK CAN BE ADDED: between two blocks, at the foot of
 * a section and of a run of blocks at the week's top, and in the gap
 * before a first section, after a section, or in an empty week.
 *
 *  - At rest, between two blocks, it is only the space; pointed at, or
 *    reached by the keyboard, its "+" ("Add a block here"). At a section's
 *    foot it is always there: "Add to section N". Both only once some kind
 *    that can sit here has a form; until then, only the space. Pressed, the add menu
 *    floats over the page with what can be added here (`addMenuOf`: only
 *    kinds that can sit here and have a form, and never a second of a kind
 *    the week holds once, such as its outcomes), and a kind chosen goes
 *    exactly here, empty, chosen, its panel open, the rail following.
 *  - A limit that is near is said at a section's foot and in the menu
 *    before it is reached; at it, adding here is off and the line says so.
 *  - Where something was taken out and not saved yet (in `stored`, not in
 *    `blocks`): a quiet line when people did something with the block, and
 *    always for a section, saying that what was typed into it since the
 *    last Save is not kept, with "Put it back as last saved", which puts it
 *    back exactly as last saved (off, with why beside it, where its place
 *    is now full).
 *    Nothing is asked here: the Save asks, once, for everything.
 *  - With nothing to offer here and nothing to say, only the space.
 *
 * Props: `sectionId` (the section it sits in, or null at the week's top);
 * `index` (the place a block added here takes: in the section's blocks, or
 * in the week's own list at the top); `at` ("between" two blocks, the
 * "foot", or the "gap" before a first card that is a section, after a
 * section's card, or in an empty sheet); `blocks` (the week as typed);
 * `stored` (the week as stored: a block in it and not in `blocks` was taken
 * out here and not saved yet); `countsOf(id)` (how many people have done
 * something with a block); `replaceBlocks(next, select?)` (the store's: the
 * new list, and the block to choose after it); `select(id)` (the page's:
 * choose, bring into view and focus); `readOnly`.
 */
export default function AddLine({
  sectionId,
  index,
  at,
  blocks,
  stored,
  countsOf,
  replaceBlocks,
  select,
  readOnly,
}: {
  sectionId: string | null;
  index: number;
  at: "between" | "foot" | "gap";
  blocks: readonly WeekBlock[];
  stored: readonly WeekBlock[];
  countsOf: (blockId: string) => BlockCounts;
  replaceBlocks: (next: WeekBlock[], select?: string | null) => void;
  select: (id: string) => void;
  readOnly: boolean;
}) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);
  const menuId = useId();
  const close = useCallback(() => setOpen(false), []);
  useMenuDismiss(root, open, close);

  const inSection = sectionId !== null;
  const groups = addMenuOf(inSection ? "section" : "top", kindHasForm, blocks);
  const room = roomIn(blocks, sectionId);
  const limit = limitWords(room, inSection);
  const foot = at === "foot" && inSection;
  const offers = groups.length > 0 && !readOnly;
  const here = takenOut(blocks, stored).flatMap((item) => {
    if (item.line.sectionId !== sectionId || item.line.index !== index) return [];
    const words = takenOutLine(item, blocks, countsOf);
    return words ? [{ item, words }] : [];
  });
  if (!offers && here.length === 0) return <div className={styles[at]} aria-hidden="true" />;

  const add = (type: BlockType) => {
    const made = addBlock(blocks, { sectionId, index }, type);
    setOpen(false);
    if (!made) return;
    replaceBlocks(made.blocks, made.id);
    afterTheDraw(() => select(made.id));
  };
  const back = (id: string) => {
    const next = putBack(blocks, stored, id);
    if (!next) return;
    replaceBlocks(next, id);
    afterTheDraw(() => select(id));
  };
  // A press here is the add line's own: the section's frame round it is not chosen, and the page does not clear what is.
  const keepThePress = (event: MouseEvent<HTMLDivElement>) => event.stopPropagation();
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    root.current?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.focus();
  };

  const notes = (
    <>
      {foot && offers && limit && <NearLimit words={limit} />}
      {here.map(({ item, words }) => {
        // Off, with why beside it, where its place is full; not drawn where it could not come back for any other reason.
        const off = putBackOff(blocks, item);
        const press = !readOnly && hydrated && (off !== null || putBack(blocks, stored, item.id) !== null);
        return (
          <EditorAddLineNote
            key={item.id}
            id={takenOutIdOf(item.id)}
            words={words}
            action={press ? { label: MOVE_WORDS.putBack, off, onPress: () => back(item.id) } : null}
          />
        );
      })}
    </>
  );
  const shown = at === "gap" && blocks.length === 0;
  return (
    <div ref={root} className={styles.place} onClick={keepThePress} onKeyDown={onKeyDown}>
      {offers ? (
        <EditorAddLine
          at={at}
          label={MOVE_WORDS.addHere}
          footLabel={foot ? MOVE_WORDS.addToSection(sectionNumberOf(blocks, sectionId)) : null}
          shown={shown}
          open={open}
          disabled={!hydrated || Boolean(room?.full)}
          controls={menuId}
          onPress={() => setOpen((was) => !was)}
          notes={notes}
        >
          {open && <AddMenu id={menuId} groups={groups} limit={limit} full={Boolean(room?.full)} onAdd={add} />}
        </EditorAddLine>
      ) : (
        <div className={styles.notesOnly}>{notes}</div>
      )}
    </div>
  );
}
