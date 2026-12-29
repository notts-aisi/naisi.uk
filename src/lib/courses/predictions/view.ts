import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { CoursePredictionsDoc } from "@/lib/firestore/coursePredictions";
import { questionsOf, type PredictionCard } from "./model";
import { cardOpenTo, weekPublishedTo, type PredictionsTaker } from "./taker";
import type { PredictionsView } from "./wire";

/**
 * WHAT OF A PREDICTIONS CARD A TAKER MAY READ AND CHANGE ON ONE WEEK, AT A
 * MOMENT: the rules of `./own.ts`, which reads a person's own record and
 * hands it here. Nothing here reads a record: a taker with none (somebody who
 * has answered nothing, or "See it as", which reads nobody) is handed null.
 */

/**
 * Which card a week holds for one person, or null for a week that holds
 * neither: the course's week it is sealed in, and the week their card opens
 * in, which for a sealed card is the week it was sealed to open in.
 */
export function stageOf(card: PredictionCard, record: CoursePredictionsDoc | null, weekNumber: number): PredictionsView["stage"] | null {
  if (weekNumber === card.sealWeek) return "seal";
  const openWeek = record?.start.sealedAt ? (record.start.opensInWeek ?? card.openWeek) : card.openWeek;
  if (weekNumber === openWeek) return "open";
  return null;
}

const iso = (at: Date | null | undefined): string | null => (at ? at.toISOString() : null);

/** What `taker` may read and change of their own card on `stage`'s week, at `now`. */
export async function viewFor(
  db: Firestore,
  taker: PredictionsTaker,
  card: PredictionCard,
  record: CoursePredictionsDoc | null,
  stage: PredictionsView["stage"],
  now: Date,
): Promise<PredictionsView> {
  const questions = record?.card ?? questionsOf(card);
  const sealedAt = record?.start.sealedAt ?? null;
  // A sealed card opens in the week it was sealed to open in.
  const openWeek = sealedAt ? (record?.start.opensInWeek ?? card.openWeek) : card.openWeek;
  const [opening, sealWeekOpen] = await Promise.all([
    cardOpenTo(db, taker, openWeek, now),
    stage === "seal" ? weekPublishedTo(db, taker, card.sealWeek) : Promise.resolve(false),
  ]);
  const startAnswers = record?.start.answers ?? {};
  const started = Object.keys(startAnswers).length > 0;
  const state: PredictionsView["start"]["state"] = sealedAt
    ? "sealed"
    : opening.open
      ? started
        ? "closed"
        : "none"
      : started
        ? "draft"
        : "none";
  const openedAt = record?.now.openedAt ?? null;

  if (stage === "seal") {
    return {
      stage,
      weekNumber: card.sealWeek,
      sealWeek: card.sealWeek,
      openWeek,
      card: questions,
      canWrite: !sealedAt && !opening.open && sealWeekOpen,
      opensNow: opening.open,
      opensAfter: opening.after,
      start: {
        state,
        // A sealed card's answers never travel on the week it was sealed in.
        answers: state === "draft" || state === "closed" ? startAnswers : {},
        sealedAt: iso(sealedAt),
      },
      now: null,
      opened: null,
      openedAt: iso(openedAt),
    };
  }
  return {
    stage,
    weekNumber: openWeek,
    sealWeek: card.sealWeek,
    openWeek,
    card: questions,
    canWrite: opening.open && !openedAt,
    opensNow: opening.open,
    opensAfter: opening.after,
    // On the week it opens in, the first card says only whether it was sealed.
    start: { state: state === "closed" ? "none" : state, answers: {}, sealedAt: iso(sealedAt) },
    now: { answers: record?.now.answers ?? {}, openedAt: iso(openedAt) },
    opened:
      sealedAt && openedAt && opening.open
        ? { answers: startAnswers, sealedAt: sealedAt.toISOString(), openedAt: openedAt.toISOString() }
        : null,
    openedAt: iso(openedAt),
  };
}

