"use client";

import Link from "next/link";
import { useState } from "react";
import { own } from "@/lib/applications/keys";
import type { ReadyRow, ReadyView } from "@/lib/applications/intakes/decide/read";
import { DECIDE_LIMITS, NOT_DELIVERED_PREFIX, TEST_FIRST_RULE } from "@/lib/applications/intakes/decide/model";
import { secondPlaceBoxTemplate } from "@/lib/applications/intakes/decide/words";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import TestToChoice from "@/features/applications/kit/TestToChoice";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import { DecideError, loadPreview, loadReady, resendEmail, saveDecision, sendAll, sendOne, sendTest, type Told } from "./decideClient";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * Ready to send, On hold and Interviews, for an intake's deciders alone.
 *
 *  - READY TO SEND lists each decided, unsent application with its outcome,
 *    who decided it and "Preview email" (the email exactly as that person
 *    would get it). Each row has a box, ticked while its email can go, and
 *    "Send n now" sends the ticked ones whose kind is tested, and only those.
 *    "Each kind of email needs one test to yourself per intake." A second place
 *    is an admin's own press, with a message the admin edits first, and an
 *    acceptance that would start the course's run says so before an admin
 *    sends it.
 *  - A SENT decision whose email did not go (held, suppressed or refused) is
 *    listed with "Send the email again". Nothing says an email went that did
 *    not.
 *  - ON HOLD lists what has been parked, with its score so far, its reason and
 *    look-again day. Nothing is emailed from here.
 *  - INTERVIEWS lists everybody a Let’s talk was sent to: Invited, a Met tick
 *    and notes, and a link to decide what happens next.
 *
 * Everything drawn was chosen on the server for the caller.
 */

/** What a send said, in words: the email's fate is always told. */
const toldOf = (done: Told, what: string, name = ""): string => {
  const told = done.emailed ? `${what}, and emailed.` : done.why ? `${what}. ${NOT_DELIVERED_PREFIX}: ${done.why}.` : `${what}.`;
  // A place was sent and the account is still waiting: the sender is told why, in one sentence.
  return done.accountStillWaiting ? `${told} ${name || "Their"}${name ? "’s" : ""} account is still waiting, because their university email isn’t confirmed. Approve them from Approvals once it is.` : told;
};

