import type { AvailabilityMask } from "@/lib/admissions/availability";
import { normalizeAvailabilityMask, DEFAULT_AVAILABILITY_GRID } from "@/lib/admissions/availability";
import { FIELD_LIMITS } from "@/lib/firestore/users";
import { campusAnswerOf } from "@/lib/courses/campus";
import { aboutYouFromAccount } from "../../applicant/account";
import { isId } from "../../keys";
import type { AboutYou } from "../../model";
import { isIdPart, storedApplicationWasSent, parseIntakeApplicationId, parseTermRankingId } from "../collections";
import {
  APPLY_LIMITS,
  type AnswerValue,
  type KeptBack,
  type IntakeApplicationDoc,
  type PlaceEnded,
  type SavedAnswer,
  type SavedAnswersDoc,
  type SharedSnapshot,
  type TermRankingDoc,
} from "./model";
import { readReply, readResult, storedReplySaysAnswered, storedResultNamesGroup, storedResultSaysSent } from "./outcome";

/**
 * READING THE FOUR RECORDS (`./model.ts`) BACK. A field this build does not
 * know is dropped, a value of the wrong type becomes the empty value for its
 * field, a list or map is cut at its cap, and nothing throws. Pure.
 *
 * A map keyed by an id from storage is built only from keys that pass `isId`,
 * which refuses every name a plain object inherits, so `__proto__` is never
 * a key here.
 */

type Raw = Record<string, unknown>;

const asRecord = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

function tsToDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const obj = v as { toDate?: () => Date };
  if (typeof obj?.toDate === "function") {
    const at = obj.toDate();
    return at instanceof Date && !Number.isNaN(at.getTime()) ? at : null;
  }
  return null;
}

/** One stored answer: a string, or a list of strings. Anything else is no answer. */
export function readAnswerValue(v: unknown): AnswerValue | null {
  if (typeof v === "string") return v.length <= APPLY_LIMITS.longChars ? v : v.slice(0, APPLY_LIMITS.longChars);
  if (Array.isArray(v)) {
    const out: string[] = [];
    for (const item of v) {
      if (typeof item === "string" && item && !out.includes(item)) out.push(item.slice(0, 200));
      if (out.length >= 12) break;
    }
    return out.length > 0 ? out : null;
  }
  return null;
}

function answerMap(v: unknown, cap: number): Record<string, AnswerValue> {
  const out: Record<string, AnswerValue> = {};
  let count = 0;
  for (const [key, value] of Object.entries(asRecord(v))) {
    if (!isId(key)) continue;
    const read = readAnswerValue(value);
    if (read === null) continue;
    out[key] = read;
    count += 1;
    if (count >= cap) break;
  }
  return out;
}

/** Each text field of an About you, with the length the account holds it to. */
const ABOUT_TEXT: Record<Exclude<keyof AboutYou, "universityEmailVerified">, number> = {
  fullName: FIELD_LIMITS.fullName,
  preferredName: FIELD_LIMITS.preferredName,
  universityEmail: FIELD_LIMITS.universityEmail,
  status: 40,
  statusOther: FIELD_LIMITS.statusOther,
  subject: FIELD_LIMITS.subject,
  expectedGraduation: 7,
  motivation: FIELD_LIMITS.motivation,
  interests: FIELD_LIMITS.interests,
};

/** An About you as stored in a snapshot: each text field cut to the account's limit, the verified flag a strict boolean. */
function readAbout(v: unknown): AboutYou {
  const raw = asRecord(v);
  const out: AboutYou = aboutYouFromAccount(null);
  for (const [field, max] of Object.entries(ABOUT_TEXT)) {
    const value = raw[field];
    if (typeof value === "string") (out as Record<string, unknown>)[field] = value.slice(0, max);
  }
  out.universityEmailVerified = raw.universityEmailVerified === true;
  return out;
}

function readMask(v: unknown): AvailabilityMask | null {
  if (!v || typeof v !== "object") return null;
  return normalizeAvailabilityMask(v, DEFAULT_AVAILABILITY_GRID);
}

function readSnapshot(v: unknown): SharedSnapshot | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const raw = asRecord(v);
  return {
    aboutYou: readAbout(raw.aboutYou),
    answers: answerMap(raw.answers, APPLY_LIMITS.maxSavedAnswers),
    availability: readMask(raw.availability),
    ...campusAnswerOf(raw),
    takenAt: tsToDate(raw.takenAt),
  };
}

/**
 * The mark of an application kept back, as stored. FAILS CLOSED: absent and `null` are not kept back (a cleared
 * mark is a deleted field), and ANYTHING ELSE that is there is, whether or not its parts can be read.
 */
export function readKeptBack(v: unknown): KeptBack | null {
  if (v === undefined || v === null) return null;
  const raw = asRecord(v);
  if (raw.reason !== "unconfirmed-email") return { reason: "unreadable", email: null, at: null };
  return {
    reason: "unconfirmed-email",
    email: raw.email === "none" ? "none" : raw.email === "unconfirmed" ? "unconfirmed" : null,
    at: tsToDate(raw.at),
  };
}

