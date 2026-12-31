"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";
import { CANT_MAKE_IT_REFUSAL } from "@/lib/courses/cantMakeIt/words";
import type { FourChoicesView } from "@/lib/courses/fourChoices/model";
import {
  ANOTHER_SESSION_INSTEAD,
  BEFORE_YOU_DECIDE,
  COUNTS_AS_COMING,
  IF_YOU_CANT_MAKE_ANY,
  JOIN_ONLINE_CHOICE,
  hoursOf,
  insteadWords,
  londonKeyOf,
  missSessionWords,
  nobodyApprovesMissWords,
  orJoinOnlineWords,
  tellMissWords,
  weekdayOfKey,
} from "@/lib/courses/fourChoices/pageWords";
import { useRunOverview } from "../useRunOverview";
import { useMemberWrites } from "../memberWrites";
import CantMakeIt from "../weekly/CantMakeIt";
import SessionChoice from "./SessionChoice";
import styles from "./fourChoices.module.css";

/**
 * MISS THIS WEEK, the page's body on an intake's course. The session, then
 * before they decide what a certificate needs (today's one sentence, where
 * the course has a rule; where they stand against it is a named place left
 * empty), the week's other sessions to go to instead, joining their own
 * group online where the answer offers it, and last, on the quietest
 * button, "Tell Rahul I’ll miss week 3": today's "Can’t make it" for their
 * own session, which sends the session and the press and NOTHING ELSE (no
 * reason is asked for or kept). Each press then goes Home, where the card
 * says what was done. Once said, today's "I can make it after all".
 */

/** Where they stand against what a certificate needs: a named place, empty until the step that says it. */
const STANDING: ReactNode = null;

export default function MissForm({ runId, view, locked }: { runId: string; view: FourChoicesView; locked: boolean }) {
  const router = useRouter();
  const hydrated = useHydrated();
  const writes = useMemberWrites();
  const { data } = useRunOverview(runId);
  const certificateNeeds = data?.certificateNeeds ?? null;
  const [busy, setBusy] = useState<"miss" | "online" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const todayKey = londonKeyOf(new Date());
  const ahead = view.swap.sessions.filter((each) => !each.over);
  const last = ahead.reduce<(typeof ahead)[number] | null>((latest, each) => (!latest || (each.startsAt ?? "") > (latest.startsAt ?? "") ? each : latest), null);
  const online = view.online.offered && !view.online.said && !view.visiting;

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
    setBusy("online");
    setProblem(null);
    const answer = await writes.joiningOnline({ groupId: view.own.groupId, sessionKey: view.own.sessionKey, online: true }).catch(() => ({ ok: false, error: undefined }));
    setBusy(null);
    if (!answer.ok) {
      setProblem(answer.error ?? CANT_MAKE_IT_REFUSAL.failed);
      return;
    }
    router.push("/dashboard");
  }

  return (
    <div className={styles.stack}>
      <p className={styles.line}>
        {missSessionWords({ weekNumber: view.weekNumber, groupName: view.own.groupName, day: view.own.day, hours: hoursOf(view.own.startsAt, view.own.endsAt) })}
      </p>
      {(STANDING || certificateNeeds) && (
        <section className={styles.part}>
          <h2 className={styles.sectionTitle}>{BEFORE_YOU_DECIDE}</h2>
          {STANDING}
          {certificateNeeds && <p className={styles.quiet}>{certificateNeeds}</p>}
        </section>
      )}
      {ahead.length > 0 && (
        <section className={styles.part}>
          <h2 className={styles.sectionTitle}>{ANOTHER_SESSION_INSTEAD}</h2>
          <p className={styles.quiet}>{insteadWords(certificateNeeds !== null)}</p>
          {ahead.map((session) => (
            <SessionChoice key={session.groupId} runId={runId} weekNumber={view.weekNumber} session={session} todayKey={todayKey} compact locked={locked} then="/dashboard" />
          ))}
        </section>
      )}
      {online && (
        <section className={styles.part}>
          <h2 className={styles.sectionTitle}>{orJoinOnlineWords(view.own.groupName)}</h2>
          <p className={styles.quiet}>{COUNTS_AS_COMING}</p>
          <div className={styles.press}>
            <Button type="button" variant="secondary" onClick={() => void joinOnline()} disabled={!hydrated || locked || busy !== null}>
              {JOIN_ONLINE_CHOICE}
            </Button>
          </div>
        </section>
      )}
      <section className={styles.part}>
        <h2 className={styles.sectionTitle}>{IF_YOU_CANT_MAKE_ANY}</h2>
        {view.miss.told ? (
          <CantMakeIt view={{ groupId: view.own.groupId, sessionKey: view.own.sessionKey, day: view.own.day, told: true }} locked={locked} />
        ) : (
          view.miss.offered && (
            <div className={styles.press}>
              <Button type="button" variant="secondary" onClick={() => void tell()} disabled={!hydrated || locked || busy !== null}>
                {tellMissWords(view.miss.facilitators, view.weekNumber)}
              </Button>
            </div>
          )
        )}
        <p className={styles.quiet}>{nobodyApprovesMissWords(last ? weekdayOfKey(last.dateKey) : "")}</p>
        <p className={styles.problem} role="status">
          {problem ?? ""}
        </p>
      </section>
    </div>
  );
}
