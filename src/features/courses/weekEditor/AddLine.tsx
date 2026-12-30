"use client";

import styles from "./weekEditor.module.css";

/**
 * THE SPACE BETWEEN TWO BLOCKS. It is what spaces the blocks apart, and it
 * is where adding a block will be offered: the step that adds blocks fills
 * it (pointed at, a line and a button; open, the menu of what fits there).
 * Here it draws the space alone.
 *
 * Props: `sectionId` (the section it sits in, or null at the week's top),
 * `index` (the place a block added here would take), `readOnly`.
 */
export default function AddLine(_props: { sectionId: string | null; index: number; readOnly: boolean }) {
  return <div className={styles.addLine} aria-hidden="true" />;
}
