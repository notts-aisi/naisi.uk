"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Chip from "@/components/ui/Chip";
import CountedTextarea from "@/components/ui/CountedTextarea";
import OptionRow from "@/components/ui/OptionRow";
import { useHydrated } from "@/hooks/useHydrated";
import type { GroupAskRow } from "@/lib/applications/intakes/apply/groupAskStore";
import * as A from "@/lib/applications/intakes/apply/groupAskWords";
import { MEMBER_REQUEST_LIMITS } from "@/lib/firestore/courseMemberRequests";
import { WithAddress } from "./OutcomeReply";
import * as W from "./outcomeWords";
import styles from "./groupAsk.module.css";
import outcome from "./outcome.module.css";

/**
 * "WHICH GROUPS COULD YOU MAKE?": every other group of the course that still
 * meets, each with when it meets, its name and campus, and its places left
 * ("Full" with "Tick it and we’ll ask" when it has none: a full group can
 * still be ticked), an optional line, the note on who the ask goes to, and
 * "Send my ask". Posts `{ tickedGroupIds, words }` to `route`, one press;
 * once the ask is stored the page is drawn again from what is stored, which
 * says the ask is open. A refusal is the sentence the route answered with,
 * kept under the form. Nothing works before the page's scripts have loaded.
 */

/** What "Send my ask" posts: two named fields and no more. */
type AskPost = { tickedGroupIds: string[]; words: string };

type Props = {
  rows: GroupAskRow[];
  route: string;
  /** The note over the button: who the ask goes to, with its title when it accepts a place (from an offer). */
  note: { title: string | null; body: string };
};

export default function GroupAskForm({ rows, route, note }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [ticked, setTicked] = useState<string[]>([]);
  const [words, setWords] = useState("");
  const [sending, setSending] = useState(false);
  const [redrawing, startRedraw] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Held from the press itself, so two taps before the button is disabled send one ask.
  const inFlight = useRef(false);
  const busy = !hydrated || sending || redrawing;

  const toggle = (groupId: string, on: boolean) => setTicked((now) => (on ? [...now.filter((id) => id !== groupId), groupId] : now.filter((id) => id !== groupId)));

  async function send() {
    if (inFlight.current) return;
    if (ticked.length === 0) {
      setError(A.GROUP_ASK_REFUSAL.tickOne);
      return;
    }
    inFlight.current = true;
    setSending(true);
    setError(null);
    // One line, as the request keeps it.
    const body: AskPost = { tickedGroupIds: ticked, words: words.replace(/\s+/g, " ").trim() };
    try {
      const response = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const answer = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) setError(answer?.error ?? W.COULD_NOT_RECORD);
      // Drawn again from what is stored only once the ask is stored: a send that went, or one already open. Any other
      // refusal (the offer withdrawn or answered in another tab, the group closed, a seat made since) stays, in its
      // own words, under the form, which a redraw would replace with the page's not-here card.
      if (response.ok || answer?.error === A.GROUP_ASK_REFUSAL.alreadyAsked) startRedraw(() => router.refresh());
    } catch {
      setError(W.COULD_NOT_REACH);
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return (
    <div className={styles.form}>
      <fieldset className={styles.groups}>
        <legend className="visually-hidden">{A.WHICH_GROUPS}</legend>
        {rows.map((row) => {
          const full = row.places <= 0;
          return (
            <OptionRow
              key={row.groupId}
              checked={ticked.includes(row.groupId)}
              disabled={!hydrated}
              onChange={(event) => toggle(row.groupId, event.target.checked)}
              description={
                <>
                  <span className={styles.line}>{[row.name, row.campus].filter(Boolean).join(" · ")}</span>
                  {full ? <span className={styles.line}>{A.TICK_IT_AND_WE_ASK}</span> : null}
                </>
              }
            >
              <span className={styles.rowHead}>
                <span>{row.when ?? row.name}</span>
                <Chip size="sm" tone={full ? "warning" : "neutral"}>
                  {full ? A.FULL : A.placesWords(row.places)}
                </Chip>
              </span>
            </OptionRow>
          );
        })}
      </fieldset>
      <div className={styles.field}>
        <label htmlFor="group-ask-words" className={styles.label}>
          {A.ANYTHING_WE_SHOULD_KNOW} <span className={styles.optional}>{A.OPTIONAL}</span>
        </label>
        <CountedTextarea id="group-ask-words" value={words} max={MEMBER_REQUEST_LIMITS.reason} onChange={(event) => setWords(event.target.value)} />
      </div>
      <div className={styles.note}>
        {note.title ? <p className={styles.noteTitle}>{note.title}</p> : null}
        <p className={styles.noteBody}>{note.body}</p>
      </div>
      {error ? (
        <p className={outcome.problem} role="alert">
          <WithAddress text={error} />
        </p>
      ) : null}
      <button type="button" className={`${outcome.primary} ${styles.send}`} disabled={busy} onClick={() => void send()}>
        {sending ? A.SENDING : A.SEND_MY_ASK}
      </button>
    </div>
  );
}
