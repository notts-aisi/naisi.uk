"use client";

import type { FlagAbout, FlagKind, FlagListRow, FlagMarkView, FlagRecordView } from "@/lib/firestore/memberConductFlags";
import { stoppedWords } from "./courseFlagWords";

/**
 * The browser's half of the flag routes. `memberConductFlags/{uid}` is shut
 * to every browser, so each of these is a request to an admin route, and the
 * route decides who may ask.
 *
 * Reading is an opening, recorded by the route before it answers: `openRecord`
 * for one person's record, `openList` for the Flags page. Every write answers
 * `{ ok, id }` and nothing of a flag, so a screen that shows the record reads
 * it back through `openRecord` after a write.
 */

/** A course, an event or something else: what a flag may be about, as the form offers it. */
export type CourseChoice = { termId: string; intakeId: string; courseId: string | null; runId: string | null; label: string };
export type EventChoice = { eventId: string; label: string };
export type FlagChoices = { courses: CourseChoice[]; events: EventChoice[]; lookAgainOn: string };

export type FlagInputBody = { kind: FlagKind; about: FlagAbout; reason: string; lookAgainOn: string };
export type FlagChangeBody = Partial<FlagInputBody> & { keep?: true };

async function ask<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(fallback);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? fallback);
  return body;
}

const recordPath = (uid: string) => `/api/admin/members/${encodeURIComponent(uid)}/conduct-flag`;

/**
 * Open one person's record: recorded by the route before it answers, with
 * where from. `from: "application"` is the strip beside an application's
 * decision; with none it is the record itself.
 */
export function openRecord(uid: string, from: "record" | "application" = "record"): Promise<FlagRecordView> {
  const init: RequestInit =
    from === "application"
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ where: "application" }) }
      : { method: "POST" };
  return ask<FlagRecordView>(`${recordPath(uid)}/open`, init, "Could not open the flags.");
}

/** Draw the Flags page: one opening naming everybody on it, recorded before it answers. */
export function openList(): Promise<{ rows: FlagListRow[] }> {
  return ask<{ rows: FlagListRow[] }>("/api/admin/flags/open", { method: "POST" }, "Could not open the list of flags.");
}

/** Where an admin's flag column sits on a course: the intake's All applications, or the course's People tab. */
export type CourseFlagList = "applications" | "people";

/** How many people prioritised on All applications have not been offered a place, and where they stand; the first by the oldest send. */
export type NotOfferedView = {
  toDecide: number;
  onHold: number;
  interview: number;
  interviewDone: number;
  waitingList: number;
  offersReady: number;
  othersReady: number;
  first: string;
};

export type CourseMarks = { marks: FlagMarkView[]; notOffered?: NotOfferedView | null };

const coursePath = (roundId: string, programmeId: string) =>
  `/api/admin/flags/courses/${encodeURIComponent(roundId)}/${encodeURIComponent(programmeId)}`;

/**
 * Draw a course list's flag column: the kinds held by each person the
 * admin's own list names, worked out on the server from that list. One
 * opening naming everybody answered a kind, recorded before it answers.
 */
export function openCourseMarks(roundId: string, programmeId: string, list: CourseFlagList): Promise<CourseMarks> {
  return ask<CourseMarks>(`${coursePath(roundId, programmeId)}/${list}`, { method: "POST" }, "Could not open the flags.");
}

export type SeveralBody = { uids: string[]; kind: FlagKind; reason: string; lookAgainOn: string };

/**
 * What a press of the bar came to: how many were flagged and how many not; or
 * that it did not save, with the people it dealt with before it stopped (the
 * first of those sent, as many as the route says, none when it says none) and
 * what the bar says.
 */
export type SeveralOutcome = { ok: true; added: number; notAdded: number } | { ok: false; done: string[]; problem: string };

/**
 * Flag several people of a finished course at once, each about it. Answers
 * how many were flagged and how many not, and nothing of any flag; the column
 * is read back through its own recorded opening. Never throws: a press that
 * stopped part way names the people it dealt with first, counted from the
 * front of the list sent, so the bar can untick exactly those.
 */
export async function flagSeveral(roundId: string, programmeId: string, body: SeveralBody): Promise<SeveralOutcome> {
  const fallback = "Could not save the flags.";
  let res: Response;
  try {
    res = await fetch(`${coursePath(roundId, programmeId)}/several`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, done: [], problem: fallback };
  }
  const answer = (await res.json().catch(() => null)) as { ok?: unknown; added?: unknown; notAdded?: unknown; error?: unknown; done?: unknown } | null;
  if (res.ok && answer?.ok === true && typeof answer.added === "number" && typeof answer.notAdded === "number") {
    return { ok: true, added: answer.added, notAdded: answer.notAdded };
  }
  // How many of those sent, from the front, the press dealt with before it stopped: never all of them, never more.
  const n = answer?.done;
  if (typeof n === "number" && Number.isInteger(n) && n > 0 && n < body.uids.length) {
    return { ok: false, done: body.uids.slice(0, n), problem: stoppedWords(n) };
  }
  return { ok: false, done: [], problem: typeof answer?.error === "string" ? answer.error : fallback };
}

/** What a flag may be about, and the day a new one is looked at again unless changed. */
export function readChoices(): Promise<FlagChoices> {
  return ask<FlagChoices>("/api/admin/flags/choices", { method: "GET" }, "Could not read the courses and events.");
}

export async function addFlag(uid: string, body: FlagInputBody): Promise<void> {
  await ask<{ ok: true; id: string }>(
    recordPath(uid),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    "Could not save the flag.",
  );
}

export async function changeFlag(uid: string, entryId: string, body: FlagChangeBody): Promise<void> {
  await ask<{ ok: true; id: string }>(
    `${recordPath(uid)}/${encodeURIComponent(entryId)}`,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
    "Could not save the change.",
  );
}

export async function removeFlag(uid: string, entryId: string): Promise<void> {
  await ask<{ ok: true; id: string }>(`${recordPath(uid)}/${encodeURIComponent(entryId)}`, { method: "DELETE" }, "Could not remove the flag.");
}
