"use client";

import { useState } from "react";
import CountedTextarea from "@/components/ui/CountedTextarea";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import type { SecondPlaceView } from "@/lib/applications/intake/secondPlace";
import { secondPlaceMessageTemplate } from "@/lib/applications/intake/secondPlaceWords";
import { own } from "@/lib/applications/keys";
import { givenWords, inAGroupStill, takenBackWords } from "@/lib/applications/intake/secondPlaceWords";
import { APPLICATION_LIMITS } from "@/lib/applications/model";
import styles from "./PlacementBox.module.css";

/**
 * A SECOND PLACE, for an admin, in the Placement box's place once decisions
 * have gone out (`src/lib/applications/intake/secondPlace.ts` is its one
 * source of truth). Where they hold a place; each second place, with who gave
 * it and why, and Take the second place back while they are not on that
 * programme's run; and Give a second place: one of the form's other
 * programmes, a reason and the admin's own message to them, which is emailed when they press the button.
 */

type Props = {
  /** The form's API address, `/api/admissions/forms/{roundId}`. */
  apiBase: string;
  view: SecondPlaceView;
};

export default function SecondPlaceBox({ apiBase, view: initial }: Props) {
  const hydrated = useHydrated();
  const [view, setView] = useState(initial);
  const [picked, setPicked] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [backReason, setBackReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const send = async (method: "PUT" | "DELETE", programmeId: string, why: string, after: (shortName: string) => string, words = "") => {
    setBusy(true);
    setError(null);
    setDone(null);
    const shortName =
      view.choices.find((each) => each.programmeId === programmeId)?.shortName ??
      view.given.find((each) => each.programmeId === programmeId)?.shortName ??
      "";
    try {
      const response = await fetch(`${apiBase}/applications/${encodeURIComponent(view.uid)}/second-place`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "PUT" ? { programmeId, reason: why, message: words } : { programmeId, reason: why }),
      });
      const data = (await response.json().catch(() => ({}))) as { secondPlace?: SecondPlaceView; error?: string; emailed?: boolean; why?: string | null };
      if (!response.ok || !data.secondPlace) {
        setError(data.error ?? `It answered ${response.status}.`);
        return;
      }
      setView(data.secondPlace);
      setPicked("");
      setReason("");
      setMessage("");
      setBackReason({});
      // Never say a message went that did not: the admin is told, so they can reach the person another way.
      setDone(method === "PUT" && data.emailed === false ? `${after(shortName)} The email did not go${data.why ? `: ${data.why}` : ""}.` : after(shortName));
    } catch {
      setError("That couldn’t be sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={styles.box} aria-label={`Second place for ${view.name}`}>
      <div className={styles.head}>
        <span className={styles.title}>Second place</span>
      </div>
      {view.holds ? <p className={styles.line}>{`${view.name} holds a place on ${view.holds.shortName}.`}</p> : null}
      {view.blocked ? <p className={styles.line}>{view.blocked}</p> : null}

      {view.given.map((place) => (
        <div key={place.programmeId} className={styles.confirm}>
          <p className={styles.line}>
            {`Second place on ${place.shortName}${place.by ? `, given by ${place.by}` : ""}: ${place.reason}`}
          </p>
          {place.seated ? (
            <p className={styles.line}>{inAGroupStill(place.shortName)}</p>
          ) : (
            <>
              <label className={styles.line} htmlFor={`back-${place.programmeId}`}>
                Why it is being taken back
              </label>
              <CountedTextarea
                id={`back-${place.programmeId}`}
                rows={2}
                value={own(backReason, place.programmeId) ?? ""}
                max={APPLICATION_LIMITS.exceptionReason}
                disabled={!hydrated || busy}
                onChange={(event) => setBackReason({ ...backReason, [place.programmeId]: event.target.value })}
              />
              <button
                type="button"
                className={styles.place}
                disabled={!hydrated || busy || !(own(backReason, place.programmeId) ?? "").trim()}
                onClick={() => void send("DELETE", place.programmeId, own(backReason, place.programmeId) ?? "", takenBackWords)}
              >
                {busy ? "Taking it back…" : "Take the second place back"}
              </button>
            </>
          )}
        </div>
      ))}

      {view.holds && view.choices.length > 0 ? (
        <div className={styles.confirm}>
          <label className={styles.line} htmlFor={`second-${view.uid}`}>
            Give a second place on
          </label>
          <Select
            id={`second-${view.uid}`}
            value={picked}
            disabled={!hydrated || busy}
            onChange={(event) => {
              setPicked(event.target.value);
              const choice = view.choices.find((each) => each.programmeId === event.target.value);
              const before = view.choices.find((each) => each.programmeId === picked);
              const templateFor = (shortName: string) => secondPlaceMessageTemplate({ firstName: view.name.trim().split(/\s+/)[0] ?? "", programme: shortName, term: view.term });
              // The message starts from a template for the admin to edit, and nothing is sent until they press the
              // button. Changing the picker refills a box that is empty or still the last template, never one they edited.
              if (!message.trim() || (before && message === templateFor(before.shortName))) setMessage(choice ? templateFor(choice.shortName) : "");
            }}
          >
            <option value="">Choose a programme</option>
            {view.choices.map((choice) => (
              <option key={choice.programmeId} value={choice.programmeId}>
                {choice.shortName}
              </option>
            ))}
          </Select>
          <label className={styles.line} htmlFor={`second-why-${view.uid}`}>
            Why they are getting a second place
          </label>
          <CountedTextarea
            id={`second-why-${view.uid}`}
            rows={2}
            value={reason}
            max={APPLICATION_LIMITS.exceptionReason}
            disabled={!hydrated || busy}
            onChange={(event) => setReason(event.target.value)}
          />
          <label className={styles.line} htmlFor={`second-message-${view.uid}`}>
            Your message to them. It is emailed when you press the button.
          </label>
          <CountedTextarea
            id={`second-message-${view.uid}`}
            rows={6}
            value={message}
            max={4000}
            disabled={!hydrated || busy}
            onChange={(event) => setMessage(event.target.value)}
          />
          <button
            type="button"
            className={styles.place}
            disabled={!hydrated || busy || !picked || !reason.trim() || !message.trim()}
            onClick={() => void send("PUT", picked, reason, givenWords, message)}
          >
            {busy ? "Giving…" : "Give a second place"}
          </button>
        </div>
      ) : null}

      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {done ? (
        <p className={styles.line} role="status">
          {done}
        </p>
      ) : null}
    </section>
  );
}
