import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { jobRunsNow } from "@/lib/applications/decisionDay/armed";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { exerciseResponseId } from "@/lib/firestore/courseExercises";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import { COURSE_WEEK_WORK_COLLECTION, courseWeekWorkId } from "@/lib/firestore/courseWeekWork";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { weekDocId } from "@/lib/firestore/courses";
import { accountNamesOf, nameForViewer } from "@/lib/names/staffName";
import { newVersionReadBy } from "../coursework/newVersionRead";
import { pieceFactsOf, weekPiecesOf } from "../coursework/pieceFacts";
import { isHandedInKind, readingStateOf } from "../coursework/pieceState";
import { cardNamesOf, readOwnFeedback } from "../feedback/readers";
import { ownCardOf } from "../feedback/model";
import { resolveWeekDoc } from "../groupResolve";
import { copyGroupIdFor } from "../weekCopy";
import { facilitatesOnRun } from "../writtenAnswers/access";
import { closesWithAnswer, closesWithLink, isBlockWeek, partsOf } from "../weekBlocks/model";
import { weekTaskBlocks } from "../weekBlocks/reader";
import { londonDateKey } from "../weekPlan";
import { ownSessionSource } from "../weekWork/own";
import { weekDueOf } from "../weekWork/sessionDue";
import { answerAsLastSent, readPieceFacts, versionAbout } from "../weekWork/versions";
import { askTheTeamAboutHref } from "../teamAsk/words";
import { askedAgainCardOf, type AskedAgainCardView, type VersionWords } from "./card";
import { leadNameForThePerson } from "./lead";
import { asksFactsOf, latestAskOf, readAsks, remindOnOf, type AskEntry } from "./model";
import { askForThePerson } from "./person";
import { ASKED_AGAIN_REMINDERS_JOB_ID } from "./reminder";

/**
 * THE PERSON'S OWN CARDS FOR PIECES ASKED FOR AGAIN, read on the server for
 * the reader alone, by their own uid: the week's page (FIRST, before the rest
 * of the week) and the course home (FIRST among the week's work).
 *
 * WHAT IS READ: the reader's own week records on the run (one by id for a
 * week's page; the run's for the course home, by two equalities), and for a
 * piece asked for again its own row by id, the person's copy of that week,
 * the asker's account for a name by the names rule for the reader, the
 * course's leads' names (`leadNameForThePerson`), the reader's own feedback on
 * the piece, and whether the reminders' job is running now. Of the team's
 * marks, ONE question, through the one door (`newVersionReadBy`): whether
 * the new version has been read, by whom and on which day. Nothing else of
 * the team's: no point-out, no rating, no note.
 *
 * WHAT IS HANDED ON: only what `askForThePerson` lists, as words
 * (`./card.ts`). A course of a combined form holds no ask, so it is handed
 * nothing.
 */

/** Records read for the course home: more weeks than any course has. */
const MAX_WEEKS = 60;

export type OwnCardsInput = {
  user: SessionUser;
  run: CourseRunDoc;
  groups: readonly CourseGroupDoc[];
  enrolment: CourseEnrolmentDoc | null;
  /** A week's page: that week alone, read state included. Null for the course home: every week, read state left out. */
  weekNumber: number | null;
  now: Date;
};

/**
 * The group whose copy of a week the reader reads, as their own write routes
 * and feedback find it: the group their place belonged to that week, else the
 * one group they facilitate; null for the run's own week.
 */
function copyGroupOf(enrolment: CourseEnrolmentDoc | null, liveGroups: readonly CourseGroupDoc[], uid: string, weekNumber: number): string | null {
  const placed =
    enrolment !== null && enrolment.role === "learner" && (enrolment.status === "active" || enrolment.status === "completed") && enrolment.groupId !== null && liveGroups.some((group) => group.id === enrolment.groupId)
      ? enrolment.groupId
      : null;
  const facilitated = liveGroups.filter((group) => group.facilitatorUids.includes(uid));
  const ownGroupId = placed ?? (facilitated.length === 1 ? facilitated[0].id : null);
  return placed && enrolment ? copyGroupIdFor(enrolment, weekNumber, ownGroupId) : ownGroupId;
}

