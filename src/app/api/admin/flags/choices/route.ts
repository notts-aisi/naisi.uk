import { NextResponse } from "next/server";
import { readEveryTerm } from "@/lib/applications/intakes/load";
import { listTermIntakes, termStartKey } from "@/lib/applications/intakes/view";
import { getAdminDb } from "@/lib/firebase/admin";
import { getCurrentUser } from "@/lib/firebase/session";
import { normalizeEvent } from "@/lib/firestore/events";
import { defaultLookAgainOn, flagDayWords, flagToday } from "@/lib/firestore/memberConductFlags";

/**
 * WHAT A NEW FLAG CAN BE ABOUT, AND ITS DAY TO LOOK AGAIN: `GET
 * /api/admin/flags/choices`, for the form that adds or changes a flag.
 *
 *  - every course of every term, newest term first, as "Technical AI Safety,
 *    Spring 2027" with the ids a flag keeps (the term, the intake, the course
 *    and the run when named);
 *  - the events of the last year and the next three months that were
 *    published or cancelled, newest first, as "<title>, <day>";
 *  - the day a new flag is looked at again unless the admin changes it, a
 *    term ahead (`defaultLookAgainOn`).
 *
 * NOTHING ABOUT A PERSON, and it reads no flag: the courses, the events and
 * the terms' days are the same for every admin and every person. Admins
 * only all the same, decided on the session before anything is read, because
 * only an admin adds a flag. A GET that writes nothing.
 */

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const AHEAD_MS = 92 * 24 * 60 * 60 * 1000;

/** The events offered: published, or published and since cancelled. */
const SHOWN_EVENTS = new Set(["published", "cancelled"]);

export async function GET() {
  const actor = await getCurrentUser();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (actor.role !== "admin") {
    return NextResponse.json({ error: "Only an admin can read or change flags." }, { status: 403 });
  }
  const db = getAdminDb();
  if (!db) return NextResponse.json({ error: "Server not configured" }, { status: 500 });

  try {
    const now = new Date();
    const today = flagToday(now);
    const [terms, events] = await Promise.all([
      readEveryTerm(db),
      db.collection("events").where("startAt", ">=", new Date(now.getTime() - YEAR_MS)).get(),
    ]);

    const courses = terms
      .map((read) => ({ read, start: termStartKey(read) }))
      .sort((a, b) => b.start.localeCompare(a.start))
      .flatMap(({ read }) =>
        listTermIntakes(read, new Map(), now).map((intake) => ({
          termId: intake.termId,
          intakeId: intake.intakeId,
          courseId: intake.courseId,
          runId: intake.runId,
          label: `${intake.name}, ${intake.termLabel}`.slice(0, 120),
        })),
      );

    const until = now.getTime() + AHEAD_MS;
    const shownEvents = events.docs
      .map((doc) => normalizeEvent(doc.id, doc.data() ?? {}))
      .filter((event) => SHOWN_EVENTS.has(event.status) && event.startAt !== null && event.startAt.getTime() <= until)
      .sort((a, b) => (b.startAt?.getTime() ?? 0) - (a.startAt?.getTime() ?? 0))
      .map((event) => ({
        eventId: event.id,
        label: `${event.title || "An event"}, ${flagDayWords(event.startAt ? flagToday(event.startAt) : "")}`.slice(0, 120),
      }));

    const perCourse = terms.flatMap((read) => (read.kind === "per-course" ? [{ startsOn: read.term.startsOn, endsOn: read.term.endsOn }] : []));
    return NextResponse.json(
      { courses, events: shownEvents, lookAgainOn: defaultLookAgainOn(perCourse, today) },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[flags] the choices could not be read:", err);
    return NextResponse.json({ error: "Could not read the courses and events." }, { status: 500 });
  }
}
