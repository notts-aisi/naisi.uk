"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/auth/AuthProvider";
import type { RsvpAnswer } from "@/lib/firestore/events";
import {
  COURSE_APPLICATION_STATUSES,
  type CourseApplicationStatus,
  type OwnCourseApplication,
} from "@/lib/firestore/courseApplications";

/**
 * The applicant's own application to one run, asked of their own route:
 * `GET /api/courses/runs/[runId]/applications/mine`.
 *
 * The route reads the caller's row on the server and sends the projection
 * `projectCourseApplicationForOwner` builds (`OwnCourseApplication` in
 * `src/lib/firestore/courseApplications.ts`): the status, the answers, the
 * times they can make and the row's two dates. The type handed to the form is
 * that one with its dates as `Date`, so nothing else of the row can be reached
 * from here. This module reads no database in the browser.
 *
 * One-shot, not a listener: an application changes when its owner submits,
 * edits or withdraws it (all through the apply route, each followed by an
 * explicit `reload()`), plus once more when a reviewer decides, hours or days
 * later. Reading rather than trusting the apply route's answer is deliberate:
 * the row is the only place `status` and `createdAt` come from, so the status
 * card says what admissions sees.
 *
 * A refused or failed read, and an answer of no application, all resolve to
 * `application: null`, and the form is drawn: the apply route stays the
 * boundary (its 409 catches a row this read did not show).
 */
export type MyOwnApplication = Omit<OwnCourseApplication, "createdAt" | "updatedAt"> & {
  createdAt: Date | null;
  updatedAt: Date | null;
};

export type MyApplication = {
  application: MyOwnApplication | null;
  /** True while a read is in flight, including a `reload()` after a write. */
  loading: boolean;
  reload: () => void;
};

/** An ISO instant as a `Date`, or null for anything else. */
function dateOf(value: unknown): Date | null {
  if (typeof value !== "string" || !value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The route's answer as the form's type, built again from the projection's
 * keys alone. Anything that is not an answer about an application (an error
 * body, a status the form has no card for) reads as none.
 */
function fromReply(body: unknown): MyOwnApplication | null {
  if (!body || typeof body !== "object") return null;
  const sent = (body as { application?: unknown }).application;
  if (!sent || typeof sent !== "object" || Array.isArray(sent)) return null;
  const a = sent as Partial<Record<keyof OwnCourseApplication, unknown>>;
  const status = a.status as CourseApplicationStatus;
  if (!COURSE_APPLICATION_STATUSES.includes(status)) return null;
  const answers =
    a.answers && typeof a.answers === "object" && !Array.isArray(a.answers)
      ? (a.answers as Record<string, RsvpAnswer>)
      : {};
  return {
    status,
    answers,
    availability: typeof a.availability === "string" ? a.availability : "",
    createdAt: dateOf(a.createdAt),
    updatedAt: dateOf(a.updatedAt),
  };
}

/** What a read found, and for which signed-in uid it was made. */
type Read = { uid: string; application: MyOwnApplication | null };

export function useMyApplication(runId: string): MyApplication {
  const { user, loading: authLoading } = useAuth();
  const [read, setRead] = useState<Read | null>(null);
  const [nonce, setNonce] = useState(0);
  // The nonce whose read has landed. Comparing the two (rather than a plain
  // `loading` boolean that only the FIRST read flips) means a post-submit
  // `reload()` shows "checking…" instead of flashing the empty form back at
  // someone who has just pressed Submit.
  const [settledNonce, setSettledNonce] = useState(-1);

  const uid = user?.uid ?? null;

  useEffect(() => {
    // Wait for Firebase Auth to answer: asking before it resolves would draw
    // "no application" for a moment to someone who has one. Signed-out is
    // handled by the derivation below rather than by setState here: an effect
    // body that sets state synchronously is a cascading render (and a lint
    // error).
    if (authLoading || !uid || !runId) return;
    let cancelled = false;
    fetch(`/api/courses/runs/${encodeURIComponent(runId)}/applications/mine`, { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as unknown;
        if (!res.ok) throw new Error(`Couldn't load your application (${res.status}).`);
        return fromReply(body);
      })
      .then((application) => {
        if (!cancelled) setRead({ uid, application });
      })
      .catch(() => {
        // Refused, offline, or the route failed: all mean "show them the
        // form". The apply route re-checks before it writes anything.
        if (!cancelled) setRead({ uid, application: null });
      })
      .finally(() => {
        if (!cancelled) setSettledNonce(nonce);
      });
    return () => {
      cancelled = true;
    };
    // `nonce` is the refetch trigger (the `useCourseRun` idiom in RunEditor).
  }, [runId, uid, authLoading, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  // Derived, not stored: with no signed-in user there is nothing to show, and
  // an answer read for a previous uid (an account switch without a remount)
  // must never be shown to whoever is signed in now.
  const mine = uid && read?.uid === uid ? read.application : null;
  const reading = authLoading || (Boolean(uid) && Boolean(runId) && settledNonce !== nonce);

  return { application: mine, loading: reading, reload };
}

export default useMyApplication;
