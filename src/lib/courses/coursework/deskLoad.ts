import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { runNamedByIntake } from "@/lib/applications/intakes/placing/intakeRun";
import { mayAskAgain } from "@/lib/courses/askAgain/access";
import { leadNameForThePerson } from "@/lib/courses/askAgain/lead";
import { ASK_LIMITS, askIsOpen, readAsks, type AskEntry, type AskerRole } from "@/lib/courses/askAgain/model";
import { forLeadOrAdmin, notesAbout } from "@/lib/courses/facilitatorNotes/reader";
import { NOTE_WORDS, noteKindsOf } from "@/lib/courses/facilitatorNotes/model";
import type { StaffFeedbackCard } from "@/lib/courses/feedback/model";
import { boxesReaderForStaff } from "@/lib/courses/fillInBoxes/access";
import type { LeadNames } from "@/lib/courses/leadNames";
import { readsGroupIdFor } from "@/lib/courses/weekCopy";
import { weekLinkBoxes, weekTaskBlocks } from "@/lib/courses/weekBlocks/reader";
import { addDaysToKey, londonDateKey } from "@/lib/courses/weekPlan";
import { mayRateWorkOf, readsWorkRatings, workRatingRoleOf } from "@/lib/courses/workRatings/access";
import type { TeamRatingsView } from "@/lib/courses/workRatings/model";
import { loadTeamRatings } from "@/lib/courses/workRatings/readers";
import { facilitatesOnRun, ownerFactsFromSeat, writtenReviewRole, type ReviewerFacts } from "@/lib/courses/writtenAnswers/access";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { isLinkBoxResponse, isTaskResponse } from "@/lib/firestore/courseExercises";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { weekDocId, type CourseRunDoc } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { notAnsweredYetLine } from "../facilitatorPageWords";
import { NO_GROUP, toReadOrder, waitingSince } from "./grid";
import { readWorkWorld } from "./gridLoad";
import type { FactsOfPiece } from "./pieceFacts";
import { isHandedInKind, readingOf, readingStateOf, type PieceKind, type ReadingState, type WeekWord } from "./pieceState";
import { READING_STATE_LABEL, pieceLateWords, readCountWords, weekWordLabel } from "./pieceStateWords";
import { ownPointOuts, readMarksOf } from "./readMarks";
import type { PersonWeekView, ReadingPerson } from "./readingLoad";
import { namesOf } from "./reads";
import { ALL_GROUPS, NOT_IN_A_GROUP_YET } from "./words";
import {
  DESK_WORDS,
  askPieceLineWords,
  askedOnWords,
  doneWords,
  everybodyReadWords,
  groupWithWords,
  othersSeeWords,
  otherWeekWords,
  ratedWords,
  reportFoldWords,
  sentLineWords,
  taskHeadingWords,
} from "./deskWords";

