"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";
import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import {
  CHANGED_YOUR_MIND,
  IF_YOU_CANT_MAKE_EITHER,
  NO_OTHER_SESSION_HAS_ROOM,
  SEE_YOUR_SESSIONS,
  STILL_COME,
  SWAPPED_THIS_WEEK,
  goBackUntilWords,
  weekdayOfKey,
  goBackWords,
  hoursOf,
  londonKeyOf,
  missedHeadingWords,
  noOtherSessionHasRoom,
  pressToldWords,
  withGroupThisWeekWords,
  withNamesWords,
} from "@/lib/courses/fourChoices/pageWords";
import type { OverviewVisit } from "@/lib/courses/visit/view";
import { cancelOutcomeLine } from "@/lib/courses/visit/words";
import { JOIN_ONLINE, LINK_IS_HERE } from "@/lib/courses/sessionChange/words";
import { FOR_JOINING_ONLINE } from "@/lib/courses/joiningOnline/words";
import { useMemberWrites } from "../memberWrites";
import { useCardRefresh } from "../nextSession/refresh";
import { isTonight } from "./FourChoicesSheet";
import SessionChoice from "./SessionChoice";
import { forgetSwap, swapPressedFor } from "./swapPressed";
import weekly from "@/features/courses/weekly/weekly.module.css";
import styles from "./fourChoices.module.css";

/**
 * TWO STATES OF A PARTICIPANT'S SESSION CARD ON AN INTAKE'S COURSE, each from
 * the server's answer (`FourChoicesView`) and nothing worked out here:
 *
 *  - `SwapDoneCard`: after they went to another session for the week. While
 *    they can still go back (`visiting.until`), "You’ve swapped for this week",
 *    with who was told only straight after their own press in this tab (from
 *    its answer: "have been told" when every email went, else that they
 *    couldn’t be emailed), and under the card "Changed your mind?" with "Go
 *    back to tonight’s session": today's cancel, pressed at once. After that,
 *    the card for the host's session alone.
 *  - `AbsenceCard`: "You missed Thursday’s session", said only when the answer
 *    says so (the register is finished and does not say they came), with the
 *    week's sessions still to come to go to instead (or, when none has room,
 *    one sentence saying so), what a certificate needs
 *    where the course has a rule, and "See your sessions". Where they stand
 *    against that rule is a named place left empty here.
 */

/** Where they stand against what a certificate needs: a named place, empty until the step that says it. */
const STANDING: ReactNode = null;

