import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { emptyWeekFields, normalizeCourseWeek, type CourseWeekDoc } from "@/lib/firestore/courses";
import { isBlockWeek, type WeekBlock } from "../weekBlocks/model";
import {
  newestOf,
  saveHeadsWithSettingsQuery,
  saveIdOf,
  weekDocRef,
  weekHistoryRef,
  type SaveReach,
  type SaveWork,
  type WeekSaveKind,
} from "./history";
import { heldByAnother, heldRefusal, readHold, weekLockRef } from "./lock";
import { readDropsItems, weekFingerprint, type EditChange } from "./model";
import { askedOf } from "./wordsThen";
import { EDIT_REFUSAL, HISTORY_WORDS } from "./words";

/**
 * EVERY SAVE OF A RUN'S WEEK'S BLOCKS, IN ONE TRANSACTION: an edit in place,
 * a paste, a restore, and a Save of the whole week from the week editor. The
 * four routes differ only in how they build the new blocks from the week as
 * stored; this is the one place that
 *
 *  1. refuses while somebody else holds the week's lock (`lock.ts`), naming
 *     them;
 *  2. builds the new blocks from the week AS STORED INSIDE the transaction,
 *     so a save can never land on a week that changed after it was read (the
 *     builder refuses when what it was read against is no longer there); an
 *     edit and a restore, which write the whole week back as the reader of
 *     weeks returns it, are refused (409) when that reader left any stored
 *     item out (`readDropsItems`: a list over a tightened cap, an item it
 *     cannot read), so no save drops items and detaches their ticks;
 *  3. stores the week as it found it first, when the newest record of the
 *     history is not what is stored (`history.ts`, "Every week has a
 *     before");
 *  4. writes the blocks (and the title a paste, a restore or the editor's
 *     Save brings, and the one-line summary the editor's Save brings) with
 *     who and when, making the week's page on its first save as the paste
 *     always has;
 *  5. writes the save's own record.
 *
 * A save that writes the week's one-line summary (the editor's Save, and a
 * restore of a version that kept one) keeps it in its record as
 * `weekSummary`. When it changes the title or the summary, the ones it
 * replaces are kept too, whatever saved the week before: the newest record
 * already holds them, or the week as found is stored first with them (even
 * when its blocks are the newest record's), so a restore of the record
 * before it always brings them back. A record without a summary (every
 * record made before this, and every edit, paste and restore that leaves the
 * summary alone) restores nothing of the summary.
 *
 * All or nothing: a refusal writes nothing, and a transaction that loses a
 * race is run again against what won it.
 */

/** The week as the builder sees it inside the transaction. */
export type StoredWeek = {
  exists: boolean;
  /** Null for a week written before blocks, or a week with no page. */
  blocks: WeekBlock[] | null;
  title: string;
  /** The whole stored week, for a builder that needs more of it. */
  doc: CourseWeekDoc | null;
};

export type Refusal = { status: number; body: { error: string } & Record<string, unknown> };

export type Built =
  | {
      ok: true;
      /** Nothing would change: write nothing, and say so. */
      noop?: false;
      blocks: WeekBlock[];
      /** A new title, or undefined to leave the stored one. */
      title?: string;
      /** The week's own one-line summary (`CourseWeekDoc.summary`), or undefined to leave the stored one. */
      weekSummary?: string;
      /** The history's one line for this save. */
      summary: string;
      blockId?: string | null;
      partNumber?: number | null;
      change?: EditChange | null;
      restoredFrom?: number | null;
    }
  | { ok: true; noop: true }
  | ({ ok: false } & Refusal);

export type SaveInput = {
  runId: string;
  weekId: string;
  weekNumber: number;
  uid: string;
  kind: Exclude<WeekSaveKind, "found">;
  now: Date;
  reach: SaveReach;
  work: SaveWork;
  build: (stored: StoredWeek) => Built;
  /**
   * A last check that needs reads of its own, made inside the transaction
   * after the blocks are built and before anything is written: a refusal
   * writes nothing. The editor's Save asks it whether anybody has written in
   * a written answer it changes between one box and labelled boxes.
   */
  check?: (tx: Transaction) => Promise<Refusal | null>;
};

export type SaveResult =
  | { ok: true; saved: true; saveId: string; seq: number; foundSaveId: string | null; blocks: WeekBlock[]; title: string }
  | { ok: true; saved: false }
  | ({ ok: false } & Refusal);

