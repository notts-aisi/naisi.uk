"use client";

import { useAuth } from "@/auth/AuthProvider";
import {
  canApproveCourse,
  canApproveEvent,
  canApproveNewsletter,
  canDraftCourse,
  canDraftEvent,
  canDraftNewsletter,
} from "@/lib/firestore/users";
import { PART_TOO_LONG_TO_SHOW } from "@/lib/html/partTooLongWords";
import styles from "./PartTooLongNote.module.css";

/**
 * WHAT STAFF SEE WHERE A RICH TEXT BLOCK TOO LONG TO DRAW WOULD HAVE BEEN.
 *
 * `BlockView` draws this in place of a block the cleaner refuses for its
 * length, its depth or its images (`richTextProblem`): one quiet line, the
 * same for every such block, to an admin, a committee member, or anybody
 * holding a drafting or approving permission, so whoever can edit it knows a
 * part is missing. Everybody else, signed in or not, sees nothing, as before.
 *
 * It takes no props: nothing of the block (its words, its length) reaches the
 * browser through it. It reads who is signed in from the provider the root
 * layout mounts and draws nothing until that is known, so a page's server
 * HTML never holds it and a cached public page stays cached.
 */
export default function PartTooLongNote() {
  const { role, permissions } = useAuth();
  if (!role) return null;
  const viewer = { role, permissions };
  const staff =
    role === "admin" ||
    role === "committee" ||
    canDraftNewsletter(viewer) ||
    canApproveNewsletter(viewer) ||
    canDraftEvent(viewer) ||
    canApproveEvent(viewer) ||
    canDraftCourse(viewer) ||
    canApproveCourse(viewer);
  if (!staff) return null;
  return <p className={styles.note}>{PART_TOO_LONG_TO_SHOW}</p>;
}