/**
 * THE READING VIEW OF ONE PERSON'S WEEK ON A COURSE OF A PER-COURSE TERM
 * (the desk), read on the server over what the reading view's one loader
 * has already read (`readPersonWeek`), through either door, each having asked
 * its own gate: the programme's side (`loadPersonCoursework`: an admin or the
 * course's lead) and the group's side (`loadGroupPersonWeek`: the group's live
 * facilitators, the lead and admins, then `reviewableIn` for the person). A
 * course of a combined form keeps today's reading view, and is never read
 * here (`deskRunOf` answers false for it).
 *
 * WHAT IS READ, beyond what the door read: everybody's weeks on the run
 * (`readWorkWorld`, the Coursework grid's own reader, so the two never
 * disagree about a word), for the people the door lists; the reader's own
 * rating of each person already read (`loadTeamRatings`, the reading pages'
 * reader, only for a reader `mayRateWorkOf` admits on that person); the
 * names of whoever asked for a piece again; for the ask's preview, the
 * person's and the reader's accounts (the reader's name as the person reads
 * it) and the course's lead; for the lead and admins alone, what the
 * facilitators noted about the person that week (`forLeadOrAdmin`,
 * `notesAbout`, never read by hand).
 *
 * WHAT EACH READER IS HANDED (`deskFieldsFor` names it, and
 * `tests/course-reading-desk.test.mjs` holds it both ways):
 *  - THE LIST of who is left in the chosen group that week, under To read
 *    (a new version first, then whoever has waited longest: `toReadOrder`,
 *    the grid's own rule), Asked again and Read; beside each name its group
 *    and one word of its week, or for a reader who rates, their OWN rating.
 *    Only people this reader acts on (`writtenReviewRole`), named by the
 *    door's own rule: somebody asked to accept their group and not answered
 *    is never listed to a facilitator, only counted.
 *  - THE MIDDLE: the week as `readPersonWeek` handed it, and each task and
 *    link box of it, read from the person's own rows: a task's words and link
 *    once it is finished, a link box's link while it holds one.
 *  - THE PANEL, for a reader who acts on the person's work and is not the
 *    person: feedback, pointing a piece out, asking for it again (only for a
 *    reader `mayAskAgain` admits), Save and next; a rating and the team's
 *    note only for a reader the ratings' gate admits (the loader's `team`);
 *    the facilitators' notes for the lead and admins alone; Claude and
 *    Pangram for an admin alone (`readPersonWeek` hands them to nobody else).
 *
 * Nothing here writes, and nothing marks anything read: a piece is read when
 * somebody presses Save and next (the read marks' route).
 */

/** Whether a run is one an intake of a per-course term names: the desk is drawn for it, today's reading view for anything else. */
export async function deskRunOf(db: Firestore, runId: string): Promise<boolean> {
  return runNamedByIntake(db, runId);
}

/** One person on the list. */
export type DeskListLine = {
  uid: string;
  name: string;
  /** Their group, or null in no group. */
  group: string | null;
  /** One word: Late, Changed, New version in, Asked again, or the reader's own "Rated 7" / "Not rated"; null for none. */
  word: string | null;
  href: string;
  current: boolean;
};

export type DeskListSection = { key: "to-read" | "asked-again" | "read"; title: string; people: DeskListLine[] };

/** One task of the week, as the middle draws it. */
export type DeskTask = {
  id: string;
  heading: string;
  question: string;
  /** "Done Tue 3 Nov, late"; null while it is not finished. */
  done: string | null;
  /** Its short answer and link, only once it is finished. */
  text: string;
  link: { label: string; url: string } | null;
  state: string;
};

/** One link box of the week. */
export type DeskLinkBox = { id: string; label: string; hint: string; url: string | null; state: string };

/** One piece the panel acts on: what Save and next marks, and what may be asked for again. */
export type DeskPiece = { id: string; kind: PieceKind; title: string; version: string | null; markable: boolean; state: ReadingState };

export type DeskAsk = {
  /** The pieces that can be asked for again now, the written answer first. */
  pieces: Array<{ id: string; kind: PieceKind; title: string; version: string | null; line: string }>;
  /** The reader as the person reads their name; null with none on record. */
  asker: { name: string; firstName: string } | null;
  part: AskerRole;
  ownWork: boolean;
  /** For a facilitator's own work, every lead of the course who stands, the lead first (`leadNameForThePerson`, as the ask's email reads them); null otherwise. */
  leadName: LeadNames;
  /** "Odile sees it in Thursday group’s coursework.", or "". */
  others: string;
  /** The first and last London day a new version can be wanted by. */
  from: string;
  to: string;
};

export type DeskPanel = {
  /** A rating and the team's note: a reader the ratings' gate admits, on an answer they may read. */
  team: TeamRatingsView | null;
  feedback: { on: { kind: "writtenAnswer"; itemId: string } | { kind: "week" }; own: StaffFeedbackCard | null } | null;
  /** The one piece "Point out to the team" is about: the written answer, else the first piece handed in. */
  pointOut: { pieceId: string; value: "standout" | "needs-a-hand" | null } | null;
  ask: DeskAsk | null;
  /** Every piece drawn in full, with the version drawn, for the read marks. */
  read: Array<{ id: string; version: string | null }>;
  /** Claude and Pangram, folded: an admin's alone. */
  checks: boolean;
  /** "Ike’s week 5 report". */
  reportTitle: string;
  /** What the facilitators noted about the person that week: the lead's and admins' alone; null for everybody else. */
  notes: Array<{ line: string; note: string }> | null;
};

