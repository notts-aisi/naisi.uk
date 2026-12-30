"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { GroupCampus } from "@/lib/courses/campus";
import type { PublishReport } from "@/lib/courses/publishWords";
import type { TimeAnswerView } from "@/lib/courses/timeAnswer/model";
import type { WeekPlanEntry } from "@/lib/courses/weekPlan";
import type { FormPlace } from "./allocationFit";

/**
 * The allocation payload for one course run, plus the three mutations the
 * board drives: `GET/POST /api/courses/runs/[runId]/allocation*`.
 *
 * One-shot fetch with a manual refresh — the `useRunApplications` idiom, for
 * the same two reasons and one more:
 *
 *  1. `courseEnrolments` is own-row-read + admin in rules, so a non-admin
 *     TRACK LEAD cannot read the collection from the client at all. The route
 *     is the only way they see the board, and it is also what strips applicant
 *     email addresses out of the payload — allocation is a NAME-ONLY surface
 *     (locked decision: facilitators and track leads never see addresses).
 *  2. Nothing moves behind the allocator's back. A run is placed in one
 *     sitting by the person looking at the screen.
 *  3. Placement is transactional server-side (capacity is checked against the
 *     in-transaction `memberCount`), so the only trustworthy view of "who is
 *     where" is the one the server just committed. Every action below
 *     re-reads rather than patching local state; the board layers a short
 *     optimistic override on top purely so a dropped card doesn't visibly
 *     snap back during the round trip.
 *
 * ── THE INVARIANT ──────────────────────────────────────────────────────────
 * One enrolment per (run, uid) — deterministic doc id `courseEnrolmentId(runId,
 * uid)` — and `groupId` is a single scalar. Double placement is structurally
 * impossible, not merely prevented. Nothing in this file may ever model group
 * membership as an array of uids: a group's members are `people.filter(p =>
 * p.groupId === group.id)`, always a query over the one scalar.
 * ───────────────────────────────────────────────────────────────────────────
 */

// ---------------------------------------------------------------------------
// Wire types — exactly what the route returns, no client-side derivation of
// anything security-relevant.
// ---------------------------------------------------------------------------

/** Just enough of the run to head the board. */
export type AllocRun = {
  id: string;
  label: string;
  courseTitle: string;
  academicYear: string;
  /** ISO instant of the last publish, or null while unpublished. */
  allocationPublishedAt: string | null;
};

/** One column of the board. `memberCount` is the server-owned counter. */
export type AllocGroup = {
  id: string;
  name: string;
  /** null = uncapped. The board renders "∞" rather than inventing a number. */
  capacity: number | null;
  /** e.g. "Tuesdays 18:00–19:30"; empty when the slot isn't set up yet. */
  sessionLabel: string;
  /** NAMES ONLY — no uids to resolve, no users read from this surface. */
  facilitatorNames: string[];
  /**
   * The same facilitators by uid, as the payload has always carried them,
   * matched only against a card's own uid: a facilitator who holds a place
   * sits in the group they facilitate, and their card says so. Never
   * resolved to anything here.
   */
  facilitatorUids: string[];
  /**
   * People in groups' column head: the facilitators' first
   * names, the group's letter, its slot in the board's short form ("Thu
   * 6pm", "" with none) and its room ("" for none yet).
   */
  facilitatorFirstNames: string[];
  tag: string;
  when: string;
  room: string;
  /** The group's campus, or null while none is chosen: shown beside `room` ("" for none yet). */
  campus: GroupCampus | null;
  memberCount: number;
  /**
   * ── THE AUTONOMY TRIPLE (V2-3) ────────────────────────────────────────────
   * Structurally `GroupDivergenceInput` from `src/lib/courses/groupResolve.ts`
   * — the board passes a column to `groupsDiverge` unchanged, which is what
   * lets the divergence note fire on a real difference instead of on nothing.
   * DECLARED, not optional: while these were merely hoped for, the board read
   * them through a `Partial<>` cast, every column answered "run canonical", and
   * the note was unreachable. `null` on a pace field means the group tracks the
   * run; an empty `forkedWeekIds` means it has forked no weeks.
   *
   * Week IDS only — no week content reaches this payload.
   */
  paceStartDate: string | null;
  paceWeekPlan: WeekPlanEntry[] | null;
  forkedWeekIds: string[];
};

