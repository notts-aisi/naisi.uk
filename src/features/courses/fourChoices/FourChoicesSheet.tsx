"use client";

import { useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import ChoiceSheet, { type Choice } from "@/components/ui/ChoiceSheet";
import { useHydrated } from "@/hooks/useHydrated";
import { CANT_MAKE_IT, cantMakeItLabel } from "@/lib/courses/cantMakeIt/words";
import { tonightWord } from "@/lib/courses/memberPageWords";
import type { FourChoicesView, SwapSessionView } from "@/lib/courses/fourChoices/model";
import {
  COUNTS_AS_COMING,
  GO_TO_ANOTHER_SESSION,
  JOIN_ONLINE_CHOICE,
  MISS_THIS_WEEK,
  MOVE_FOR_GOOD,
  cantMakeTitleWords,
  haveRoomWords,
  hoursOf,
  londonKeyOf,
  sheetLeadWords,
} from "@/lib/courses/fourChoices/pageWords";
import { useMemberWrites } from "../memberWrites";
import { useCardRefresh } from "../nextSession/refresh";
import excuse from "../excused/Excuse.module.css";
import styles from "./fourChoices.module.css";

/**
 * "CAN’T MAKE IT" ON AN INTAKE'S COURSE: one button on the session card, and
 * the four choices it opens (a sheet from the bottom on a phone, a menu
 * under the button on a laptop: the kit's `ChoiceSheet`).
 *
 * Each row is drawn only where the server's answer offers it
 * (`FourChoicesView`), with the line the answer gives or its own
 * words beside it: "Go to another session this week" (its page), "Join
 * online" (today's "Joining online", pressed at once), "Miss this week" (its
 * page) and "Move to another group for good" (today's request to change
 * group). Under them, the place for where they stand against what a
 * certificate needs, which is left EMPTY here (that is said at its own step),
 * then the one sentence of what a certificate needs that the pages draw
 * today, where the course has a rule.
 *
 * The button carries the answer for its own week when it was handed one; for
 * any other week (Your sessions, and next week's card after an absence) it
 * reads that week's answer first through the page's writes
 * (`weekChoices`), so "See it as" reads nothing. `locked`, a view-as
 * session: drawn, the button opens the four choices so they can be seen,
 * and none of them can be pressed (every route refuses it too).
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

type ChoiceKey = "swap" | "online" | "miss" | "move";

/** The rows the answer offers, in the four choices' order, each with its line. */
export function choicesOf(view: FourChoicesView): Choice<ChoiceKey>[] {
  const out: Choice<ChoiceKey>[] = [];
  const room = view.swap.sessions.filter((each) => each.offered).length;
  if (view.swap.offered && room > 0) out.push({ value: "swap", label: GO_TO_ANOTHER_SESSION, detail: haveRoomWords(room) });
  // Joining their own group's session online: offered by the answer, not said yet, and not in a week they swapped (the host's card carries it).
  if (view.online.offered && !view.online.said && !view.visiting) out.push({ value: "online", label: JOIN_ONLINE_CHOICE, detail: COUNTS_AS_COMING });
  if (view.miss.offered && !view.miss.told) out.push({ value: "miss", label: MISS_THIS_WEEK, detail: view.miss.words });
  if (view.move.offered) out.push({ value: "move", label: MOVE_FOR_GOOD, detail: view.move.words });
  return out;
}

/**
 * Where they stand against what a certificate needs: a named place, empty
 * until the step that says it. Never a count here.
 */
const STANDING: string | null = null;

export function FourChoicesSheet({
  open,
  onClose,
  anchorRef,
  runId,
  view,
  certificateNeeds,
  locked,
  onSaidOnline,
  onProblem,
}: {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  runId: string;
  view: FourChoicesView;
  certificateNeeds: string | null;
  locked: boolean;
  onSaidOnline?: (said: boolean) => void;
  onProblem: (words: string | null) => void;
}) {
  const router = useRouter();
  const writes = useMemberWrites();
  const refreshCard = useCardRefresh();
  const due = dueSessionOfView(view);
  const pages = choicePages(runId, view.weekNumber);
  const now = new Date();
  const foot = [STANDING, certificateNeeds].filter((each): each is string => Boolean(each)).join(" ");

  async function joinOnline() {
    onProblem(null);
    const answer = await writes.joiningOnline({ groupId: view.own.groupId, sessionKey: view.own.sessionKey, online: true }).catch(() => ({ ok: false, error: undefined }));
    if (!answer.ok) {
      onProblem(answer.error ?? "That didn’t save. Check your connection and try again.");
      return;
    }
    onSaidOnline?.(true);
    router.refresh();
    refreshCard();
  }

  return (
    <ChoiceSheet<ChoiceKey>
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      title={cantMakeTitleWords({ tonight: isTonight(due, now), day: due.day })}
      lead={sheetLeadWords(due.groupName, hoursOf(due.startsAt, due.endsAt))}
      groups={[{ choices: choicesOf(view).map((choice) => ({ ...choice, disabled: locked })) }]}
      onChoose={(chosen) => {
        if (locked) return;
        if (chosen === "online") void joinOnline();
        else router.push(pages[chosen]);
      }}
      {...(foot ? { foot } : {})}
    />
  );
}

/**
 * The card's one button, "Can’t make it", and the sheet it opens for
 * `weekNumber`. `view` is the answer the card was handed; when it is about
 * another week, the week's own is read on the press.
 */
export default function CantMakeItChoices({
  runId,
  weekNumber,
  view,
  certificateNeeds,
  locked = false,
  onSaidOnline,
  label = CANT_MAKE_IT,
  className,
}: {
  runId: string;
  weekNumber: number;
  view: FourChoicesView | null;
  certificateNeeds: string | null;
  locked?: boolean;
  onSaidOnline?: (said: boolean) => void;
  label?: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [read, setRead] = useState<FourChoicesView | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = view && view.weekNumber === weekNumber ? view : read && read.weekNumber === weekNumber ? read : null;

  async function press() {
    setProblem(null);
    if (shown) {
      setOpen(true);
      return;
    }
    setBusy(true);
    const answer = await writes.weekChoices({ runId, weekNumber }).catch(() => ({ ok: false, choices: null, error: undefined }));
    setBusy(false);
    const choices = answer.ok ? (answer.choices as FourChoicesView | null) : null;
    if (!choices) {
      setProblem(answer.error ?? "There’s nothing to choose for that week now.");
      return;
    }
    setRead(choices);
    setOpen(true);
  }

  return (
    <div className={className ?? styles.press}>
      <button
        ref={anchorRef}
        type="button"
        className={excuse.ticketButton}
        data-four-choices=""
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={label === CANT_MAKE_IT && shown ? cantMakeItLabel(shown.own.day) : undefined}
        onClick={() => void press()}
        disabled={!hydrated || busy}
      >
        {label}
      </button>
      <p className={styles.problem} role="status">
        {problem ?? ""}
      </p>
      {shown && (
        <FourChoicesSheet
          open={open}
          onClose={() => setOpen(false)}
          anchorRef={anchorRef}
          runId={runId}
          view={shown}
          certificateNeeds={certificateNeeds}
          locked={locked}
          onSaidOnline={onSaidOnline}
          onProblem={setProblem}
        />
      )}
    </div>
  );
}
