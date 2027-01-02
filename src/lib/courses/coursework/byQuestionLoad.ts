import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { asksFactsOf, readAsks } from "@/lib/courses/askAgain/model";
import type { WeekViewer } from "@/lib/courses/facilitatorWeek/model";
import { readRunCoursework } from "@/lib/courses/facilitatorWeek/readers";
import { facilitatorsOwnLine, namedReadersLine } from "@/lib/courses/facilitatorWeek/words";
import type { StaffFeedbackCard } from "@/lib/courses/feedback/model";
import { cardNamesOf } from "@/lib/courses/feedback/readers";
import { boxesReaderFor, boxesReaderForStaff } from "@/lib/courses/fillInBoxes/access";
import { resolveGroupCalendar, resolveWeekDocs, type ResolvedWeekEntry } from "@/lib/courses/groupResolve";
import { leadNamesOf, type LeadNames } from "@/lib/courses/leadNames";
import { resolveSessions, type ResolvedSession } from "@/lib/courses/sessions";
import type { WordRange } from "@/lib/courses/weekBlocks/model";
import { weekFillInBoxes, weekLinkBoxes, weekReflectionPrompts, weekTaskBlocks, weekWrittenAnswers, type ReadableWeek } from "@/lib/courses/weekBlocks/reader";
import { copyGroupIdFor } from "@/lib/courses/weekCopy";
import { sessionSourceFor } from "@/lib/courses/weekWork/readers";
import { weekDueOf } from "@/lib/courses/weekWork/sessionDue";
import { mayRateWorkOf, workRatingRoleOf } from "@/lib/courses/workRatings/access";
import { loadTeamRatings } from "@/lib/courses/workRatings/readers";
import { facilitatesOnRun, reviewableIn, writtenReviewRole, type OwnerFacts, type ReviewerFacts } from "@/lib/courses/writtenAnswers/access";
import type { SessionUser } from "@/lib/firebase/session";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { COURSE_WEEK_WORK_COLLECTION } from "@/lib/firestore/courseWeekWork";
import { cardLineWords, changedAfterFeedbackWords, pieceLabelWords, questionHeadWords, type CardWhen } from "./byQuestionWords";
import { toReadOrder } from "./grid";
import { courseworkWeekOf, workKey } from "./model";
import { pieceFactsOf, weekPiecesOf, type FactsOfPiece, type PieceRef } from "./pieceFacts";
import { isHandedInKind, readingOf, readingStateOf, weekCellOf, weekCountsOf, type PieceKind, type ReadingState } from "./pieceState";
import { READING_STATE_LABEL, pieceLateWords, readCountWords } from "./pieceStateWords";
import { ownPointOuts, pieceMarksOf, readMarksOf, type PointOutKind } from "./readMarks";
import { readFirstOfKind } from "./question";
import { afterOf, beforeOf, byShownName, openingWeek, readingHref, wordChanges, type WordChange } from "./reading";
import { feedbackOnAWeek, readableInGroup, type ReadingStep } from "./readingLoad";
import { columnsOf, namesOf } from "./reads";
import { ALL_GROUPS, EVERYBODY } from "./words";
import { TO_READ } from "./gridWords";

