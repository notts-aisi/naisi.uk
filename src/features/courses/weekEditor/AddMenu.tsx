"use client";

import { EditorMenuGroup, EditorMenuItem, EditorMenuNote, EditorMenuPanel, EditorMenuRule } from "@/components/ui/EditorMenu";
import type { BlockType } from "@/lib/courses/weekBlocks/model";
import type { AddGroup } from "@/lib/courses/weekEditor/moves";
import { MOVE_WORDS } from "@/lib/courses/weekEditor/words/moves";
import styles from "./AddMenu.module.css";

/**
 * THE ADD MENU, OPEN: what can be added at one place, grouped as the menu
 * groups it, in two columns (one on a phone), each kind with its line, and
 * the menu's own line that a section is added from the rail. Only what the
 * place offers is drawn (`addMenuOf`): a kind that cannot sit there, or has
 * no form yet, is not in it. `limit` is a limit that is near, said here too;
 * at the limit (`full`) every kind is off.
 */
export default function AddMenu({
  id,
  groups,
  limit,
  full,
  onAdd,
}: {
  id: string;
  groups: readonly AddGroup[];
  limit: string | null;
  full: boolean;
  onAdd: (type: BlockType) => void;
}) {
  const column = (n: 1 | 2) =>
    groups
      .filter((group) => group.column === n)
      .map((group) => (
        <EditorMenuGroup key={group.name} name={group.name}>
          {group.offers.map((offer) => (
            <EditorMenuItem key={offer.type} name={offer.name} line={offer.line} disabled={full} onPress={() => onAdd(offer.type)} />
          ))}
        </EditorMenuGroup>
      ));
  return (
    <EditorMenuPanel id={id} label={MOVE_WORDS.addHere} wide>
      <div className={styles.columns}>
        <div className={styles.column}>{column(1)}</div>
        <div className={styles.column}>{column(2)}</div>
      </div>
      <EditorMenuRule />
      {limit && <EditorMenuNote>{limit}</EditorMenuNote>}
      <EditorMenuNote>{MOVE_WORDS.sectionFromRail}</EditorMenuNote>
    </EditorMenuPanel>
  );
}
