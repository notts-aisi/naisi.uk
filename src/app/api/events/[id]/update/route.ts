import { NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import { canApproveEvent } from "@/lib/firestore/users";
import { sanitizeBlocks } from "@/lib/firestore/newsletterBlocks";
import { richTextSaveRefusal } from "@/lib/html/richTextSave";
import {
  FOOD_TAGS,
  asCoverBranding,
  asCoverLogoBackdrop,
  asCoverLogoColor,
  asCoverLogoPosition,
  asCoverLogoScale,
  asCoverLogoShadow,
  asCoverLogoX,
  asCoverLogoY,
  asCoverStripSize,
  sanitizeSignupForm,
  validateQuestionLimits,
} from "@/lib/firestore/events";
import { formatEventWhen, type EventChange } from "@/lib/events/changeSummary";
import { hiddenLocationLacksLabel } from "@/lib/events/location";
import { liveVisibilityChange } from "@/lib/events/reach";
import { foodHealthOrAccessQuestions } from "@/lib/events/requestWords";

/**
 * Server-side edit of an event. Firestore rules block client writes once an
 * event is published, so this route is the only path for an organiser to fix
 * details on a live event. Gated to approvers + admins. It also reports which
 * notification-worthy fields changed so the editor can offer to email
 * confirmed attendees.
 */

type Body = Record<string, unknown>;

function parseDate(v: unknown): Date | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Deterministic JSON with object keys sorted, so two block arrays compare
 * equal regardless of key order. The stored blocks come back from Firestore
 * with their own key ordering; the incoming ones are freshly serialised.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { id } = await ctx.params;

  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!canApproveEvent(actor)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const ref = db.collection("events").doc(id);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const old = snap.data() ?? {};

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "The event needs a title." }, { status: 400 });
  }

  const startDate = parseDate(body.startAt);
  if (!startDate) {
    return NextResponse.json(
      { error: "A published event needs a start date and time." },
      { status: 400 },
    );
  }
  const endDate = parseDate(body.endAt);
  if (endDate && endDate.getTime() <= startDate.getTime()) {
    return NextResponse.json(
      { error: "An event can't end before it starts." },
      { status: 400 },
    );
  }

  const location = typeof body.location === "string" ? body.location.trim() : "";
  const locationHidden = body.locationHidden === true;
  const locationPublicText =
    typeof body.locationPublicText === "string" ? body.locationPublicText.trim() : "";
  // The editor refuses this pairing before review; the live-save path came
  // here without it, and every surface that shows a hidden location then had
  // no label to show. The surfaces fail closed to a placeholder now, but the
  // organiser deserves the same sentence the review path gives them.
  if (hiddenLocationLacksLabel({ locationHidden, locationPublicText })) {
    return NextResponse.json(
      {
        error:
          "You've hidden the exact location. Add a fuzzy label to show publicly (e.g. 'somewhere on campus').",
      },
      { status: 400 },
    );
  }
  // Who it is for, read by the one helper. A live event stays on its side of
  // the line between listed and for chosen people: the two were told about in
  // different ways when it was published (src/lib/events/reach.ts). A value
  // that is none of the three is refused, never read as one of them.
  const audience = liveVisibilityChange(old.visibility, body.visibility);
  if (!audience.ok) {
    return NextResponse.json({ error: audience.error }, { status: 400 });
  }
  const visibility = audience.visibility;

  const capacityRaw = body.capacity;
  const capacity =
    typeof capacityRaw === "number" && Number.isFinite(capacityRaw) && capacityRaw > 0
      ? Math.floor(capacityRaw)
      : null;
  const waitlistEnabled = capacity === null ? false : body.waitlistEnabled !== false;
  // Strictly `true`, so a client that predates the switch and sends nothing
  // cannot turn sign-ups off on a published event by omission.
  const noSignup = body.noSignup === true;
  // The same for letting people check themselves in: off unless the editor
  // says a strict true, so an older client that sends nothing turns it off,
  // which is where every event starts.
  const selfCheckIn = body.selfCheckIn === true;

  const foodText = typeof body.foodText === "string" ? body.foodText.trim() : "";
  const dietaryTags = Array.isArray(body.dietaryTags)
    ? body.dietaryTags.filter(
        (t): t is string => typeof t === "string" && (FOOD_TAGS as string[]).includes(t),
      )
    : [];
  const posterUrl =
    typeof body.posterUrl === "string" && body.posterUrl ? body.posterUrl : null;

  const newBlocks = sanitizeBlocks(body.blocks);
  // A part longer than the event page draws is refused with the editor's own
  // line, before anything is written.
  const tooLong = richTextSaveRefusal(newBlocks, "web");
  if (tooLong) return NextResponse.json({ error: tooLong }, { status: 400 });

  // Range-check the authored per-question limits here rather than in
  // `isValidQuestion`, which is the filter behind `sanitizeSignupForm`: a check
  // there would delete the whole question instead of telling the organiser
  // which one is wrong. `clampLimits: false` keeps the number they typed so the
  // message can quote it back.
  const signupForm = sanitizeSignupForm(body.signupForm, { clampLimits: false });
  const limitProblem = validateQuestionLimits(signupForm);
  if (limitProblem) {
    return NextResponse.json({ error: limitProblem.error }, { status: 400 });
  }

  // WHAT THE ANSWERS WERE GIVEN TO. A question's id is what its answers are
  // stored under, and whether an organiser the Students' Union does not
  // recognise is shown an answer is read from the question's type and words.
  // So both the form this save replaces and the form it saves add their
  // dietary and accessibility questions to a list that only grows
  // (src/lib/firestore/events.ts, foodHealthAccessQuestionIds). Nothing reads
  // it today: the requests route sends such an organiser no answer at all.
  // It is kept so that showing them answers again hides an answer whose
  // question is on it, whatever the question says now (`answerLines`'
  // `heldBackBefore`).
  const heldBack = [
    ...new Set([
      ...foodHealthOrAccessQuestions(sanitizeSignupForm(old.signupForm)),
      ...foodHealthOrAccessQuestions(signupForm),
    ]),
  ];

  const patch: Record<string, unknown> = {
    updatedAt: FieldValue.serverTimestamp(),
    title,
    blocks: newBlocks,
    startAt: Timestamp.fromDate(startDate),
    endAt: endDate ? Timestamp.fromDate(endDate) : FieldValue.delete(),
    location,
    locationHidden,
    locationPublicText:
      locationHidden && locationPublicText ? locationPublicText : FieldValue.delete(),
    visibility,
    capacity,
    waitlistEnabled,
    noSignup,
    selfCheckIn,
    signupForm,
    foodText: foodText ? foodText : FieldValue.delete(),
    dietaryTags,
    posterUrl: posterUrl ?? FieldValue.delete(),
    coverBranding: asCoverBranding(body.coverBranding),
    coverLogoColor: asCoverLogoColor(body.coverLogoColor),
    coverStripSize: asCoverStripSize(body.coverStripSize),
    coverLogoPosition: asCoverLogoPosition(body.coverLogoPosition),
    coverLogoScale: asCoverLogoScale(body.coverLogoScale),
    coverLogoX: asCoverLogoX(body.coverLogoX),
    coverLogoY: asCoverLogoY(body.coverLogoY),
    coverLogoBackdrop: asCoverLogoBackdrop(body.coverLogoBackdrop),
    coverLogoShadow: asCoverLogoShadow(body.coverLogoShadow),
  };
  if (heldBack.length > 0) patch.foodHealthAccessQuestionIds = FieldValue.arrayUnion(...heldBack);

  // Build a human-readable diff of the changes confirmed attendees would want
  // an email about. The notify-worthy set is exactly date/time, location, and
  // description; everything else saves silently. Time and location render as
  // struck-through old -> new lines; the description is rich blocks that can't
  // be diffed inline, so it surfaces only as a boolean flag.
  const oldStart: Date | null = old.startAt?.toDate?.() ?? null;
  const oldEnd: Date | null = old.endAt?.toDate?.() ?? null;
  const oldLocation = typeof old.location === "string" ? old.location : "";

  const timeChanged =
    (oldStart?.getTime() ?? null) !== startDate.getTime() ||
    (oldEnd?.getTime() ?? null) !== (endDate ? endDate.getTime() : null);
  const locationChanged = oldLocation !== location;
  const descriptionChanged =
    stableStringify(sanitizeBlocks(old.blocks)) !== stableStringify(newBlocks);

  const changeSummary: EventChange[] = [];
  if (timeChanged) {
    changeSummary.push({
      label: "When",
      from: formatEventWhen(oldStart, oldEnd),
      to: formatEventWhen(startDate, endDate),
    });
  }
  if (locationChanged) {
    changeSummary.push({
      label: "Where",
      from: oldLocation || "(not set)",
      to: location || "(not set)",
    });
  }

  await ref.update(patch);

  return NextResponse.json({ ok: true, changeSummary, descriptionChanged });
}