/**
 * READING BY QUESTION ON AN INTAKE: one question of a week, everybody's
 * answer to it in a column, read and rated (or marked read) where it is read.
 * The page of one question on both sides draws it for a run an intake of a
 * per-course term names; a course of a combined form keeps its own page
 * (`./questionLoad.ts`, `QuestionView`) exactly as it was.
 *
 * THE DOORS are the page's own, asked before this file reads a word of
 * anybody's, as today: the programme's side for an admin and the course's
 * lead (`openLeadDoor`), every live group of the run, narrowed to one by the
 * address; the group's side for the group's live facilitators, the lead and
 * admins, the one group.
 *
 * WHOSE WORK: the people of each group read whom this reader may act on,
 * person by person (`readableInGroup`, then `reviewableIn` over the same
 * places for each further group: both ask `writtenReviewRole`): a group's
 * fellows, and for the lead and admins its facilitators' own work too; a
 * facilitator never a co-facilitator's own, never anybody of another group,
 * and nobody their own. Somebody asked to accept their group and not yet is
 * listed to an admin and the lead alone. On a fill-in box, only those the
 * boxes' own gate lets this reader read.
 *
 * WHERE EACH PIECE STANDS is `readingStateOf` over facts from `pieceFactsOf`
 * alone, built as the read marks' route builds them (the person's rows, the
 * session they were due at, the team's marks and the asks), so a card says
 * what the route will hold and every version sent back is the one it stores.
 * A person is in the column only once their piece is in: handed in, or (a
 * reflection, a box) written. Nothing here decides a state, and nothing here
 * writes: work is marked read when somebody presses (a number, or Mark as
 * read), through the read marks' route.
 *
 * WHAT EACH READER IS HANDED: names by the names rule for the reader; a
 * written answer's words as `readRunCoursework` hands them (the version its
 * readers may read); a task's answer and link and a link box's link from the
 * person's own row, only once handed in; feedback as the reading view builds
 * it (`feedbackOnAWeek`); the reader's own point-out on the piece. A RATING
 * only to a reader `mayRateWorkOf` admits (the lead and admins, never a
 * facilitator), on the written answer: `CARD_FIELDS` names each reader's
 * fields, and `tests/course-by-question.test.mjs` holds every card to them,
 * both ways.
 *
 * WHICH COPY OF THE WEEK: the page lists the questions of the copy its door
 * reads (a group's own copy behind the group's door or with a group chosen;
 * the run's own week with every group). Each person's piece is read from the
 * copy they read that week (`copyGroupIdFor`), and a person whose copy does
 * not ask the piece is not in the column for it.
 */

/** The column's filters: what is waiting (the default), everybody with it in, late, and changed since it was read. */
export const BY_QUESTION_SHOWS = ["to-read", "everybody", "late", "changed"] as const;
export type ByQuestionShow = (typeof BY_QUESTION_SHOWS)[number];

/** The filter the address asks for; To read unless it names another. */
export function readByQuestionShow(value: unknown): ByQuestionShow {
  return (BY_QUESTION_SHOWS as readonly unknown[]).includes(value) ? (value as ByQuestionShow) : "to-read";
}

/**
 * WHAT EACH READER'S CARD HOLDS, by name: every reader's fields, and the one
 * a reader who rates is handed beside them. A facilitator's card has no
 * `rating` key at all: not null, absent.
 */
export const CARD_FIELDS = {
  everyone: [
    "uid",
    "name",
    "firstName",
    "facilitating",
    "groupName",
    "line",
    "state",
    "stateLabel",
    "toRead",
    "shows",
    "version",
    "markable",
    "words",
    "link",
    "askedAgain",
    "changed",
    "pointedOut",
    "feedback",
    "weekHref",
  ],
  rater: ["rating"],
} as const;

/** A labelled box of a written answer in boxes. */
export type CardBox = { label: string; text: string };

/** One person's piece, as their card draws it. */
export type ByQuestionCard = {
  uid: string;
  name: string;
  firstName: string;
  /** Their own work as a facilitator of a group of the run (to the lead and admins, who alone read it). */
  facilitating: boolean;
  groupName: string;
  /** "Harbour group · sent Tue 9 Mar, 8:15pm". */
  line: string;
  state: ReadingState;
  /** The chip: the state's word, "Late by {n} days" while late; null for a piece sent in time and not read yet. */
  stateLabel: string | null;
  toRead: boolean;
  /** The filters that keep this card. */
  shows: ByQuestionShow[];
  /** The piece's version as drawn, sent back with a mark of read. */
  version: string | null;
  /** It may be marked read now (`readableInFull`). */
  markable: boolean;
  /** Its words: an answer of one box, a reflection's, a box's, a task's short answer; null with none. */
  words: { text: string; boxes: CardBox[] } | null;
  /** The link handed in, as stored: the page builds its address itself. Null with none. */
  link: string | null;
  /** Asked for again, and nothing new is in yet. */
  askedAgain: boolean;
  /** A written answer changed since the feedback on it: who gave it, and what changed, word by word. */
  changed: { line: string; diff: Array<{ label: string; before: WordChange[]; after: WordChange[] }> } | null;
  /** The reader's own point-out on the piece, or null. */
  pointedOut: PointOutKind | null;
  /** On a written answer: whether the reader may write feedback now, and their own piece while it may change. */
  feedback: { mayWrite: boolean; own: StaffFeedbackCard | null } | null;
  /** Their week, in the reading view by person. */
  weekHref: string;
  /** A reader who rates, on the written answer: their own rating now (null before, or for an earlier version), its note, and a rating of an earlier version. */
  rating?: { itemId: string; value: number | null; comment: string; earlier: number | null };
};