/**
 * One accepted applicant, joined with their enrolment if they have one.
 * `enrolmentStatus: "none"` means accepted but never enrolled — the normal
 * starting state for everyone on a fresh board.
 */
export type AllocRow = {
  uid: string;
  displayName: string;
  /**
   * Paid-membership badge. Context for the allocator, never a gate. `null`
   * when it is not known, and the card then draws no badge.
   */
  paidMembership: boolean | null;
  /** The session labels they ticked when applying. May be empty. */
  availability: string[];
  reviewerPreferredGroupId: string | null;
  /** A NAME, not a uid — the reviewer's suggestion, resolved server-side. */
  reviewerPreferredFacilitatorName: string | null;
  reviewerNotes: string | null;
  /** THE placement. A scalar, by design — see the invariant above. */
  groupId: string | null;
  enrolmentStatus: "none" | "active" | "withdrawn" | "removed";
  /** ISO instant of their allocation email, or null if they've had none. */
  allocatedEmailAt: string | null;
  /**
   * What became of that email: handed over, held by this copy of the site, or
   * stopped by the do-not-email list. Null on a stamp from before Publish
   * kept this, which was a send.
   */
  allocatedEmailDelivery: "sent" | "held" | "suppressed" | null;
  /**
   * Set for somebody the term's application form placed on this run, and null
   * for somebody who applied to the run itself. Such a person painted a week
   * on that form and ticked nothing here, so `availability` above is empty
   * for them and this says, group by group, whether their week covers the
   * group's whole session. Worked out by the server when the board is read:
   * the week itself is never sent. See `allocationFit.ts`.
   */
  fromForm: FormPlace | null;
  /**
   * Staff put them back on the run after they left it, and they are on it
   * still: their card no longer says they gave their place back. Present
   * only then.
   */
  putBack?: true;
  /**
   * Told about a group by Publish, and still on the run: the group they were
   * told about, by id and by name (null when it has gone). What a page says
   * after a move of theirs (`movedSentence`). Present only then.
   */
  told?: { groupId: string | null; groupName: string | null };
  /**
   * Told about a group and moved since: they see the group they are in now,
   * and the next Publish emails them "You’ve moved". The name of the group
   * they were told about, or null when it has gone. Present only then.
   */
  moved?: { from: string | null };
  /**
   * What they said to "can you make this time most weeks?" about the group
   * they are in now: "yes"; "mostWeeks" with the sessions they can't make
   * (they can make the time, so nobody moves them for it); or "cant" with
   * why and which other times would. Null before they answer, and always
   * null for a viewer who is not an admin or the programme's lead (the route
   * decides). Facilitators never reach this payload. The words for a card's
   * mark are in `src/lib/courses/timeAnswer/words.ts`.
   */
  timeAnswer: TimeAnswerView | null;
};

/**
 * What a press of Publish would do now: the route's `PublishSummary`, worked
 * out by the plan Publish itself reads. Counts and names, never an address.
 */
