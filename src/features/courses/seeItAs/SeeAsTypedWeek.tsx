"use client";

import { useCallback, useEffect, useRef } from "react";
import { MissingThing } from "@/components/ui/EditorParts";
import Select from "@/components/ui/Select";
import { useHistoryDismiss } from "@/hooks/useHistoryDismiss";
import { useHydrated } from "@/hooks/useHydrated";
import { SEE_AS_ROLES, readsAsAGroup, type SeeAsRole } from "@/lib/courses/seeItAs/roles";
import type { SeeTypedAnswer } from "@/lib/courses/seeItAs/typed";
import { GROUP_CHOICE, NOT_OPEN_YET_LINE, ROLE_CHOICE_WORDS, SEE_IT_AS_WHO, seeingAsWords } from "@/lib/courses/seeItAs/words";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { missingOf } from "@/lib/courses/weekEditor/missing";
import { READY_WORDS } from "@/lib/courses/weekEditor/words/ready";
import { SEE_TYPED_WORDS } from "@/lib/courses/weekEditor/words/seeItAs";
import SeeAsWeek from "./SeeAsWeek";
import styles from "./seeAs.module.css";
import own from "./seeTyped.module.css";

/**
 * THE WEEK EDITOR'S "SEE IT AS": the week as the editor's page holds it,
 * saved or not, drawn by the member's own week page for one of "See it as"'s
 * readers (`SeeAsWeek`, inside writes held in the page), from what the
 * server answered for the week as typed (`SeeTypedAnswer`). It FETCHES
 * NOTHING and WRITES NOTHING: every choice (a reader, a group) and the way
 * back are handed to the editor's tool, which asks again; what is typed or
 * ticked on the member's page here stays in this view and is gone when it
 * closes.
 *
 * Marked as every "See it as" page is: the reader's line ("Nothing you type
 * here is saved.") across the top, the staff lines under it, and the line
 * over a week nobody taking part can open yet; with "Back to editing" in
 * place of "Back to my view", since it returns to the editor with what is
 * typed kept. Beside the week, "Still missing" from the one list of what a
 * week lacks (`missingOf`, the same the panel and "Mark as ready" read), each
 * with "Go to it", which goes back to editing on that block. The member's
 * page's links to other pages are not followed from here: they would leave
 * the editor, and what is typed in it.
 *
 * A MODAL: a `<dialog>` opened with `showModal()` as it is drawn, so while it
 * is open the browser itself makes everything else on the page inert: the
 * editor underneath (its Week menu, "Mark as ready", Save, the way back, the
 * "See it as" press) can be neither reached by the keyboard nor read by a
 * screen reader, and Tab stays inside the view. The kit's `Modal` is a
 * centred panel at most 56rem wide and 85% of the window high over a scrim,
 * which holds Tab with a listener of its own and leaves the page behind it in
 * the accessibility tree; this view is the member's whole week page across
 * the whole window. Escape, and a phone's own request to close, go back to
 * editing through the tool, which takes the view off the page.
 *
 * BACK CLOSES IT FIRST: while it is open the view keeps one history entry of
 * its own on top (`useHistoryDismiss`, the kit's hook as the kit's `Modal`
 * uses it), so the browser's Back (a mouse button, a swipe) takes that entry
 * off and goes back to editing, and nothing else is moved: with something
 * typed, the editor's "Leave without saving?" is not asked from under the
 * view, and with nothing typed, the editor is not left with the view still
 * drawn. Every other way out ("Back to editing", Escape, the browser's own
 * request to close, "Go to it") takes the same entry off first, so the
 * history is as it was before the view opened, and only the first of them
 * counts.
 */
