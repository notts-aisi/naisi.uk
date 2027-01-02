"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import MayReadLine from "@/components/ui/MayReadLine";
import RatingScale, { RATING_SCALE_NUMBERS, typingIn } from "@/components/ui/RatingScale";
import Select from "@/components/ui/Select";
import { useHydrated } from "@/hooks/useHydrated";
import { ASK_REASONS, type AskEntry, type AskReason } from "@/lib/courses/askAgain/model";
import { askForThePerson } from "@/lib/courses/askAgain/person";
import { ASK_NOT_SAVED, askEmailWords } from "@/lib/courses/askAgain/words";
import type { DeskAsk, DeskPanel as DeskPanelModel } from "@/lib/courses/coursework/deskLoad";
import { ASK_WHY_WORDS, DESK_WORDS, askButtonWords, feedbackLineWords, modifierWords, ratingMenuWords, readsWords } from "@/lib/courses/coursework/deskWords";
import { POINT_OUT_WORDS, pieceNameWords } from "@/lib/courses/coursework/pieceStateWords";
import { changedSinceRatingWords } from "@/lib/courses/workRatings/words";
import type { HandedInKind } from "@/lib/courses/coursework/pieceState";
import { leftToSave, saveAndNext, type PointOutChoice, type SaveAndNextInput } from "../saveAndNext";
import styles from "./desk.module.css";

/**
 * THE PANEL BESIDE ONE PERSON'S WEEK: what the loader handed this reader
 * (`loadDesk`), and nothing more, so a facilitator is never drawn a rating
 * or the team's note because none was handed. One press, Save and next,
 * saves the feedback, the rating and the read marks and the point-out in that
 * order (`saveAndNext`), then opens the next person in the list who still
 * has something to read, looking on and then from the top (with nobody left,
 * nobody: the list's end is said where it is said); a refusal stays on the
 * person with its own sentence, and the next press sends only what was not
 * saved (`leftToSave`, of the press it follows). "Ask for it again" saves the
 * rest of the panel the same way first, then asks (the asking route), then
 * moves on.
 *
 * THE KEYS, only while the focus is not in a box: J the next person, K the
 * one before, 1 to 0 the rating (0 is 10) for a reader who rates; Ctrl or Cmd
 * with Enter anywhere, Save and next.
 */

type Props = {
  runId: string;
  uid: string;
  /** The week's id, as the routes take it ("w03"). */
  weekId: string;
  weekNumber: number;
  firstName: string;
  team: DeskPanelModel["team"];
  feedback: DeskPanelModel["feedback"];
  feedbackTitle: string;
  pointOut: DeskPanelModel["pointOut"];
  ask: DeskAsk | null;
  read: DeskPanelModel["read"];
  next: string | null;
  previous: string | null;
  /** Who Save and next opens: null when nobody else in the list has something to read (`DeskView["nav"]["afterSave"]`). */
  afterSave: string | null;
  /** What the last press of the list says, or null to say nothing (`DeskView["list"]["everybodyRead"]`). */
  everybodyRead: string | null;
  byQuestionHref: string | null;
  teamSaid: ReactNode;
  /** The feedback already given on the piece the box is about, drawn above the box. */
  given: ReactNode;
  report: ReactNode;
  checks: ReactNode;
  /** An admin's alone: the person's sealed prediction. */
  prediction: ReactNode;
};

/** A key press, as far as the desk's keys go. */
export type DeskKeyPress = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; defaultPrevented: boolean; target: EventTarget | null };

/**
 * WHAT A KEY DOES ON THE DESK: Ctrl or Cmd with Enter, anywhere, saves and
 * moves on; J and K, only while the focus is not in a box and with no Ctrl,
 * Cmd or Alt held, the next person and the one before; anything else nothing.
 * (The numbers are the rating scale's own, by the same rule.)
 */
