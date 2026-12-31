"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Chip from "@/components/ui/Chip";
import Select from "@/components/ui/Select";
import { MARKER_NOT_LOADED, TALK_TO_AN_ADMIN_FIRST, adminFirstRefusal } from "@/lib/applications/intakes/decide/adminFirstWords";
import { own } from "@/lib/applications/keys";
import type { PreviewView, ReadyRow, ReadyView } from "@/lib/applications/intakes/decide/read";
import type { SendAllReceipt } from "@/lib/applications/intakes/decide/sendAll";
import {
  DECIDE_LIMITS,
  NOT_DELIVERED_PREFIX,
  NO_GROUP_YET,
  CHOOSE_A_GROUP,
  OFFER_GROUP_LABEL,
  REPLY_BY_SETTING,
  TEST_FIRST_RULE,
  overPlacesQuestion,
  sendAnywayLabel,
  type OverPlaces,
} from "@/lib/applications/intakes/decide/model";
import { secondPlaceBoxTemplate } from "@/lib/applications/intakes/decide/words";
import Modal from "@/components/ui/Modal";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import TestToChoice from "@/features/applications/kit/TestToChoice";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import { DecideError, loadPreview, loadReady, loadReadyAdminFirst, resendEmail, saveDecision, saveReplyBy, sendAll, sendOne, sendTest, type Told } from "./decideClient";
import OutcomeEmailBox from "./OutcomeEmailBox";
import styles from "./decide.module.css";
import review from "./intakeReview.module.css";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * Ready to send, On hold and Interviews, for an intake's deciders alone.
 *
 *  - READY TO SEND lists each decided, unsent application with its outcome,
 *    who decided it and "Preview email" (the email exactly as that person
 *    would get it). Each row has a box, ticked while its email can go, and
 *    "Send n now" sends the ticked ones whose kind is tested, and only those.
 *    "Each kind of email needs one test to yourself per intake." A second place
 *    is an admin's own press, with a message the admin edits first.
 *  - PLACES ARE COUNTED when an acceptance is sent. A send, or "Send n now",
 *    that would take the places held past the number set on the intake asks
 *    first ("That’s 13 offers for 12 places. Send anyway?"), whoever is
 *    sending, and goes only on the yes. The numbers are the server's, read
 *    as the send is made. A press that somebody else's send stopped part-way
 *    says what went and what did not, and asks again for the ones left, with
 *    the numbers as they stand; Back leaves them ready to send.
 *  - THE DAY TO REPLY BY sits at the head of the list: every place sent from
 *    now asks for it, and a place already sent keeps its own. It is saved
 *    through the intake's own settings route. A place that cannot go now (no
 *    day for groups to go out, or the day to reply by gone) says why on its
 *    row and is not ticked; a suggestion that invites somebody to a course the
 *    caller does not lead says so on its row and has no Send.
 *  - FOR A LEAD, the rows an admin decides alone are asked of the server once
 *    the list is drawn, and again each time it is read again, through a POST
 *    that records the showing (`loadReadyAdminFirst`). Each row keeps the
 *    last answer given for it. A ROW WHOSE ANSWER IS NOT YET KNOWN draws no
 *    control that sends or decides (no tick, no Send, and on Interviews no
 *    Met and no Save notes), as the decide panel waits; "Send n now" is not
 *    drawn until a first answer has come, and counts only rows answered for.
 *    A list read again after a press keeps the controls of the rows already
 *    answered for while it is asked again, so nothing moves, and only a row
 *    new to it waits. A row an admin decides alone shows "Talk to an admin
 *    first" and whom to ask, and has no tick and no send (on Interviews, no
 *    Met and no notes). When an answer cannot be had, the page offers none of
 *    those controls until "Try again" has one. The server refuses such a
 *    press whatever the screen draws, and its refusal carries the marker, so
 *    the row turns to it at once, the "Send anyway?" yes included.
 *  - A SENT decision whose email did not go (held, suppressed or refused) is
 *    listed with "Send the email again". Nothing says an email went that did
 *    not.
 *  - ON HOLD lists what has been parked, with its score so far, its reason and
 *    look-again day. Nothing is emailed from here.
 *  - INTERVIEWS lists everybody invited to interview whose interview is still
 *    open: Invited, its day and time, a Met tick and notes, and a link to
 *    decide what happens next. An invitation to interview is sent from its own
 *    dialog on the application, so it never waits here.
 *
 * Everything drawn was chosen on the server for the caller.
 */

