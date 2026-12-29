import type { GivenLevel } from "../rubric";
import type { WrittenAnswerRecord } from "./model";

/**
 * A WRITTEN ANSWER AS IT TRAVELS TO THE PERSON WHO WROTE IT (the week page,
 * through my-exercises and the writer's own route). It rides on
 * `ExerciseResponseWire.written`, present only on a block week's written
 * answer. Its `feedback` is feedback given before it became a signed
 * comment; the week page draws every piece from the overview's own.
 *
 * NEVER "AFTER ITS DEADLINE": whether it was first sent after the block's
 * own deadline is shown to staff only, and is not a field here. How long
 * after the writer's session they changed or sent it is theirs to see, and
 * travels on the overview's own week (`ownWorkLabels`). Names are the first
 * names people go by, never an address.
 */
export type WrittenAnswerWire = {
  /** An answer in labelled boxes, box id to words; null for an answer of one box (its words are `text`). */
  boxes: Record<string, string> | null;
  words: number;
  /** ISO 8601: when it was first sent, never moved; null for a draft. */
  firstSentAt: string | null;
  /**
   * ISO 8601: when it was last sent (its own Send, every time; the old
   * Submit's one send otherwise); null for a draft. Changed since (`savedAt`
   * after it), its readers read it as sent until it is sent again or the
   * session starts.
   */
  sentAt: string | null;
  /** ISO 8601: the latest change after it was first sent, or null. */
  editedAt: string | null;
  /** ISO 8601: when its writer last saved it, or null. */
  savedAt: string | null;
  /** Locked by one of its reviewers opening it, or null while its writer can change it. */
  opened: { at: string; byName: string } | null;
  /** The last "Reopen for edits", which its writer is told, or null. */
  reopened: { at: string; byName: string } | null;
  feedback: {
    levels: GivenLevel[];
    comment: string;
    byName: string;
    sentAt: string | null;
  } | null;
  /**
   * The writer's own words in a shape the answer was asked in before (one
   * box, or labelled boxes), kept when their first save in a new shape
   * replaced them (`shape` in `src/lib/courses/weekWork/versions.ts`): the
   * newest such version, or null. Their own words, to them alone; the week
   * page draws them above the box while the answer asks for another shape.
   */
  keptShape: { text: string; boxes: Record<string, string> | null; savedAt: string } | null;
};

function iso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

/**
 * The wire for one record. `firstNames` maps a uid to the first name they go
 * by; a uid it does not hold reads as "Your facilitator", never as an id.
 */
export function writtenAnswerWire(record: WrittenAnswerRecord, firstNames: ReadonlyMap<string, string>): WrittenAnswerWire {
  const nameOf = (uid: string) => (uid && firstNames.get(uid)) || "Your facilitator";
  const shapes = record.earlierVersions.filter((version) => version.reasons.includes("shape"));
  const shape = shapes[shapes.length - 1] ?? null;
  return {
    boxes: record.boxes,
    words: record.words,
    firstSentAt: iso(record.firstSentAt),
    sentAt: iso(record.sentAt ?? record.firstSentAt),
    editedAt: iso(record.editedAt),
    savedAt: iso(record.savedAt),
    opened: record.openedAt ? { at: record.openedAt.toISOString(), byName: nameOf(record.openedByUid) } : null,
    reopened: record.reopenedAt ? { at: record.reopenedAt.toISOString(), byName: nameOf(record.reopenedByUid) } : null,
    feedback: record.feedback
      ? {
          levels: record.feedback.levels,
          comment: record.feedback.comment,
          byName: nameOf(record.feedback.byUid),
          sentAt: iso(record.feedback.sentAt),
        }
      : null,
    keptShape: shape ? { text: shape.text, boxes: shape.boxes, savedAt: shape.savedAt.toISOString() } : null,
  };
}

/** The uids a record names, whose first names its wire needs. */
export function namedIn(record: WrittenAnswerRecord): string[] {
  return [record.openedByUid, record.reopenedByUid, record.feedback?.byUid ?? ""].filter(Boolean);
}