/** A question of the week, in the list on the left. */
export type ByQuestionPiece = {
  id: string;
  kind: PieceKind;
  /** "Written answer", "Task", "Reflection 2". */
  label: string;
  /** The question's own words, or its block's title or label. */
  title: string;
  /** "{r} of {m} read": people whose piece is in, read of all. */
  count: string;
  href: string;
  current: boolean;
};

export type ByQuestionView = {
  door: "programme" | "group";
  runId: string;
  programmeName: string;
  viewer: WeekViewer;
  viewerFirstName: string;
  weekNumber: number;
  weekId: string;
  weekTitle: string;
  /** People, one word each for the week: "{r} of {m} read". */
  weekRead: { read: number; of: number; line: string };
  pieces: ByQuestionPiece[];
  /** The question open; null for a week that asks nothing. */
  piece: { id: string; kind: PieceKind; label: string; head: string; text: string } | null;
  /** The written answer's labelled boxes, for feedback on a version. */
  answerBoxes: Array<{ id: string; label: string }>;
  /** This reader rates written answers: the lead and admins. */
  rater: boolean;
  /** This reader rates the piece open: the lead and admins, on the written answer. */
  rates: boolean;
  show: ByQuestionShow;
  shows: Array<{ show: ByQuestionShow; label: string; count: number; href: string; on: boolean }>;
  /** The programme's side: every group, and all of them; null behind the group's door. */
  groups: Array<{ key: string; label: string; href: string; on: boolean }> | null;
  /** Every card of the piece open, in the column's order, whatever the filter. */
  cards: ByQuestionCard[];
  /** "By person": the reading view of the first card's week; null with nobody. */
  personHref: string | null;
  /** Who reads a facilitator's own work, for the lead and admins when one is in the column. */
  ownLine: string | null;
  /** On a reflection, behind the group's door, for a reader who may pick lines to read out. */
  readOut: { line: string; href: string } | null;
  crumb: ReadingStep;
  back: ReadingStep;
};

/** What a door hands the loader, after its own gate. */
export type ByQuestionDoor = {
  door: "programme" | "group";
  run: CourseRunDoc;
  liveGroups: readonly CourseGroupDoc[];
  /** The groups this door reads: the one group behind the group's door, every live group of the run on the programme's side. */
  groups: readonly CourseGroupDoc[];
  facts: ReviewerFacts;
  viewer: WeekViewer;
  /** `first=` (`answer`, `reflection`) opens the week's first of that kind when no question is named: the older pages' addresses forward with it. */
  query: { week?: unknown; question?: unknown; first?: unknown; show?: unknown; group?: unknown };
  programmeName: string;
  /** This page's address, with nothing after it. */
  base: string;
  /** The reading view of one person's week on this door, before a person (".../coursework"). */
  personBase: string;
  back: ReadingStep;
  crumb: ReadingStep;
  /**
   * Every lead's first name who stands, the lead first (an intake's co-leads after the lead), for who reads a
   * facilitator's own work and reflections with names; empty with none who stands.
   */
  leadFirstName: LeadNames;
  /** To a reader who is a lead, every OTHER lead's first name: who reads a facilitator's own work is said to them as "you" and then these. Absent: none. */
  otherLeadFirstNames?: LeadNames;
  readOutHref: ((weekNumber: number) => string) | null;
};

