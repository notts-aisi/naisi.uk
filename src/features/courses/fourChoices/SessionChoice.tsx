"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";
import type { SwapSessionView } from "@/lib/courses/fourChoices/model";
import {
  GOING,
  GO_TO_THIS_ONE,
  GROUP_LABEL,
  HELD_ONLINE_COUNTS_ONLINE,
  ROOM_LABEL,
  coveringWords,
  groupWithWords,
  hoursOf,
  sessionDayWords,
} from "@/lib/courses/fourChoices/pageWords";
import { FACILITATOR_TO_BE_CONFIRMED, FULL_THIS_WEEK, SWAP_REFUSAL } from "@/lib/courses/fourChoices/words";
import { useMemberWrites } from "../memberWrites";
import { useCardRefresh } from "../nextSession/refresh";
import { pressSwap } from "./swapPressed";
import styles from "./fourChoices.module.css";

/**
 * ONE OF THE WEEK'S OTHER SESSIONS, as a participant on an intake's course is
 * offered it: its day, its hours, the places left this week ("1 place",
 * "Full this week"), its room, its group with its facilitators ("Facilitator
 * to be confirmed" with none) and whoever is covering it, each as the server
 * answered it (`SwapSessionView`). "Go to this one" only where the answer
 * offers it, so a full session, one that has started and one the swap would
 * refuse have no button.
 *
 * The press is the swap at once, with no "are you sure" (it can be undone):
 * `then` is where the person goes after it (Home, from the swap page and the
 * miss page), or nowhere, for a card that is read again in place. A refusal is
 * the route's own sentence. Its answer (who was emailed, and whether every
 * email went) is kept in the page's memory for the card drawn next
 * (`./swapPressed.ts`), which says who was told only from it.
 *
 * A session held online for everybody that week says so in one line: going
 * to it counts as coming online, not in person (`heldOnline`, the server's).
 *
 * `compact`: the shorter shape the miss page and the card after an absence
 * draw (its day and its hours on one line, then the group and the room under it).
 */
export default function SessionChoice({
  runId,
  weekNumber,
  session,
  todayKey,
  compact = false,
  locked = false,
  then = null,
}: {
  runId: string;
  weekNumber: number;
  session: SwapSessionView;
  /** London's day now, "2027-03-04": "Tomorrow" beside tomorrow's session. */
  todayKey: string;
  compact?: boolean;
  locked?: boolean;
  /** Where to go once it went through; null reads the card again in place. */
  then?: string | null;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const refreshCard = useCardRefresh();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hours = hoursOf(session.startsAt, session.endsAt);
  const full = session.tag === FULL_THIS_WEEK;
  const group = groupWithWords(session.groupName, session.facilitators);

  async function go() {
    setBusy(true);
    setProblem(null);
    // Through the page's writes, the answer kept for the card drawn next (who was emailed, and whether every email went).
    const answer = await pressSwap(writes, { runId, weekNumber, groupId: session.groupId });
    setBusy(false);
    if (!answer.ok) {
      setProblem(answer.error ?? SWAP_REFUSAL.nothing);
      return;
    }
    if (then) router.push(then);
    else {
      router.refresh();
      refreshCard();
    }
  }

  const tag = session.tag ? <span className={full ? `${styles.tag} ${styles.tagFull}` : styles.tag}>{session.tag}</span> : null;
  const covering = session.covering ? <p className={styles.quiet}>{coveringWords(session.covering)}</p> : null;
  const noFacilitator = session.facilitators.length === 0 && !session.covering ? <p className={styles.quiet}>{FACILITATOR_TO_BE_CONFIRMED}</p> : null;

  return (
    <div className={styles.session} data-session={session.groupId}>
      {compact ? (
        <>
          <div className={styles.sessionHead}>
            <p className={styles.line}>{[sessionDayWords(session, todayKey), hours].filter(Boolean).join(", ")}</p>
            {tag}
          </div>
          <p className={styles.line}>{group}</p>
          {covering ?? noFacilitator}
          {session.room && <p className={styles.quiet}>{session.room}</p>}
        </>
      ) : (
        <>
          <div className={styles.sessionHead}>
            <div>
              <p className={styles.sessionDay}>{sessionDayWords(session, todayKey)}</p>
              {hours && <p className={styles.sessionWhen}>{hours}</p>}
            </div>
            {tag}
          </div>
          <dl className={styles.facts}>
            {session.room && (
              <>
                <dt>{ROOM_LABEL}</dt>
                <dd>{session.room}</dd>
              </>
            )}
            <dt>{GROUP_LABEL}</dt>
            <dd>
              {group}
              {session.covering ? <span className={styles.quiet}> {coveringWords(session.covering)}</span> : null}
              {session.facilitators.length === 0 && !session.covering ? <span className={styles.quiet}> {FACILITATOR_TO_BE_CONFIRMED}</span> : null}
            </dd>
          </dl>
        </>
      )}
      {/* Held online for everybody: going to it counts as coming online, not in person. */}
      {session.heldOnline && <p className={styles.quiet}>{HELD_ONLINE_COUNTS_ONLINE}</p>}
      {session.offered && (
        <div className={styles.press}>
          <Button type="button" onClick={() => void go()} disabled={!hydrated || locked || busy}>
            {busy ? GOING : GO_TO_THIS_ONE}
          </Button>
          <p className={styles.problem} role="status">
            {problem ?? ""}
          </p>
        </div>
      )}
    </div>
  );
}
