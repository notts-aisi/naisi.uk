"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import Button from "@/components/ui/Button";
import ChoiceSheet, { type ChoiceGroup } from "@/components/ui/ChoiceSheet";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import EmptyState from "@/components/ui/EmptyState";
import MayReadLine from "@/components/ui/MayReadLine";
import Notice from "@/components/ui/Notice";
import { TRY_AGAIN_WORDS } from "@/components/ui/SavedFlash";
import Switch from "@/components/ui/Switch";
import { useHydrated } from "@/hooks/useHydrated";
import { dayWords } from "@/lib/courses/sessionChange/words";
import { sessionLabel } from "@/lib/courses/registerCorrection/words";
import { KEEP_EDITING, OPEN_THE_GROUPS_PAGE } from "@/lib/courses/registerCover/pageWords";
import { LINE_REFUSAL } from "@/lib/courses/registerLine/words";
import type { LateBy } from "@/lib/firestore/courseAttendance";
import type { LineAnswer, LineNow } from "@/lib/courses/registerLine/answers";
import { withEmails } from "@/lib/words/emails";
import { pushEmailSentence } from "../registerEndingWords";
import ReportLink from "../report/ReportLink";
import { finishRegister, readRegister, resendWeekEmail, saveEveryoneElse, saveHeldOnline, saveLine } from "./api";
import CorrectionSheet from "./CorrectionSheet";
import {
  answerOfSheet,
  finishReady,
  finishSummary,
  isLineRegister,
  kindUnread,
  lastSavedAt,
  linesEveryoneElseSets,
  readOrder,
  noteToSend,
  registerCounts,
  registerStored,
  registerView,
  reportOffered,
  resendOffer,
  sessionEnded,
  sessionShown,
  sheetValueOf,
  takingHead,
  weekOfSessionKey,
  withLineSaved,
  type RegisterData,
  type RegisterLineView,
  type SheetValue,
} from "./model";
import * as W from "./words";
import styles from "./SessionRegister.module.css";

/**
 * THE REGISTER ON AN INTAKE'S COURSE: one session, a line a person, two
 * buttons a line, and no Save. "Here" is one tap: in the room, on time.
 * "Something else" opens the answers (a sheet from the bottom on a phone, a
 * menu under the button on a laptop: the kit's `ChoiceSheet`), the note box
 * above them, and choosing an answer saves it with the note in one press.
 * Nothing cycles: a wrong answer is put right by tapping the line's answer
 * again and choosing another, or "Clear this line". The head counts as you
 * go; "Everyone else is here" sets every line left that it can; Finish is
 * offered once every line is set, lists who isn't here and who was late, and
 * leads on to the report.
 *
 * WHAT IT READS AND WRITES: the register's GET, the line route and the push
 * (`./api.ts`); after Finish, a line's correction or request through the
 * correction sheet's own routes (`LineSheet`). Who may set a line is the line
 * route's, and a refused press shows the route's own sentence. Everything
 * drawn is read off the GET (`./model.ts`).
 *
 * ONE COMPONENT, a session and a reader: the register's page draws it today;
 * the session page draws it inside its own steps later. A session whose
 * register was taken the older way before this register existed is drawn by
 * the grid the page hands over (`olderWay`), exactly as it always was.
 */

export type SessionRegisterProps = {
  groupId: string;
  /** Who is reading: never drawn a note box on their own line. */
  viewerUid: string;
  /** The session the address names (`?session=w03`), when it names one. */
  session: string | null;
  /** The session report's page for this group. */
  reportHref: string;
  /** The session's check-in, where it has one; null on an intake's course, where check-ins are not made yet. */
  checkInHref: string | null;
  /** The Requests page, for a reader who decides requests and can open it. */
  requestsBase: string | null;
  /** Where "It didn't happen" lives for this reader, or null. */
  didntHappen: { href: string; words: string } | null;
  /** The register as it always was, for a session taken the older way. */
  olderWay: ReactNode;
  /** The row to the pathways and cases page, when tonight hands it out. */
  handOut?: ReactNode;
};

type Store = { key: string; data: RegisterData | null; error: string | null };

