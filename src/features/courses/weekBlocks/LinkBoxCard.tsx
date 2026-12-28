"use client";

import { useCallback, useId, useRef, useState } from "react";
import Chip from "@/components/ui/Chip";
import { useDebouncedWrite } from "@/hooks/useDebouncedWrite";
import type { ExerciseResponseWire } from "@/app/api/courses/runs/[runId]/exercises/[exerciseId]/submit/route";
import { googleLinkKind, handInLinkHref, linkBoxProblem, HAND_IN_LINK_MAX } from "@/lib/courses/handIns/model";
import {
  CHECK_IT_OPENS,
  GOOGLE_DOCS_LINK,
  GOOGLE_DRIVE_LINK,
  HOW_TO_COPY_A_GOOGLE_LINK,
  NOT_SAVED,
  PASTE_A_LINK,
  driveOnlyHintWords,
  linkProblemWords,
} from "@/lib/courses/handIns/words";
import type { LinkBoxBlock } from "@/lib/courses/weekBlocks/model";
import type { WeekDue } from "@/lib/courses/weekWork/model";
import { savedLineWords } from "@/lib/courses/weekWork/words";
import { useMemberWrites } from "../memberWrites";
import { OpensElsewhere } from "./TaskCard";
import { useRegisterFlush } from "./weekSaves";
import styles from "./handIn.module.css";

/**
 * A LINK BOX, AS A PARTICIPANT MEETS IT: its label, the line under it, a box
 * for one https link ("Paste a link"), the "Google Docs link" chip and "Check
 * it opens" once what is there is a link, and, when it is wrong, why
 * (`linkProblemWords`). With "Google Drive or Docs only" on, the line that
 * says so and what sharing to set.
 *
 * SAVES AS YOU TYPE, through the box's own route (`putLinkBox`), one writer
 * through `useDebouncedWrite`. A link goes out only once it is one the box
 * takes; emptied, the box sends "" and its row goes. Done while it holds a
 * link: there is no button.
 *
 * Somebody taking part sees their own box; anybody else reads the label and
 * the line, with no box.
 */

type Props = {
  block: LinkBoxBlock;
  runId: string;
  weekId: string;
  row: ExerciseResponseWire | null;
  loaded: boolean;
  ownBox: boolean;
  canWrite: boolean;
  /** Who the link must open for, by first name, for the Drive or Docs line. */
  openFor: readonly string[];
  /** Who reads the link, in a sentence. */
  readers: string;
  due: WeekDue;
  now: Date;
  onSaved: (row: ExerciseResponseWire) => void;
};

export default function LinkBoxCard({ block, runId, weekId, row, loaded, ownBox, canWrite, openFor, readers, due, now, onSaved }: Props) {
  const fieldId = useId();
  // The page's writes: the box's route on the member's own page, the page itself in "See it as".
  const writes = useMemberWrites();
  const stored = row?.linkUrl ?? "";
  const [link, setLink] = useState(stored);
  const [touched, setTouched] = useState(false);
  const [seeded, setSeeded] = useState(stored);
  if (!touched && seeded !== stored) {
    setSeeded(stored);
    setLink(stored);
  }
  const dispatched = useRef(false);
  const write = useCallback(
    async (value: string, opts: { keepalive: boolean }) => {
      dispatched.current = true;
      onSaved(await writes.putLinkBox({ runId, weekId, boxId: block.id, linkUrl: value, keepalive: opts.keepalive }));
    },
    [block.id, onSaved, runId, weekId, writes],
  );
  const saver = useDebouncedWrite(write);
  useRegisterFlush(saver.flush);

  const problem = linkBoxProblem(block, link);
  const change = (next: string) => {
    setTouched(true);
    setLink(next);
    if (!canWrite) {
      saver.cancel();
      return;
    }
    // A link goes out once it is one the box takes; an emptied box that held one goes out as "".
    if (!next.trim()) {
      if (stored || dispatched.current) saver.push("");
      else saver.cancel();
      return;
    }
    if (linkBoxProblem(block, next) === null) saver.push(next.trim());
    else saver.cancel();
  };

  const showBox = ownBox && loaded;
  const google = problem === null && link.trim() ? googleLinkKind(link) : null;
  const href = problem === null && link.trim() ? handInLinkHref(link) : null;
  const savedAt = row?.savedAt ? new Date(row.savedAt) : null;
  const pending = touched && link.trim() !== stored.trim();

  return (
    <div className={styles.card}>
      <div className={styles.field}>
        {showBox ? (
          <label htmlFor={fieldId} className={styles.label}>
            {block.label}
          </label>
        ) : (
          <p className={styles.label}>{block.label}</p>
        )}
        {block.hint && <p className={styles.hint}>{block.hint}</p>}
        {showBox && (
          <>
            <input
              id={fieldId}
              className={styles.input}
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={PASTE_A_LINK}
              value={link}
              maxLength={HAND_IN_LINK_MAX + 20}
              readOnly={!canWrite}
              aria-invalid={problem !== null}
              aria-describedby={`${fieldId}-hint`}
              onChange={(event) => change(event.currentTarget.value)}
              onBlur={() => {
                if (canWrite) void saver.flush();
              }}
            />
            {href && (
              <div className={styles.linkRow}>
                {google ? <Chip tone="success" size="sm">{google === "docs" ? GOOGLE_DOCS_LINK : GOOGLE_DRIVE_LINK}</Chip> : <span />}
                <a className={styles.checkLink} href={href} target="_blank" rel="noopener noreferrer">
                  {CHECK_IT_OPENS}
                  <OpensElsewhere />
                </a>
              </div>
            )}
            <div id={`${fieldId}-hint`}>
              {problem ? (
                <>
                  <p className={styles.error} role="alert">
                    {linkProblemWords(problem)}
                  </p>
                  {problem === "notGoogle" && <p className={styles.hint}>{HOW_TO_COPY_A_GOOGLE_LINK}</p>}
                </>
              ) : (
                block.driveOnly && <p className={styles.hint}>{driveOnlyHintWords(openFor)}</p>
              )}
            </div>
            {saver.state === "error" && (
              <p className={styles.error} role="alert">
                {saver.error?.message || NOT_SAVED}
              </p>
            )}
            {writes.keeps && stored && savedAt && !pending && saver.state !== "error" && <p className={styles.hint}>{savedLineWords(savedAt, due, now)}</p>}
            <p className={styles.caption}>{readers}</p>
          </>
        )}
      </div>
    </div>
  );
}
