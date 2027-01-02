"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/hooks/useHydrated";
import { CANT_MAKE_IT, cantMakeItLabel } from "@/lib/courses/cantMakeIt/words";
import { tonightWord } from "@/lib/courses/memberPageWords";
import type { FourChoicesView, SwapSessionView } from "@/lib/courses/fourChoices/model";
import { londonKeyOf } from "@/lib/courses/fourChoices/pageWords";
import { useMemberWrites } from "../memberWrites";
import excuse from "../excused/Excuse.module.css";
import styles from "./fourChoices.module.css";

/**
 * "CAN’T MAKE IT" ON AN INTAKE'S COURSE: one button on the session card,
 * which opens ONE PAGE for that week (`/learn/[runId]/miss?week=N`, drawn by
 * `./MissForm.tsx`), in the owner's order: the week's other sessions first,
 * then joining online, then missing the week, then a quiet link to move for
 * good. Nothing online is pressed from a card: the page shows the other
 * sessions before anything else.
 *
 * The button carries the answer for its own week when it was handed one; for
 * any other week (Your sessions, and next week's card after an absence) it
 * reads that week's answer first through the page's writes (`weekChoices`),
 * so a week with nothing to choose says so in place, as it always has.
 * `locked`, a view-as session: the button opens the page so it can be seen,
 * and nothing on it can be pressed (every route refuses it too).
 */

/** Where the four choices' pages are, for one week. Built from the run's id alone. */
export function choicePages(runId: string, weekNumber: number) {
  const home = `/learn/${encodeURIComponent(runId)}`;
  return {
    swap: `${home}/another-session?week=${weekNumber}`,
    miss: `${home}/miss?week=${weekNumber}`,
    move: `${home}/change-group`,
  };
}

/** Whether a session the card was handed is this evening: the same London day as now, and the site's own Tonight rule (`tonightWord`). */
export function isTonight(session: { dateKey: string; startsAt: string | null }, now: Date): boolean {
  if (!session.startsAt || session.dateKey !== londonKeyOf(now)) return false;
  const startTimeLocal = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(session.startsAt));
  return tonightWord(startTimeLocal) === "Tonight";
}

/** The session the person is due at that week: the host's in a week they swapped, else their own group's. */
export function dueSessionOfView(view: FourChoicesView): { groupName: string; dateKey: string; day: string; startsAt: string | null; endsAt: string | null } {
  const host: SwapSessionView | undefined = view.visiting ? view.swap.sessions.find((each) => each.groupId === view.visiting?.groupId) : undefined;
  return host ?? view.own;
}

export type ChoiceKey = "swap" | "online" | "miss" | "move";

/**
 * What the page offers, in the page's order: another session this week
 * (where one has room and the swap would write it), joining online (offered
 * and not said yet; the host's session in a week they go to another group's),
 * missing the week (offered and not said yet) and moving for good. `said`:
 * whether they have said they are joining online, when the card knows better
 * than the answer it was handed (a press on the card since).
 */
export function choicesOf(view: FourChoicesView, said: boolean = view.online.said): ChoiceKey[] {
  const out: ChoiceKey[] = [];
  if (view.swap.offered) out.push("swap");
  if (view.online.offered && !said) out.push("online");
  if (view.miss.offered && !view.miss.told) out.push("miss");
  if (view.move.offered) out.push("move");
  return out;
}

/**
 * The card's one button, "Can’t make it", and the page it opens for
 * `weekNumber`. `view` is the answer the card was handed; when it is about
 * another week, the week's own is read on the press.
 */
export default function CantMakeItChoices({
  runId,
  weekNumber,
  view,
  label = CANT_MAKE_IT,
  className,
}: {
  runId: string;
  weekNumber: number;
  view: FourChoicesView | null;
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = view && view.weekNumber === weekNumber ? view : null;

  async function press() {
    setProblem(null);
    if (!shown) {
      setBusy(true);
      const answer = await writes.weekChoices({ runId, weekNumber }).catch(() => ({ ok: false, choices: null, error: undefined }));
      setBusy(false);
      const choices = answer.ok ? (answer.choices as FourChoicesView | null) : null;
      if (!choices) {
        setProblem(answer.error ?? "There’s nothing to choose for that week now.");
        return;
      }
    }
    router.push(choicePages(runId, weekNumber).miss);
  }

  return (
    <div className={className ?? styles.press}>
      <button
        type="button"
        className={excuse.ticketButton}
        data-four-choices=""
        aria-label={label === CANT_MAKE_IT && shown ? cantMakeItLabel(shown.own.day) : undefined}
        onClick={() => void press()}
        disabled={!hydrated || busy}
      >
        {label}
      </button>
      <p className={styles.problem} role="status">
        {problem ?? ""}
      </p>
    </div>
  );
}