export default function ReadyToSendScreen({ paths, initial }: { paths: { api: string; page: string }; initial: ReadyView }) {
  const [view, setView] = useState<ReadyView>(initial);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ uid: string; subject: string; first: string; paragraphs: string[]; button: string | null } | null>(null);
  const [second, setSecond] = useState<{ uid: string; message: string } | null>(null);
  // The rows the admin has unticked: a row that arrives is ticked until they say otherwise.
  const [off, setOff] = useState<string[]>([]);
  // Where a test goes: "me" until the person chooses the shared inbox.
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(initial.interviews.map((row) => [row.uid, row.notes])));

  async function act(run: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const told = await run();
      setView(await loadReady(paths.api));
      if (told) setSaid(told);
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  async function showPreview(row: ReadyRow) {
    setError(null);
    try {
      const drawn = await loadPreview(paths.api, row.uid);
      setPreview({ uid: row.uid, subject: drawn.subject, first: drawn.first, paragraphs: drawn.paragraphs, button: drawn.button?.label ?? null });
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That could not be shown.");
    }
  }

  const canSend = (row: ReadyRow) => row.tested && row.mayPress && !row.secondPlace;
  const ticked = view.ready.filter((row) => canSend(row) && !off.includes(row.uid));
  const untested = view.tests.filter((test) => test.state !== "fresh" && test.waiting > 0);
  const others = view.tests.filter((test) => test.state !== "fresh" && test.waiting === 0);
  const decideHref = (uid: string) => `${paths.page.replace(/\/ready$/, "/review")}/applications/${encodeURIComponent(uid)}`;

  return (
    <ApplicationsRoot className={review.page}>
      <div className={styles.sections}>
        <section className={`${review.card} ${styles.wide}`} aria-label="Ready to send">
          <h2 className={review.cardTitle}>Ready to send · {view.ready.length}</h2>
          {view.ready.length === 0 ? <p className={review.note}>Nothing is waiting. Decide an application and it waits here until you send it.</p> : null}
          <div className={styles.stack}>
            {view.ready.map((row) => (
              <div key={row.uid} className={styles.row}>
                <input
                  type="checkbox"
                  aria-label={`Send ${row.name} now`}
                  checked={canSend(row) && !off.includes(row.uid)}
                  disabled={busy || !canSend(row)}
                  onChange={() => setOff(off.includes(row.uid) ? off.filter((uid) => uid !== row.uid) : [...off, row.uid])}
                />
                <span className={styles.rowName}>{row.name}</span>
                <span className={`${review.pill} ${row.outcome === "accept" ? review.pillAccent : ""}`}>{row.pill}</span>
                <span className={styles.rowSub}>{row.byLine}</span>
                {row.kind ? (
                  <HydratedButton type="button" className={styles.outcome} aria-label={`Preview the email to ${row.name}`} onClick={() => void showPreview(row)}>
                    Preview email
                  </HydratedButton>
                ) : (
                  <span className={styles.rowSub}>No email</span>
                )}
                <Link href={decideHref(row.uid)} aria-label={`Open ${row.name}’s application`}>
                  Open
                </Link>
                {row.startsRun ? <span className={styles.rowSub}>Sending this starts {view.course}’s run for {view.term}.</span> : null}
                {row.needsTestOn ? <span className={styles.rowSub}>The Invitation email has to be tested on {row.needsTestOn}’s own Ready to send tab first.</span> : null}
                {row.secondPlace ? (
                  view.role === "admin" ? (
                    <HydratedButton
                      type="button"
                      className={styles.outcome}
                      aria-label={`Write the second-place message to ${row.name}`}
                      onClick={() => setSecond({ uid: row.uid, message: secondPlaceBoxTemplate({ firstName: row.firstName, course: row.secondPlaceCourse, term: view.term, invitation: row.secondPlaceInvitation }) })}
                    >
                      Write the second-place message
                    </HydratedButton>
                  ) : (
                    <span className={styles.rowSub}>A second place this term: an admin sends this one.</span>
                  )
                ) : (
                  <HydratedButton
                    type="button"
                    className={styles.outcome}
                    aria-label={`Send ${row.name}’s decision`}
                    disabled={busy || !row.tested}
                    onClick={() => void act(async () => toldOf(await sendOne(paths.api, row.uid), "Sent", row.name))}
                  >
                    Send
                  </HydratedButton>
                )}
              </div>
            ))}
          </div>

          {preview ? (
            <div className={styles.previewBox} aria-label="Email preview">
              <strong>{preview.subject}</strong>
              <span>{preview.first}</span>
              {preview.paragraphs.map((text, at) => (
                <span key={at}>{text}</span>
              ))}
              {preview.button ? <span className={review.pill}>{preview.button}</span> : null}
              <HydratedButton type="button" className={styles.outcome} onClick={() => setPreview(null)}>
                Close preview
              </HydratedButton>
            </div>
          ) : null}

          {second ? (
            <div className={styles.stack}>
              <label className={review.field}>
                Your message to them
                <textarea className={review.textarea} rows={6} value={second.message} maxLength={DECIDE_LIMITS.message} onChange={(event) => setSecond({ ...second, message: event.target.value })} />
              </label>
              <span className={review.note}>This is a second place, so it goes with your own message, which is emailed when you press the button.</span>
              <HydratedButton
                type="button"
                className={styles.confirm}
                disabled={busy || !second.message.trim()}
                onClick={() => void act(async () => { const told = toldOf(await sendOne(paths.api, second.uid, second.message), "Sent", view.ready.find((each) => each.uid === second.uid)?.name ?? ""); setSecond(null); return told; })}
              >
                Send the second place and my message
              </HydratedButton>
            </div>
          ) : null}

          <div className={`${review.buttons} ${styles.centred}`}>
            <span className={`${review.note} ${styles.fill}`}>
              {TEST_FIRST_RULE}{" "}
              {view.tests.filter((test) => test.state === "fresh").length > 0
                ? `Tested: ${view.tests.filter((test) => test.state === "fresh").map((test) => test.label).join(", ")}.`
                : "None is tested yet."}
            </span>
            <TestToChoice id="ready-test-to" value={testTo} onChange={setTestTo} sharedInbox={view.sharedInbox} disabled={busy} />
            {untested.map((test) => (
              <HydratedButton key={test.kind} type="button" className={styles.outcome} disabled={busy} onClick={() => void act(async () => `The ${test.label} test went to ${(await sendTest(paths.api, test.kind, testTo)).sentTo}.`)}>
                Send me the {test.label} test
              </HydratedButton>
            ))}
            <HydratedButton
              type="button"
              className={`${styles.confirm} ${styles.wideButton}`}
              disabled={busy || ticked.length === 0}
              onClick={() =>
                void act(async () => {
                  const done = await sendAll(paths.api, ticked.map((row) => row.uid));
                  return [
                    done.left ? `Sent ${done.sent}. ${done.left} are left: press Send again.` : `${done.sent} sent, ${done.emailed} emailed.`,
                    done.notEmailed > 0 ? `${done.notEmailed} sent but the email did not go: send it again from the list below.` : "",
                    done.skipped > 0 ? `${done.skipped} left where they were${done.firstRefusal ? `: ${done.firstRefusal}` : "."}` : "",
                    done.untested > 0 ? `${done.untested} left because their email is not tested.` : "",
                    done.stayedWaiting ? `${done.stayedWaiting} stayed waiting, see Approvals.` : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                })
              }
            >
              Send {ticked.length} now
            </HydratedButton>
          </div>
          {others.length > 0 ? (
            <details>
              <summary>Other emails to test</summary>
              <div className={review.buttons}>
                {others.map((test) => (
                  <HydratedButton key={test.kind} type="button" className={styles.outcome} disabled={busy} onClick={() => void act(async () => `The ${test.label} test went to ${(await sendTest(paths.api, test.kind, testTo)).sentTo}.`)}>
                    Send me the {test.label} test
                  </HydratedButton>
                ))}
              </div>
            </details>
          ) : null}
          <span className={review.note}>
            Sending changes each application’s page straight away and logs who sent it. An admin can still reverse a sent decision; that asks for a reason and is logged.
          </span>
          {view.emailNotSent.length > 0 ? (
            <div className={styles.stack} aria-label="Sent, and the email did not go">
              <strong>Sent, and the email did not go · {view.emailNotSent.length}</strong>
              {view.emailNotSent.map((row) => (
                <div key={row.uid} className={styles.row}>
                  <span className={styles.rowName}>{row.name}</span>
                  <span className={styles.rowSub}>{row.kindLabel}</span>
                  <HydratedButton
                    type="button"
                    className={styles.outcome}
                    aria-label={`Send the email to ${row.name} again`}
                    disabled={busy}
                    onClick={() => void act(async () => toldOf(await resendEmail(paths.api, row.uid), "Sent again"))}
                  >
                    Send the email again
                  </HydratedButton>
                </div>
              ))}
            </div>
          ) : null}
          {error ? <p className={review.error} role="alert">{error}</p> : null}
          {said ? <p className={review.said} role="status">{said}</p> : null}
        </section>

        <section className={review.card} aria-label="On hold">
          <h2 className={review.cardTitle}>On hold · {view.onHold.length}</h2>
          <p className={review.note}>Leaning one way, waiting to see who else applies. No emails, ever, from here.</p>
          <div className={styles.stack}>
            {view.onHold.map((row) => (
              <div key={row.uid} className={`${styles.row} ${styles.column}`}>
                <div className={styles.between}>
                  <strong>{row.name}</strong>
                  <span className={styles.mono}>{row.score}</span>
                </div>
                <span className={styles.rowSub}>{row.reason}</span>
                <span className={`${styles.rowSub} ${styles.mono}`}>{row.when}</span>
                <Link href={decideHref(row.uid)} aria-label={`Open ${row.name}’s application`}>
                  Open
                </Link>
              </div>
            ))}
          </div>
        </section>

        <section className={`${review.card} ${styles.wide}`} aria-label="Interviews">
          <h2 className={review.cardTitle}>Interviews · {view.interviews.length}</h2>
          <p className={review.note}>After a Let’s talk goes out, the application shows Invited until you tick Met. Then add notes and choose the outcome.</p>
          <div className={styles.stack}>
            {view.interviews.map((row) => (
              <div key={row.uid} className={styles.row}>
                <strong className={styles.rowName}>{row.name}</strong>
                <span className={`${styles.rowSub} ${styles.mono}`}>Invited {row.invitedOn ?? ""}</span>
                <label className={review.radio}>
                  <input
                    type="checkbox"
                    aria-label={`${row.name} met`}
                    checked={row.metOn !== null}
                    disabled={busy || row.metOn !== null}
                    onChange={() => void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); })}
                  />
                  Met
                </label>
                <input
                  className={`${review.input} ${styles.fill}`}
                  aria-label={`Interview notes for ${row.name}`}
                  placeholder="Interview notes"
                  value={own(notes, row.uid) ?? ""}
                  maxLength={DECIDE_LIMITS.interviewNotes}
                  onChange={(event) => setNotes({ ...notes, [row.uid]: event.target.value })}
                />
                {row.metOn !== null ? (
                  <HydratedButton type="button" className={styles.outcome} aria-label={`Save ${row.name}’s notes`} disabled={busy} onClick={() => void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); return "Notes saved."; })}>
                    Save notes
                  </HydratedButton>
                ) : null}
                <Link href={decideHref(row.uid)} aria-label={`${row.finalChosen ? "Open" : "Decide"} ${row.name}’s application`}>
                  {row.finalChosen ? "Waiting in Ready to send" : "Decide"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ApplicationsRoot>
  );
}
