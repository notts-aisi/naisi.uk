import type { AttendancePushResult } from "@/app/api/courses/groups/[groupId]/attendance/push/route";
import type { LateBy } from "@/lib/firestore/courseAttendance";
import type { ResendOffered } from "@/lib/courses/nextWeekEmail";
import type { LineAnswer, LineNow, LineNoteNow } from "@/lib/courses/registerLine/answers";
import type { RegisterData } from "./model";

/**
 * THE REGISTER ON AN INTAKE'S COURSE, FROM THE BROWSER: the only three
 * addresses the folder's own files fetch (`tests/session-register.test.mjs`
 * walks them). It reads the register's GET, saves through the line route one
 * thing at a time, and finishes through the push (and an admin's Resend is
 * the same push, as the grid's is). A line after Finish goes
 * through the correction sheet (`LineSheet`), which reaches the correction
 * and request routes as it does on every register. No Firestore is imported:
 * `courseAttendance` is closed to every client, and the routes decide who
 * may do what.
 *
 * Every answer comes back as it came: its status, its body and the route's
 * own sentence when it refused, so the page says what the route said.
 */

const base = (groupId: string) => `/api/courses/groups/${encodeURIComponent(groupId)}/attendance`;

export type Answer<T> = { ok: true; status: number; body: T } | { ok: false; status: number; body: Record<string, unknown> | null; error: string };

const UNREACHED = "That didn’t reach the site. Check your connection and try again.";

/** A press's answer went through when it says so; the GET's when it holds the register's rows. */
const pressed = (body: Record<string, unknown>) => body.ok === true;
const aRegister = (body: Record<string, unknown>) => Array.isArray(body.members);

async function send<T>(url: string, init?: RequestInit, accept: (body: Record<string, unknown>) => boolean = pressed): Promise<Answer<T>> {
  try {
    const res = await fetch(url, init);
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (res.ok && body && accept(body)) return { ok: true, status: res.status, body: body as T };
    const said = typeof body?.error === "string" ? body.error : `That didn’t go through (${res.status}).`;
    return { ok: false, status: res.status, body, error: said };
  } catch {
    return { ok: false, status: 0, body: null, error: UNREACHED };
  }
}

const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** The register's GET, with the week the address names asked for so its column is there. */
export function readRegister(groupId: string, week: number | null): Promise<Answer<RegisterData>> {
  return send<RegisterData>(`${base(groupId)}${week ? `?week=${week}` : ""}`, undefined, aRegister);
}

/** One line's answer (or `null` to clear it), with how late beside Late, the stamp last seen, and the note when one is sent. */
export function saveLine(
  groupId: string,
  sessionKey: string,
  line: { uid: string; answer: LineAnswer | null; lateBy: LateBy | null; seen: string | null; note?: string; givesUpPlace?: boolean },
): Promise<Answer<{ ok: true; sessionKey: string; line: LineNow; lineNote?: LineNoteNow }>> {
  return send(
    `${base(groupId)}/line`,
    post({
      sessionKey,
      line: {
        uid: line.uid,
        answer: line.answer,
        ...(line.lateBy !== null ? { lateBy: line.lateBy } : {}),
        seen: line.seen,
        ...(line.note !== undefined ? { note: line.note } : {}),
        ...(line.givesUpPlace ? { givesUpPlace: true } : {}),
      },
    }),
  );
}

/** "Held online for everybody", on or off. */
export function saveHeldOnline(groupId: string, sessionKey: string, on: boolean): Promise<Answer<{ ok: true }>> {
  return send(`${base(groupId)}/line`, post({ sessionKey, heldOnlineForAll: on }));
}

/** "Everyone else is here". */
export function saveEveryoneElse(groupId: string, sessionKey: string): Promise<Answer<{ ok: true; set: number; at: string }>> {
  return send(`${base(groupId)}/line`, post({ sessionKey, everyoneElse: true }));
}

/** Finish the register: the push, which says itself whom it emails. */
export function finishRegister(groupId: string, session: { weekNumber: number; occurrence: number }): Promise<Answer<AttendancePushResult>> {
  return send(`${base(groupId)}/push`, post({ weekNumber: session.weekNumber, occurrence: session.occurrence }));
}

/**
 * An admin's Resend of a finished register's week's email: the same push,
 * with `force`, as the grid's Resend sends it, and with what it was offered
 * over (`offered`), so the push sends nothing where the email has moved on.
 */
export function resendWeekEmail(groupId: string, session: { weekNumber: number; occurrence: number }, offered: ResendOffered): Promise<Answer<AttendancePushResult>> {
  return send(`${base(groupId)}/push`, post({ weekNumber: session.weekNumber, occurrence: session.occurrence, force: true, offered }));
}