export type PublishSummary = {
  /** The run takes its people from the application form and this viewer is not an admin. */
  adminOnly: boolean;
  /** Emails a press sends now: the number on Publish's button, and the number a press is held to. */
  emails: number;
  /**
   * On a run an intake names, how many different people a press emails, each
   * once (`PressBatch.headcount`): the number "Send groups to {n} people"
   * says. Absent on every other run.
   */
  headcount?: number;
  /**
   * On a run an intake names, how many of the people a press emails it asks
   * to accept their group (the group email that takes an answer), so Send
   * groups asks for the day they answer by. Present only when there is
   * somebody.
   */
  asks?: number;
  people: number;
  facilitators: number;
  /** Emails still owed past one press's cap. */
  more: number;
  noAddress: string[];
  emptyGroups: string[];
  /** Why a press would be refused because an email cannot be written. */
  refusals: string[];
  /**
   * How many people placed and not told yet gave their place back: a press
   * leaves them out. Present only when there is somebody.
   */
  gaveBack?: number;
  /** Facilitators already told about their group whom a press tells who has joined. Present only when there is somebody. */
  joined?: number;
  /**
   * People a press tells they have moved since they were told, listed apart
   * from the people it tells their group: name, the group they are in now and
   * the one they were told about. Present only when there is somebody.
   */
  moved?: { name: string; to: string; from: string | null }[];
  /** Facilitators a press tells who is no longer in their group. Present only when there is somebody. */
  left?: number;
  /** Who a press waits for a note, or "Send without a note", for. Present only when there is somebody. */
  notesNeeded?: string[];
  test: {
    state: "none" | "stale" | "site-stale" | "fresh";
    /** "5:38pm", or "Mon 26 Oct at 5:38pm". */
    when: string | null;
    /** Null for the viewer's own test. */
    who: string | null;
  };
};

export type AllocationPayload = {
  run: AllocRun;
  groups: AllocGroup[];
  /** Every ACCEPTED application for the run, placed or not. */
  people: AllocRow[];
  publish: PublishSummary;
};

// ---------------------------------------------------------------------------
// Action results
//
// The actions never throw: an allocation board must be able to say WHICH group
// refused WHICH person, and a rejected promise flattens that into one string.
// Every result is a discriminated union the caller can render precisely.
// ---------------------------------------------------------------------------

/** A move: `fromWeek` is the week the board showed for a move made mid-term, sent back with the press. */
export type Placement = { uid: string; groupId: string | null; fromWeek?: number };

export type PlaceResult =
  | {
      ok: true;
      placed: number;
      /** Per-person refusals (group full, no longer accepted, …); a move made mid-term refused by its own save carries its sentence. */
      rejected: { uid: string; reason: string; words?: string }[];
    }
  | { ok: false; error: string };

/**
 * What a move would do, asked before the press: for a move made mid-term, the
 * week it is from and the board's question, or why no week can be offered in
 * the server's sentence; for every other move, nothing (`fromWeek` null).
 */
export type PlacePreview = {
  uid: string;
  groupId: string | null;
  fromWeek: number | null;
  words: string | null;
  refusal: { reason: string; words?: string } | null;
};

export type PreviewResult = { ok: true; preview: PlacePreview[] } | { ok: false; error: string };

/**
 * Who stopped a move of several together, and why, as the allocate route
 * answers it: the first person in the request who could not be moved (null
 * when the groups had gone out), the group they were to go to, and for a
 * group without room for them all, the room it had and how many wanted it.
 */
export type TogetherStop = {
  uid: string | null;
  reason: string;
  groupId: string | null;
  room?: number;
  wanting?: number;
};

/** A move of several together: everybody moved, or nobody and who stopped it. */
export type TogetherResult = { ok: true; placed: number } | { ok: false; error: string; stopped: TogetherStop | null };

export type PublishResult =
  | { ok: true; report: PublishReport }
  | {
      ok: false;
      error: string;
      /**
       * NAMES of accepted applicants with no group. Non-empty only on the
       * 409 refusal, where the route did nothing at all. The board renders
       * these in the status rail rather than a toast, because "who is still
       * unplaced" is a work list, not a notification.
       */
      unplaced: string[];
    };

/** "Send a test to me": what became of it, or why it did not go. */
export type TestResult =
  | { ok: true; delivery: "sent" | "held" | "suppressed"; recorded: boolean }
  | { ok: false; error: string };

