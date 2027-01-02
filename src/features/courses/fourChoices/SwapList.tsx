"use client";

import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import { ALREADY_OVER_HEADING, NO_OTHER_SESSION_HAS_ROOM, hoursOf, londonKeyOf, noOtherSessionHasRoom, overLineWords, swapIntroWords } from "@/lib/courses/fourChoices/pageWords";
import SessionChoice from "./SessionChoice";
import styles from "./fourChoices.module.css";

/**
 * GO TO ANOTHER SESSION THIS WEEK, the page's body on an intake's course: the
 * week's other sessions in day order as the server answered them, the places
 * left in each this week, a full one with no button, those already over
 * listed under "Already over". "Go to this one" swaps at once and goes Home.
 * "No other session this week has room." only when every other session is
 * full or over, or there is none; when nothing is offered for another
 * reason, nothing is said of why.
 */
export default function SwapList({ runId, view, locked }: { runId: string; view: FourChoicesView; locked: boolean }) {
  const todayKey = londonKeyOf(new Date());
  const ahead = view.swap.sessions.filter((each) => !each.over);
  const over = view.swap.sessions.filter((each) => each.over);
  return (
    <div className={styles.stack}>
      <p className={styles.quiet}>{swapIntroWords(view.weekNumber, view.own.groupName)}</p>
      {/* Said only when it is why: no other session this week has room (every one full or over, or none). Nothing offered for another reason says nothing of why. */}
      {noOtherSessionHasRoom(view.swap.sessions) && <p className={styles.line}>{NO_OTHER_SESSION_HAS_ROOM}</p>}
      {ahead.map((session) => (
        <SessionChoice key={session.groupId} runId={runId} weekNumber={view.weekNumber} session={session} todayKey={todayKey} locked={locked} then="/dashboard" />
      ))}
      {over.length > 0 && (
        <div className={styles.stack}>
          <p className={styles.overHeading}>{ALREADY_OVER_HEADING}</p>
          <ul className={styles.over}>
            {over.map((session) => (
              <li key={session.groupId} className={styles.quiet}>
                {overLineWords({ day: session.day, hours: hoursOf(session.startsAt, session.endsAt), groupName: session.groupName })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