/**
 * The mark that the place this application gave has ended, as stored. FAILS CLOSED: absent and `null` are no mark
 * (a cleared mark is a deleted field), and ANYTHING ELSE that is there is one, read as `taken-off` unless it says
 * exactly `left`.
 */
export function readPlaceEnded(v: unknown): PlaceEnded | null {
  if (v === undefined || v === null) return null;
  const raw = asRecord(v);
  return {
    how: raw.how === "left" ? "left" : "taken-off",
    at: tsToDate(raw.at),
    byUid: isIdPart(raw.byUid) ? raw.byUid : null,
  };
}

/** `intakeApplications/{id}`, or null when the id is not an application's. */
export function normaliseIntakeApplication(id: string, data: unknown): IntakeApplicationDoc | null {
  const key = parseIntakeApplicationId(id);
  if (!key) return null;
  const raw = asRecord(data);
  const answers: Record<string, Record<string, AnswerValue>> = {};
  let total = 0;
  for (const [setId, set] of Object.entries(asRecord(raw.answers))) {
    if (!isId(setId)) continue;
    const read = answerMap(set, APPLY_LIMITS.maxAnswersPerApplication - total);
    total += Object.keys(read).length;
    answers[setId] = read;
    if (total >= APPLY_LIMITS.maxAnswersPerApplication) break;
  }
  const wasSent = storedApplicationWasSent(raw) || storedResultSaysSent(raw.result);
  return {
    id,
    termId: key.termId,
    intakeId: key.intakeId,
    courseId: isId(raw.courseId) ? raw.courseId : null,
    uid: key.uid,
    email: str(raw.email, APPLY_LIMITS.email),
    displayName: str(raw.displayName, APPLY_LIMITS.displayName),
    // A value this build does not know reads as an application, as it always has: every reader of `hand` knows it.
    via: raw.via === "invitation" ? "invitation" : raw.via === "hand" ? "hand" : "form",
    // Sent for SHOWING only when the stored stage says exactly so.
    stage: raw.stage === "sent" ? "sent" : "started",
    wasSent,
    answers,
    sharedSnapshot: raw.stage === "sent" ? readSnapshot(raw.sharedSnapshot) : null,
    sentAt: tsToDate(raw.sentAt),
    afterDeadline: raw.afterDeadline === true,
    createdAt: tsToDate(raw.createdAt),
    updatedAt: tsToDate(raw.updatedAt),
    result: readResult(raw.result),
    resultWasSent: storedResultSaysSent(raw.result),
    ...(storedResultNamesGroup(raw.result) && readResult(raw.result)?.outcome === "accept" && !readResult(raw.result)?.group ? { resultGroupUnreadable: true as const } : {}),
    reply: readReply(raw.reply),
    replyWasGiven: storedReplySaysAnswered(raw.reply),
    secondPlaceByUid: isIdPart(raw.secondPlaceByUid) ? raw.secondPlaceByUid : null,
    keptBack: readKeptBack(raw.keptBack),
    placeEnded: readPlaceEnded(raw.placeEnded),
    addedByUid: raw.via === "hand" && isIdPart(raw.addedByUid) ? raw.addedByUid : null,
  };
}

/** `savedAnswers/{uid}`. A document with nothing readable in it holds no answers. */
export function normaliseSavedAnswers(uid: string, data: unknown): SavedAnswersDoc {
  const raw = asRecord(data);
  const answers: Record<string, SavedAnswer> = {};
  let count = 0;
  for (const [qid, entry] of Object.entries(asRecord(raw.answers))) {
    if (!isId(qid)) continue;
    const one = asRecord(entry);
    const value = readAnswerValue(one.value);
    if (value === null) continue;
    answers[qid] = { value, updatedAt: tsToDate(one.updatedAt) };
    count += 1;
    if (count >= APPLY_LIMITS.maxSavedAnswers) break;
  }
  return { uid: isIdPart(uid) ? uid : "", answers, updatedAt: tsToDate(raw.updatedAt) };
}

/** `termRankings/{id}`, or null when the id is not one. Each place is a whole number from 1. */
export function normaliseTermRanking(id: string, data: unknown): TermRankingDoc | null {
  const key = parseTermRankingId(id);
  if (!key) return null;
  const places: Record<string, number> = {};
  let count = 0;
  for (const [intakeId, place] of Object.entries(asRecord(asRecord(data).order))) {
    if (!isIdPart(intakeId)) continue;
    if (typeof place !== "number" || !Number.isInteger(place) || place < 1 || place > APPLY_LIMITS.maxRanked) continue;
    places[intakeId] = place;
    count += 1;
    if (count >= APPLY_LIMITS.maxRanked) break;
  }
  return { id, termId: key.termId, uid: key.uid, places, updatedAt: tsToDate(asRecord(data).updatedAt) };
}