type Raw = Record<string, unknown>;

/** One person in the column: who, the group they are read under, and their place. */
type Listed = { owner: OwnerFacts; group: CourseGroupDoc; seat: CourseEnrolmentDoc | null };

/** A question's own words, from the copy of the week the page lists. */
function questionOf(week: ReadableWeek, piece: PieceRef): { text: string; range: WordRange | null } {
  if (piece.kind === "answer") {
    const answer = weekWrittenAnswers(week).find((each) => each.id === piece.id);
    return { text: answer?.prompt ?? "", range: answer?.words ?? null };
  }
  if (piece.kind === "task") {
    const task = weekTaskBlocks(week).find((each) => each.block.id === piece.id)?.block;
    return { text: [task?.title ?? "", task?.question ?? ""].filter((part) => part.trim()).join(": "), range: null };
  }
  if (piece.kind === "linkBox") return { text: weekLinkBoxes(week).find((each) => each.block.id === piece.id)?.block.label ?? "", range: null };
  if (piece.kind === "reflection") return { text: weekReflectionPrompts(week).find((each) => each.id === piece.id)?.text ?? "", range: null };
  const box = weekFillInBoxes(week).find((each) => each.id === piece.id);
  return { text: box ? (box.label ? `${box.heading}: ${box.label}` : box.heading) : "", range: null };
}

/** The address of this page at a week, a question, a filter and a group. */
function hrefOf(base: string, at: { weekNumber: number; questionId: string | null; show: ByQuestionShow; group: string | null }): string {
  const params = new URLSearchParams();
  if (at.group) params.set("group", at.group);
  params.set("week", String(at.weekNumber));
  if (at.questionId) params.set("question", at.questionId);
  if (at.show !== "to-read") params.set("show", at.show);
  return `${base}?${params.toString()}`;
}

/** The text of a stored row's field, or "". */
function textOf(row: Raw | null, field: string): string {
  const value = row?.[field];
  return typeof value === "string" ? value : "";
}

/**
 * ONE QUESTION OF ONE WEEK ACROSS THE GROUPS THE DOOR READS, as `actor` may
 * read it. Null for a run with no week written as blocks.
 */