export function deskKeyOf(event: DeskKeyPress): "save" | "next" | "previous" | null {
  if (event.defaultPrevented) return null;
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) return "save";
  if (event.ctrlKey || event.metaKey || event.altKey || typingIn(event.target)) return null;
  const key = event.key.toLowerCase();
  return key === "j" ? "next" : key === "k" ? "previous" : null;
}

const subscribe = () => () => {};
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** What is saved now. `stale`: the reader's rating is of words since changed, so the same number saved again confirms it. */
type Baseline = { text: string; feedbackId: string | null; rating: number | null; note: string; point: PointOutChoice | null; stale: boolean };

export default function DeskPanel(props: Props) {
  const { runId, uid, weekId, weekNumber, firstName, team, feedback, pointOut, ask, read, next, previous } = props;
  const router = useRouter();
  const hydrated = useHydrated();
  const mac = useSyncExternalStore(subscribe, isMac, () => false);
  const ids = useId();

  const [text, setText] = useState(feedback?.own?.text ?? "");
  const [rating, setRating] = useState<number | null>(team?.mine?.rating ?? null);
  const [note, setNote] = useState(team?.mine?.comment ?? "");
  const [point, setPoint] = useState<PointOutChoice | null>(pointOut?.value ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string[]>([]);
  const [done, setDone] = useState("");
  const [asking, setAsking] = useState(false);
  const [askPiece, setAskPiece] = useState(ask?.pieces[0]?.id ?? "");
  const [why, setWhy] = useState<AskReason | null>(null);
  const [wanted, setWanted] = useState("");
  const [wantedBy, setWantedBy] = useState("");
  const [needsRating, setNeedsRating] = useState(false);
  // The reader's rating of words since changed has been saved again, so it is of these words now.
  const [confirmed, setConfirmed] = useState(false);
  // What is saved now, so a press sends only what changed; after a refusal, the press it follows less what it saved.
  const base = useRef<Baseline>({
    text: feedback?.own?.text ?? "",
    feedbackId: feedback?.own?.id ?? null,
    rating: team?.mine?.rating ?? null,
    note: team?.mine?.comment ?? "",
    point: pointOut?.value ?? null,
    stale: team?.mine?.changedSince === true,
  });
  const pending = useRef<SaveAndNextInput | null>(null);
  const press = useRef<() => void>(() => {});

  // A box changed after a refusal: the next press is worked out afresh from what is saved now.
  useEffect(() => {
    pending.current = null;
  }, [text, rating, note, point]);

  /** What this press would save: everything that differs from what is saved now. */
  function inputNow(): SaveAndNextInput {
    const was = base.current;
    const words = text.trim();
    let feedbackChange: SaveAndNextInput["feedback"] = null;
    if (feedback && words !== was.text.trim()) {
      if (was.feedbackId) feedbackChange = words ? { kind: "change", id: was.feedbackId, text: words } : { kind: "delete", id: was.feedbackId };
      else if (words) feedbackChange = feedback.on.kind === "writtenAnswer" ? { kind: "create", on: "writtenAnswer", itemId: feedback.on.itemId, text: words } : { kind: "create", on: "week", text: words };
    }
    let ratingChange: SaveAndNextInput["rating"] = null;
    if (team && (rating !== was.rating || note.trim() !== was.note.trim() || (was.stale && rating !== null))) {
      if (rating !== null) ratingChange = { kind: "save", itemId: team.itemId, rating, comment: note.trim() };
      else if (was.rating !== null) ratingChange = { kind: "clear" };
    }
    return {
      runId,
      uid,
      weekId,
      feedback: feedbackChange,
      rating: ratingChange,
      read: read.map((piece) => ({ id: piece.id, version: piece.version })),
      ...(pointOut && point !== was.point ? { pointedOut: { [pointOut.pieceId]: point } } : {}),
    };
  }

  /** Save the panel: true once everything is saved and the reader may move on. */
  async function save(): Promise<boolean> {
    const input = pending.current ?? inputNow();
    const outcome = await saveAndNext(input);
    // Whatever was saved is what is saved now, refused or not.
    const saved = outcome.saved;
    if (saved.feedback) {
      base.current.text = saved.feedback.kind === "delete" ? "" : (input.feedback && input.feedback.kind !== "delete" ? input.feedback.text : base.current.text);
      base.current.feedbackId = saved.feedback.kind === "delete" ? null : (saved.feedback.piece?.id ?? base.current.feedbackId);
    }
    if (saved.rating) {
      base.current.rating = saved.rating.kind === "save" ? saved.rating.rating : null;
      base.current.note = saved.rating.kind === "save" ? saved.rating.comment : "";
      base.current.stale = false;
      setConfirmed(true);
    }
    if (!outcome.ok) {
      // The next press sends only what this one did not save.
      pending.current = leftToSave(input, saved);
      setError([outcome.error]);
      return false;
    }
    pending.current = null;
    if (input.pointedOut) base.current.point = point;
    if (outcome.notSaved.length > 0) {
      // A piece changed while it was read: stay on the person, with its sentence, and draw it again.
      setError(outcome.notSaved.map((each) => each.error));
      router.refresh();
      return false;
    }
    return true;
  }

  function moveOn() {
    if (props.afterSave) router.push(props.afterSave);
    else {
      if (props.everybodyRead) setDone(props.everybodyRead);
      router.refresh();
    }
  }

  /**
   * A NOTE FOR THE TEAM IS NEVER LOST WITHOUT A WORD: words in the note and no
   * rating chosen, and the press saves nothing at all and says so beside the
   * scale. Taking a rating off leaves its note in the box, so a note is
   * deleted only when the reader clears it.
   */
  function noteWithoutRating(): boolean {
    const refused = team !== null && rating === null && note.trim() !== "";
    setNeedsRating(refused);
    return refused;
  }

  async function saveAndMove() {
    if (busy || noteWithoutRating()) return;
    setBusy(true);
    setError([]);
    try {
      if (await save()) moveOn();
    } finally {
      setBusy(false);
    }
  }

  async function askAndMove() {
    if (busy || !ask) return;
    const piece = ask.pieces.find((each) => each.id === askPiece);
    if (!piece || !why || !wanted.trim() || !wantedBy || noteWithoutRating()) return;
    setBusy(true);
    setError([]);
    try {
      if (!(await save())) return;
      const res = await fetch(`/api/courses/runs/${encodeURIComponent(runId)}/asked-again`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid, weekId, itemId: piece.id, version: piece.version, why, wanted: wanted.trim(), wantedBy }),
      }).catch(() => null);
      const answer = res ? ((await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null) : null;
      if (!res || !res.ok || !answer?.ok) {
        setError([typeof answer?.error === "string" && answer.error ? answer.error : ASK_NOT_SAVED]);
        router.refresh();
        return;
      }
      moveOn();
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    press.current = () => void saveAndMove();
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const does = deskKeyOf(event);
      if (does === "save") {
        event.preventDefault();
        press.current();
      } else if (does === "next" && next) {
        event.preventDefault();
        router.push(next);
      } else if (does === "previous" && previous) {
        event.preventDefault();
        router.push(previous);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [next, previous, router]);

  const chosen = ask?.pieces.find((each) => each.id === askPiece) ?? null;
  const preview =
    ask && chosen
      ? askEmailWords(
          askForThePerson(
            {
              id: "",
              at: new Date(),
              byUid: "",
              byRole: ask.part,
              kind: chosen.kind as HandedInKind,
              why: why ?? "other",
              wanted: wanted.trim(),
              wantedBy: wantedBy || ask.from,
              aboutSavedAt: null,
              version: null,
              copy: null,
              remindedAt: null,
            } satisfies AskEntry,
            ask.asker,
          ),
          { title: chosen.title, weekNumber },
          { ownWork: ask.ownWork, leadName: ask.leadName },
        )
      : null;
  const rate = (value: number) => setRating((was) => (was === value ? null : value));
  // Said until a number is chosen or the note is cleared.
  const refusing = needsRating && rating === null && note.trim() !== "";
  const confirming = team?.mine?.changedSince === true && !confirmed;
  const save1 = DESK_WORDS.saveAndNext;
  const off = !hydrated || busy;

  return (
    <aside className={`${styles.card} ${styles.panel}`} aria-label={props.feedbackTitle}>
      <div className={styles.panelBody}>
        {props.teamSaid}
        {team && (
          <div className={`${styles.field} ${styles.desktopOnly}`}>
            <p className={styles.label} id={`${ids}-rating`}>
              {DESK_WORDS.ratingLabel}
            </p>
            <p className={styles.hint} id={`${ids}-rating-hint`}>
              {DESK_WORDS.ratingHint}
            </p>
            <RatingScale value={rating} onChange={rate} label={DESK_WORDS.ratingLabel} keys describedBy={`${ids}-rating-hint`} disabled={off} />
            {confirming && <p className={styles.hint}>{changedSinceRatingWords(firstName)}</p>}
          </div>
        )}
        {refusing && (
          <p className={styles.error} role="alert" id={`${ids}-needs-rating`}>
            {DESK_WORDS.noteNeedsRating}
          </p>
        )}
        {(team || pointOut) && (
          <section className={styles.field} aria-label={DESK_WORDS.forTheTeam}>
            {team && <p className={`${styles.label} ${styles.teamHead}`}>{DESK_WORDS.forTheTeam}</p>}
            {team && <p className={`${styles.hint} ${styles.teamLine}`}>{DESK_WORDS.forTheTeamLine}</p>}
            {team && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${ids}-note`}>
                  {DESK_WORDS.noteForTheTeam}
                </label>
                <textarea id={`${ids}-note`} className={styles.box} value={note} onChange={(event) => setNote(event.target.value)} aria-describedby={`${ids}-note-line`} maxLength={2000} />
                <MayReadLine id={`${ids}-note-line`} />
              </div>
            )}
            {pointOut && (
              <div className={styles.field}>
                <p className={styles.label}>{POINT_OUT_WORDS.heading}</p>
                <div className={styles.pills}>
                  {(["standout", "needs-a-hand"] as const).map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      className={styles.pill}
                      aria-pressed={point === choice}
                      disabled={!hydrated || busy}
                      onClick={() => setPoint((was) => (was === choice ? null : choice))}
                    >
                      {POINT_OUT_WORDS[choice]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
        {feedback && (
          <div className={`${styles.field} ${styles.feedbackPart}`}>
            {props.given}
            <label className={styles.label} htmlFor={`${ids}-feedback`}>
              {props.feedbackTitle}
            </label>
            <textarea id={`${ids}-feedback`} className={styles.box} value={text} onChange={(event) => setText(event.target.value)} aria-describedby={`${ids}-feedback-line`} maxLength={4000} />
            <p className={styles.hint} id={`${ids}-feedback-line`}>
              {feedbackLineWords(firstName, weekNumber)}
            </p>
          </div>
        )}

        {ask && (
          <details className={styles.ask} open={asking} onToggle={(event) => setAsking(event.currentTarget.open)}>
            <summary className={styles.label}>{DESK_WORDS.askAgain}</summary>
            {ask.pieces.length > 1 && (
              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${ids}-piece`}>
                  {DESK_WORDS.whichPiece}
                </label>
                <Select id={`${ids}-piece`} value={askPiece} onChange={(event) => setAskPiece(event.target.value)} disabled={off}>
                  {ask.pieces.map((piece) => (
                    <option key={piece.id} value={piece.id}>
                      {pieceNameWords(piece.kind, piece.title)}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {chosen && <p className={styles.hint}>{chosen.line}</p>}
            <fieldset className={styles.field}>
              <legend className={styles.label}>{DESK_WORDS.why}</legend>
              {ASK_REASONS.map((reason) => (
                <label key={reason} className={styles.choice}>
                  <input type="radio" name={`${ids}-why`} value={reason} checked={why === reason} onChange={() => setWhy(reason)} disabled={off} />
                  <span>{ASK_WHY_WORDS[reason]}</span>
                </label>
              ))}
            </fieldset>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={`${ids}-wanted`}>
                {DESK_WORDS.wanted}
              </label>
              <textarea id={`${ids}-wanted`} className={styles.box} value={wanted} onChange={(event) => setWanted(event.target.value)} maxLength={1000} />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor={`${ids}-by`}>
                {DESK_WORDS.newVersionBy}
              </label>
              <input id={`${ids}-by`} type="date" className={styles.date} min={ask.from} max={ask.to} value={wantedBy} onChange={(event) => setWantedBy(event.target.value)} disabled={off} />
            </div>
            {preview && (
              <div className={styles.preview}>
                <p className={styles.sectionTitle}>{readsWords(firstName)}</p>
                <p className={styles.meta}>{preview.lead}</p>
                <p className={styles.meta}>{preview.byDay}</p>
                {preview.wanted && (
                  <>
                    <p className={styles.meta}>{preview.wantedHeading}</p>
                    <p className={styles.meta}>{preview.wanted}</p>
                  </>
                )}
              </div>
            )}
            {/* The certificate's line for a piece asked for again is a named place: nothing is drawn here yet. */}
            <button type="button" className={styles.button} disabled={!hydrated || busy || !chosen || !why || !wanted.trim() || !wantedBy} onClick={() => void askAndMove()}>
              {askButtonWords(firstName)}
            </button>
            {ask.others && <p className={styles.hint}>{ask.others}</p>}
          </details>
        )}

        {error.length > 0 && (
          <div role="alert">
            {error.map((each, index) => (
              <p key={index} className={styles.error}>
                {each}
              </p>
            ))}
          </div>
        )}
        {done && (
          <p className={styles.hint} role="status">
            {done}
          </p>
        )}

        <button type="button" className={`${ask && asking ? styles.quiet : styles.button} ${styles.desktopOnly}`} disabled={!hydrated || busy} onClick={() => void saveAndMove()}>
          {ask && asking ? DESK_WORDS.saveWithoutAsking : save1}
        </button>
        <dl className={`${styles.keys} ${styles.desktopOnly}`}>
          <dt>
            <kbd className={styles.key}>J</kbd>
            <kbd className={styles.key}>K</kbd>
          </dt>
          <dd>{DESK_WORDS.keysPeople}</dd>
          {team && (
            <>
              <dt>
                <kbd className={styles.key}>1</kbd> {DESK_WORDS.keysTo} <kbd className={styles.key}>0</kbd>
              </dt>
              <dd>{DESK_WORDS.keysRate}</dd>
            </>
          )}
          <dt>
            <kbd className={styles.key}>{modifierWords(mac)}</kbd>
            <kbd className={styles.key}>Enter</kbd>
          </dt>
          <dd>{DESK_WORDS.keysSave}</dd>
        </dl>
        {props.report}
        {props.checks}
        {props.prediction}
        {props.byQuestionHref && (
          <Link href={props.byQuestionHref} className={`${styles.link} ${styles.teamLine}`}>
            {DESK_WORDS.readByQuestion}
          </Link>
        )}
      </div>

      <div className={styles.phoneBar}>
        {team && (
          <Select
            aria-label={DESK_WORDS.ratingLabel}
            aria-describedby={refusing ? `${ids}-needs-rating` : undefined}
            value={rating === null ? "" : String(rating)}
            onChange={(event) => setRating(event.target.value ? Number(event.target.value) : null)}
            disabled={off}
          >
            <option value="">{ratingMenuWords(null)}</option>
            {RATING_SCALE_NUMBERS.map((value) => (
              <option key={value} value={String(value)}>
                {ratingMenuWords(value)}
              </option>
            ))}
          </Select>
        )}
        <button type="button" className={styles.button} disabled={!hydrated || busy} onClick={() => void saveAndMove()}>
          {save1}
        </button>
      </div>
    </aside>
  );
}
