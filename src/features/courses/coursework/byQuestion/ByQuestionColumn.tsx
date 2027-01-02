"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import RatingScale, { typingIn } from "@/components/ui/RatingScale";
import { useHydrated } from "@/hooks/useHydrated";
import type { ByQuestionCard, ByQuestionShow } from "@/lib/courses/coursework/byQuestionLoad";
import {
  MARK_AS_READ,
  RATING_FOR_THE_ANSWER,
  READ_SAVED_JUST_NOW,
  UNDO,
  askedAgainOpenWeekWords,
  ratedEarlierWords,
} from "@/lib/courses/coursework/byQuestionWords";
import { POINT_OUT_WORDS } from "@/lib/courses/coursework/pieceStateWords";
import type { WordChange } from "@/lib/courses/coursework/reading";
import { ADD_FEEDBACK, ADDED, CHANGE_LEGEND, FACILITATING, NOBODY_HERE, NOW, SEE_WHAT_CHANGED, TAKEN_OUT } from "@/lib/courses/coursework/words";
import { FEEDBACK_HINT, YOUR_FEEDBACK } from "@/lib/courses/feedback/words";
import FeedbackWriter from "../../feedback/FeedbackWriter";
import styles from "./byQuestion.module.css";
import { saveAndNext } from "../saveAndNext";
import {
  drawnWithNoMark,
  keyStep,
  markReadPress,
  numberPress,
  pointOutPress,
  readingDrawn,
  undoPress,
  type PointOutChoice,
  type PressPlace,
  type UndoAnswer,
} from "./presses";

/**
 * THE COLUMN OF ONE QUESTION, A CARD A PERSON (reading by question, on an
 * intake): each card in the filter's order, read where it is read.
 *
 *  - A NUMBER PRESSED (a reader who rates, on the written answer) saves the
 *    rating for the team and marks the answer read, in that order (Save and
 *    next's order: no mark for a rating refused); the rating's note is kept
 *    as it is. "MARK AS READ" (every other piece, and every piece for a
 *    facilitator) marks it read alone. Each press is waited for, and goes
 *    through the one Save and next (`../saveAndNext.ts`), which decides the
 *    order for both reading views; `./presses.ts` builds what each sends. Each says "Read. Saved just now."
 *    only once the read marks' route has marked that piece, and never on a
 *    card drawn read, which stays "Read" as drawn; a piece it did not mark
 *    says the route's own sentence. UNDO is offered only for a press that
 *    made the mark (a card drawn with none: `madeTheMark`), so no press here
 *    takes away a mark somebody else made; it takes the reader's own mark off
 *    and leaves the rating. The card then says what the server answered (no
 *    "Read" where the mark is gone, and Mark as read offered again), and the
 *    page is drawn afresh (`router.refresh()`), so the card is drawn as a
 *    fresh load draws it, with its chip, though a filter, a group or a saved
 *    feedback drew the column again since the press. A card acted on stays in
 *    the column, whatever the filter, until the page is left.
 *  - STANDOUT and NEEDS A HAND: the reader's own point-out on the piece,
 *    pressed again to take it off.
 *  - ADD FEEDBACK (a written answer) opens the site's feedback writer inside
 *    the card, with its own save.
 *  - THE KEYS: J and K move the outlined card (marking nothing); 1 to 0 rate
 *    the outlined card (0 is 10), only while the focus is not in a box. The
 *    outline is held by the person, so after the column is drawn again the
 *    keys act on the same person's card, or on nobody's once it has left.
 *
 * Who may press what is the routes' to decide: a card is handed a rating
 * only for a reader the ratings' gate admits, and nothing here widens it.
 * A link handed in is drawn as an address built here, under "https://",
 * never as it was stored.
 */

/** The piece of the column, and where its presses go. */
type Props = {
  runId: string;
  weekId: string;
  weekNumber: number;
  viewerFirstName: string;
  piece: { id: string };
  show: ByQuestionShow;
  cards: ByQuestionCard[];
};

/** What happened to a card on this visit. */
type Local = {
  busy: boolean;
  error: string | null;
  /** Marked read by a press on this visit, and not undone: never on a card drawn read. */
  readNow: boolean;
  /** That press made the mark, where the card was drawn with none: Undo may take it off. */
  undoable: boolean;
  /** The rating pressed on this visit; absent: as drawn. */
  rating?: number;
  /** The reader's point-out after a press; absent: as drawn. */
  pointedOut?: PointOutChoice | null;
  /**
   * The server's answer to an Undo, with the card as it was handed when Undo
   * was pressed (`on`): it is drawn from that answer only while the card
   * handed is that one, and from the page's fresh drawing once one comes.
   */
  undone?: UndoAnswer & { on: ByQuestionCard };
};