/** Firestore refuses `undefined` anywhere in a write: a change is stored as plain JSON. */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export async function saveWeekBlocks(db: Firestore, input: SaveInput): Promise<SaveResult> {
  const weekRef = weekDocRef(db, input.runId, input.weekId);
  const lockRef = weekLockRef(db, input.runId, input.weekId);
  const history = weekHistoryRef(db, input.runId, input.weekId);

  return db.runTransaction(async (tx): Promise<SaveResult> => {
    const [weekSnap, lockSnap, headSnap] = await Promise.all([
      tx.get(weekRef),
      tx.get(lockRef),
      tx.get(saveHeadsWithSettingsQuery(db, input.runId, input.weekId)),
    ]);

    // 1. Somebody else is editing this week.
    const other = heldByAnother(readHold(lockSnap), input.uid, input.now);
    if (other) return { ok: false, status: 409, body: await heldRefusal(db, other, input.weekNumber) };

    // 2. The new blocks, from the week as stored now.
    const doc = weekSnap.exists ? normalizeCourseWeek(weekSnap.id, weekSnap.data() ?? {}) : null;
    const stored: StoredWeek = {
      exists: weekSnap.exists,
      blocks: doc && isBlockWeek(doc) ? doc.blocks : null,
      title: doc?.title ?? "",
      doc,
    };
    if (input.kind !== "paste" && weekSnap.exists && readDropsItems((weekSnap.data() ?? {}).blocks, stored.blocks ?? [])) {
      return { ok: false, status: 409, body: { error: EDIT_REFUSAL.unreadable } };
    }
    const built = input.build(stored);
    if (!built.ok) return { ok: false, status: built.status, body: built.body };
    if (built.noop) return { ok: true, saved: false };
    if (input.check) {
      const refused = await input.check(tx);
      if (refused) return { ok: false, status: refused.status, body: refused.body };
    }

    // 3. The week as found, when the history does not already end with it.
    const head = newestOf(
      headSnap.docs.map((each) => {
        const data = each.data() ?? {};
        return {
          seq: typeof data.seq === "number" ? data.seq : 0,
          fingerprint: typeof data.fingerprint === "string" ? data.fingerprint : "",
          title: typeof data.title === "string" ? data.title : null,
          weekSummary: typeof data.weekSummary === "string" ? data.weekSummary : null,
        };
      }),
    );
    let seq = (head?.seq ?? 0) + 1;
    let foundSaveId: string | null = null;
    // A save that writes the summary keeps it, as it was and as it is after, so a restore of either version brings it back.
    const keepsSummary = built.weekSummary !== undefined;
    const storedSummary = stored.doc?.summary ?? "";
    const foundBlocks = stored.blocks ?? [];
    const blocksUnkept = stored.blocks !== null && (!head || head.fingerprint !== weekFingerprint(stored.blocks));
    // Such a save that changes the title or the summary keeps the ones it replaces in a record a
    // restore can bring back, whatever saved the week before: the newest record holds them, or the
    // week as found is stored first, with them, even when its blocks are the newest record's.
    const titleAfter = built.title !== undefined && built.title !== "" ? built.title : stored.title;
    const settingsChange = keepsSummary && (titleAfter !== stored.title || built.weekSummary !== storedSummary);
    const settingsUnkept = settingsChange && stored.exists && !(head && head.title === stored.title && head.weekSummary === storedSummary);
    if (blocksUnkept || settingsUnkept) {
      foundSaveId = saveIdOf(seq);
      tx.create(history.doc(foundSaveId), {
        seq,
        kind: "found",
        at: FieldValue.serverTimestamp(),
        byUid: null,
        summary: !head ? HISTORY_WORDS.firstFound : blocksUnkept ? HISTORY_WORDS.drifted : HISTORY_WORDS.settingsFound,
        blockId: null,
        partNumber: null,
        change: null,
        reach: plain(input.reach),
        work: { ticks: 0, answers: 0, takenOut: 0 },
        restoredFrom: null,
        told: null,
        title: stored.title,
        ...(keepsSummary ? { weekSummary: storedSummary } : {}),
        blockCount: foundBlocks.length,
        fingerprint: weekFingerprint(foundBlocks),
        asked: askedOf(foundBlocks),
        blocks: foundBlocks,
      });
      seq += 1;
    }

    // 4. The week itself.
    const title = built.title !== undefined && built.title !== "" ? built.title : stored.title;
    const written: Record<string, unknown> = {
      blocks: built.blocks,
      ...(built.title ? { title: built.title } : {}),
      ...(built.weekSummary !== undefined ? { summary: built.weekSummary } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: input.uid,
    };
    if (weekSnap.exists) tx.update(weekRef, written);
    else tx.create(weekRef, { ...emptyWeekFields(input.weekNumber), ...written });

    // 5. The save's own record.
    const saveId = saveIdOf(seq);
    tx.create(history.doc(saveId), {
      seq,
      kind: input.kind,
      at: FieldValue.serverTimestamp(),
      byUid: input.uid,
      summary: built.summary,
      blockId: built.blockId ?? null,
      partNumber: built.partNumber ?? null,
      change: built.change ? plain(built.change) : null,
      reach: plain(input.reach),
      work: plain(input.work),
      restoredFrom: built.restoredFrom ?? null,
      told: null,
      title,
      ...(keepsSummary ? { weekSummary: built.weekSummary } : {}),
      blockCount: built.blocks.length,
      fingerprint: weekFingerprint(built.blocks),
      asked: askedOf(built.blocks),
      blocks: built.blocks,
    });
    return { ok: true, saved: true, saveId, seq, foundSaveId, blocks: built.blocks, title };
  });
}
