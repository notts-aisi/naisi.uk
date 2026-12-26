import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { SessionUser } from "@/lib/firebase/session";
import { addDaysToKey, daysBetween, isValidDateKey, londonWallClockOf, londonWallClockToInstant } from "@/lib/courses/weekPlan";
import { normalizeCourseRun } from "@/lib/firestore/courses";
import { ROUNDS_COLLECTION } from "@/lib/firestore/admissionRounds";
import { canRunTerm } from "../../access";
import { own } from "../../keys";
import { FORM_VERSION, PER_COURSE_FORM_VERSION } from "../../model";
import { isId } from "../../normalise";
import { formRef } from "../../repo";
import { INTAKE_SETTINGS_COLLECTION, intakeSettingsId, isIdPart } from "../collections";
import type { IntakeSettingsDoc } from "../model";
import { normaliseIntakeSettings } from "../normalise";
import type { IntakeChange } from "../parse";
import { setIntakeReviewers } from "../review/settingsWrite";
import { readTerm, termStartKey, type TermRead } from "../view";
import { lastIntakeOf, updateIntake, type ConfigureOptions, type Refusal } from "../write";

/**
 * "START FROM <LAST TERM>": an intake being set up filled in from its
 * course's last intake on any other term, the dates moved on to this term.
 * An admin's alone, and only while the intake is a draft that has never been
 * started from another: it sets how people join, which is an admin's.
 *
 * WHAT IS COPIED: the dates (applications open, apply by, the day rolling
 * applications end, decisions by, the day groups go out, week 1), each moved
 * on by the whole number of weeks between the two terms' first days, so each
 * falls on the same weekday at the same London time; the places, the people
 * in a group and where sessions are held; how people join; the weeks and
 * their parts (with the run's week plan made from them); and the reviewers
 * who still stand as one. From Autumn's combined form, which has no weeks of
 * its own, nothing of the weeks is copied.
 *
 * WHAT IS NOT: tested emails (each is tested again), the lead (an admin names
 * one), and the questions (copied when the course is added to the term, if
 * asked). The dates and the questions are left to do: somebody has to say
 * they are right.
 *
 * It is the intake's own writer (`updateIntake`) that writes it, with every
 * refusal that writer makes, and then each reviewer through the reviewers'
 * writer (`setIntakeReviewers`), which checks each against their live
 * account: somebody who no longer stands is left off and counted. Nobody is
 * emailed.
 */

export const NO_LAST_INTAKE = "This course has not run on another term, so there is nothing to start from.";
export const ALREADY_STARTED = "This intake was started from another term already.";
export const ALREADY_OPENED = "Applications have been opened on this intake, so it can no longer be started from another term.";
export const NO_TERM_START = "The term has no first day, so the dates cannot be moved on to it.";
export const ONLY_ADMINS_START = "Only an admin can start an intake from another term.";

export type StartedFromAnswer = { ok: true; value: { termLabel: string; reviewersAdded: number; reviewersLeftOff: number } } | Refusal;

/** An instant moved on by `days` whole days, at the same London time. */
function movedInstant(at: Date | null, days: number): Date | null {
  if (!at) return null;
  const wall = londonWallClockOf(at);
  return londonWallClockToInstant(addDaysToKey(wall.dateKey, days), wall.hhmm);
}

/** A civil date moved on by `days`. */
function movedDay(day: string | null, days: number): string | null {
  return day && isValidDateKey(day) ? addDaysToKey(day, days) : null;
}

/** What the last intake holds, whichever kind of term it was on. */
type Source = {
  termLabel: string;
  start: string;
  opensAt: Date | null;
  applyBy: Date | null;
  rollingEndsAt: Date | null;
  resultsBy: string | null;
  week1: string | null;
  groupsOutOn: string | null;
  places: number | null;
  joinMode: "form" | "invitation";
  reviewerUids: string[];
  settings: IntakeSettingsDoc | null;
};

async function sourceOf(db: Firestore, read: TermRead, intakeId: string): Promise<Source | null> {
  const runOf = async (runId: string | null) => {
    if (!runId || !isId(runId)) return null;
    const snap = await db.collection("courseRuns").doc(runId).get();
    return snap.exists && snap.data()?.destroying !== true ? normalizeCourseRun(snap.id, snap.data() ?? {}) : null;
  };
  if (read.kind === "legacy") {
    const programme = own(read.form.programmes, intakeId);
    if (!programme) return null;
    const run = await runOf(programme.runId);
    return {
      termLabel: read.form.round.label,
      start: termStartKey(read),
      opensAt: read.form.round.opensAt,
      applyBy: read.form.round.closesAt,
      rollingEndsAt: null,
      resultsBy: read.form.round.decisionsByDate,
      week1: run && isValidDateKey(run.startDate) ? run.startDate : null,
      groupsOutOn: run?.groupsGoOutOn ?? null,
      places: programme.places,
      joinMode: "form",
      reviewerUids: [...programme.reviewerUids],
      settings: null,
    };
  }
  const entry = own(read.term.programmes, intakeId);
  if (!entry) return null;
  const [run, settingsSnap] = await Promise.all([
    runOf(entry.runId),
    isIdPart(intakeId) ? db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(read.term.round.id, intakeId)).get() : Promise.resolve(null),
  ]);
  return {
    termLabel: read.term.round.label,
    start: termStartKey(read),
    opensAt: entry.opensAt,
    applyBy: entry.applyBy,
    rollingEndsAt: entry.rollingEndsAt,
    resultsBy: entry.resultsBy,
    week1: entry.week1,
    groupsOutOn: run?.groupsGoOutOn ?? null,
    places: entry.places,
    joinMode: entry.joinMode,
    reviewerUids: [...entry.reviewerUids],
    settings: settingsSnap?.exists ? normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()) : null,
  };
}

