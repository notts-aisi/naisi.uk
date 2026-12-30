"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Chip from "@/components/ui/Chip";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { own } from "@/lib/applications/keys";
import type { OffersChaseView } from "@/lib/applications/intakes/decide/offersChase";
import { CHASE_WORDS as W, type ChaseChoice } from "@/lib/applications/intakes/decide/chaseWords";
import { DECIDE } from "@/lib/applications/intakes/apply/groupAskWords";
import ChaseDialog from "./ChaseDialog";
import GroupChaseDialog from "./GroupChaseDialog";
import GroupAskDecision from "./GroupAskDecision";
import RemindEveryoneDialog from "./RemindEveryoneDialog";
import { reviewApiOf } from "./chaseClient";
import { useAdminFirst } from "./useAdminFirst";
import chase from "./chase.module.css";

/**
 * NEEDS YOU, above an intake's Offers table, for its deciders: "{n} things.
 * Nothing moves or lapses by itself." and its lines, each with an amber dot
 * (and its words, so colour is never the only signal): each person past their
 * day to reply by ("Remind", "Give more time", "Withdraw the offer"), each
 * person who has had three reminders (the last two), and everybody "Remind
 * everyone who hasn't answered" reaches at 48 hours, with that number; and
 * each person who has not answered about their group past their day
 * ("Remind" alone: they keep the place), or after three reminders (no
 * button). Each
 * button opens its dialog, the person's with that choice picked. After a
 * press the page is drawn again from the server. With nothing to say, nothing
 * is drawn.
 *
 * A WITHDRAWAL WAITS FOR THE MARKER. Each time a person's dialog opens for the
 * intake's lead, it asks "Talk to an admin first" for that person through the
 * POST their application's page asks (`useAdminFirst`), which records the
 * showing before it answers; an admin asks nothing. The lines and their
 * buttons are the same for everybody: only the dialog, once answered, draws
 * the marker in place of Withdraw (`ChaseDialog`).
 */

const LABEL: Record<ChaseChoice, string> = { remind: W.remind, "more-time": W.moreTime, withdraw: W.withdraw };

type PersonChaseProps = Omit<Parameters<typeof ChaseDialog>[0], "adminFirst" | "retryAdminFirst" | "onAdminFirst"> & { admin: boolean };

/** One person's dialog, with the marker asked as their application's page asks it: once each time it opens. */
function PersonChase({ admin, ...props }: PersonChaseProps) {
  const { adminFirst, retry, marked } = useAdminFirst(reviewApiOf(props.api), props.dialog.uid, admin);
  return <ChaseDialog {...props} adminFirst={adminFirst} retryAdminFirst={retry} onAdminFirst={marked} />;
}

export default function OffersNeedsYou({ chase: view, api }: { chase: OffersChaseView; api: string }) {
  const router = useRouter();
  const [opened, setOpened] = useState<{ uid: string; choice: ChaseChoice } | null>(null);
  const [everyoneOpen, setEveryoneOpen] = useState(false);
  // The person whose group answer's Remind is open, by uid.
  const [groupOpen, setGroupOpen] = useState<string | null>(null);
  // The ask for a different group whose decision is open in place, by uid.
  const [deciding, setDeciding] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const done = (words: string) => {
    setTold(words);
    router.refresh();
  };
  if (view.lines.length === 0 && !told) return null;
  const dialog = opened ? (own(view.dialogs, opened.uid) ?? null) : null;
  const openAsk = deciding ? (own(view.asks, deciding) ?? null) : null;
  const groupDialog = groupOpen ? (own(view.groupDialogs, groupOpen) ?? null) : null;

  return (
    <section className={chase.card} aria-labelledby="needs-you-title">
      <div className={chase.cardHead}>
        <h2 id="needs-you-title" className={chase.cardTitle}>
          {W.needsYou}
        </h2>
        {view.head ? <p className={chase.cardCount}>{view.head}</p> : null}
      </div>
      {told ? (
        <p className={chase.told} role="status">
          {told}
        </p>
      ) : null}
      <ul className={chase.lines}>
        {view.lines.map((line) =>
          line.kind === "ask" ? (
            <li key={`ask-${line.uid}`} className={chase.line}>
              <span className={chase.dot} aria-hidden="true" />
              <div className={chase.lineText}>
                <strong className={chase.lineTitle}>{line.title}</strong>
                <span className={chase.lineSub}>{deciding === line.uid ? line.asked : line.line}</span>
              </div>
              <div className={chase.lineActions}>
                <HydratedUiButton type="button" variant="secondary" aria-expanded={deciding === line.uid} onClick={() => setDeciding(deciding === line.uid ? null : line.uid)}>
                  {DECIDE}
                  <span className="visually-hidden">{`: ${line.title}`}</span>
                </HydratedUiButton>
              </div>
              {deciding === line.uid && openAsk ? (
                <div className={chase.lineFull}>
                  <GroupAskDecision
                    ask={openAsk}
                    api={api}
                    onDone={(words) => {
                      setDeciding(null);
                      done(words);
                    }}
                  />
                </div>
              ) : null}
            </li>
          ) : (
          <li key={line.kind === "person" ? line.uid : line.kind === "group" ? `group-${line.uid}` : "everyone"} className={chase.line}>
            <span className={chase.dot} aria-hidden="true" />
            <div className={chase.lineText}>
              <strong className={chase.lineTitle}>{line.title}</strong>
              <span className={chase.lineSub}>{line.line}</span>
            </div>
            <div className={chase.lineActions}>
              {line.kind === "group" ? (
                line.remind ? (
                  <HydratedUiButton type="button" variant="secondary" onClick={() => setGroupOpen(line.uid)}>
                    {W.remind}
                    <span className="visually-hidden">{`: ${line.title}`}</span>
                  </HydratedUiButton>
                ) : null
              ) : line.kind === "person" ? (
                line.choices.map((choice) => (
                  <HydratedUiButton key={choice} type="button" variant="secondary" onClick={() => setOpened({ uid: line.uid, choice })}>
                    {LABEL[choice]}
                    <span className="visually-hidden">{`: ${line.title}`}</span>
                  </HydratedUiButton>
                ))
              ) : (
                <HydratedUiButton type="button" variant="secondary" onClick={() => setEveryoneOpen(true)} trailing={<Chip size="sm">{String(line.count)}</Chip>}>
                  {W.remindEveryone}
                </HydratedUiButton>
              )}
            </div>
          </li>
          ),
        )}
      </ul>
      {dialog && opened ? (
        <PersonChase
          key={`${opened.uid}-${opened.choice}`}
          admin={view.admin}
          open
          onClose={() => setOpened(null)}
          api={api}
          dialog={dialog}
          first={opened.choice}
          untested={view.untested}
          onDone={done}
        />
      ) : null}
      {groupDialog && groupOpen ? (
        <GroupChaseDialog key={groupOpen} open onClose={() => setGroupOpen(null)} api={api} dialog={groupDialog} untested={view.untested.group} onDone={done} onTested={() => router.refresh()} />
      ) : null}
      {view.everyone && everyoneOpen ? (
        <RemindEveryoneDialog
          open
          onClose={() => setEveryoneOpen(false)}
          api={api}
          everyone={view.everyone}
          untested={view.untested.accept}
          onDone={done}
          onTested={() => router.refresh()}
        />
      ) : null}
    </section>
  );
}