function wordsOfBoxes(boxes: Record<string, string> | null, text: string): string {
  return boxes ? Object.values(boxes).filter((words) => words.trim()).join("\n\n") : text;
}

/** Every card the reader is owed on this run (see the module comment), oldest ask first. */
export async function askedAgainCardsFor(db: Firestore, input: OwnCardsInput): Promise<AskedAgainCardView[]> {
  const { user, run, now } = input;
  const records =
    input.weekNumber !== null
      ? [await db.collection(COURSE_WEEK_WORK_COLLECTION).doc(courseWeekWorkId(run.id, user.uid, weekDocId(input.weekNumber))).get()].filter((snap) => snap.exists)
      : (await db.collection(COURSE_WEEK_WORK_COLLECTION).where("uid", "==", user.uid).where("runId", "==", run.id).limit(MAX_WEEKS).get()).docs;
  const weeks = records
    .map((snap) => ({ data: (snap.data() ?? {}) as Record<string, unknown> }))
    .filter(({ data }) => data.uid === user.uid && data.runId === run.id && typeof data.weekId === "string")
    .map(({ data }) => ({ weekId: data.weekId as string, asks: readAsks(data) }))
    .filter(({ asks }) => asks.size > 0);
  if (weeks.length === 0) return [];

  const liveGroups = input.groups.filter((group) => !group.archived);
  const source = ownSessionSource(run, liveGroups, user.uid, input.enrolment);
  // A facilitator's own work, as who may ask decides it (`mayAskAgain`): read by the lead and the admins alone.
  const ownWork = facilitatesOnRun(user.uid, liveGroups);
  const [leadName, remindersRun] = await Promise.all([leadNameForThePerson(db, run.id, user.uid), jobRunsNow(db, ASKED_AGAIN_REMINDERS_JOB_ID, now)]);
  const askerNames = new Map<string, { name: string; firstName: string } | null>();
  const nameOf = async (uid: string) => {
    if (!uid) return null;
    if (!askerNames.has(uid)) {
      const snap = await db.collection("users").doc(uid).get();
      const name = snap.exists ? nameForViewer(user, accountNamesOf(snap.data() ?? {}), "") : "";
      askerNames.set(uid, name ? { name, firstName: name.split(/\s+/)[0] } : null);
    }
    return askerNames.get(uid) ?? null;
  };
  let feedback: Awaited<ReturnType<typeof readOwnFeedback>> | null = null;

  const cards: Array<{ at: number; card: AskedAgainCardView }> = [];
  for (const { weekId, asks } of weeks) {
    const weekNumber = Number(weekId.slice(1));
    const { week } = await resolveWeekDoc(db, run.id, copyGroupOf(input.enrolment, liveGroups, user.uid, weekNumber), weekId);
    if (!week || !isBlockWeek(week)) continue;
    const pieces = weekPiecesOf(week).filter((piece) => isHandedInKind(piece.kind) && latestAskOf(asks, piece.id) !== null);
    if (pieces.length === 0) continue;
    const rowSnaps = await db.getAll(...pieces.map((piece) => db.collection("courseExerciseResponses").doc(exerciseResponseId(run.id, user.uid, weekId, piece.id))));
    const rows = new Map(pieces.map((piece, index) => [piece.id, rowSnaps[index]?.exists ? ((rowSnaps[index].data() ?? {}) as Record<string, unknown>) : null]));
    const dueAt = weekDueOf(source, weekNumber).at;
    const facts = pieceFactsOf({ pieces, rows, owner: { runId: run.id, uid: user.uid }, dueAt, now, asks: asksFactsOf(asks) });
    const partOf = new Map(partsOf(week.blocks).flatMap((part) => part.blocks.map((child) => [child.id, part.id] as const)));
    // The week's tasks closed by a tick alone: handed in again, they have nothing to change and no versions to open.
    const tickAlone = new Set(weekTaskBlocks(week).filter(({ block }) => !closesWithLink(block.closes) && !closesWithAnswer(block.closes)).map(({ block }) => block.id));
    for (const piece of facts) {
      const ask = latestAskOf(asks, piece.id) as AskEntry;
      if (!isHandedInKind(piece.kind)) continue;
      const kind = piece.kind;
      const reading = readingStateOf(piece.piece, piece.ask);
      if (reading !== "asked-again" && reading !== "new-version") continue;
      const readBy =
        reading === "new-version"
          ? await newVersionReadBy(db, { runId: run.id, uid: user.uid, weekId, piece: { id: piece.id, kind }, ask: piece.ask, dueAt, viewer: user, now })
          : null;
      const state = reading === "asked-again" ? "asked" : readBy ? "read" : "new-version";
      // Read: on the week's page alone; gone from the course home.
      if (state === "read" && input.weekNumber === null) continue;
      const row = rows.get(piece.id) ?? null;
      const told = askForThePerson(ask, await nameOf(ask.byUid));
      const stored = row ? readPieceFacts(row) : null;
      const earlier: VersionWords | null =
        kind === "answer"
          ? (() => {
              const version = versionAbout(stored, ask.aboutSavedAt, null);
              return version ? { text: wordsOfBoxes(version.boxes, version.text), link: "", sentAt: version.sentAt } : null;
            })()
          : told.copy
            ? { text: kind === "task" ? told.copy.text : "", link: told.copy.linkUrl, sentAt: told.copy.handedInAt }
            : null;
      const latest: VersionWords | null = row
        ? kind === "answer"
          ? (() => {
              // The words as last sent, with that send's day: the version the team read, never words typed since and not sent.
              const sent = answerAsLastSent(stored);
              return sent ? { text: wordsOfBoxes(sent.boxes, sent.text), link: "", sentAt: sent.sentAt } : null;
            })()
          : { text: kind === "task" && typeof row.text === "string" ? row.text : "", link: typeof row.linkUrl === "string" ? row.linkUrl : "", sentAt: piece.piece.handedInAt }
        : null;
      let latestFeedback: { text: string; byName: string } | null = null;
      if (state === "read" && kind === "answer") {
        feedback ??= await readOwnFeedback(db, run.id, user.uid);
        const since = feedback
          .filter((each) => each.weekId === weekId && each.on.kind === "writtenAnswer" && each.on.itemId === piece.id && each.createdAt !== null && each.createdAt.getTime() > ask.at.getTime())
          .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))[0];
        if (since) {
          const card = ownCardOf(since, await cardNamesOf(db, [since.byUid]));
          if (card.text.trim()) latestFeedback = { text: card.text, byName: card.byName };
        }
      }
      const remindOn = remindOnOf(ask.wantedBy);
      const partId = partOf.get(piece.id);
      cards.push({
        at: ask.at.getTime(),
        card: askedAgainCardOf({
          pieceId: piece.id,
          kind,
          title: piece.title,
          weekNumber,
          href: `/learn/${encodeURIComponent(run.id)}/weeks/${weekNumber}${partId ? `#block-${encodeURIComponent(partId)}` : ""}`,
          state,
          ask: told,
          earlier,
          latest,
          newVersionAt: piece.piece.handedInAt,
          readBy,
          feedback: latestFeedback,
          leadName,
          ownWork,
          remind: remindersRun && ask.remindedAt === null && remindOn > londonDateKey(ask.at) && londonDateKey(now) <= remindOn,
          // The course rides along, so the message reaches its lead as well as the admins (`teamAsk/course.ts` decides again).
          askTheTeamHref: askTheTeamAboutHref(run.id),
          tickAlone: kind === "task" && tickAlone.has(piece.id),
        }),
      });
    }
  }
  return cards.sort((a, b) => a.at - b.at).map(({ card }) => card);
}