export function SwapDoneCard({
  runId,
  view,
  visit,
  label,
  ownGroupName,
  backOn,
  answers,
  locked = false,
}: {
  runId: string;
  view: FourChoicesView;
  visit: OverviewVisit;
  /** "Your next session · week 4", or "". */
  label: string;
  ownGroupName: string;
  /** Their own group's next session after the week, "Thu 11 Mar", or "" when not known. */
  backOn: string;
  /** The card's buttons ("Can’t make it", and the way back once they have said they are joining online), or nothing. */
  answers: ReactNode;
  locked?: boolean;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const refreshCard = useCardRefresh();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const visiting = view.visiting;
  const host = visiting ? view.swap.sessions.find((each) => each.groupId === visiting.groupId) : undefined;
  if (!visiting || !host) return null;
  const now = new Date();
  const canGoBack = visiting.until !== null;
  // Who was told, only from this tab's own press: "have been told" when every email went, else that they could not be
  // emailed. Read again later (a reload, another device), nothing is said of telling: nothing kept says an email went.
  const told = hydrated ? pressToldWords(swapPressedFor(runId, view.weekNumber, visiting.groupId)) : "";

  async function goBack() {
    setBusy(true);
    setProblem(null);
    let answer: { status: number; kind?: unknown } = { status: 0 };
    try {
      answer = await writes.cancelVisit({ runId, weekNumber: view.weekNumber });
    } catch {
      // Never reached the server: said as not gone through.
    }
    setBusy(false);
    if (answer.status !== 200) {
      setProblem(cancelOutcomeLine(answer, visit.hostName, visit.firstName));
      return;
    }
    forgetSwap(runId, view.weekNumber);
    router.refresh();
    refreshCard();
  }

  return (
    <div className={styles.stack}>
      {canGoBack && (
        <section className={styles.notice} aria-label={SWAPPED_THIS_WEEK}>
          <p className={styles.noticeTitle}>{SWAPPED_THIS_WEEK}</p>
          {told && <p className={styles.quiet}>{told}</p>}
        </section>
      )}
      <section className={weekly.ticket} aria-label={label || withGroupThisWeekWords(host.groupName)}>
        <div className={weekly.ticketBody}>
          {label && (
            <div className={weekly.nextHead}>
              <p className={weekly.ticketEyebrow}>{label}</p>
            </div>
          )}
          <h2 className={weekly.ticketWhen}>{withGroupThisWeekWords(host.groupName)}</h2>
          <p className={`${weekly.ticketRoom} ${weekly.nextLine}`}>{[host.day, hoursOf(host.startsAt, host.endsAt)].filter(Boolean).join(", ")}</p>
          {host.room && <p className={`${weekly.ticketRoom} ${weekly.nextLine}`}>{host.room}</p>}
          {withNamesWords(host.covering ? [host.covering] : host.facilitators) && (
            <p className={`${weekly.ticketWith} ${weekly.nextLine}`}>{withNamesWords(host.covering ? [host.covering] : host.facilitators)}</p>
          )}
          {answers && <div className={weekly.ticketActions}>{answers}</div>}
          {canGoBack && (
            <div className={styles.part}>
              <p className={styles.noticeTitle}>{CHANGED_YOUR_MIND}</p>
              <p className={styles.quiet}>{goBackUntilWords({ until: visiting.until, now, groupName: ownGroupName, backOn })}</p>
              <div className={styles.press}>
                <Button type="button" variant="secondary" onClick={() => void goBack()} disabled={!hydrated || locked || busy}>
                  {goBackWords({ tonight: isTonight(view.own, now), weekday: weekdayOfKey(view.own.dateKey) })}
                </Button>
                <p className={styles.problem} role="status">
                  {problem ?? ""}
                </p>
              </div>
            </div>
          )}
        </div>
        {visit.meetingUrl && (
          <div className={`${weekly.ticketFoot} ${weekly.joinFoot}`}>
            <a className={weekly.joinButton} href={visit.meetingUrl} target="_blank" rel="noopener noreferrer">
              {JOIN_ONLINE}
            </a>
            <p className={weekly.joinNote}>
              {FOR_JOINING_ONLINE} {LINK_IS_HERE}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

export function AbsenceCard({
  runId,
  view,
  certificateNeeds,
  locked = false,
}: {
  runId: string;
  view: FourChoicesView;
  certificateNeeds: string | null;
  locked?: boolean;
}) {
  if (!view.afterAbsence) return null;
  const todayKey = londonKeyOf(new Date());
  const left = view.swap.sessions.filter((each) => !each.over);
  return (
    <section className={weekly.ticket} aria-label={missedHeadingWords(view.afterAbsence.words)}>
      <div className={weekly.ticketBody}>
        <div className={weekly.nextHead}>
          <p className={weekly.ticketEyebrow}>{`Week ${view.weekNumber}`}</p>
        </div>
        <h2 className={weekly.ticketWhen}>{missedHeadingWords(view.afterAbsence.words)}</h2>
        {/* None still to come has room (every one full or over, or none): said in their place. */}
        {noOtherSessionHasRoom(view.swap.sessions) ? (
          <p className={styles.quiet}>{NO_OTHER_SESSION_HAS_ROOM}</p>
        ) : (
          <>
            <p className={styles.quiet}>{STILL_COME}</p>
            <div className={styles.stack}>
              {left.map((session) => (
                <SessionChoice key={session.groupId} runId={runId} weekNumber={view.weekNumber} session={session} todayKey={todayKey} compact locked={locked} />
              ))}
            </div>
          </>
        )}
        <div className={styles.part}>
          <p className={styles.noticeTitle}>{IF_YOU_CANT_MAKE_EITHER}</p>
          {STANDING}
          {certificateNeeds && <p className={styles.quiet}>{certificateNeeds}</p>}
          <Link className={styles.link} href={`/learn/${encodeURIComponent(runId)}/sessions`}>
            {SEE_YOUR_SESSIONS}
          </Link>
        </div>
      </div>
    </section>
  );
}
