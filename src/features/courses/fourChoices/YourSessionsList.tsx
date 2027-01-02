"use client";

import { useRef, useState, type ReactNode } from "react";
import ChoiceSheet from "@/components/ui/ChoiceSheet";
import { useHydrated } from "@/hooks/useHydrated";
import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import {
  CANT_MAKE_A_LATER_WEEK,
  WEEK_BY_WEEK,
  WEEK_STATE_WORDS,
  hoursOf,
  weekChoiceWords,
  weekLineWords,
  type YourWeek,
} from "@/lib/courses/fourChoices/pageWords";
import { useMemberWrites } from "../memberWrites";
import { useRunOverview } from "../useRunOverview";
import excuse from "../excused/Excuse.module.css";
import CantMakeItChoices, { FourChoicesSheet } from "./FourChoicesSheet";
import styles from "./fourChoices.module.css";

/**
 * YOUR SESSIONS, the page's body on an intake's course: where they stand
 * against what a certificate needs (a named place, left empty until the step
 * that says it), today's one sentence of what a certificate needs where the
 * course has a rule, then week by week, each week's day, its group with the
 * room or the hours, and how it counted or when it is. The next week to come
 * has "Can’t make it", opening the four choices for that week; "Can’t make a
 * later week?" chooses one of the weeks after it first. Nothing is counted
 * here.
 */

/** Where they stand against what a certificate needs: a named place, empty until the step that says it. */
const STANDING: ReactNode = null;

export default function YourSessionsList({
  runId,
  weeks,
  locked,
  canChoose,
}: {
  runId: string;
  weeks: readonly YourWeek[];
  locked: boolean;
  /** The four choices can be asked for at all (an intake's course, a place that has them). */
  canChoose: boolean;
}) {
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const { data } = useRunOverview(runId);
  const certificateNeeds = data?.certificateNeeds ?? null;
  const laterRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<FourChoicesView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const ahead = weeks.filter((week) => week.ahead);
  const next = canChoose ? (ahead[0] ?? null) : null;
  const later = canChoose ? ahead.slice(1) : [];

  async function choose(weekNumber: number) {
    setProblem(null);
    const answer = await writes.weekChoices({ runId, weekNumber }).catch(() => ({ ok: false, choices: null, error: undefined }));
    const choices = answer.ok ? (answer.choices as FourChoicesView | null) : null;
    if (!choices) {
      setProblem(answer.error ?? "There’s nothing to choose for that week now.");
      return;
    }
    setPicked(choices);
  }

  return (
    <div className={styles.stack}>
      {STANDING}
      {certificateNeeds && <p className={styles.quiet}>{certificateNeeds}</p>}
      <h2 className={styles.sectionTitle}>{WEEK_BY_WEEK}</h2>
      <ol className={styles.weeks}>
        {weeks.map((week) => {
          const past = !week.ahead;
          return (
            <li key={week.weekNumber} className={styles.week}>
              <span className={styles.weekNumber}>{week.weekNumber}</span>
              <span className={styles.weekWords}>
                <span className={styles.line}>{week.day}</span>
                <span className={styles.quiet}>{weekLineWords({ groupName: week.groupName, room: week.room, hours: hoursOf(week.startsAt, week.endsAt), past })}</span>
              </span>
              <span className={styles.weekState}>{WEEK_STATE_WORDS[week.state]}</span>
              {next && next.weekNumber === week.weekNumber && (
                <span className={styles.weekPress}>
                  <CantMakeItChoices runId={runId} weekNumber={week.weekNumber} view={null} certificateNeeds={certificateNeeds} locked={locked} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {later.length > 0 && (
        <div className={styles.press}>
          <button
            ref={laterRef}
            type="button"
            className={excuse.ticketButton}
            aria-haspopup="dialog"
            aria-expanded={picking || picked !== null}
            onClick={() => setPicking(true)}
            // Opened in a view-as session too, so its weeks and their four choices can be seen; none of them can be pressed.
            disabled={!hydrated}
          >
            {CANT_MAKE_A_LATER_WEEK}
          </button>
          <p className={styles.problem} role="status">
            {problem ?? ""}
          </p>
          <ChoiceSheet<string>
            open={picking}
            onClose={() => setPicking(false)}
            anchorRef={laterRef}
            title={CANT_MAKE_A_LATER_WEEK}
            groups={[{ choices: later.map((week) => ({ value: String(week.weekNumber), label: weekChoiceWords(week.weekNumber, week.day) })) }]}
            onChoose={(value) => void choose(Number(value))}
          />
          {picked && (
            <FourChoicesSheet
              open
              onClose={() => setPicked(null)}
              anchorRef={laterRef}
              runId={runId}
              view={picked}
              certificateNeeds={certificateNeeds}
              locked={locked}
              onProblem={setProblem}
            />
          )}
        </div>
      )}
    </div>
  );
}