export type UseAllocation = {
  data: AllocationPayload | null;
  /** True on the first load AND on a manual refresh (`data` stays put). */
  loading: boolean;
  /** Why the board could not be read; `status` is the route's, absent when no answer came (no connection). */
  error: (Error & { status?: number }) | null;
  reload: () => void;
  /** Move people between groups (`groupId: null` returns them to the pool). */
  place: (placements: Placement[]) => Promise<PlaceResult>;
  /** What those moves would do, before the press: writes nothing. */
  previewPlace: (placements: Placement[]) => Promise<PreviewResult>;
  /**
   * Move several people together, before the groups have gone out: one
   * transaction, everybody or nobody (`together: true` on the allocate route).
   */
  placeTogether: (placements: Placement[]) => Promise<TogetherResult>;
  /**
   * Publish, carrying the number of emails the board showed: the press is
   * refused if that is no longer what it would send. Refuses while anyone is
   * unplaced, and until a test of the wording in force has been sent.
   */
  publishAllocation: (emails: number) => Promise<PublishResult>;
  /** "Send a test to me": the first person's and the first facilitator's real emails, to the caller. */
  sendPublishTest: () => Promise<TestResult>;
};

// ---------------------------------------------------------------------------

const JSON_HEADERS = { "content-type": "application/json" };