/** What a send said, in words: the email's fate is always told. */
export const toldOf = (done: Told, what: string, name = ""): string => {
  const told = done.emailed ? `${what}, and emailed.` : done.why ? `${what}. ${NOT_DELIVERED_PREFIX}: ${done.why}.` : `${what}.`;
  // A place was sent and the account is still waiting: the sender is told why, in one sentence.
  return done.accountStillWaiting ? `${told} ${name || "Their"}${name ? "’s" : ""} account is still waiting, because their university email isn’t confirmed. Approve them from Approvals once it is.` : told;
};

/** What "Send n now" did, in words. */
export const receiptWords = (done: SendAllReceipt): string =>
  [
    done.left ? `Sent ${done.sent}. ${done.left} are left: press Send again.` : `${done.sent} sent, ${done.emailed} emailed.`,
    done.notEmailed > 0 ? `${done.notEmailed} sent but the email did not go: send it again from the list below.` : "",
    done.skipped > 0 ? `${done.skipped} left where they were${done.firstRefusal ? `: ${done.firstRefusal}` : "."}` : "",
    done.pastPlaces
      ? done.overPlaces
        ? `${done.pastPlaces} left where they were, because sending them would go past the places.`
        : `${done.pastPlaces} left where they were, because they would have gone past the places. There is room for them now: press Send again.`
      : "",
    done.untested > 0 ? `${done.untested} left because their email is not tested.` : "",
    done.stayedWaiting ? `${done.stayedWaiting} stayed waiting, see Approvals.` : "",
  ]
    .filter(Boolean)
    .join(" ");

/** A send the server asked about, because it would go past the places: one person's, or the ticked rows'. */
export type Asking =
  | { kind: "one"; uid: string; name: string; message: string; over: OverPlaces }
  | { kind: "all"; uids: string[]; emailing: number; over: OverPlaces };

/** A row "Send n now" can send: tested, the caller's to press, not a second place, and able to go now. */
const canSend = (row: ReadyRow) => row.tested && row.mayPress && !row.secondPlace && row.blocked === null;

/**
 * What a lead's Ready to send knows of the marker's answers, row by row: for each row answered for, whether an admin
 * decides it alone (`true`) or not (`false`), by account id; a row not in `rows` is not yet answered for. `admins` are the names the
 * last answer gave. `failed` is the failure of the ask for this list (`view`) and this press of Try again (`asks`),
 * and `answered` says a first answer has come.
 */
export type ReadyMarks = {
  rows: ReadonlyMap<string, boolean>;
  admins: string[];
  answered: boolean;
  failed: { view: ReadyView; asks: number; error: string } | null;
};

/** Before any answer: nothing known. */
const NOTHING_KNOWN: ReadyMarks = { rows: new Map(), admins: [], answered: false, failed: null };

/**
 * The words on the press that sends the ticked rows: "Send 3 now". With none
 * ticked, no number: "Nobody is ticked" when rows that can go are there and
 * have all been unticked, "Nothing to send" when no row can go at all.
 */
export function sendNowWords(ticked: number, sendable: number): string {
  if (ticked > 0) return `Send ${ticked} now`;
  return sendable > 0 ? "Nobody is ticked" : "Nothing to send";
}

/**
 * After a "Send n now" that somebody else's send stopped part-way: the same
 * question again, about EXACTLY the rows that were stopped for the places and
 * are still waiting. The question's offers, the count on its button and the
 * rows its yes sends are that one set: a row of the press left for any other
 * reason (out of time, refused) stays on the list for an ordinary press. The
 * server counted the places held with every stopped row added, so a stopped
 * row that is no longer waiting is taken off that number. Null when nothing
 * was stopped for the places, none of it is still waiting, or what is left
 * now fits.
 */
export function askAfterBatch(done: SendAllReceipt, ready: readonly ReadyRow[]): Asking | null {
  const stopped = done.pastPlacesUids ?? [];
  if (stopped.length === 0 || !done.overPlaces) return null;
  const left = ready.filter((row) => stopped.includes(row.uid) && canSend(row));
  if (left.length === 0) return null;
  const offers = done.overPlaces.offers - (stopped.length - left.length);
  // Each group's line as the server counted it once the press was done, while a row it stopped still names that group.
  const groups = (done.overPlaces.groups ?? []).filter((group) => left.some((row) => row.groupId === group.id));
  if (offers <= done.overPlaces.places && groups.length === 0) return null;
  const over = { offers, places: done.overPlaces.places, ...(groups.length > 0 ? { groups } : {}) };
  return { kind: "all", uids: left.map((row) => row.uid), emailing: left.filter((row) => row.kind !== null).length, over };
}

