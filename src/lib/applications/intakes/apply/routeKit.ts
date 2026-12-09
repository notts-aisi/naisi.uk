import "server-only";
import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { APPLICANT_RATE_LIMITS, TOO_MANY_ATTEMPTS, tooManyAttempts } from "../../applicant/requests";
import { ApplyRefusal } from "./store";

/**
 * What the applicant's routes for an intake share: how an {@link ApplyRefusal}
 * is answered, and the throttles. A refusal is its one plain sentence, its
 * status, and the few fields a screen reads (`issues`, `questionId`,
 * `retry`); nothing else of what was read comes back.
 */

export const NOT_KEPT = { "Cache-Control": "no-store" };

export function answerRefusal(err: unknown): NextResponse | null {
  if (!(err instanceof ApplyRefusal)) return null;
  const body: Record<string, unknown> = { error: err.message };
  if (Array.isArray(err.extra.issues)) body.issues = err.extra.issues;
  if (typeof err.extra.questionId === "string") body.questionId = err.extra.questionId;
  if (err.extra.retry === true) body.retry = true;
  // Where else to go, only ever a path on this site.
  if (typeof err.extra.leaveHref === "string" && err.extra.leaveHref.startsWith("/learn/")) body.leaveHref = err.extra.leaveHref;
  return NextResponse.json(body, { status: err.status, headers: NOT_KEPT });
}

/** Per-address first, then per-account. Null when the request may go on. */
export function throttle(req: Request, uid: string, axis: "save" | "send"): NextResponse | null {
  const limits = APPLICANT_RATE_LIMITS;
  const ipMax = axis === "save" ? limits.saveIpMax : limits.sendIpMax;
  const uidMax = axis === "save" ? limits.saveUidMax : limits.sendUidMax;
  const ipHit = rateLimit(`intake-apply:${axis}:ip:${clientIp(req)}`, ipMax, limits.windowMs);
  if (!ipHit.ok) {
    return NextResponse.json({ error: TOO_MANY_ATTEMPTS }, { status: 429, headers: { "Retry-After": String(ipHit.retryAfterSeconds) } });
  }
  const uidHit = rateLimit(`intake-apply:${axis}:uid:${uid}`, uidMax, limits.windowMs);
  return uidHit.ok ? null : tooManyAttempts(uidHit.retryAfterSeconds);
}