export type DeskView = {
  week: PersonWeekView;
  list: {
    sections: DeskListSection[];
    /** "1 more has been asked and hasn’t answered yet.", or "". */
    notAnsweredYet: string;
    /** The group the list is of, for the phone's head. */
    groupLabel: string;
    left: number;
    /**
     * What the last press of the list says: "That’s everybody in {group} for week {n}.", only
     * when nobody else in the list is left to read and the list is of one group; null otherwise.
     */
    everybodyRead: string | null;
  };
  menu: { chosen: string; options: Array<{ value: string; label: string; href: string }> } | null;
  progress: { read: number; of: number; line: string };
  head: { groupWith: string | null; chip: string | null; late: boolean; sentLine: string };
  pieces: DeskPiece[];
  tasks: DeskTask[];
  linkBoxes: DeskLinkBox[];
  /** "Asked again on Tue 3 Nov by Odile Marsh", by piece. */
  asked: Record<string, string[]>;
  otherWeeks: Array<{ label: string; href: string }>;
  panel: DeskPanel | null;
  /**
   * The people before and after this one in the list (J and K), and the one Save and next opens: the next
   * person in the list who still has something to read (`hasSomethingToRead`), looking on from this one and
   * then from the top; with nobody left, nobody, and the press then says the list's end where it is said
   * (`list.everybodyRead`).
   */
  nav: { previous: string | null; next: string | null; afterSave: string | null };
};

/** The panel's fields a reader is handed (every one not null or false), sorted: what the tests hold both ways for each reader. */
export function deskFieldsFor(desk: Pick<DeskView, "panel">): string[] {
  const panel = (desk.panel ?? {}) as Record<string, unknown>;
  return Object.keys(panel)
    .filter((key) => panel[key] !== null && panel[key] !== false && panel[key] !== undefined)
    .sort();
}

type Raw = Record<string, unknown>;

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readingHref(base: string, uid: string, weekNumber: number, group: string | null): string {
  const query = new URLSearchParams({ week: String(weekNumber) });
  if (group !== null) query.set("group", group);
  return `${base}/${encodeURIComponent(uid)}?${query.toString()}`;
}

const SECTION_OF: Partial<Record<WeekWord, DeskListSection["key"]>> = {
  sent: "to-read",
  late: "to-read",
  changed: "to-read",
  "new-version": "to-read",
  "asked-again": "asked-again",
  read: "read",
};

/** The word beside a name in To read and Asked again: never Sent, which is what To read already says. */
function listWord(word: WeekWord): string | null {
  return word === "sent" || word === "read" ? null : weekWordLabel(word);
}

/**
 * WHETHER A PERSON'S WEEK HAS SOMETHING TO READ, by its one word: the one
 * rule the list's count of who is left, its end line and where Save and next
 * goes all ask. Somebody asked for a piece again who has sent nothing new
 * since (Asked again) has nothing to read; once they send something new
 * (New version in) they have.
 */
export function hasSomethingToRead(word: WeekWord | null): boolean {
  return word !== null && readingOf(word) === "to-read";
}

export type DeskInput = {
  view: PersonWeekView;
  run: CourseRunDoc;
  groups: readonly CourseGroupDoc[];
  seats: ReadonlyMap<string, CourseEnrolmentDoc>;
  facts: ReviewerFacts;
  /** Everybody the door would let this reader open, each as the reading view reads them. */
  people: readonly ReadingPerson[];
  /** The door's path before a person (".../coursework"). */
  base: string;
  /** The programme's side: the group chosen ("all", a live group's id, or `NO_GROUP`), with a menu. The group's side: null, its own group. */
  chosen: string | null;
  /** Asked to accept the group and not answered, for a reader who is not staff: counted under the list. */
  notAnsweredYet: number;
  now?: Date;
};

