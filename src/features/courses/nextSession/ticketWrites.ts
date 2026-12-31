/**
 * THE PRESSES ON A SESSION'S CARD, from the browser, each the request it
 * always was, moved here word for word from the card that makes it: "Can't
 * make it" and its way back (`CantMakeIt`), joining online and its way back
 * (`JoiningOnline`), cancelling a one-week visit (`VisitCard`), the
 * person's own calendar link (`AddToCalendar`), and on an intake's course
 * going to another session this week and the four choices for a later week
 * (`../fourChoices/`). Every route decides
 * everything again; the card only says what the route answered.
 *
 * No card calls these itself: each asks `useMemberWrites()`, and only the
 * live provider (`../memberWritesLive.tsx`) hands these on, so a card drawn
 * in "See it as" reaches none of them.
 */

/** "Can't make it" said, or taken back, for one session of the group; `told` is where they stand now. */
export async function postCantMakeIt(args: {
  groupId: string;
  sessionKey: string;
  cantMakeIt: boolean;
}): Promise<{ ok: boolean; told?: boolean; error?: string }> {
  const res = await fetch(`/api/courses/groups/${encodeURIComponent(args.groupId)}/cant-make-it`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionKey: args.sessionKey, cantMakeIt: args.cantMakeIt }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; told?: boolean; error?: string };
  return { ...body, ok: res.ok && body.ok === true };
}

/** Joining one session of the group online, or not after all; `online` is where they stand now. */
export async function postJoiningOnline(args: {
  groupId: string;
  sessionKey: string;
  online: boolean;
}): Promise<{ ok: boolean; online?: boolean; error?: string }> {
  const res = await fetch(`/api/courses/groups/${encodeURIComponent(args.groupId)}/joining-online`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionKey: args.sessionKey, online: args.online }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; online?: boolean; error?: string };
  return { ...body, ok: res.ok && body.ok === true };
}

/** Cancel the one-week visit in this week: the status as the card reads it (200 when it went through), and the route's kind of refusal. */
export async function postCancelVisit(args: { runId: string; weekNumber: number }): Promise<{ status: number; kind?: unknown }> {
  const response = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/visit/cancel`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ weekNumber: args.weekNumber }),
  });
  const body = (await response.json().catch(() => null)) as { kind?: unknown } | null;
  return { status: response.ok ? 200 : response.status, kind: body?.kind };
}

/**
 * Going to another group's session for a week, at once: whether it went through, or the route's own sentence; once
 * through, who its emails were for (`visit.told`) and whether every one of them went (`emailed`).
 */
export async function postSwap(args: { runId: string; weekNumber: number; groupId: string }): Promise<{ ok: boolean; error?: string; told?: string[]; emailed?: boolean }> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/swap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ weekNumber: args.weekNumber, groupId: args.groupId }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; visit?: { told?: unknown }; emailed?: unknown };
  if (!res.ok || body.ok !== true) return { ok: false, ...(typeof body.error === "string" ? { error: body.error } : {}) };
  const told = Array.isArray(body.visit?.told) ? body.visit.told.filter((each): each is string => typeof each === "string") : [];
  return { ok: true, told, emailed: body.emailed === true };
}

/**
 * The four choices for one week of theirs (`GET .../next-session?week=N`),
 * for a card whose own answer is about another week: the route's
 * `fourChoices` for that week, null when it has nothing to say, or the
 * route's own sentence when it refused.
 */
export async function getWeekChoices(args: { runId: string; weekNumber: number }): Promise<{ ok: boolean; choices: unknown; error?: string }> {
  const res = await fetch(`/api/courses/runs/${encodeURIComponent(args.runId)}/next-session?week=${encodeURIComponent(String(args.weekNumber))}`, { cache: "no-store" });
  const body = (await res.json().catch(() => ({}))) as { fourChoices?: unknown; error?: string };
  return res.ok ? { ok: true, choices: body.fourChoices ?? null } : { ok: false, choices: null, ...(body.error ? { error: body.error } : {}) };
}

/** The person's own calendar link, opened or replaced: whether the route answered, and what it said. */
export async function postCalendarLink(args: { action: "open" | "replace" }): Promise<{ ok: boolean; body: unknown }> {
  const res = await fetch("/api/courses/calendar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: args.action }),
  });
  const body: unknown = await res.json().catch(() => null);
  return { ok: res.ok, body };
}