function messageFrom(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Parse a route response into `{ ok, body }` without ever throwing on a
 * malformed body — a 500 from the platform (HTML error page) must read as a
 * sentence, not a JSON syntax error.
 */
async function readBody<T extends object>(
  res: Response,
): Promise<(T & { ok?: true; error?: string }) | null> {
  return (await res.json().catch(() => null)) as
    | (T & { ok?: true; error?: string })
    | null;
}

export function useAllocation(runId: string): UseAllocation {
  const [data, setData] = useState<AllocationPayload | null>(null);
  const [error, setError] = useState<(Error & { status?: number }) | null>(null);
  const [nonce, setNonce] = useState(0);
  // The nonce whose fetch has landed. Deriving `loading` from the pair (rather
  // than flipping a boolean inside the effect body, which is a cascading
  // render) means a post-placement `reload()` reads as "refreshing" straight
  // away — `useRunApplications`' idiom.
  const [settledNonce, setSettledNonce] = useState(-1);

  const base = useMemo(
    () => `/api/courses/runs/${encodeURIComponent(runId)}`,
    [runId],
  );

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    fetch(`${base}/allocation`)
      .then(async (res) => {
        const body = await readBody<AllocationPayload>(res);
        if (!res.ok || !body || !body.run) {
          // The route's own sentence where it gave one: a track lead who has
          // been removed from the run needs to read "Forbidden", not "failed".
          // The status rides along, so a board that words the refusal itself
          // (People in groups) can tell a refusal from a failure; an error
          // with no status is the browser's own (no connection).
          throw Object.assign(
            new Error(body?.error ?? `Couldn't load the allocation board (${res.status}).`),
            { status: res.status },
          );
        }
        return body;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(e instanceof Error ? e : new Error(String(e)));
      })
      .finally(() => {
        if (!cancelled) setSettledNonce(nonce);
      });
    return () => {
      cancelled = true;
    };
  }, [runId, base, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  /**
   * `{placements: [{uid, groupId}]}` in one call. Batching matters: the route
   * runs the whole batch through one transaction per chunk, so a bulk move of
   * twelve people either lands as twelve consistent counter deltas or refuses
   * per-person with a reason — never a half-applied loop of twelve requests.
   */
  const place = useCallback(
    async (placements: Placement[]): Promise<PlaceResult> => {
      if (placements.length === 0) return { ok: true, placed: 0, rejected: [] };
      try {
        const res = await fetch(`${base}/allocate`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ placements }),
        });
        const body = await readBody<{
          placed: number;
          rejected: { uid: string; reason: string }[];
        }>(res);
        if (!res.ok || !body?.ok) {
          return {
            ok: false,
            error: body?.error ?? `That move didn't go through (${res.status}).`,
          };
        }
        // Even a fully-rejected batch reloads: `memberCount` may have moved
        // under us, and that is exactly why the batch was refused.
        reload();
        return {
          ok: true,
          placed: typeof body.placed === "number" ? body.placed : 0,
          rejected: Array.isArray(body.rejected) ? body.rejected : [],
        };
      } catch (e: unknown) {
        return { ok: false, error: messageFrom(e) };
      }
    },
    [base, reload],
  );

  /**
   * The same route with `together: true`: everybody in one transaction or
   * nobody, and on a refusal who stopped it. The board is read again either
   * way, as after any press.
   */
  const placeTogether = useCallback(
    async (placements: Placement[]): Promise<TogetherResult> => {
      try {
        const res = await fetch(`${base}/allocate`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ placements, together: true }),
        });
        const body = await readBody<{ placed: number; stopped: TogetherStop }>(res);
        reload();
        if (!res.ok || !body?.ok) {
          const stopped = body?.stopped && typeof body.stopped === "object" && typeof body.stopped.reason === "string" ? body.stopped : null;
          return { ok: false, error: body?.error ?? `That move didn't go through (${res.status}).`, stopped };
        }
        return { ok: true, placed: typeof body.placed === "number" ? body.placed : 0 };
      } catch (e: unknown) {
        return { ok: false, error: messageFrom(e), stopped: null };
      }
    },
    [base, reload],
  );

  /** The same route with `preview: true`: the week of each move made mid-term, and the board's question. */
  const previewPlace = useCallback(
    async (placements: Placement[]): Promise<PreviewResult> => {
      try {
        const res = await fetch(`${base}/allocate`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ placements, preview: true }),
        });
        const body = await readBody<{ preview: PlacePreview[] }>(res);
        if (!res.ok || !body?.ok || !Array.isArray(body.preview)) {
          return { ok: false, error: body?.error ?? `That move didn't go through (${res.status}).` };
        }
        return { ok: true, preview: body.preview };
      } catch (e: unknown) {
        return { ok: false, error: messageFrom(e) };
      }
    },
    [base],
  );

  /**
   * Publish: subscribe everyone placed to the cohort channel, email them their
   * group, and tell each facilitator. Carries the number the button showed.
   * The 409 with names is the load-bearing refusal: the route refuses outright
   * while any accepted applicant has no group and does nothing else,
   * returning their NAMES so the board can point at the work that is left.
   */
  const publishAllocation = useCallback(
    async (emails: number): Promise<PublishResult> => {
      try {
        const res = await fetch(`${base}/allocation/publish`, {
          method: "POST",
          headers: JSON_HEADERS,
          body: JSON.stringify({ emails }),
        });
        const body = await readBody<{ report: PublishReport; unplaced: string[] }>(res);
        const unplaced = Array.isArray(body?.unplaced) ? body.unplaced : [];
        if (!res.ok || !body?.ok || !body.report) {
          // Whatever was refused, the board's count may be out of date now.
          reload();
          return {
            ok: false,
            error: body?.error ?? `Publishing didn't go through (${res.status}).`,
            unplaced: res.status === 409 ? unplaced : [],
          };
        }
        reload();
        return { ok: true, report: body.report };
      } catch (e: unknown) {
        return { ok: false, error: messageFrom(e), unplaced: [] };
      }
    },
    [base, reload],
  );

  /**
   * "Send a test to me". The board is read again whatever happened, because
   * whether the test counted is the server's to say: one this copy of the
   * site held, or one to an address on the do-not-email list, does not.
   */
  const sendPublishTest = useCallback(async (): Promise<TestResult> => {
    try {
      const res = await fetch(`${base}/allocation/publish/test`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: "{}",
      });
      const body = await readBody<{ delivery: "sent" | "held" | "suppressed"; recorded: boolean }>(res);
      reload();
      if (!res.ok || !body?.ok || !body.delivery) {
        return { ok: false, error: body?.error ?? `That test didn't go through (${res.status}).` };
      }
      return { ok: true, delivery: body.delivery, recorded: body.recorded === true };
    } catch (e: unknown) {
      return { ok: false, error: messageFrom(e) };
    }
  }, [base, reload]);

  return {
    data,
    loading: settledNonce !== nonce,
    error,
    reload,
    place,
    previewPlace,
    placeTogether,
    publishAllocation,
    sendPublishTest,
  };
}

export default useAllocation;