/** The give-up-place question, as the route asked it, and the press to send again with its yes. */
type Ask = { question: string; line: RegisterLineView; answer: LineAnswer; lateBy: LateBy | null; note: string | undefined };

export default function SessionRegister(props: SessionRegisterProps) {
  const { groupId, viewerUid } = props;
  const hydrated = useHydrated();
  const router = useRouter();
  const week = weekOfSessionKey(props.session);
  const [nonce, setNonce] = useState(0);
  const key = `${groupId} ${week ?? ""} ${nonce}`;
  const [store, setStore] = useState<Store>({ key: "", data: null, error: null });
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const order = useRef(readOrder());

  useEffect(() => {
    let cancelled = false;
    const token = order.current.begin();
    void readRegister(groupId, week).then((answer) => {
      if (cancelled) return;
      // Read before a save landed: dropped, and read again, so that line is never redrawn as it was.
      if (!order.current.current(token)) return setNonce((n) => n + 1);
      setStore((prev) => ({ key, data: answer.ok ? answer.body : prev.data, error: answer.ok ? null : answer.error }));
    });
    return () => {
      cancelled = true;
    };
  }, [groupId, week, key]);

  const data = store.data;
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState("");
  const [sheetFor, setSheetFor] = useState<string | null>(null);
  const [correctionFor, setCorrectionFor] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishProblem, setFinishProblem] = useState<string | null>(null);
  /** The session Finish has just said the push's answer on, so the way on to the report is drawn under it. */
  const [finishedHere, setFinishedHere] = useState<string | null>(null);
  /** The session whose Finish just emailed fewer people than its dialog said, and that count: an admin's Resend sends it again. */
  const [failedHere, setFailedHere] = useState<{ key: string; emails: number } | null>(null);
  /** The session an admin's Resend has just sent the week's email for: never offered there again. */
  const [resentFor, setResentFor] = useState<string | null>(null);
  const [resendOpen, setResendOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const anchorRef = useRef<HTMLElement | null>(null);
  const headId = useId();

  const session = data ? sessionShown(data, props.session) : null;

  const savePress = useCallback(
    async (line: RegisterLineView, answer: LineAnswer | null, lateBy: LateBy | null, note?: string, givesUpPlace = false) => {
      if (!data || !session) return;
      const sessionKey = session.sessionKey;
      setBusy(line.uid);
      setProblem(null);
      setSaid(null);
      const answered = await saveLine(groupId, sessionKey, { uid: line.uid, answer, lateBy, seen: line.seen, ...(note !== undefined ? { note } : {}), givesUpPlace });
      setBusy(null);
      const how = data.caller?.facilitates ? "facilitator" : "cover";
      if (answered.ok) {
        order.current.saved();
        const lineNote = answered.body.lineNote;
        setStore((prev) =>
          prev.data ? { ...prev, data: withLineSaved(prev.data, sessionKey, answered.body.line, lineNote ? { text: lineNote.text, at: lineNote.at } : null, how) } : prev,
        );
        setSavedAt(new Date().toISOString());
        // A line that gave a place at another session up, or the first line
        // that takes the register in a facilitator's place, changes more than
        // the line: read the register again.
        if (line.kind !== "due" || (!data.caller?.facilitates && !data.covers[sessionKey])) reload();
        return;
      }
      const body = answered.body ?? {};
      if (answered.status === 409 && body.elsewhere && answer !== null) {
        setAsk({ question: answered.error, line, answer, lateBy, note });
        return;
      }
      // The line moved on since the page last read it: the route sends it as it is now.
      const now = body.line as LineNow | undefined;
      if (answered.status === 409 && now && typeof now.uid === "string") {
        order.current.saved();
        setStore((prev) => (prev.data ? { ...prev, data: withLineSaved(prev.data, sessionKey, now, null, how) } : prev));
        // Somebody with a place elsewhere: the other session may have changed too (a place given up), so read it all again.
        if (line.kind !== "due") reload();
      }
      setProblem(answered.error);
    },
    [data, session, groupId, reload],
  );

  if (!data) {
    return store.error ? (
      <Notice tone="warning" title={store.error}>
        <Button variant="secondary" onClick={reload} disabled={!hydrated}>
          {TRY_AGAIN_WORDS}
        </Button>
      </Notice>
    ) : (
      <div className={styles.loading} aria-busy="true" aria-label="Loading the attendance register…" />
    );
  }
  // No session to show yet: the grid's own words for the same case.
  if (!session) return <EmptyState title={W.NO_SESSIONS_TITLE} body={W.NO_SESSIONS_BODY} />;
  // The GET could not say which kind this session takes: try again, never the older grid.
  if (kindUnread(data, session)) {
    return (
      <Notice tone="warning" title={W.REGISTER_UNREAD}>
        <Button
          variant="secondary"
          onClick={() => {
            router.refresh();
            reload();
          }}
          disabled={!hydrated}
        >
          {TRY_AGAIN_WORDS}
        </Button>
      </Notice>
    );
  }
  // Taken the older way before this register existed: the grid, as it always was.
  if (!isLineRegister(data, session.sessionKey)) return <>{props.olderWay}</>;

  const now = new Date();
  const view = registerView(data, session, viewerUid);
  const counts = registerCounts(view.lines);
  const sets = linesEveryoneElseSets(view.lines, data, view.key).length;
  const stored = registerStored(data, view.key);
  const ready = finishReady(view, data);
  const ended = sessionEnded(session, now);
  const head = takingHead(data, session, view.finished);
  const pushLine = data.ending?.pushEmails?.[view.key] ?? null;
  const emailsNobody = !pushLine || pushLine.kind !== "sends";
  const emailCount = pushLine?.kind === "sends" ? pushLine.emails : 0;
  const reports = data.caller?.sessions[view.key]?.reports === true;
  const corrects = data.caller?.corrects === true;
  const asks = !corrects && data.caller?.standing === "facilitator";
  // An admin, as the grid asks it: the Resend is theirs, and so is every instruction in the push's reasons.
  const admin = data.canEditPushed === true;
  const offer = resendOffer(data, view, { failed: failedHere, resent: resentFor });
  // The way on to the report: on a finished register, to a reader who writes one, as the grid offers it; and straight after Finish said the push's answer.
  const offersReport = reportOffered(data, session, view, Boolean(said) && finishedHere === view.key);
  // While a press is saving, the presses say so (aria-disabled) and ignore a
  // second press; none is disabled for it, so the one that has focus keeps it.
  const saving = busy !== null;
  const notHeld = !session.held;
  const writes = view.writes && !notHeld;
  const groupName = data.group.name;
  const saved = savedAt > lastSavedAt(data, view.key) ? savedAt : lastSavedAt(data, view.key);
  const headRight = notHeld ? W.NOT_HELD : view.finished ? "" : counts.due > 0 && counts.toSet === 0 ? W.EVERY_LINE_IS_SET : saved ? W.savedAtWords(saved) : W.SAVES_AS_YOU_GO;
  const sheetLine = sheetFor ? (view.lines.find((line) => line.uid === sheetFor) ?? null) : null;
  const correctionLine = correctionFor ? (view.lines.find((line) => line.uid === correctionFor) ?? null) : null;

  const open = (line: RegisterLineView, target: HTMLElement) => {
    if (saving) return;
    anchorRef.current = target;
    if (view.finished) setCorrectionFor(line.uid);
    else setSheetFor(line.uid);
  };

  const pressHere = (line: RegisterLineView, target: HTMLElement) => {
    if (saving) return;
    if (view.finished) return open(line, target);
    if (line.answer === "here" && line.counted === null) return;
    void savePress(line, "here", null);
  };

  const pressOnce = async (press: () => Promise<{ ok: boolean; error?: string }>) => {
    if (saving) return;
    setBusy("");
    setProblem(null);
    const answered = await press();
    setBusy(null);
    if (!answered.ok) setProblem(answered.error ?? null);
    else setSavedAt(new Date().toISOString());
    reload();
  };

  const finishLabel = props.checkInHref ? W.FINISH_AND_CHECK_IN : reports ? W.FINISH_AND_REPORT : W.FINISH_THE_REGISTER;
  const summary = finishSummary(view, data);

  const onFinish = async (close: () => void) => {
    setFinishing(true);
    setFinishProblem(null);
    const answered = await finishRegister(groupId, session);
    setFinishing(false);
    if (!answered.ok) {
      setFinishProblem(answered.error);
      return;
    }
    close();
    const pushed = answered.body;
    // The email the dialog promised was claimed and reached fewer people: an admin may send it again from here.
    if (admin && emailCount > 0 && !pushed.alreadyPushed && !pushed.scheduled && pushed.reason === null && pushed.sent < emailCount) {
      setFailedHere({ key: view.key, emails: emailCount });
    }
    // What the push answered is said before the page leaves only where it
    // differs from what the dialog said: the reader goes on from the sentence.
    const says = W.finishSaysWords(pushed, emailCount, admin);
    if (says !== null) {
      setSaid(says);
      setFinishedHere(view.key);
      reload();
      return;
    }
    if (props.checkInHref) router.push(props.checkInHref);
    else if (reports) router.push(`${props.reportHref}?session=${encodeURIComponent(view.key)}`);
    else reload();
  };

  // The Resend is offered from the register as it is now: read again before
  // its dialog opens, which opens only while that read still offers it, with
  // that read's count.
  const askResend = async () => {
    if (saving || resending) return;
    setProblem(null);
    setResending(true);
    const token = order.current.begin();
    const fresh = await readRegister(groupId, week);
    setResending(false);
    if (!fresh.ok) return setProblem(fresh.error);
    if (!order.current.current(token)) return reload();
    setStore((prev) => ({ ...prev, data: fresh.body, error: null }));
    const freshSession = sessionShown(fresh.body, props.session);
    const stillOffered = freshSession ? resendOffer(fresh.body, registerView(fresh.body, freshSession, viewerUid), { failed: failedHere, resent: resentFor }) : null;
    if (stillOffered) setResendOpen(true);
  };

  // The admin's Resend: the push with `force`, as the grid's Resend sends it,
  // with what it was offered over; answered in the grid's words.
  const onResend = async (close: () => void) => {
    if (!offer) return;
    setResending(true);
    const answered = await resendWeekEmail(groupId, session, offer.offered);
    setResending(false);
    close();
    // Any failure closes the dialog and reads the register again, so no
    // confirm stays live over a state that may have moved on. A 409 is the
    // push saying the email had moved on and nothing was sent.
    if (!answered.ok) {
      if (answered.status === 409) {
        setFailedHere(null);
        setSaid(answered.error);
      } else setProblem(answered.error);
      reload();
      return;
    }
    const resent = answered.body;
    // A first send that reached fewer people than it said: offered again over the claim it just made, as Finish's is.
    if (!resent.forced && resent.reason === null && resent.sent < offer.emails) setFailedHere({ key: view.key, emails: offer.emails });
    else {
      if (resent.sent > 0 || resent.forced) setResentFor(view.key);
      setFailedHere(null);
    }
    setProblem(null);
    setSaid(W.resendAnswerWords(resent));
    reload();
  };

  return (
    <section className={styles.register} aria-labelledby={headId}>
      {head && (
        <Notice tone="info" title={head[0]}>
          {head.slice(1).map((line) => (
            <p key={line} className={styles.headLine}>
              {line}
            </p>
          ))}
        </Notice>
      )}

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div className={styles.titleBlock}>
            <h2 id={headId} className={styles.title}>
              {sessionLabel(session.weekNumber, session.occurrence)}
            </h2>
            {(session.dateKey || session.title) && (
              <p className={styles.when}>{[dayWords(session.dateKey), session.title].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          {headRight && (
            <p className={styles.saved} aria-live="polite">
              {headRight}
            </p>
          )}
        </div>

        <div className={styles.countsRow}>
          <p className={styles.counts}>
            {W.countWords(counts).map((words, index) => (
              // "4 due · 3 here · …": the dot is drawn and not read; the spaces keep the counts apart when read or copied.
              <span key={words} className={styles.count}>
                {index > 0 && (
                  <>
                    <span className={styles.countGap} aria-hidden="true">
                      ·
                    </span>{" "}
                  </>
                )}
                <span className={index === 4 ? styles.countStrong : undefined}>{words}</span>{" "}
              </span>
            ))}
          </p>
          {!view.finished && writes && (
            <div className={styles.heldSwitch}>
              <Switch
                checked={view.heldOnline}
                onChange={(on) => void pressOnce(() => saveHeldOnline(groupId, view.key, on))}
                disabled={!hydrated}
                label={W.HELD_ONLINE_FOR_EVERYBODY}
              />
            </div>
          )}
        </div>


        <ul className={styles.lines}>
          {view.lines.map((line) => {
            const pressable = view.finished || (writes && line.kind !== "went" && line.kind !== "running");
            const showButtons = notHeld ? false : line.kind === "running" ? view.finished : line.kind !== "went";
            const herePressed = line.answer === "here";
            const second = secondButton(line.answer);
            const noteWords = line.noteBox && line.note ? line.note : "";
            // A set line's quiet way to its note, for a reader of notes (a laptop's: a phone opens the answer instead).
            const addNote = line.noteBox && !noteWords && !view.finished && writes && line.answer !== null && line.kind !== "running";
            return (
              <li key={line.uid} className={styles.line}>
                <div className={styles.who}>
                  <span className={styles.name}>{line.name}</span>
                  {(line.sub.length > 0 || noteWords || addNote) && (
                    <span className={styles.sub}>
                      {[...line.sub, ...(noteWords ? [noteWords] : [])].join(" · ")}
                      {addNote && (
                        <>
                          <span className={styles.addNoteGap}>{line.sub.length > 0 ? " · " : ""}</span>
                          <button
                            type="button"
                            className={styles.addNote}
                            disabled={!hydrated}
                            aria-disabled={saving || undefined}
                            aria-haspopup="dialog"
                            onClick={(event) => open(line, event.currentTarget)}
                          >
                            {W.ADD_A_NOTE}
                          </button>
                        </>
                      )}
                    </span>
                  )}
                </div>
                {line.kind === "running" && !view.finished && <span className={styles.running}>{ended ? W.RAN_IT : W.RUNNING_IT}</span>}
                {showButtons && (
                  <div className={styles.buttons}>
                    <button
                      type="button"
                      className={`${styles.answer} ${herePressed ? styles.hereOn : second ? styles.quiet : ""}`}
                      aria-pressed={herePressed}
                      disabled={!hydrated || !pressable}
                      aria-disabled={saving || undefined}
                      onClick={(event) => pressHere(line, event.currentTarget)}
                    >
                      {herePressed && (
                        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                          <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                      <span>{W.HERE}</span>
                    </button>
                    <button
                      type="button"
                      className={`${styles.answer} ${second ? styles[second.tone] : herePressed ? styles.quiet : ""}`}
                      aria-haspopup="dialog"
                      aria-expanded={sheetFor === line.uid || correctionFor === line.uid}
                      aria-label={second ? `${line.name}: ${second.words}` : `${line.name}: ${W.SOMETHING_ELSE}`}
                      disabled={!hydrated || !pressable}
                      aria-disabled={saving || undefined}
                      onClick={(event) => open(line, event.currentTarget)}
                    >
                      <span>{second ? second.words : W.SOMETHING_ELSE}</span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {view.lines.some((line) => line.kind === "away" || line.kind === "went") && <p className={styles.footLine}>{W.NOBODY_ELSE_AWAY}</p>}
        {/* "Add somebody who turned up" mounts its sheet in this row (the turn-up's own step). */}

        {view.finished && <p className={styles.footLine}>{LINE_REFUSAL.finished}</p>}
        {!view.finished && writes && data.caller?.standing !== "facilitator" && data.caller?.standing !== "given" && (
          <p className={styles.footLine}>{pushLine && !emailsNobody ? pushEmailSentence(groupName, pushLine) : W.FINISHING_LOCKS_NOBODY_EMAILED}</p>
        )}
        {!view.finished && !notHeld && props.didntHappen && data.caller?.standing !== "given" && (
          <p className={styles.footLine} data-testid="register-didnt-happen">
            {props.didntHappen.words}{" "}
            <Link href={props.didntHappen.href} className={styles.footLink}>
              {OPEN_THE_GROUPS_PAGE}
            </Link>
          </p>
        )}

        {/* Under the lines: a refusal or a sentence has its own place here, in the flow, so no line moves under a finger;
            and outside the foot that sticks on a phone, so a refusal never grows it over the lines under a thumb. */}
        {(problem || said || offer || offersReport) && (
          <div className={styles.footSaid}>
            {problem && (
              <p className={styles.problem} role="alert">
                {problem}
              </p>
            )}
            {said && (
              <p className={styles.said} role="status">
                {said}
              </p>
            )}
            {offersReport && <ReportLink href={props.reportHref} sessionKey={view.key} />}
            {offer && (
              <div className={styles.resend}>
                <Button
                  variant="secondary"
                  disabled={!hydrated}
                  aria-disabled={resending || undefined}
                  onClick={() => void askResend()}
                >
                  {withEmails(W.RESEND_THE_WEEKS_EMAIL, offer.emails)}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* The foot, last in the card: the bar alone, sticky on a phone. */}
        {!view.finished && writes && (
          <div className={styles.foot}>
            <div className={styles.bar}>
              {(sets > 0 || (!stored && counts.due > 0 && counts.toSet === 0)) && (
                <button
                  type="button"
                  className={`${styles.barButton} ${ready ? styles.barQuiet : styles.barMain}`}
                  disabled={!hydrated}
                  aria-disabled={saving || undefined}
                  onClick={() => void pressOnce(() => saveEveryoneElse(groupId, view.key))}
                >
                  <span>{W.EVERYONE_ELSE_IS_HERE}</span>
                  {sets > 0 && <span className={styles.barSub}>{W.setsTheRestWords(sets)}</span>}
                </button>
              )}
              <button
                type="button"
                className={`${styles.barButton} ${ready ? styles.barMain : styles.barQuiet}`}
                disabled={!hydrated || !ready}
                aria-disabled={saving || undefined}
                onClick={() => {
                  if (saving) return;
                  setFinishProblem(null);
                  setFinishOpen(true);
                }}
              >
                <span>{W.FINISH_THE_REGISTER}</span>
                {counts.toSet > 0 && <span className={styles.barSub}>{W.linesLeftWords(counts.toSet)}</span>}
              </button>
            </div>
          </div>
        )}
      </div>

      {props.handOut}

      {sheetLine && (
        <ChoiceSheet<SheetValue>
          open
          onClose={() => setSheetFor(null)}
          anchorRef={anchorRef}
          title={sheetLine.name}
          groups={sheetGroups(sheetLine)}
          value={sheetValueOf(sheetLine)}
          onChoose={(value, written) => {
            const chosen = answerOfSheet(value);
            setSheetFor(null);
            void savePress(sheetLine, chosen.answer, chosen.lateBy, noteToSend(sheetLine, written));
          }}
          note={
            sheetLine.noteBox
              ? {
                  label: W.NOTE_LABEL,
                  hint: W.NOTE_HINT,
                  initial: sheetLine.note,
                  maxLength: 500,
                  after: (
                    <>
                      <MayReadLine />
                      {view.noteReaders && <p>{W.noteReadersWords(view.noteReaders)}</p>}
                    </>
                  ),
                }
              : undefined
          }
          foot={W.CHOOSING_SAVES_IT}
          action={sheetLine.marked ? { label: W.CLEAR_THIS_LINE, onPress: () => void savePress(sheetLine, null, null) } : undefined}
        />
      )}

      {correctionLine && (
        <CorrectionSheet
          key={`${view.key} ${correctionLine.uid}`}
          data={data}
          view={view}
          line={correctionLine}
          groupId={groupId}
          mode={corrects ? "correct" : asks ? "ask" : "read"}
          requestsBase={props.requestsBase}
          onClose={() => setCorrectionFor(null)}
          onDone={(said) => {
            setCorrectionFor(null);
            setSaid(said);
            reload();
          }}
        />
      )}

      <ConfirmDialog
        open={ask !== null}
        onClose={() => setAsk(null)}
        title={ask?.question ?? ""}
        confirmLabel={W.MARK_THEM_HERE}
        cancelLabel={W.LEAVE_IT}
        onConfirm={() => {
          if (!ask) return;
          setAsk(null);
          void savePress(ask.line, ask.answer, ask.lateBy, ask.note, true);
        }}
      />

      <ConfirmDialog
        open={resendOpen && offer !== null}
        onClose={() => setResendOpen(false)}
        title={W.resendTitleWords(session.weekNumber, session.occurrence)}
        body={
          offer && (
            <p>{offer.again || !offer.line ? W.resendFailedWords(groupName) : `${pushEmailSentence(groupName, offer.line)} ${W.RESEND_RECORDED}`}</p>
          )
        }
        confirmLabel={withEmails(W.RESEND_CONFIRM, offer?.emails ?? 0)}
        closeOnConfirm={false}
        busy={resending}
        busyLabel={W.RESEND_BUSY}
        onConfirm={(_, close) => void onResend(close)}
      />

      <ConfirmDialog
        open={finishOpen}
        onClose={() => setFinishOpen(false)}
        title={W.FINISH_TITLE}
        body={
          <div className={styles.finish}>
            <dl className={styles.finishRows}>
              <FinishRow count={summary.here} label={W.FINISH_HERE} line={summary.late.length > 0 ? W.lateSummaryWords(summary.late) : ""} />
              <FinishRow count={summary.online.length} label={W.FINISH_ONLINE} line={summary.online.join(", ")} />
              <FinishRow
                count={summary.notHere.length}
                label={W.FINISH_NOT_HERE}
                line={summary.notHere.map((each) => W.notHereNameWords(each.name, each.toldUs)).join(", ")}
              />
            </dl>
            <div className={styles.finishBox}>
              <p>{W.LOCKS_LINE}</p>
              <p>{W.OWN_LINE_ONLY}</p>
              <p>{pushLine && !emailsNobody ? pushEmailSentence(groupName, pushLine) : W.NOBODY_IS_EMAILED}</p>
            </div>
          </div>
        }
        confirmLabel={withEmails(finishLabel, emailCount)}
        cancelLabel={KEEP_EDITING}
        closeOnConfirm={false}
        busy={finishing}
        problem={finishProblem}
        onConfirm={(_, close) => void onFinish(close)}
      />
    </section>
  );
}

function FinishRow({ count, label, line }: { count: number; label: string; line: string }) {
  return (
    <div className={styles.finishRow}>
      <dt className={styles.finishCount}>{count}</dt>
      <dd className={styles.finishWhat}>
        <span className={styles.finishLabel}>{label}</span>
        {line && <span className={styles.finishLine}>{line}</span>}
      </dd>
    </div>
  );
}

/** What the second button reads once the line is set, and its tone: amber for came but, red for not here. */
function secondButton(answer: LineAnswer | null): { words: string; tone: "amber" | "red" } | null {
  switch (answer) {
    case "online":
      return { words: W.SECOND_BUTTON.online, tone: "amber" };
    case "late":
      return { words: W.SECOND_BUTTON.late, tone: "amber" };
    case "left-early":
      return { words: W.SECOND_BUTTON["left-early"], tone: "amber" };
    case "told-us":
    case "no-word":
      return { words: W.SECOND_BUTTON["not-here"], tone: "red" };
    default:
      return null;
  }
}

/**
 * The sheet's answers: Late, Came but, Not here. A line that reads Here
 * offers Here first too, so a note can be saved on it with its answer.
 */
function sheetGroups(line: RegisterLineView): ChoiceGroup<SheetValue>[] {
  const groups: ChoiceGroup<SheetValue>[] = [];
  if (line.answer === "here") groups.push({ choices: [{ value: "here", label: W.SHEET_WORDS.here }] });
  groups.push(
    {
      heading: W.LATE_HEADING,
      choices: [
        { value: "late-15", label: W.SHEET_WORDS["late-15"] },
        { value: "late-30", label: W.SHEET_WORDS["late-30"] },
        { value: "late-60", label: W.SHEET_WORDS["late-60"] },
      ],
    },
    {
      heading: W.CAME_BUT_HEADING,
      choices: [
        { value: "left-early", label: W.SHEET_WORDS["left-early"] },
        { value: "online", label: W.SHEET_WORDS.online },
      ],
    },
    {
      heading: W.NOT_HERE_HEADING,
      choices: [
        { value: "told-us", label: W.SHEET_WORDS["told-us"] },
        { value: "no-word", label: W.SHEET_WORDS["no-word"] },
      ],
    },
  );
  return groups;
}
