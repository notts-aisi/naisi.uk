"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";
import { CANT_MAKE_IT_REFUSAL } from "@/lib/courses/cantMakeIt/words";
import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import {
  GOING_COUNTS_IN_PERSON,
  GO_TO_ANOTHER_SESSION,
  JOIN_ONLINE_CHOICE,
  JOIN_ONLINE_LINE,
  MISS_THIS_WEEK,
  MOVE_FOR_GOOD,
  NO_OTHER_SESSION_HAS_ROOM,
  cantMakeTitleWords,
  hoursOf,
  londonKeyOf,
  missSessionWords,
  noOtherSessionHasRoom,
} from "@/lib/courses/fourChoices/pageWords";
import { useMemberWrites } from "../memberWrites";
import CantMakeIt from "../weekly/CantMakeIt";
import leaving from "../leaving/Leaving.module.css";
import { choicePages, dueSessionOfView, isTonight } from "./FourChoicesSheet";
import SessionChoice from "./SessionChoice";
import styles from "./fourChoices.module.css";

/**
 * THE ONE PAGE "CAN’T MAKE IT" OPENS, on an intake's course, for one week, in
 * the owner's order (2 Jan 2027), top to bottom:
 *
 *  1. The week's other sessions, with the line above them that going to one
 *     counts as coming in person unless it says it is online (no allowance is
 *     named: this page does not read the course's certificate rule); "Go to
 *     this one" on each the swap would write now, the only primary button
 *     here, and on a session held online
 *     for everybody its own line that it counts as coming online. With none
 *     that has room, one sentence in their place, and the page goes on. In a
 *     week they go to another group's session (their own swap, or a visit
 *     staff arranged) this part is not drawn at all while the swap would take
 *     none: nothing in it could be pressed, and the week's card (the swap's,
 *     or the visit's) carries the way back. A visit to a session not
 *     happening may be replaced, so there the part is drawn.
 *  2. The named place for where they stand against their allowance
 *     (`STANDING`, below), just above joining online.
 *  3. "Join online", a secondary button, with its line: who it is for and how
 *     it counts. It writes what the card's sheet wrote: their word on the
 *     session they are due at that week (`online.at`, the host's in a week
 *     they go to another group's).
 *  4. "Miss this week", a secondary button, last: today's "Can’t make it" for
 *     their own session, which sends the session and the press and NOTHING
 *     ELSE (no reason is asked for or kept). Once said, "I can make it after all".
 *  5. A quiet link to move for good, where the course offers it.
 *
 * Each press then goes Home, where the card says what was done. Nothing on
 * this page is a heading of the sessions' rank but the page's own title.
 */

/**
 * WHERE THEY STAND AGAINST THEIR ALLOWANCE: how many sessions they can still
 * join online or miss before the certificate is at risk. A named place, just
 * above "Join online", left EMPTY here: the line that goes here, and its
 * figures, are the certificate pieces'.
 */
export const STANDING: ReactNode = null;

export default function MissForm({ runId, view, locked }: { runId: string; view: FourChoicesView; locked: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const [busy, setBusy] = useState<"miss" | "online" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const now = new Date();
  const todayKey = londonKeyOf(now);
  const due = dueSessionOfView(view);
  // A week they go to another group's session (their own swap, or a visit staff arranged) where the swap would take
  // none: the sessions' part is left out altogether, the line, the list and the sentence for no room alike (the week's
  // card, the swap's or the visit's, carries the way back). A visit to a session not happening may be replaced, so
  // the swap is offered and the part is drawn.
  const leaveSessionsOut = view.visiting !== null && !view.swap.offered;
  // Still to come, full ones included (tagged, with no button); none with room: one sentence in their place.
  const ahead = view.swap.sessions.filter((each) => !each.over);
  const noRoom = noOtherSessionHasRoom(view.swap.sessions);
  // The session joining online is said on: the one they are due at that week, as the server answered it.
  const onlineAt = view.online.at;
  const online = view.online.offered && !view.online.said && onlineAt !== null;

  async function tell() {
    setBusy("miss");
    setProblem(null);
    const answer = await writes
      .cantMakeIt({ groupId: view.own.groupId, sessionKey: view.own.sessionKey, cantMakeIt: true })
      .catch(() => ({ ok: false, error: undefined }));
    setBusy(null);
    if (!answer.ok) {
      setProblem(answer.error ?? CANT_MAKE_IT_REFUSAL.failed);
      return;
    }
    router.push("/dashboard");
  }

  async function joinOnline() {
    if (!onlineAt) return;
    setBusy("online");
    setProblem(null);
    const answer = await writes.joiningOnline({ groupId: onlineAt.groupId, sessionKey: onlineAt.sessionKey, online: true }).catch(() => ({ ok: false, error: undefined }));
    setBusy(null);
    if (!answer.ok) {
      setProblem(answer.error ?? CANT_MAKE_IT_REFUSAL.failed);
      return;
    }
    router.push("/dashboard");
  }

  return (
    <>
      <h1 className={leaving.pageTitle}>{cantMakeTitleWords({ tonight: isTonight(due, now), day: due.day })}</h1>
      <div className={styles.stack}>
        <p className={styles.line}>{missSessionWords({ weekNumber: view.weekNumber, groupName: due.groupName, day: due.day, hours: hoursOf(due.startsAt, due.endsAt) })}</p>
        {!leaveSessionsOut && (
          <section className={styles.part} aria-label={GO_TO_ANOTHER_SESSION}>
            {noRoom ? (
              <p className={styles.line}>{NO_OTHER_SESSION_HAS_ROOM}</p>
            ) : (
              <>
                <p className={styles.quiet}>{GOING_COUNTS_IN_PERSON}</p>
                {ahead.map((session) => (
                  <SessionChoice key={session.groupId} runId={runId} weekNumber={view.weekNumber} session={session} todayKey={todayKey} compact locked={locked} then="/dashboard" />
                ))}
              </>
            )}
          </section>
        )}
        {STANDING}
        {online && (
          <div className={styles.part}>
            <div className={styles.press}>
              <Button type="button" variant="secondary" onClick={() => void joinOnline()} disabled={!hydrated || locked || busy !== null}>
                {JOIN_ONLINE_CHOICE}
              </Button>
            </div>
            <p className={styles.quiet}>{JOIN_ONLINE_LINE}</p>
          </div>
        )}
        {view.miss.told ? (
          <CantMakeIt view={{ groupId: view.own.groupId, sessionKey: view.own.sessionKey, day: view.own.day, told: true }} locked={locked} />
        ) : (
          view.miss.offered && (
            <div className={styles.part}>
              <div className={styles.press}>
                <Button type="button" variant="secondary" onClick={() => void tell()} disabled={!hydrated || locked || busy !== null}>
                  {MISS_THIS_WEEK}
                </Button>
              </div>
              {view.miss.words && <p className={styles.quiet}>{view.miss.words}</p>}
            </div>
          )
        )}
        <p className={styles.problem} role="status">
          {problem ?? ""}
        </p>
        {view.move.offered && (
          <Link className={styles.link} href={choicePages(runId, view.weekNumber).move}>
            {MOVE_FOR_GOOD}
          </Link>
        )}
      </div>
    </>
  );
}