export default function SeeAsTypedWeek({
  runId,
  weekNumber,
  role,
  answer,
  blocks,
  ready,
  busy,
  problem,
  onRole,
  onGroup,
  onBack,
  onGo,
}: {
  runId: string;
  weekNumber: number;
  /** The reader the answer was drawn for. */
  role: SeeAsRole;
  answer: SeeTypedAnswer;
  /** The week's blocks as the editor's page holds them: what "Still missing" is worked out of. */
  blocks: readonly WeekBlock[];
  /** The week is marked ready, as the editor's page holds it. */
  ready: boolean;
  /** Another reader or group is on its way. */
  busy: boolean;
  /** Why the last choice was not drawn, or null. */
  problem: string | null;
  onRole: (role: SeeAsRole) => void;
  onGroup: (groupId: string) => void;
  onBack: () => void;
  onGo: (blockId: string) => void;
}) {
  // Drawn only after a press, so always hydrated; asked all the same, as every press on the site is gated.
  const hydrated = useHydrated();
  const lineRef = useRef<HTMLParagraphElement>(null);
  // Opened as a modal the moment it is on the page, before the reader's line takes the focus below.
  const openModal = useCallback((dialog: HTMLDialogElement | null) => {
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  // The reader's line takes the focus when the view opens and each time another reader or group is drawn.
  useEffect(() => {
    lineRef.current?.focus();
  }, [role, answer.groupId]);
  // The block "Go to it" was pressed for, or null: what closing goes back to once the view's history entry is off.
  const goingTo = useRef<string | null>(null);
  const dismiss = useHistoryDismiss(true, () => {
    const blockId = goingTo.current;
    if (blockId === null) onBack();
    else onGo(blockId);
  });
  // Only the first way out counts: a second (Escape and the browser's own close, say) would take a second entry off.
  const closing = useRef(false);
  const closeView = (blockId: string | null) => {
    if (closing.current) return;
    closing.current = true;
    goingTo.current = blockId;
    dismiss();
  };
  const missing = missingOf(blocks);
  return (
    <dialog
      ref={openModal}
      className={own.view}
      aria-label={SEE_TYPED_WORDS.viewLabel(weekNumber)}
      aria-busy={busy || undefined}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Escape goes back to editing, through the tool: not the editor's own Escape (which would choose nothing
        // underneath), and not the browser's own close of the dialog, which would leave it on the page.
        event.preventDefault();
        event.stopPropagation();
        closeView(null);
      }}
      onCancel={(event) => {
        // The browser's own request to close it (a phone's back gesture, say): back to editing, through the tool.
        event.preventDefault();
        closeView(null);
      }}
      // The member's page links to other weeks and pages; followed from here they would leave the editor and lose
      // what is typed in it, so none is followed but a link to a place on this same page.
      onClickCapture={(event) => {
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (link && !(link.getAttribute("href") ?? "").startsWith("#")) event.preventDefault();
      }}
    >
      <div className={own.inner}>
        <section className={styles.bar} aria-label={SEE_IT_AS_WHO}>
          <div className={styles.lineRow}>
            <p ref={lineRef} className={styles.line} role="status" tabIndex={-1}>
              {seeingAsWords(role)}
            </p>
            <button type="button" className={`${styles.back} ${own.backButton}`} disabled={!hydrated} onClick={() => closeView(null)}>
              {SEE_TYPED_WORDS.backToEditing}
            </button>
          </div>
          {answer.staffLines.map((line) => (
            <p key={line} className={styles.staffLine}>
              {line}
            </p>
          ))}
          <div className={styles.controls}>
            <div className={styles.field}>
              <span className={styles.label} id="see-typed-who">
                {SEE_IT_AS_WHO}
              </span>
              <ul className={styles.choices} role="list" aria-labelledby="see-typed-who">
                {SEE_AS_ROLES.map((each) => (
                  <li key={each}>
                    <button
                      type="button"
                      className={`${styles.choice} ${own.choiceButton}`}
                      aria-pressed={each === role}
                      disabled={busy || !hydrated}
                      onClick={() => {
                        if (each !== role) onRole(each);
                      }}
                    >
                      {ROLE_CHOICE_WORDS[each]}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {readsAsAGroup(role) && answer.groups.length > 0 && (
              <label className={styles.field}>
                <span className={styles.label}>{GROUP_CHOICE}</span>
                <Select
                  className={styles.groupSelect}
                  value={answer.groupId ?? answer.groups[0].id}
                  disabled={busy || !hydrated}
                  onChange={(event) => onGroup(event.currentTarget.value)}
                >
                  {answer.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.label}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
          {busy && (
            <p className={styles.staffLine} role="status">
              {SEE_TYPED_WORDS.drawing}
            </p>
          )}
          {problem && (
            <p className={own.problem} role="alert">
              {problem}
            </p>
          )}
        </section>

        {missing.length > 0 && (
          <section className={own.missing} aria-labelledby="see-typed-missing">
            <h2 className={own.missingHead} id="see-typed-missing">
              {READY_WORDS.stillMissing}
            </h2>
            <ul className={own.missingList} role="list">
              {missing.map((thing, at) => (
                <li key={`${thing.blockId}:${at}`}>
                  <MissingThing words={thing.words} goLabel={READY_WORDS.goToIt} onGo={() => closeView(thing.blockId)} />
                </li>
              ))}
            </ul>
            {!ready && <p className={styles.staffLine}>{SEE_TYPED_WORDS.notReadyUntil(weekNumber)}</p>}
          </section>
        )}

        {answer.cannot !== null || answer.week === null || answer.payload === null ? (
          <p className={styles.cannot}>{answer.cannot}</p>
        ) : (
          <>
            {answer.notOpenYet && <p className={styles.staffNote}>{NOT_OPEN_YET_LINE}</p>}
            <SeeAsWeek
              runId={runId}
              weekNumber={weekNumber}
              role={role}
              groupId={answer.groupId}
              week={answer.week}
              payload={answer.payload}
              guide={answer.guide}
              routes={answer.routes}
              predictions={answer.predictions}
            />
          </>
        )}
      </div>
    </dialog>
  );
}