export async function loadByQuestion(db: Firestore, actor: SessionUser, input: ByQuestionDoor, now: Date = new Date()): Promise<ByQuestionView | null> {
  const { run, liveGroups, facts } = input;
  const groupKey = input.door === "programme" && typeof input.query.group === "string" && input.groups.some((each) => each.id === input.query.group) ? input.query.group : null;
  const covered = groupKey ? input.groups.filter((each) => each.id === groupKey) : [...input.groups];
  if (covered.length === 0) return null;

  // ---- Whose work: the one gate, person by person, before a word is read ----
  const { owners: firstOwners, seats, enrolments } = await readableInGroup(db, actor, { run, group: covered[0], liveGroups, facts });
  const placed: OwnerFacts[] = [...seats.values()].map((seat) => ({ uid: seat.uid, placedGroupId: seat.groupId }));
  const listed = new Map<string, Listed>();
  for (const group of covered) {
    const owners = group.id === covered[0].id ? firstOwners : reviewableIn(actor, facts, group, placed, liveGroups);
    for (const owner of owners) {
      if (owner.uid === actor.uid || listed.has(owner.uid)) continue;
      listed.set(owner.uid, { owner, group, seat: seats.get(owner.uid) ?? null });
    }
  }
  const uids = [...listed.keys()];

  // ---- The weeks: the run's own, and each copy somebody listed reads ---------
  const runEntries = await resolveWeekDocs(db, run.id, null);
  const weekMap = (entries: readonly ResolvedWeekEntry[]) => new Map(entries.map((entry) => [entry.week.weekNumber, entry.week as ReadableWeek] as const));
  const runWeeks = weekMap(runEntries);
  // The run's taught weeks written as blocks: none, and there is nothing to read one question at a time.
  const columns = columnsOf(run, new Map(runEntries.map((entry) => [entry.week.weekNumber, courseworkWeekOf(entry.week)] as const)));
  if (columns.length === 0) return null;
  const pageCopy = input.door === "group" ? covered[0].id : groupKey;

  // ---- What is read once the gate has spoken: rows, records, names, words ----
  const [responses, records, names, coursework] = await Promise.all([
    // Every answer row on the run, handed to `pieceFactsOf` for everybody listed, and read for words only on a card.
    db.collection("courseExerciseResponses").where("runId", "==", run.id).get(),
    // Every week record on the run: the team's marks and the asks, for the people listed alone.
    db.collection(COURSE_WEEK_WORK_COLLECTION).where("runId", "==", run.id).get(),
    namesOf(db, uids, actor),
    // A written answer's words as its readers may read them, and the feedback on it, for the people listed alone.
    readRunCoursework(db, { run, liveGroups, now, enrolments }, uids),
  ]);
  const calendars = covered.map((group) => resolveGroupCalendar(run, group, now).currentWeek?.anchorWeekNumber ?? 0);
  const rows = new Map<string, Raw>();
  for (const doc of responses.docs) rows.set(doc.id, (doc.data() ?? {}) as Raw);
  const recordOf = new Map<string, Raw>();
  for (const doc of records.docs) {
    const data = (doc.data() ?? {}) as Raw;
    // A record is the person's only when it says so, and only somebody listed's is kept.
    if (data.runId !== run.id || typeof data.uid !== "string" || typeof data.weekId !== "string" || !listed.has(data.uid)) continue;
    recordOf.set(`${data.uid} ${data.weekId}`, data);
  }

  // ---- The week the page opens on ---------------------------------------------
  const withWork = new Set<number>();
  for (const data of rows.values()) {
    if (data.runId === run.id && typeof data.uid === "string" && listed.has(data.uid) && typeof data.weekNumber === "number") withWork.add(data.weekNumber);
  }
  const opening = openingWeek({ columns: columns.map((column) => column.weekNumber), asked: input.query.week, withWork, reached: Math.max(0, ...calendars) });
  if (!opening) return null;
  const n = opening.weekNumber;
  const weekId = weekDocId(n);

  const copies = [...new Set([...(pageCopy ? [pageCopy] : []), ...[...listed.values()].map((each) => copyOf(each, n))].filter((id): id is string => id !== null))];
  const groupWeeks = new Map(await Promise.all(copies.map(async (id) => [id, weekMap(await resolveWeekDocs(db, run.id, id, { runWeeks: runEntries }))] as const)));
  const weekOf = (copy: string | null): ReadableWeek | null => (copy ? groupWeeks.get(copy)?.get(n) : runWeeks.get(n)) ?? null;
  const pageWeek = weekOf(pageCopy);
  const pageWeekTitle = columns.find((column) => column.weekNumber === n)?.title ?? "";

  // ---- Each person's facts for the week --------------------------------------------
  const sessions = new Map<string, readonly ResolvedSession[]>();
  const sessionsOf = (group: CourseGroupDoc) => {
    let found = sessions.get(group.id);
    if (!found) {
      found = resolveSessions(run, group);
      sessions.set(group.id, found);
    }
    return found;
  };
  const staffBoxes = boxesReaderForStaff(facts) !== null;
  const people = await Promise.all(
    [...listed.values()].map(async (each) => {
      const uid = each.owner.uid;
      const week = weekOf(copyOf(each, n));
      const pieces = week ? weekPiecesOf(week) : [];
      const record = recordOf.get(`${uid} ${weekId}`) ?? null;
      // A fill-in box is read only by those its own gate admits: the lead and admins, or a facilitator the gate asks.
      const boxesRead = pieces.some((piece) => piece.kind === "fillIn") ? staffBoxes || (await boxesReaderFor(db, actor, run.id, uid)) !== null : false;
      const dueAt = weekDueOf(sessionSourceFor(run, liveGroups, uid, each.seat, sessionsOf), n).at;
      const ofWeek = pieceFactsOf({
        pieces,
        rows: new Map(pieces.map((piece) => [piece.id, rows.get(exerciseResponseId(run.id, uid, weekId, piece.id)) ?? null] as const)),
        owner: { runId: run.id, uid },
        dueAt,
        now,
        marks: pieceMarksOf(readMarksOf(record)),
        asks: asksFactsOf(readAsks(record)),
        boxesRead,
      });
      return { ...each, uid, record, boxesRead, facts: ofWeek };
    }),
  );
  /** A person's piece, when it is in the column: their copy asks it, the reader may read it, and it is in. */
  const inColumn = (person: (typeof people)[number], pieceId: string): FactsOfPiece | null => {
    const found = person.facts.find((piece) => piece.id === pieceId);
    if (!found || (found.kind === "fillIn" && !person.boxesRead)) return null;
    return readingOf(readingStateOf(found.piece, found.ask)) === null ? null : found;
  };

  // ---- The week's questions, each with its count ------------------------------
  const listedPieces = pageWeek ? weekPiecesOf(pageWeek) : [];
  const asked = typeof input.query.question === "string" ? input.query.question : null;
  const first = readFirstOfKind(input.query.first);
  const chosen = listedPieces.find((piece) => piece.id === asked) ?? (first ? listedPieces.find((piece) => piece.kind === first) : undefined) ?? listedPieces[0] ?? null;
  const show = readByQuestionShow(input.query.show);
  const kindIndex = new Map<PieceKind, number>();
  const pieces: ByQuestionPiece[] = listedPieces.map((piece) => {
    const index = (kindIndex.get(piece.kind) ?? 0) + 1;
    kindIndex.set(piece.kind, index);
    let read = 0;
    let of = 0;
    for (const person of people) {
      const found = inColumn(person, piece.id);
      if (!found) continue;
      of += 1;
      if (readingOf(readingStateOf(found.piece, found.ask)) === "read") read += 1;
    }
    return {
      id: piece.id,
      kind: piece.kind,
      label: pieceLabelWords(piece.kind, index),
      title: pageWeek ? questionOf(pageWeek, piece).text : "",
      count: readCountWords(read, of),
      href: hrefOf(input.base, { weekNumber: n, questionId: piece.id, show, group: groupKey }),
      current: chosen !== null && piece.id === chosen.id,
    };
  });
  const weekCounts = weekCountsOf(people.map((person) => weekCellOf(person.facts.filter((piece) => piece.kind !== "fillIn" || person.boxesRead))));

  // ---- The cards of the question open -----------------------------------------
  const rater = facts.isAdmin || facts.isLead;
  const rates = chosen?.kind === "answer" && rater;
  const cardNames = await cardNamesOf(db, [actor.uid, ...uids, ...coursework.feedback.filter((piece) => piece.weekNumber === n).map((piece) => piece.byUid)]);
  const answerBoxes = chosen?.kind === "answer" && pageWeek ? (weekWrittenAnswers(pageWeek).find((each) => each.id === chosen.id)?.boxes ?? []) : [];
  const cards: Array<ByQuestionCard & { waiting: Date | null }> = [];
  if (chosen) {
    const key = workKey(n, chosen.id);
    const built = await Promise.all(
      people.map(async (person): Promise<(ByQuestionCard & { waiting: Date | null }) | null> => {
        const found = inColumn(person, chosen.id);
        if (!found) return null;
        const { uid, owner, group } = person;
        const state = readingStateOf(found.piece, found.ask);
        const toRead = readingOf(state) === "to-read";
        const name = names.get(uid) ?? "NAISI member";
        const firstName = cardNames.firstName(uid) || name;
        const row = rows.get(exerciseResponseId(run.id, uid, weekId, chosen.id)) ?? null;
        const ownRow = row && row.uid === uid && row.runId === run.id ? row : null;
        const when: CardWhen = state === "changed" ? "changed" : isHandedInKind(found.kind) ? "sent" : "saved";
        const at = when === "sent" ? found.piece.handedInAt : found.piece.savedAt;
        const point = ownPointOuts(readMarksOf(person.record), actor.uid).get(chosen.id) ?? null;
        const mayReview = writtenReviewRole(actor, facts, owner, liveGroups).mayReview;
        let words: ByQuestionCard["words"] = null;
        let link: string | null = null;
        let changed: ByQuestionCard["changed"] = null;
        let feedback: ByQuestionCard["feedback"] = null;
        let rating: ByQuestionCard["rating"] | undefined;
        if (found.kind === "answer") {
          const stored = coursework.writesOf.get(uid)?.answers.get(key) ?? null;
          const pieces = coursework.feedback.filter((piece) => piece.uid === uid && piece.weekNumber === n);
          const said = feedbackOnAWeek({
            answerId: chosen.id,
            stored,
            pieces,
            cardNames,
            reader: { uid: actor.uid, isAdmin: facts.isAdmin, now },
            groupFacilitatorUids: group.facilitatorUids,
          });
          if (stored && said.answerReadable) {
            const boxes = stored.boxes ? answerBoxes.map((box) => ({ label: box.label, text: stored.boxes?.[box.id] ?? "" })) : [];
            words = { text: stored.boxes ? "" : stored.text, boxes };
            if (said.changedSinceNewest && said.changed) {
              const about = said.changed.about;
              const pairs = stored.boxes
                ? answerBoxes.map((box) => ({ label: box.label, changes: wordChanges(about.boxes?.[box.id] ?? "", stored.boxes?.[box.id] ?? "") }))
                : [{ label: "", changes: wordChanges(about.text, stored.text) }];
              changed = {
                line: changedAfterFeedbackWords(firstName, said.changed.byName),
                diff: pairs.map((pair) => ({ label: pair.label, before: beforeOf(pair.changes), after: afterOf(pair.changes) })),
              };
            }
          }
          feedback = { mayWrite: mayReview && said.answerReadable, own: said.ownAnswerPiece };
          if (rates && said.answerReadable && mayRateWorkOf(actor, facts, owner, liveGroups)) {
            const team = await loadTeamRatings(db, {
              runId: run.id,
              uid,
              weekId,
              itemId: chosen.id,
              viewer: { uid: actor.uid, role: workRatingRoleOf(facts) },
              answer: stored?.piece ?? null,
            });
            const mine = team.mine;
            rating = {
              itemId: chosen.id,
              value: mine && !mine.changedSince ? mine.rating : null,
              // The note goes with a new number only while the answer is the one it was written about.
              comment: mine && !mine.changedSince ? mine.comment : "",
              earlier: mine && mine.changedSince ? mine.rating : null,
            };
          }
        } else if (found.kind === "task") {
          const text = textOf(ownRow, "text").trim();
          words = text ? { text, boxes: [] } : null;
          link = textOf(ownRow, "linkUrl").trim() || null;
        } else if (found.kind === "linkBox") {
          link = textOf(ownRow, "linkUrl").trim() || null;
        } else {
          const text = textOf(ownRow, "text").trim();
          words = text ? { text, boxes: [] } : null;
        }
        const card: ByQuestionCard & { waiting: Date | null } = {
          uid,
          name,
          firstName,
          facilitating: facilitatesOnRun(uid, liveGroups),
          groupName: group.name.trim() || "Untitled group",
          line: cardLineWords(group.name.trim() || "Untitled group", when, at),
          state,
          stateLabel: state === "sent" ? null : state === "late" ? (pieceLateWords(found.piece) ?? READING_STATE_LABEL.late) : READING_STATE_LABEL[state],
          toRead,
          shows: BY_QUESTION_SHOWS.filter((each) => each === "everybody" || (each === "to-read" && toRead) || each === state),
          version: found.version,
          markable: found.markable,
          words,
          link,
          askedAgain: state === "asked-again",
          changed,
          pointedOut: point,
          feedback,
          weekHref: readingHref(input.personBase, uid, n),
          ...(rating !== undefined ? { rating } : {}),
          waiting: found.version ? new Date(found.version) : null,
        };
        return card;
      }),
    );
    for (const card of built) if (card) cards.push(card);
  }
  // To read first, in the one To read order both reading views take (`toReadOrder`: a new version first, then
  // whoever has waited longest, here this piece's own version); then the rest, by name.
  const ordered = [
    ...toReadOrder(
      cards.filter((card) => card.toRead).map((card) => ({ card, uid: card.uid, name: card.name, newVersion: card.state === "new-version", since: card.waiting })),
    ).map((entry) => entry.card),
    ...byShownName(cards.filter((card) => !card.toRead)),
  ].map(({ waiting: _waiting, ...card }) => card);

  const LABELS: Record<ByQuestionShow, string> = { "to-read": TO_READ, everybody: EVERYBODY, late: READING_STATE_LABEL.late, changed: READING_STATE_LABEL.changed };
  const piece = chosen && pageWeek ? questionOf(pageWeek, chosen) : null;
  const chosenLabel = pieces.find((each) => each.current)?.label ?? "";
  const firstCard = ordered[0] ?? null;
  return {
    door: input.door,
    runId: run.id,
    programmeName: input.programmeName,
    viewer: input.viewer,
    viewerFirstName: cardNames.firstName(actor.uid),
    weekNumber: n,
    weekId,
    weekTitle: pageWeekTitle,
    weekRead: { read: weekCounts.read, of: weekCounts.of, line: readCountWords(weekCounts.read, weekCounts.of) },
    pieces,
    piece: chosen && piece ? { id: chosen.id, kind: chosen.kind, label: chosenLabel, head: questionHeadWords(chosenLabel, piece.range), text: piece.text } : null,
    answerBoxes,
    rater,
    rates,
    show,
    shows: BY_QUESTION_SHOWS.map((each) => ({
      show: each,
      label: LABELS[each],
      count: ordered.filter((card) => card.shows.includes(each)).length,
      href: hrefOf(input.base, { weekNumber: n, questionId: chosen?.id ?? null, show: each, group: groupKey }),
      on: each === show,
    })),
    groups:
      input.door === "programme" && input.groups.length > 1
        ? [{ key: "all", label: ALL_GROUPS }, ...input.groups.map((group) => ({ key: group.id, label: group.name.trim() || "Untitled group" }))].map((each) => ({
            ...each,
            href: hrefOf(input.base, { weekNumber: n, questionId: chosen?.id ?? null, show, group: each.key === "all" ? null : each.key }),
            on: (groupKey ?? "all") === each.key,
          }))
        : null,
    cards: ordered,
    personHref: firstCard ? firstCard.weekHref : null,
    // Whenever a facilitator's own work is among the people read, whether or not it is in the column yet.
    ownLine:
      input.viewer !== "facilitator" && people.some((person) => facilitatesOnRun(person.uid, liveGroups))
        ? facilitatorsOwnLine(
            input.viewer === "lead"
              ? { firstName: ["you", ...leadNamesOf(input.otherLeadFirstNames)], isReader: false }
              : { firstName: input.leadFirstName, isReader: false },
          )
        : null,
    readOut:
      chosen?.kind === "reflection" && input.readOutHref && input.door === "group"
        ? { line: namedReadersLine(covered[0].name.trim() || "Your group", input.leadFirstName), href: input.readOutHref(n) }
        : null,
    crumb: input.crumb,
    back: input.back,
  };
}

/** The copy of week `n` somebody listed reads: their place's, by week; a facilitator holding none, the group they are read under. */
function copyOf(each: Listed, n: number): string | null {
  if (each.seat && each.seat.groupId) return copyGroupIdFor(each.seat, n, each.seat.groupId);
  return each.group.id;
}
