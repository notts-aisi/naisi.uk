"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import ChoiceCards from "@/components/ui/ChoiceCards";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { useHydrated } from "@/hooks/useHydrated";
import type { FacilitatorDecision } from "@/lib/courses/facilitating/application";
import * as D from "@/lib/courses/facilitating/decideWords";
import styles from "./facilitatorDecide.module.css";

/**
 * "YOUR DECISION" ON ONE APPLICATION TO FACILITATE, for an admin or the
 * intake's lead: the panel's choices, one card each, from
 * `DECISION_CHOICES` (another outcome is one more entry there), the note to
 * the person where the choice takes one, and the one button, which says it
 * emails them, with "Emails 1 person." under it.
 *
 * Before a choice's email has been tested for this intake, the panel offers
 * "Send a test to yourself" and the button stays shut; the route refuses it
 * too. After a decision the page is drawn again from the server, which then
 * says what was decided and draws no panel.
 *
 * Beside it, `FacilitatorEmailAgain`: "Send the email again" under a decided
 * line whose email did not go, for an admin or the intake's lead, while no
 * claim on that email stands (the server says which, on every read). The
 * line itself is the server's; this is only the press, the test it waits
 * for, and what the press was answered.
 */

type Props = {
  termId: string;
  intakeId: string;
  uid: string;
  /** The first name the buttons and the note's label use. */
  first: string;
  tested: Record<D.DecisionEmailKind, boolean>;
  /** Why it cannot be decided now (the course taken off its term, or a term that takes no writes), or null. */
  closed: string | null;
};

type Said = { tone: "ok" | "problem"; text: string };

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

/** The test of one email to the caller's own address, recorded for this intake: the panel's and the press's. */
async function postTest(base: string, kind: D.DecisionEmailKind): Promise<{ ok: boolean; said: Said }> {
  try {
    const { ok, data } = await post(`${base}/test`, { email: kind });
    return { ok, said: { tone: ok ? "ok" : "problem", text: typeof data.said === "string" ? data.said : typeof data.error === "string" ? data.error : D.TEST_NOT_SENT } };
  } catch {
    return { ok: false, said: { tone: "problem", text: D.TEST_NOT_SENT } };
  }
}

const applicationsBase = (termId: string, intakeId: string) =>
  `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/facilitators/applications`;

export default function FacilitatorDecidePanel({ termId, intakeId, uid, first, tested: testedAtFirst, closed }: Props) {
  const router = useRouter();
  const hydrated = useHydrated();
  const noteId = useId();
  const [choice, setChoice] = useState<FacilitatorDecision | null>(null);
  const [note, setNote] = useState("");
  const [tested, setTested] = useState(testedAtFirst);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const base = applicationsBase(termId, intakeId);
  const chosen = D.DECISION_CHOICES.find((each) => each.decision === choice) ?? null;
  const kind = chosen ? D.EMAIL_OF[chosen.decision] ?? null : null;
  const needsTest = kind !== null && !tested[kind];

  async function sendTest() {
    if (!kind) return;
    setBusy(true);
    setSaid(null);
    const done = await postTest(base, kind);
    if (done.ok) setTested((current) => ({ ...current, [kind]: true }));
    setSaid(done.said);
    setBusy(false);
  }

  async function decide() {
    if (!chosen) return;
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await post(`${base}/${encodeURIComponent(uid)}/decide`, { decision: chosen.decision, note: chosen.note ? note : "" });
      setSaid({ tone: ok ? "ok" : "problem", text: typeof data.said === "string" ? data.said : typeof data.error === "string" ? data.error : D.COULD_NOT_DECIDE });
      if (ok) router.refresh();
    } catch {
      setSaid({ tone: "problem", text: D.COULD_NOT_DECIDE });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby={`${noteId}-title`}>
      <h2 id={`${noteId}-title`} className={styles.panelTitle}>
        {D.YOUR_DECISION}
      </h2>
      {closed ? (
        <p className={styles.quiet}>{closed}</p>
      ) : (
        <>
          <ChoiceCards
            name={`${noteId}-decision`}
            legend={D.YOUR_DECISION}
            ariaLabel={D.YOUR_DECISION}
            options={D.DECISION_CHOICES.map((each) => ({ value: each.decision, label: each.label, note: each.line }))}
            value={choice}
            onChange={(value) => {
              setChoice(value);
              setSaid(null);
            }}
            // Shut until the page is live: a choice made before it is would be lost.
            disabled={busy || !hydrated}
          />
          {chosen?.note ? (
            <label className={styles.field} htmlFor={noteId}>
              <span>{D.noteLabel(first)}</span>
              <CountedTextarea id={noteId} value={note} max={D.NOTE_MAX} rows={4} disabled={busy} onChange={(event) => setNote(event.target.value)} />
            </label>
          ) : null}
          {chosen && needsTest && kind ? (
            <div className={styles.test}>
              <p className={styles.quiet}>{D.testFirstOf(kind)}</p>
              <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void sendTest()}>
                {D.SEND_A_TEST}
              </HydratedUiButton>
            </div>
          ) : null}
          {chosen ? (
            <div className={styles.press}>
              <HydratedUiButton type="button" variant="primary" fullWidth disabled={busy || needsTest} onClick={() => void decide()}>
                {chosen.button(first)}
              </HydratedUiButton>
              <p className={styles.quiet}>{D.EMAILS_ONE}</p>
            </div>
          ) : null}
        </>
      )}
      {said ? (
        <p className={said.tone === "ok" ? styles.said : styles.problem} role={said.tone === "ok" ? "status" : "alert"}>
          {said.text}
        </p>
      ) : null}
    </section>
  );
}