export async function startIntakeFrom(
  db: Firestore,
  actor: SessionUser,
  termId: string,
  intakeId: string,
  options: ConfigureOptions,
): Promise<StartedFromAnswer> {
  if (!canRunTerm(actor)) return { ok: false, status: 403, error: ONLY_ADMINS_START };
  if (!isId(termId) || !isIdPart(intakeId)) return { ok: false, status: 404, error: "There is no intake here." };

  // The intake, as it is now: a draft never started from another term.
  const snap = await formRef(db, termId).get();
  const read = snap.exists ? readTerm(snap.id, snap.data()) : null;
  if (!read || read.kind !== "per-course") return { ok: false, status: 404, error: "There is no intake here." };
  const entry = own(read.term.programmes, intakeId);
  if (!entry || !entry.courseId) return { ok: false, status: 404, error: "There is no intake here." };
  if (entry.applications !== "draft") return { ok: false, status: 409, error: ALREADY_OPENED };
  const settingsSnap = await db.collection(INTAKE_SETTINGS_COLLECTION).doc(intakeSettingsId(termId, intakeId)).get();
  if (settingsSnap.exists && normaliseIntakeSettings(settingsSnap.id, settingsSnap.data()).startedFrom) {
    return { ok: false, status: 409, error: ALREADY_STARTED };
  }
  if (!read.term.startsOn) return { ok: false, status: 409, error: NO_TERM_START };

  // The course's last intake on another term: two equalities on one field, every term of either kind.
  const [forms, terms] = await Promise.all([
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", FORM_VERSION).get(),
    db.collection(ROUNDS_COLLECTION).where("formVersion", "==", PER_COURSE_FORM_VERSION).get(),
  ]);
  const reads = [...forms.docs, ...terms.docs].flatMap((doc) => {
    const each = readTerm(doc.id, doc.data());
    return each ? [each] : [];
  });
  const from = lastIntakeOf(reads, entry.courseId, termId);
  const fromRead = from ? reads.find((each) => (each.kind === "legacy" ? each.form.round.id : each.term.round.id) === from.termId) : null;
  const source = from && fromRead ? await sourceOf(db, fromRead, from.intakeId) : null;
  if (!from || !source || !source.start) return { ok: false, status: 409, error: NO_LAST_INTAKE };

  // The whole number of weeks between the two terms' first days, so every day keeps its weekday.
  const days = Math.round(daysBetween(source.start, read.term.startsOn) / 7) * 7;
  const change: IntakeChange = {
    opensAt: movedInstant(source.opensAt, days),
    applyBy: movedInstant(source.applyBy, days),
    rollingEndsAt: movedInstant(source.rollingEndsAt, days),
    resultsBy: movedDay(source.resultsBy, days),
    places: source.places,
    joinMode: source.joinMode,
    startedFrom: from,
    // A copy's dates and questions are to do until somebody says they are right.
    checked: { dates: false, questions: false },
  };
  // Week 1 and the day groups go out are the run's too, so they are written only when the last intake had them.
  const week1 = movedDay(source.week1, days);
  if (week1) change.week1 = week1;
  const groupsOut = movedDay(source.groupsOutOn, days);
  if (groupsOut) change.groupsOutOn = groupsOut;
  if (source.settings) {
    change.peoplePerGroup = source.settings.peoplePerGroup;
    change.sessionsMode = source.settings.sessionsMode;
    if (source.settings.timeline.weeks.some((week) => week.number >= 1)) {
      change.timeline = { phases: source.settings.timeline.phases.map((phase) => ({ ...phase })), weeks: source.settings.timeline.weeks.map((week) => ({ ...week })) };
      change.writeWeekPlan = true;
    }
  }

  const saved = await updateIntake(db, actor, termId, intakeId, change, options);
  if (!saved.ok) return saved;

  // The reviewers, one at a time through their own writer, which asks each one's standing now.
  let added = 0;
  let leftOff = 0;
  for (const uid of source.reviewerUids) {
    const named = await setIntakeReviewers(db, actor, termId, intakeId, { add: uid });
    if (named.ok) added += 1;
    else leftOff += 1;
  }
  return { ok: true, value: { termLabel: source.termLabel, reviewersAdded: added, reviewersLeftOff: leftOff } };
}
