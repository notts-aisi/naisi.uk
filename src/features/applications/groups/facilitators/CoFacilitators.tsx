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
 * ITS STATE is about ONE intake's list (whether the email is tested) and, in
 * each row, ONE person (the note, a press at work, what it was told): the
 * page keys the list by the term and the intake, and each row is keyed by
 * the person, so another intake or person never shows another's.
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

  if (rows.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <h3 id={titleId} className={styles.title}>
        {C.CO_FACILITATORS}
      </h3>
      {closed ? <p className={styles.quiet}>{closed}</p> : null}
      {!closed && !tested ? (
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
      <ul className={styles.list}>
        {rows.map((row) => (
          <PutBackRow key={row.uid} termId={termId} intakeId={intakeId} row={row} shut={closed !== null || !tested} />
        ))}
      </ul>
    </section>
  );
}

function PutBackRow({ termId, intakeId, row, shut }: { termId: string; intakeId: string; row: C.CoFacilitatorRow; shut: boolean }) {
  const router = useRouter();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  async function putBack() {
    setBusy(true);
    setSaid(null);
    try {
      const { ok, data } = await post(`${base(termId, intakeId)}/co-facilitators/${encodeURIComponent(row.uid)}/put-back`, { note });
      setSaid({ tone: ok ? "ok" : "problem", text: textOf(data, C.COULD_NOT_PUT_BACK) });
      if (ok) router.refresh();
    } catch {
      setSaid({ tone: "problem", text: C.COULD_NOT_PUT_BACK });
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
      {said ? (
        <p className={said.tone === "ok" ? styles.said : styles.problem} role={said.tone === "ok" ? "status" : "alert"}>
          {said.text}
        </p>
      ) : null}
    </li>
  );
}