const IDLE: Local = { busy: false, error: null, readNow: false, undoable: false };

/** The server's answer to the card's Undo, while the card handed is the one it was answered on; else null. */
function undoneOf(card: ByQuestionCard, mine: Local | undefined): UndoAnswer | null {
  return mine?.undone && mine.undone.on === card ? { read: mine.undone.read } : null;
}

/** What a press that the marks' route answered says on the card: read now, and whether Undo may take the mark off. */
function markedNow(card: ByQuestionCard, marked: boolean, undone: UndoAnswer | null): Pick<Local, "readNow" | "undoable"> {
  return { readNow: marked && !readingDrawn(card, undone).read, undoable: marked && drawnWithNoMark(card, undone) };
}

/** A link a person handed in, as an address built here from its parts: https only, never as typed. Null for anything else. */
function handedInLink(raw: string): { href: string; shown: string } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.host || url.username || url.password) return null;
  const rest = `${url.pathname}${url.search}${url.hash}`;
  return { href: "https://" + url.host + rest, shown: rest === "/" ? url.host : url.host + rest };
}

function Paragraphs({ text }: { text: string }) {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    <div className={styles.words}>
      {lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  );
}

function Changes({ changes }: { changes: WordChange[] }) {
  return (
    <p className={styles.changeWords}>
      {changes.map((change, index) =>
        change.kind === "same" ? (
          <span key={index}>{change.text}</span>
        ) : change.kind === "out" ? (
          <del key={index} className={styles.out}>
            <span className={styles.srOnly}>{`${TAKEN_OUT} `}</span>
            {change.text}
          </del>
        ) : (
          <ins key={index} className={styles.in}>
            <span className={styles.srOnly}>{`${ADDED} `}</span>
            {change.text}
          </ins>
        ),
      )}
    </p>
  );
}

/** The work on a card: its words, a written answer's boxes, a link handed in. */
function Work({ card }: { card: ByQuestionCard }) {
  const link = card.link ? handedInLink(card.link) : null;
  return (
    <>
      {card.words &&
        (card.words.boxes.length > 0 ? (
          <div className={styles.boxes}>
            {card.words.boxes.map((box, index) => (
              <div key={index}>
                <p className={styles.boxLabel}>{box.label}</p>
                <Paragraphs text={box.text} />
              </div>
            ))}
          </div>
        ) : (
          <Paragraphs text={card.words.text} />
        ))}
      {link ? (
        <p className={styles.link}>
          <a href={link.href} target="_blank" rel="noopener noreferrer">
            {link.shown}
          </a>
        </p>
      ) : (
        card.link && <p className={styles.quiet}>{card.link}</p>
      )}
    </>
  );
}

