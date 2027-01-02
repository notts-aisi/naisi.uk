"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import * as C from "@/lib/courses/facilitating/coFacilitatorWords";
import * as D from "@/lib/courses/facilitating/decideWords";
import styles from "./coFacilitators.module.css";

/**
 * "CO-FACILITATORS" on an intake's Facilitators view, for an admin and the
 * intake's leads: each co-facilitator of the course by name, with "Put
 * {Name} back to a participant and email them", "Emails 1 person." and the
 * sender's optional note to them (a message the person reads in the email).
 * The rows are the server's (`listCoFacilitators`); nothing is drawn while
 * there are none. Until "Your part in …" is tested for the intake, "Send a
 * test to yourself" comes first and the buttons stay shut; the route refuses
 * it too.
 *
 * WHAT A PRESS WAS TOLD is held by the list, above its rows, never by a row:
 * a put back that goes drops that person's row when the page is drawn again
 * (the list still refreshes), and its sentence ("Put {first} back to a
 * participant and emailed them.", or that the email to them didn't go) stays
 * until the next press here or the page is left, the list's own heading
 * kept with it when it was the last row.
 *
 * ITS STATE is about ONE intake's list (whether the email is tested, what
 * the last press was told) and, in each row, ONE person (the note, a press
 * at work): the page keys the list by the term and the intake, and each row
 * is keyed by the person, so another intake or person never shows another's.
 */

type Said = { tone: "ok" | "problem"; text: string };

type Props = { termId: string; intakeId: string; rows: readonly C.CoFacilitatorRow[]; tested: boolean; closed: string | null };

const base = (termId: string, intakeId: string) =>
  `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/facilitators`;

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, data };
}

const textOf = (data: Record<string, unknown>, fallback: string) =>
  typeof data.said === "string" ? data.said : typeof data.error === "string" ? data.error : fallback;

export default function CoFacilitators({ termId, intakeId, rows, tested: testedAtFirst, closed }: Props) {
  const [tested, setTested] = useState(testedAtFirst);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const titleId = useId();

  async function sendTest() {
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await post(`${base(termId, intakeId)}/applications/test`, { email: "put-back" });
      if (ok) setTested(true);
      setSaid({ tone: ok ? "ok" : "problem", text: textOf(data, D.TEST_NOT_SENT) });
    } catch {
      setSaid({ tone: "problem", text: D.TEST_NOT_SENT });
    } finally {
      setBusy(false);
    }
  }

  // Nothing to draw with no co-facilitators, unless a press here was just told something: the last one put back.
  if (rows.length === 0 && said === null) return null;
  const listed = rows.length > 0;
  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.title}>
        {C.CO_FACILITATORS}
      </h3>
      {listed && closed ? <p className={styles.quiet}>{closed}</p> : null}
      {listed && !closed && !tested ? (
        <div className={styles.test}>
          <p className={styles.quiet}>{D.testFirstOf("put-back")}</p>
          <HydratedUiButton type="button" variant="secondary" disabled={busy} onClick={() => void sendTest()}>
            {D.SEND_A_TEST}
          </HydratedUiButton>
        </div>
      ) : null}
      {said ? (
        <p className={said.tone === "ok" ? styles.said : styles.problem} role={said.tone === "ok" ? "status" : "alert"}>
          {said.text}
        </p>
      ) : null}
      {listed ? (
        <ul className={styles.list}>
          {rows.map((row) => (
            <PutBackRow key={row.uid} termId={termId} intakeId={intakeId} row={row} shut={closed !== null || !tested} onSaid={setSaid} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type RowProps = {
  termId: string;
  intakeId: string;
  row: C.CoFacilitatorRow;
  shut: boolean;
  /** What the press was told, handed to the list, which keeps it after this row has gone. */
  onSaid: (said: Said | null) => void;
};

function PutBackRow({ termId, intakeId, row, shut, onSaid }: RowProps) {
  const router = useRouter();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function putBack() {
    setBusy(true);
    onSaid(null);
    try {
      const { ok, data } = await post(`${base(termId, intakeId)}/co-facilitators/${encodeURIComponent(row.uid)}/put-back`, { note });
      // Put back, and the email went: said as done. Put back and the email did not go, or may not have: said as a problem.
      onSaid({ tone: ok && data.emailed === true ? "ok" : "problem", text: textOf(data, C.COULD_NOT_PUT_BACK) });
      // Drawn again from the server: their row goes, and the sentence stays above the list.
      if (ok) router.refresh();
    } catch {
      onSaid({ tone: "problem", text: C.COULD_NOT_PUT_BACK });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={styles.row}>
      <span className={styles.name}>{row.name}</span>
      <label className={styles.field} htmlFor={noteId}>
        <span>{D.noteLabel(row.first)}</span>
        <CountedTextarea id={noteId} value={note} max={D.NOTE_MAX} rows={3} disabled={busy || shut} onChange={(event) => setNote(event.target.value)} />
      </label>
      <HydratedUiButton type="button" variant="secondary" disabled={busy || shut} onClick={() => void putBack()}>
        {C.putBackButton(row.first)}
      </HydratedUiButton>
      <p className={styles.quiet}>{D.EMAILS_ONE}</p>
    </li>
  );
}