/** THE DESK (see the module comment). */
export async function loadDesk(db: Firestore, actor: SessionUser, input: DeskInput): Promise<DeskView> {
  const { view, run, groups, seats, facts } = input;
  const now = input.now ?? new Date();
  const n = view.weekNumber;
  const uid = view.person.uid;
  const weekId = weekDocId(n);

  // Who this reader acts on: the gate every reading page and every route behind the panel asks.
  const ownerOf = (who: string) => ownerFactsFromSeat(who, seats.get(who) ?? null, groups, facts);
  const mayRead = (who: string) => {
    const owner = ownerOf(who);
    return owner !== null && writtenReviewRole(actor, facts, owner, groups).mayReview;
  };
  const chosen = input.chosen;
  const inChoice = (person: ReadingPerson) =>
    chosen === null || chosen === "all" || (chosen === NO_GROUP ? person.groupId === null : person.groupId === chosen);
  const listed = input.people.filter((person) => person.uid !== actor.uid && inChoice(person) && mayRead(person.uid));
  const drawn = input.people.find((person) => person.uid === uid) ?? null;
  const actsOn = drawn !== null && !view.self && mayRead(uid);
  const everybody = [...listed, ...(drawn && !listed.some((person) => person.uid === uid) ? [drawn] : [])];

  const staffBoxes = boxesReaderForStaff(facts) !== null;
  const world = await readWorkWorld(db, {
    run,
    groups,
    seats,
    reviewer: facts,
    people: everybody.map((person) => ({ ...person, mayRead: person.uid === uid ? actsOn : true })),
    now,
    // The person drawn: their boxes as the loader read them for this reader; everybody else as staff read them.
    boxesRead: (who) => (who === uid ? view.week.boxes !== null : staffBoxes),
  });
  const wordOf = (who: string) => world.words.get(who)?.get(n) ?? null;
  const groupName = (id: string | null) => (id ? (groups.find((group) => group.id === id)?.name.trim() || "Untitled group") : null);

  // ---- The list ---------------------------------------------------------------
  const raters = readsWorkRatings(facts);
  const readPeople = listed.filter((person) => wordOf(person.uid) === "read");
  const ratings = new Map<string, number | null>();
  if (raters) {
    await Promise.all(
      readPeople.map(async (person) => {
        const owner = ownerOf(person.uid);
        const answer = (world.facts.get(person.uid)?.get(n) ?? []).find((piece) => piece.kind === "answer");
        if (!owner || !answer || !mayRateWorkOf(actor, facts, owner, groups)) return;
        const team = await loadTeamRatings(db, { runId: run.id, uid: person.uid, weekId, itemId: answer.id, viewer: { uid: actor.uid, role: workRatingRoleOf(facts) }, answer: null });
        ratings.set(person.uid, team.mine?.rating ?? null);
      }),
    );
  }
  const href = (who: string, weekNumber = n) => readingHref(input.base, who, weekNumber, chosen !== null && chosen !== "all" ? chosen : null);
  const line = (person: ReadingPerson): DeskListLine => {
    const word = wordOf(person.uid);
    const rated = ratings.has(person.uid) ? ratings.get(person.uid) : undefined;
    return {
      uid: person.uid,
      name: person.name,
      group: groupName(person.groupId),
      word: word === "read" ? (rated === undefined ? null : rated === null ? DESK_WORDS.notRated : ratedWords(rated)) : word ? listWord(word) : null,
      href: href(person.uid),
      current: person.uid === uid,
    };
  };
  const byName = (a: ReadingPerson, b: ReadingPerson) => a.name.localeCompare(b.name, "en-GB", { sensitivity: "base" }) || a.uid.localeCompare(b.uid);
  const inSection = (key: DeskListSection["key"]) => listed.filter((person) => {
    const word = wordOf(person.uid);
    return word !== null && SECTION_OF[word] === key;
  });
  const toRead = toReadOrder(
    inSection("to-read").map((person) => ({
      person,
      uid: person.uid,
      name: person.name,
      newVersion: wordOf(person.uid) === "new-version",
      since: waitingSince(world.facts.get(person.uid)?.get(n) ?? []),
    })),
  ).map((entry) => entry.person);
  const sections: DeskListSection[] = [
    { key: "to-read" as const, title: DESK_WORDS.toRead, people: toRead.map(line) },
    { key: "asked-again" as const, title: DESK_WORDS.askedAgain, people: inSection("asked-again").sort(byName).map(line) },
    { key: "read" as const, title: DESK_WORDS.read, people: inSection("read").sort(byName).map(line) },
  ].filter((section) => section.people.length > 0);
  const flat = sections.flatMap((section) => section.people);
  const at = flat.findIndex((person) => person.uid === uid);
  const nav = {
    previous: at > 0 ? flat[at - 1].href : null,
    next: at >= 0 ? (flat[at + 1]?.href ?? null) : (flat[0]?.href ?? null),
  };
  const counts = listed.map((person) => wordOf(person.uid));
  const read = counts.filter((word) => word !== null && readingOf(word) === "read").length;
  const left = counts.filter(hasSomethingToRead).length;
  const groupLabel = chosen === null ? (groupName(drawn?.groupId ?? null) ?? view.person.groupName ?? ALL_GROUPS) : chosen === "all" ? ALL_GROUPS : chosen === NO_GROUP ? NOT_IN_A_GROUP_YET : (groupName(chosen) ?? ALL_GROUPS);
  // The list's end is said only when the press on this person leaves nobody in it to read, and only of one group:
  // never "All groups" or those in no group, and never while somebody above is still to read.
  const oneGroup = chosen === null ? (groupName(drawn?.groupId ?? null) ?? view.person.groupName) : chosen === "all" || chosen === NO_GROUP ? null : groupName(chosen);
  const othersLeft = listed.filter((person) => person.uid !== uid && hasSomethingToRead(wordOf(person.uid))).length;
  const everybodyRead = othersLeft === 0 && oneGroup ? everybodyReadWords(oneGroup, n) : null;
  // Save and next opens the next person in the list who still has something to read, looking on from this
  // person and then from the top, so somebody skipped above is reached; never somebody already read or asked
  // again with nothing new, who stay in the list to open by their name. With nobody left, nobody: the press
  // then says the list's end where it is said (the same rule as `othersLeft`, so the two always agree).
  const waiting = (person: DeskListLine) => person.uid !== uid && hasSomethingToRead(wordOf(person.uid));
  const afterSave = [...flat.slice(at + 1), ...flat.slice(0, Math.max(at, 0))].find(waiting)?.href ?? null;

  // ---- The menu of groups: the programme's side alone -----------------------
  const menu =
    chosen === null
      ? null
      : {
          chosen,
          options: [
            { value: "all", label: ALL_GROUPS },
            ...groups.map((group) => ({ value: group.id, label: group.name.trim() || "Untitled group" })),
            ...(input.people.some((person) => person.groupId === null) ? [{ value: NO_GROUP, label: NOT_IN_A_GROUP_YET }] : []),
          ].map((option) => ({ ...option, href: readingHref(input.base, uid, n, option.value === "all" ? null : option.value) })),
        };

  // ---- The middle -----------------------------------------------------------
  const pieces: FactsOfPiece[] = world.facts.get(uid)?.get(n) ?? [];
  const factsOf = (id: string) => pieces.find((piece) => piece.id === id) ?? null;
  const copy = drawn ? world.weekOf(readsGroupIdFor(drawn, n), n) : null;
  const stateLabel = (id: string) => {
    const piece = factsOf(id);
    return piece ? READING_STATE_LABEL[readingStateOf(piece.piece, piece.ask)] : "";
  };
  const tasks: DeskTask[] = copy
    ? weekTaskBlocks(copy).map(({ block }) => {
        const piece = factsOf(block.id);
        const row = world.rowOf(uid, n, block.id);
        const finished = piece?.piece.handedInAt ?? null;
        const own = finished && row && isTaskResponse(row) ? row : null;
        const url = own ? str(own.linkUrl).trim() : "";
        return {
          id: block.id,
          heading: taskHeadingWords(block.title),
          question: block.question,
          done: finished && piece ? doneWords(finished, pieceLateWords(piece.piece) !== null) : null,
          text: own ? str(own.text) : "",
          link: url ? { label: block.linkLabel, url } : null,
          state: stateLabel(block.id),
        };
      })
    : [];
  const linkBoxes: DeskLinkBox[] = copy
    ? weekLinkBoxes(copy).map(({ block }) => {
        const row = world.rowOf(uid, n, block.id);
        const holds = factsOf(block.id)?.piece.handedInAt != null && row !== null && isLinkBoxResponse(row);
        return { id: block.id, label: block.label, hint: block.hint, url: holds ? str(row?.linkUrl).trim() || null : null, state: stateLabel(block.id) };
      })
    : [];

  // ---- The head -------------------------------------------------------------
  const word = wordOf(uid);
  const answerFacts = pieces.find((piece) => piece.kind === "answer") ?? null;
  const lateBy = answerFacts ? pieceLateWords(answerFacts.piece) : (pieces.map((piece) => pieceLateWords(piece.piece)).find((words) => words !== null) ?? null);
  const groupOfPerson = view.person.groupName && drawn?.groupId ? (groups.find((group) => group.id === drawn.groupId) ?? null) : null;
  const facilitatorUids = (groupOfPerson?.facilitatorUids ?? []).filter((each) => each && each !== uid);
  const record = actsOn ? world.recordOf(uid, n) : null;
  const asks = readAsks(record);
  const askerUids = [...asks.values()].flatMap((list) => list.map((ask) => ask.byUid)).filter(Boolean);
  const staffNames = await namesOf(db, [...facilitatorUids, ...askerUids], actor);
  const answer = view.week.answer;
  // "{group} met on {day} at {time}." only of a session that has started and was not cancelled.
  const due = view.due.by === "session" && view.due.at !== null && view.due.at.getTime() <= now.getTime() ? view.due.at : null;
  const head = {
    groupWith: view.person.groupName ? groupWithWords(view.person.groupName, facilitatorUids.map((each) => staffNames.get(each) ?? "NAISI member")) : null,
    chip: word === "late" ? lateBy : word ? weekWordLabel(word) : null,
    late: word === "late",
    sentLine: sentLineWords({ sentAt: answer ? (answer.lastSentAt ?? answer.sentAt) : null, group: view.person.groupName, metAt: due, ticked: view.week.ticked, of: view.week.sources.length }),
  };
  const asked: Record<string, string[]> = {};
  for (const [pieceId, list] of asks) asked[pieceId] = list.map((ask) => askedOnWords(ask.at, staffNames.get(ask.byUid) ?? "Somebody on the team"));

  // ---- Their other weeks ------------------------------------------------------
  const otherWeeks = world.columns
    .filter((column) => column.weekNumber !== n)
    .flatMap((column) => {
      const other = world.words.get(uid)?.get(column.weekNumber) ?? null;
      const reached = world.reached.get(uid) ?? 0;
      if (other === null || (other === "not-started" && reached < column.weekNumber)) return [];
      return [{ label: otherWeekWords(column.weekNumber, weekWordLabel(other)), href: href(uid, column.weekNumber) }];
    });

  // ---- The panel ------------------------------------------------------------
  let panel: DeskPanel | null = null;
  if (actsOn) {
    const owner = ownerOf(uid);
    const feedback = view.answerFeedback && answer && (view.answerFeedback.open || view.answerFeedback.own)
      ? { on: { kind: "writtenAnswer" as const, itemId: answer.id }, own: view.answerFeedback.own }
      : view.week.feedback && (view.week.feedback.open || view.week.feedback.own)
        ? { on: { kind: "week" as const }, own: view.week.feedback.own }
        : null;
    const pointAt = answerFacts?.piece.handedInAt ? answerFacts : (pieces.find((piece) => isHandedInKind(piece.kind) && piece.piece.handedInAt !== null) ?? null);
    const own = record ? ownPointOuts(readMarksOf(record), actor.uid) : new Map();
    const may = owner ? mayAskAgain(actor, facts, owner, groups) : null;
    const askable = pieces
      .filter((piece) => isHandedInKind(piece.kind) && piece.markable && piece.piece.handedInAt !== null)
      .filter((piece) => {
        const list: AskEntry[] = asks.get(piece.id) ?? [];
        const latest = list[list.length - 1] ?? null;
        return list.length < ASK_LIMITS.perPiece && !(latest && askIsOpen(latest, piece.piece.handedInAt));
      })
      .sort((a, b) => Number(b.kind === "answer") - Number(a.kind === "answer"));
    let ask: DeskAsk | null = null;
    if (may && askable.length > 0) {
      const ownWork = facilitatesOnRun(uid, groups);
      const [accounts, leadName] = await Promise.all([db.getAll(db.collection("users").doc(uid), db.collection("users").doc(actor.uid)), ownWork ? leadNameForThePerson(db, run.id) : Promise.resolve(null)]);
      const personData = accounts[0]?.exists ? ((accounts[0].data() ?? {}) as Raw) : {};
      const readerData = accounts[1]?.exists ? ((accounts[1].data() ?? {}) as Raw) : null;
      const askerName = readerData ? nameForViewer({ role: str(personData.role) || null }, accountNamesOf(readerData), "") : "";
      const others = ownWork ? [] : facilitatorUids.filter((each) => each !== actor.uid).map((each) => (staffNames.get(each) ?? "").split(/\s+/)[0]).filter(Boolean);
      const today = londonDateKey(now);
      ask = {
        pieces: askable.map((piece) => ({ id: piece.id, kind: piece.kind, title: piece.title, version: piece.version, line: askPieceLineWords(piece.kind, piece.title) })),
        asker: askerName ? { name: askerName, firstName: askerName.split(/\s+/)[0] } : null,
        part: may.byRole,
        ownWork,
        leadName,
        others: view.person.groupName ? othersSeeWords(others, view.person.groupName) : "",
        from: addDaysToKey(today, 1),
        to: addDaysToKey(today, ASK_LIMITS.daysAhead),
      };
    }
    let notes: DeskPanel["notes"] = null;
    if (facts.isAdmin || facts.isLead) {
      const reader = await forLeadOrAdmin(db, actor, run.id);
      if (reader) {
        const about = await notesAbout(reader, run.id, uid);
        notes = about.notes
          .filter((each) => each.weekNumber === n)
          .map((each) => ({ line: `${each.writerName}: ${noteKindsOf(each).map((kind) => NOTE_WORDS[kind]).join(", ")}`, note: each.note }));
      }
    }
    const reportNames = facts.isAdmin || facts.isLead ? facilitatorUids : [actor.uid];
    const reportFirst = await namesOf(db, reportNames, actor);
    panel = {
      team: view.team,
      feedback,
      pointOut: pointAt ? { pieceId: pointAt.id, value: own.get(pointAt.id) ?? null } : null,
      ask,
      read: pieces.filter((piece) => piece.markable).map((piece) => ({ id: piece.id, version: piece.version })),
      checks: facts.isAdmin && (view.pangram !== null || view.draftGrade !== null || view.draftGradeWaits !== null),
      reportTitle: reportFoldWords(reportNames.map((each) => (reportFirst.get(each) ?? "").split(/\s+/)[0]).filter(Boolean), n),
      notes,
    };
  }

  return {
    week: view,
    list: { sections, notAnsweredYet: notAnsweredYetLine(input.notAnsweredYet), groupLabel, left, everybodyRead },
    menu,
    progress: { read, of: read + left, line: readCountWords(read, read + left) },
    head,
    pieces: pieces.map((piece) => ({ id: piece.id, kind: piece.kind, title: piece.title, version: piece.version, markable: piece.markable, state: readingStateOf(piece.piece, piece.ask) })),
    tasks,
    linkBoxes,
    asked,
    otherWeeks,
    panel,
    nav: { ...nav, afterSave },
  };
}