export default function ReadyToSendScreen({ paths, initial }: { paths: { api: string; page: string }; initial: ReadyView }) {
  const [view, setView] = useState<ReadyView>(initial);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ uid: string; email: PreviewView } | null>(null);
  // The day to reply by as typed, starting from what is stored.
  const [replyBy, setReplyBy] = useState(initial.replyBy.key ?? "");
  const [second, setSecond] = useState<{ uid: string; message: string } | null>(null);
  // The rows the admin has unticked: a row that arrives is ticked until they say otherwise.
  const [off, setOff] = useState<string[]>([]);
  // Where a test goes: "me" until the person chooses the shared inbox.
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [notes, setNotes] = useState<Record<string, string>>(() => Object.fromEntries(initial.interviews.map((row) => [row.uid, row.notes])));
  const [asking, setAsking] = useState<Asking | null>(null);
  // Which rows an admin decides alone, for a lead: asked once the list is drawn, and again each time it is read again.
  const lead = view.role !== "admin";
  const [marks, setMarks] = useState<ReadyMarks>(NOTHING_KNOWN);
  const [asks, setAsks] = useState(0);
  useEffect(() => {
    if (!lead) return;
    let live = true;
    loadReadyAdminFirst(paths.api).then(
      (marker) => {
        if (!live) return;
        // Every row of the list asked about is answered for: marked, or not.
        setMarks((was) => {
          const rows = new Map(was.rows);
          for (const row of [...view.ready, ...view.interviews]) rows.set(row.uid, marker?.uids.includes(row.uid) === true);
          return { rows, admins: marker?.admins ?? was.admins, answered: true, failed: null };
        });
      },
      (err) => {
        if (live) setMarks((was) => ({ ...was, failed: { view, asks, error: err instanceof DecideError ? err.message : MARKER_NOT_LOADED } }));
      },
    );
    return () => {
      live = false;
    };
  }, [lead, paths.api, view, asks]);
  /** The ask for this list failed: until "Try again" has an answer, nothing that sends or decides is drawn. */
  const failed = lead && marks.failed !== null && marks.failed.view === view && marks.failed.asks === asks ? marks.failed.error : null;
  /**
   * What is known of a row: "clear" (it can be sent and decided), "marked" (an admin decides it alone) or "waiting"
   * (not answered for yet, or the ask failed): a waiting row draws nothing that sends or decides.
   */
  const rowAnswer = (uid: string): "clear" | "marked" | "waiting" => {
    if (!lead) return "clear";
    const known = marks.rows.get(uid);
    if (failed !== null || known === undefined) return "waiting";
    return known ? "marked" : "clear";
  };
  /** The row waits for an admin: its pill, and no tick, no send and no Met. */
  const waitsForAdmin = (row: { uid: string }) => rowAnswer(row.uid) === "marked";
  /** A row this press can send: answered for, nothing waiting for an admin, and as `canSend`. */
  const sendable = (row: ReadyRow) => rowAnswer(row.uid) === "clear" && canSend(row);
  /** "Send n now" is drawn once a first answer has come and while the ask has not failed. */
  const pressDrawn = !lead || (marks.answered && failed === null);
  /** A press refused because an admin decides that row (set since the list was drawn): the row turns to the marker. */
  const markRow = (uid: string, admins: string[]) => setMarks((was) => ({ ...was, rows: new Map(was.rows).set(uid, true), admins }));

  /**
   * `onOver` is handed the two numbers when the server asks before going past the places: nothing went. `then` is
   * handed the list as it is after the press, once it has been read again. `about` is the row a press is about: a
   * refusal that carries the marker turns that row to it, with no error.
   */
  async function act(run: () => Promise<string | void>, onOver?: (over: OverPlaces) => void, then?: (fresh: ReadyView) => void, about?: string) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      const told = await run();
      const fresh = await loadReady(paths.api);
      setView(fresh);
      if (told) setSaid(told);
      then?.(fresh);
    } catch (err) {
      if (onOver && err instanceof DecideError && err.overPlaces) onOver(err.overPlaces);
      else if (about && err instanceof DecideError && err.adminFirst) markRow(about, err.adminFirst.admins);
      else setError(err instanceof DecideError ? err.message : "That did not work. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  /** The yes to the question: the dialog closes through history, and the same send goes again with the yes on it. */
  function sendAnyway(dismiss: () => void) {
    const yes = asking;
    if (!yes) return;
    dismiss();
    if (yes.kind === "one") {
      // A refusal that carries the marker turns the row to it, as on any other press of that row.
      void act(
        async () => {
          const told = toldOf(await sendOne(paths.api, yes.uid, yes.message, true), "Sent", yes.name);
          if (second?.uid === yes.uid) setSecond(null);
          return told;
        },
        undefined,
        undefined,
        yes.uid,
      );
    } else {
      void act(async () => receiptWords(await sendAll(paths.api, yes.uids, true)));
    }
  }

  /** "Send n now" over these rows: asked first when it would go past the places, and asked again if somebody else's send stops it part-way. */
  function sendTicked(uids: string[], emailing: number) {
    let done: SendAllReceipt | null = null;
    void act(
      async () => {
        done = await sendAll(paths.api, uids);
        return receiptWords(done);
      },
      (over) => setAsking({ kind: "all", uids, emailing, over }),
      (fresh) => {
        const again = done ? askAfterBatch(done, fresh.ready) : null;
        if (again) setAsking(again);
      },
    );
  }

  async function showPreview(row: ReadyRow) {
    setError(null);
    try {
      setPreview({ uid: row.uid, email: await loadPreview(paths.api, row.uid) });
    } catch (err) {
      setError(err instanceof DecideError ? err.message : "That could not be shown.");
    }
  }

  const ticked = view.ready.filter((row) => sendable(row) && !off.includes(row.uid));
  const untested = view.tests.filter((test) => test.state !== "fresh" && test.waiting > 0);
  const others = view.tests.filter((test) => test.state !== "fresh" && test.waiting === 0);
  const decideHref = (uid: string) => `${paths.page.replace(/\/ready$/, "/review")}/applications/${encodeURIComponent(uid)}`;

  return (
    <ApplicationsRoot className={review.page}>
      <div className={styles.sections}>
        <section className={`${review.card} ${styles.wide}`} aria-label="Ready to send">
          <h2 className={review.cardTitle}>Ready to send · {view.ready.length}</h2>
          <div className={styles.replyBy}>
            <label className={review.field}>
              {REPLY_BY_SETTING.label}
              <input
                type="date"
                className={`${review.input} ${styles.mono}`}
                value={replyBy}
                disabled={busy}
                onChange={(event) => setReplyBy(event.target.value)}
              />
            </label>
            <HydratedButton
              type="button"
              className={styles.outcome}
              disabled={busy || !replyBy || replyBy === (view.replyBy.key ?? "")}
              onClick={() =>
                void act(async () => {
                  await saveReplyBy(paths.api, replyBy);
                }, undefined, (fresh) => {
                  setReplyBy(fresh.replyBy.key ?? "");
                  if (fresh.replyBy.label) setSaid(REPLY_BY_SETTING.saved(fresh.replyBy.label));
                })
              }
            >
              {REPLY_BY_SETTING.save}
            </HydratedButton>
            {view.replyBy.key ? (
              <HydratedButton
                type="button"
                className={styles.outcome}
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    await saveReplyBy(paths.api, null);
                    setReplyBy("");
                    return REPLY_BY_SETTING.cleared;
                  })
                }
              >
                {REPLY_BY_SETTING.clear}
              </HydratedButton>
            ) : null}
          </div>
          <span className={review.note}>{view.replyBy.label ? REPLY_BY_SETTING.hint : REPLY_BY_SETTING.none}</span>
          {/* Said once at the top, and only while a row it holds back is listed (a row that names a group is not one, unless
              offers are held; an invitation is one only then). */}
          {view.placesBlocked && view.ready.some((row) => row.blocked === view.placesBlocked) ? (
            <p className={review.error}>{view.placesBlocked}</p>
          ) : null}
          {view.ready.length === 0 ? <p className={review.note}>Nothing is waiting. Decide an application and it waits here until you send it.</p> : null}
          <div className={styles.stack}>
            {view.ready.map((row) => (
              <div key={row.uid} className={styles.row}>
                {rowAnswer(row.uid) === "clear" ? (
                  <input
                    type="checkbox"
                    aria-label={`Send ${row.name} now`}
                    checked={sendable(row) && !off.includes(row.uid)}
                    disabled={busy || !sendable(row)}
                    onChange={() => setOff(off.includes(row.uid) ? off.filter((uid) => uid !== row.uid) : [...off, row.uid])}
                  />
                ) : null}
                <span className={styles.rowName}>{row.name}</span>
                <span className={`${review.pill} ${row.outcome === "accept" ? review.pillAccent : ""}`}>{row.pill}</span>
                {waitsForAdmin(row) ? <Chip tone="warning">{TALK_TO_AN_ADMIN_FIRST}</Chip> : null}
                <span className={styles.rowSub}>{row.byLine}</span>
                {/* A place may name one of the intake's groups: the choice saves the decision again, and sends nothing. */}
                {row.outcome === "accept" && !row.secondPlace && row.mayPress && (view.groups ?? []).length > 0 ? (
                  <label className={review.field}>
                    {OFFER_GROUP_LABEL}
                    <Select
                      value={row.groupId ?? ""}
                      disabled={busy}
                      aria-label={`${OFFER_GROUP_LABEL} for ${row.name}`}
                      onChange={(event) => {
                        const groupId = event.target.value || null;
                        void act(() =>
                          saveDecision(paths.api, row.uid, { kind: "decide", outcome: "accept", message: "", suggestedIntakeId: null, groupId }).then(() => undefined),
                        );
                      }}
                    >
                      {/* Once groups have gone out a place must name one: nothing chosen reads as nothing. */}
                      <option value="">{view.groupRequired ? CHOOSE_A_GROUP : NO_GROUP_YET}</option>
                      {(view.groups ?? []).map((group) => (
                        <option key={group.id} value={group.id}>
                          {`${group.label} (${group.places})`}
                        </option>
                      ))}
                    </Select>
                  </label>
                ) : null}
                {row.outcome === "accept" && row.blocked && row.blocked !== view.placesBlocked ? <span className={styles.rowSub}>{row.blocked}</span> : null}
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
                {row.needsTestOn ? <span className={styles.rowSub}>The Invitation email has to be tested on {row.needsTestOn}’s own Ready to send tab first.</span> : null}
                {waitsForAdmin(row) ? (
                  <span className={styles.rowSub}>{adminFirstRefusal(marks.admins)}</span>
                ) : row.notTheirs ? (
                  <span className={styles.rowSub}>{row.notTheirs}</span>
                ) : row.secondPlace ? (
                  view.role === "admin" ? (
                    <HydratedButton
                      type="button"
                      className={styles.outcome}
                      // While offers are held a second place cannot go either, a place or an invitation alike: off, with
                      // the sentence said once at the top.
                      disabled={view.offersHeld && (row.outcome === "accept" || row.secondPlaceInvitation)}
                      aria-label={`Write the second-place message to ${row.name}`}
                      onClick={() => setSecond({ uid: row.uid, message: secondPlaceBoxTemplate({ firstName: row.firstName, course: row.secondPlaceCourse, term: view.term, invitation: row.secondPlaceInvitation }) })}
                    >
                      Write the second-place message
                    </HydratedButton>
                  ) : (
                    <span className={styles.rowSub}>A second place this term: an admin sends this one.</span>
                  )
                ) : rowAnswer(row.uid) === "clear" ? (
                  <HydratedButton
                    type="button"
                    className={styles.outcome}
                    aria-label={`Send ${row.name}’s decision`}
                    disabled={busy || !row.tested || row.blocked !== null}
                    onClick={() =>
                      void act(
                        async () => toldOf(await sendOne(paths.api, row.uid), "Sent", row.name),
                        (over) => setAsking({ kind: "one", uid: row.uid, name: row.name, message: "", over }),
                        undefined,
                        row.uid,
                      )
                    }
                  >
                    Send
                  </HydratedButton>
                ) : null}
              </div>
            ))}
          </div>

          {preview ? (
            <div className={styles.stack} aria-label="Email preview">
              <OutcomeEmailBox email={preview.email} />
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
                onClick={() => {
                  const name = view.ready.find((each) => each.uid === second.uid)?.name ?? "";
                  void act(
                    async () => { const told = toldOf(await sendOne(paths.api, second.uid, second.message), "Sent", name); setSecond(null); return told; },
                    (over) => setAsking({ kind: "one", uid: second.uid, name, message: second.message, over }),
                  );
                }}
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
            {/* With nothing ticked that can go, the kit's own button that cannot be pressed, in the quiet look, and no "0":
                its words tell an empty page from rows that have all been unticked. Not drawn, nor counted, until the
                marker's first answer has come, and counting only rows answered for. */}
            {pressDrawn ? (
              <HydratedUiButton
                type="button"
                variant={ticked.length === 0 ? "secondary" : "primary"}
                disabled={busy || ticked.length === 0}
                onClick={() => sendTicked(ticked.map((row) => row.uid), ticked.filter((row) => row.kind !== null).length)}
              >
                {sendNowWords(ticked.length, view.ready.filter(sendable).length)}
              </HydratedUiButton>
            ) : failed === null ? (
              <span className={review.note}>Loading.</span>
            ) : null}
          </div>
          {failed !== null ? (
            <div className={review.buttons}>
              <p className={review.error} role="alert">
                {failed}
              </p>
              <HydratedButton type="button" className={styles.outcome} onClick={() => setAsks((n) => n + 1)}>
                Try again
              </HydratedButton>
            </div>
          ) : null}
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
                  {row.notTheirs ? (
                    <span className={styles.rowSub}>{row.notTheirs}</span>
                  ) : (
                    <HydratedButton
                      type="button"
                      className={styles.outcome}
                      aria-label={`Send the email to ${row.name} again`}
                      disabled={busy}
                      onClick={() => void act(async () => toldOf(await resendEmail(paths.api, row.uid), "Sent again"))}
                    >
                      Send the email again
                    </HydratedButton>
                  )}
                </div>
              ))}
            </div>
          ) : null}
          {error ? <p className={review.error} role="alert">{error}</p> : null}
          {said ? <p className={review.said} role="status">{said}</p> : null}
          <Modal open={asking !== null} onClose={() => setAsking(null)} ariaLabel={asking ? overPlacesQuestion(asking.over) : "Send anyway?"} width="sm" sheet>
            {(dismiss) =>
              asking ? (
                <div className={styles.ask}>
                  <h2 className={styles.title}>{overPlacesQuestion(asking.over)}</h2>
                  <div className={styles.askButtons}>
                    <HydratedButton type="button" className={styles.outcome} onClick={dismiss}>
                      Back
                    </HydratedButton>
                    <HydratedButton type="button" className={`${styles.confirm} ${styles.wideButton}`} disabled={busy} onClick={() => sendAnyway(dismiss)}>
                      {sendAnywayLabel(asking.kind === "one" ? { name: asking.name } : { count: asking.emailing })}
                    </HydratedButton>
                  </div>
                </div>
              ) : null
            }
          </Modal>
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
          <p className={review.note}>After an invitation to interview goes out, the application shows Invited until you tick Met. Then add notes and choose the outcome.</p>
          <div className={styles.stack}>
            {view.interviews.map((row) => (
              <div key={row.uid} className={styles.row}>
                <strong className={styles.rowName}>{row.name}</strong>
                {waitsForAdmin(row) ? <Chip tone="warning">{TALK_TO_AN_ADMIN_FIRST}</Chip> : null}
                <span className={`${styles.rowSub} ${styles.mono}`}>Invited {row.invitedOn ?? ""}</span>
                {row.when ? <span className={styles.rowSub}>{row.when}</span> : null}
                {waitsForAdmin(row) ? (
                  <span className={styles.rowSub}>{adminFirstRefusal(marks.admins)}</span>
                ) : (
                  <>
                    {rowAnswer(row.uid) === "clear" ? (
                      <label className={review.radio}>
                        <input
                          type="checkbox"
                          aria-label={`${row.name} met`}
                          checked={row.metOn !== null}
                          disabled={busy || row.metOn !== null}
                          onChange={() =>
                            void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); }, undefined, undefined, row.uid)
                          }
                        />
                        Met
                      </label>
                    ) : null}
                    <input
                      className={`${review.input} ${styles.fill}`}
                      aria-label={`Interview notes for ${row.name}`}
                      placeholder="Interview notes"
                      value={own(notes, row.uid) ?? ""}
                      maxLength={DECIDE_LIMITS.interviewNotes}
                      onChange={(event) => setNotes({ ...notes, [row.uid]: event.target.value })}
                    />
                    {rowAnswer(row.uid) === "clear" && row.metOn !== null ? (
                      <HydratedButton
                        type="button"
                        className={styles.outcome}
                        aria-label={`Save ${row.name}’s notes`}
                        disabled={busy}
                        onClick={() =>
                          void act(async () => { await saveDecision(paths.api, row.uid, { kind: "met", notes: own(notes, row.uid) ?? "" }); return "Notes saved."; }, undefined, undefined, row.uid)
                        }
                      >
                        Save notes
                      </HydratedButton>
                    ) : null}
                  </>
                )}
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