type AgainProps = {
  termId: string;
  intakeId: string;
  uid: string;
  /** Which email the decision on the record sends. */
  kind: D.DecisionEmailKind;
  /** Whether that email is tested for this intake as it is worded now. */
  tested: boolean;
  /** Why it cannot go now (the course taken off its term, or a term that takes no writes), or null. */
  closed: string | null;
};

/** "Send the email again": the same one email for the decision on the record, once; the server claims it before it goes. */
export function FacilitatorEmailAgain({ termId, intakeId, uid, kind, tested: testedAtFirst, closed }: AgainProps) {
  const router = useRouter();
  const [tested, setTested] = useState(testedAtFirst);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const base = applicationsBase(termId, intakeId);

  async function sendTest() {
    setBusy(true);
    setSaid(null);
    const done = await postTest(base, kind);
    if (done.ok) setTested(true);
    setSaid(done.said);
    setBusy(false);
  }

  async function sendAgain() {
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await post(`${base}/${encodeURIComponent(uid)}/resend`, {});
      const went = ok && data.emailed === true;
      setSaid({ tone: went ? "ok" : "problem", text: typeof data.said === "string" ? data.said : typeof data.error === "string" ? data.error : D.COULD_NOT_SEND });
      // Drawn again from the record: the line goes once the email went, and stays, with this press, while it has not.
      router.refresh();
    } catch {
      setSaid({ tone: "problem", text: D.COULD_NOT_SEND });
    } finally {
      setBusy(false);
    }
  }

  if (closed) return <p className={styles.quiet}>{closed}</p>;
  return (
    <div className={styles.press}>
      {tested ? null : (
        <div className={styles.test}>
          <p className={styles.quiet}>{D.testFirstOf(kind)}</p>
          <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void sendTest()}>
            {D.SEND_A_TEST}
          </HydratedUiButton>
        </div>
      )}
      <HydratedUiButton type="button" variant="primary" fullWidth disabled={busy || !tested} onClick={() => void sendAgain()}>
        {D.SEND_THE_EMAIL_AGAIN}
      </HydratedUiButton>
      <p className={styles.quiet}>{D.EMAILS_ONE}</p>
      {said ? (
        <p className={said.tone === "ok" ? styles.said : styles.problem} role={said.tone === "ok" ? "status" : "alert"}>
          {said.text}
        </p>
      ) : null}
    </div>
  );
}