export default function ByQuestionColumn({ runId, weekId, weekNumber, viewerFirstName, piece, show, cards }: Props) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [local, setLocal] = useState<Record<string, Local>>({});
  /** Cards acted on this visit: they stay whatever the filter. */
  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  /**
   * The outlined card, held by the person (the column is already the
   * question's): the first card drawn to begin with; after the column is
   * drawn again, the same person's card wherever it now stands, or nobody's
   * once it has left the column, never whoever now stands in its place.
   */
  const [outlined, setOutlined] = useState<string | null>(() => cards.find((card) => card.shows.includes(show))?.uid ?? null);
  const refs = useRef(new Map<string, HTMLElement>());

  const place: PressPlace = { runId, weekId, pieceId: piece.id };
  const shown = cards.filter((card) => card.shows.includes(show) || kept.has(card.uid));

  const patch = useCallback((uid: string, change: Partial<Local>) => {
    setLocal((all) => ({ ...all, [uid]: { ...IDLE, ...all[uid], ...change } }));
  }, []);
  const keep = useCallback((uid: string) => setKept((all) => new Set([...all, uid])), []);

  // J and K move the outlined card, marking nothing; never in a box, never with a modifier. From nobody's, the first.
  const order = useRef<string[]>([]);
  const outlinedNow = useRef<string | null>(null);
  const shownKey = shown.map((card) => card.uid).join(" ");
  useEffect(() => {
    order.current = shownKey ? shownKey.split(" ") : [];
    outlinedNow.current = outlined;
  }, [shownKey, outlined]);
  useEffect(() => {
    if (!hydrated) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typingIn(event.target)) return;
      const step = keyStep(event);
      if (step === 0 || order.current.length === 0) return;
      event.preventDefault();
      const from = outlinedNow.current === null ? -1 : order.current.indexOf(outlinedNow.current);
      const uid = order.current[Math.min(order.current.length - 1, Math.max(0, from + step))];
      outlinedNow.current = uid;
      setOutlined(uid);
      const element = refs.current.get(uid);
      if (element) {
        element.focus({ preventScroll: true });
        element.scrollIntoView({ block: "nearest" });
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hydrated]);

  /** A number pressed: the rating, then the mark of read. */
  async function rate(card: ByQuestionCard, rating: number) {
    const input = numberPress(place, card, rating);
    if (!input || local[card.uid]?.busy) return;
    patch(card.uid, { busy: true, error: null });
    keep(card.uid);
    const outcome = await saveAndNext(input);
    if (!outcome.ok) {
      patch(card.uid, { busy: false, error: outcome.error, ...(outcome.saved.rating ? { rating } : {}) });
      return;
    }
    const refused = outcome.notSaved.find((each) => each.id === piece.id);
    const marked = !refused && outcome.read.includes(piece.id);
    patch(card.uid, { busy: false, rating, ...markedNow(card, marked, undoneOf(card, local[card.uid])), error: refused ? refused.error : null });
  }

  /** Mark as read, alone. */
  async function markRead(card: ByQuestionCard) {
    if (local[card.uid]?.busy) return;
    patch(card.uid, { busy: true, error: null });
    keep(card.uid);
    const outcome = await saveAndNext(markReadPress(place, card));
    if (!outcome.ok) {
      patch(card.uid, { busy: false, error: outcome.error });
      return;
    }
    const refused = outcome.notSaved.find((each) => each.id === piece.id);
    const marked = !refused && outcome.read.includes(piece.id);
    patch(card.uid, { busy: false, ...markedNow(card, marked, undoneOf(card, local[card.uid])), error: refused ? refused.error : null });
  }

  /** Undo: the reader's own mark taken off, for a press that made it; a rating stays. */
  async function undo(card: ByQuestionCard) {
    if (local[card.uid]?.busy || !local[card.uid]?.undoable) return;
    patch(card.uid, { busy: true, error: null });
    const outcome = await saveAndNext(undoPress(place, card));
    if (!outcome.ok) {
      patch(card.uid, { busy: false, error: outcome.error });
      return;
    }
    // The card says what the server answered until the page hands it afresh, drawn as a fresh load draws it:
    // the column may have been drawn again since the press, with the card handed read.
    patch(card.uid, { busy: false, readNow: false, undoable: false, undone: { on: card, read: outcome.read.includes(piece.id) } });
    router.refresh();
  }

  /** Standout or Needs a hand: set, or taken off when pressed again. */
  async function pointOut(card: ByQuestionCard, kind: PointOutChoice) {
    if (local[card.uid]?.busy) return;
    const now = local[card.uid]?.pointedOut !== undefined ? local[card.uid]?.pointedOut : card.pointedOut;
    const next = now === kind ? null : kind;
    patch(card.uid, { busy: true, error: null });
    keep(card.uid);
    const outcome = await saveAndNext(pointOutPress(place, card, next));
    if (!outcome.ok) {
      patch(card.uid, { busy: false, error: outcome.error });
      return;
    }
    const refused = outcome.notSaved.find((each) => each.id === piece.id);
    patch(card.uid, { busy: false, pointedOut: outcome.pointedOut[piece.id] ?? null, error: refused ? refused.error : null });
  }

  if (shown.length === 0) return <p className={styles.quiet}>{NOBODY_HERE}</p>;

  return (
    <ol className={styles.cards} role="list">
      {shown.map((card) => {
        const mine = local[card.uid] ?? IDLE;
        const busy = !hydrated || mine.busy;
        const isOutlined = card.uid === outlined;
        const rating = mine.rating !== undefined ? mine.rating : (card.rating?.value ?? null);
        const pointed = mine.pointedOut !== undefined ? mine.pointedOut : card.pointedOut;
        const reading = readingDrawn(card, undoneOf(card, mine));
        // The reader's own rating of an earlier version, handed only to a reader who rates.
        const earlier = card.rating ? card.rating.earlier : null;
        const nameId = `bq-${card.uid}-name`;
        // A press that marks: numbers for a reader who rates, else Mark as read; never on a piece asked for again, read already.
        const presses = card.markable && !card.askedAgain;
        return (
          <li
            key={card.uid}
            ref={(element) => {
              if (element) refs.current.set(card.uid, element);
              else refs.current.delete(card.uid);
            }}
            tabIndex={-1}
            aria-labelledby={nameId}
            aria-current={isOutlined ? "true" : undefined}
            className={isOutlined ? `${styles.card} ${styles.outlined}` : styles.card}
            onFocus={() => setOutlined(card.uid)}
          >
            <div className={styles.cardHead}>
              <div>
                <p id={nameId} className={styles.name}>
                  {card.name}
                  {card.facilitating && <span className={styles.chip}>{FACILITATING}</span>}
                </p>
                <p className={styles.line}>{card.line}</p>
              </div>
              <div className={styles.status} aria-live="polite">
                {mine.readNow ? (
                  <>
                    <span className={styles.saved}>{READ_SAVED_JUST_NOW}</span>
                    {mine.undoable && (
                      <button type="button" className={styles.undo} disabled={busy} onClick={() => void undo(card)}>
                        {UNDO}
                      </button>
                    )}
                  </>
                ) : (
                  reading.label && <span className={card.state === "late" ? styles.lateChip : styles.chip}>{reading.label}</span>
                )}
              </div>
            </div>

            <Work card={card} />

            {card.askedAgain && (
              <p className={styles.note}>
                <Link href={card.weekHref}>{askedAgainOpenWeekWords(card.firstName)}</Link>
              </p>
            )}

            {(card.changed || earlier !== null) && (
              <div className={styles.changed}>
                <p className={styles.changedLine}>{[card.changed?.line ?? null, earlier !== null ? ratedEarlierWords(earlier) : null].filter(Boolean).join(" ")}</p>
                {card.changed && (
                  <details className={styles.disclosure}>
                    <summary>{SEE_WHAT_CHANGED}</summary>
                    <div className={styles.versions}>
                      <div>
                        {card.changed.diff.map((pair, at) => (
                          <div key={at}>
                            {pair.label && <p className={styles.boxLabel}>{pair.label}</p>}
                            <Changes changes={pair.before} />
                          </div>
                        ))}
                      </div>
                      <div>
                        <p className={styles.boxLabel}>{NOW}</p>
                        {card.changed.diff.map((pair, at) => (
                          <div key={at}>
                            {pair.label && <p className={styles.boxLabel}>{pair.label}</p>}
                            <Changes changes={pair.after} />
                          </div>
                        ))}
                      </div>
                    </div>
                    <p className={styles.quiet}>{CHANGE_LEGEND}</p>
                  </details>
                )}
              </div>
            )}

            <div className={styles.controls}>
              {presses && card.rating ? (
                <RatingScale
                  value={rating}
                  onChange={(value) => void rate(card, value)}
                  label={`${RATING_FOR_THE_ANSWER}: ${card.name}`}
                  size="sm"
                  disabled={busy}
                  keys={hydrated && isOutlined}
                />
              ) : (
                presses &&
                !reading.read &&
                !mine.readNow && (
                  <Button type="button" variant="secondary" size="md" disabled={busy} onClick={() => void markRead(card)}>
                    {MARK_AS_READ}
                  </Button>
                )
              )}
              <div className={styles.pointOutRow} role="group" aria-label={POINT_OUT_WORDS.heading}>
                {(["standout", "needs-a-hand"] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    className={pointed === kind ? `${styles.pointOut} ${styles.pointOutOn}` : styles.pointOut}
                    aria-pressed={pointed === kind}
                    disabled={busy}
                    onClick={() => void pointOut(card, kind)}
                  >
                    {POINT_OUT_WORDS[kind]}
                  </button>
                ))}
              </div>
            </div>

            {card.feedback && (card.feedback.mayWrite || card.feedback.own) && (
              <details className={styles.disclosure} open={card.feedback.own !== null}>
                <summary>{card.feedback.own ? YOUR_FEEDBACK : ADD_FEEDBACK}</summary>
                <FeedbackWriter
                  runId={runId}
                  uid={card.uid}
                  firstName={card.firstName}
                  weekNumber={weekNumber}
                  on={{ kind: "writtenAnswer", itemId: piece.id }}
                  own={card.feedback.own}
                  viewerName={viewerFirstName}
                  title={YOUR_FEEDBACK}
                  hint={FEEDBACK_HINT}
                  mayWrite={card.feedback.mayWrite}
                />
              </details>
            )}

            {mine.error && (
              <p className={styles.error} role="alert">
                {mine.error}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
