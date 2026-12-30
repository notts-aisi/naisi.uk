import "server-only";
import { FieldValue, type DocumentReference, type Firestore, type Transaction } from "firebase-admin/firestore";
import { meetingFromOf } from "@/lib/courses/sessions";
import { placementWhere } from "@/lib/courses/placementEmail";
import { groupAnswerWhen } from "@/lib/courses/sendGroups/answerEmail";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { formatRunStartShort } from "@/lib/courses/window";
import { normalizeCourseGroup, type CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseRunDoc } from "@/lib/firestore/courses";
import { readRunIn } from "../../handover/run";
import { isId } from "../../keys";
import { groupWhereOf } from "../apply/groupAnswer";
import type { OfferDays } from "../apply/offerDays";
import type { OfferGroup } from "../apply/outcome";
import { groupFactsOf } from "../byHand/groupFacts";
import { groupCountOf, groupSizeOf, openOffersByGroup } from "../placing/size";
import type { IntakeApplicationDoc } from "../apply/model";
import { groupHasNoFirstSession, groupNoLongerMeets, groupPlacesWords, offerGroupGoneNoChase, offerGroupLine } from "./model";
import { offerGroupSaid, type OfferGroupSaid } from "./words";

/**
 * A PLACE THAT NAMES A GROUP: which groups a decider may name, and the group
 * as the place keeps it when it is sent.
 *
 * A group may be named once the intake's run has one that still meets (one of
 * its groups, not closed), and MUST be once the day the intake's groups go out
 * has passed: from then on a place with no group is refused in the words that
 * already say so (`groupsDayGone`), and a place WITH one is never asked that
 * promise (it promises no day; it names the group). It is asked week 1, as
 * every first send is, and the group's first session, which its email names.
 *
 * What a send keeps (`OfferGroup`, on the send's entry and on the person's
 * own result): the group's id, its name, when it meets, where, and the London
 * day of its first session, as they are when it goes. Nothing on the group
 * itself changes: the place is held by being COUNTED (`openOffersByGroup`),
 * never by a seat, until the person's own yes seats them.
 */

/** The group a decider chose, read by id: one of the run's groups that still meets, or null. */
export function liveGroupOf(snap: { id: string; exists: boolean; data(): unknown }, runId: string): CourseGroupDoc | null {
  if (!snap.exists) return null;
  const group = normalizeCourseGroup(snap.id, (snap.data() ?? {}) as Record<string, unknown>);
  return group.runId === runId && !group.archived ? group : null;
}

/** The group, read in the caller's transaction. */
export async function readLiveGroupIn(tx: Transaction, db: Firestore, runId: string, groupId: string): Promise<CourseGroupDoc | null> {
  if (!isId(groupId)) return null;
  return liveGroupOf(await tx.get(db.collection("courseGroups").doc(groupId)), runId);
}

/**
 * The group as a place keeps it when it is sent now, or the sentence the send is refused with: a group with no weekly
 * day and time, or whose first session no calendar can date yet, has nothing for the email to name.
 */
export function offerGroupNow(run: CourseRunDoc, group: CourseGroupDoc, now: Date): { ok: true; group: OfferGroup } | { ok: false; error: string } {
  const name = groupFactsOf(group).name;
  const when = groupAnswerWhen(group.session);
  const from = meetingFromOf(run, group, now);
  if (!when || !from) return { ok: false, error: groupHasNoFirstSession(name) };
  const where = groupWhereOf(placementWhere(group.session, null), group.campus);
  return { ok: true, group: { id: group.id, name, when, campus: where.campus, room: where.room, firstSession: from.dateKey } };
}

/**
 * A CHASE OF A PLACE THAT NAMES A GROUP (Remind, Give more time, the email sent again) SAYS THE GROUP AS IT IS NOW:
 * the group read live by id in the chase's transaction, with its run, and drawn as a send would keep it now
 * (`offerGroupNow`), so a group whose day, time, room or campus changed since the offer is never described as it was.
 * Refused while the group has closed ("{group} no longer meets, so this offer can’t be sent again.") or its first
 * session cannot be dated. Reads only; the chase keeps what it said with `keepGroupOnSend`.
 */
export async function chaseGroupNow(
  tx: Transaction,
  db: Firestore,
  runId: string,
  kept: OfferGroup,
  now: Date,
): Promise<{ ok: true; group: OfferGroup } | { ok: false; error: string }> {
  const live = await readLiveGroupIn(tx, db, runId, kept.id);
  const run = live ? await readRunIn(tx, db, runId) : null;
  if (!live || !run) return { ok: false, error: offerGroupGoneNoChase(kept.name) };
  const drawn = offerGroupNow(run.run, live, now);
  return drawn.ok ? { ok: true, group: drawn.group } : { ok: false, error: drawn.error };
}

/** Whether two kept groups say the same thing. */
const sameGroup = (a: unknown, b: OfferGroup) =>
  Boolean(a) && typeof a === "object" && (Object.keys(b) as (keyof OfferGroup)[]).every((key) => (a as Record<string, unknown>)[key] === b[key]);

/**
 * Keeps the group a chase said on the SEND'S OWN ENTRY (`sent[index].group` of the decision, as stored), in the chase's
 * transaction after its reads, when it differs from what the entry kept: every later reader of the offer then reads
 * the group as it was last said. Whatever else the entry holds stays.
 */
export function keepGroupOnSend(tx: Transaction, decisionRef: DocumentReference, decisionRaw: Record<string, unknown>, index: number, group: OfferGroup): void {
  const list = Array.isArray(decisionRaw.sent) ? [...(decisionRaw.sent as unknown[])] : [];
  const entry = list[index];
  if (!entry || typeof entry !== "object" || sameGroup((entry as Record<string, unknown>).group, group)) return;
  list[index] = { ...(entry as Record<string, unknown>), group };
  tx.update(decisionRef, { sent: list, updatedAt: FieldValue.serverTimestamp() });
}

/** The refusal of a group named that does not meet (closed, gone, or another run's). */
export const notMeeting = (name: string | null) => groupNoLongerMeets(name ?? "");

/** The kept group as its email says it, its first session's day said in London. */
export function offerGroupLines(group: OfferGroup): OfferGroupSaid {
  return offerGroupSaid(group, formatRunStartShort(group.firstSession) ?? group.firstSession);
}

/** A civil date as the site says it, or "" for none. */
const said = (key: string | null | undefined): string => (key && isValidDateKey(key) ? (formatRunStartShort(key) ?? "") : "");

/**
 * THE DAYS A PLACE THAT NAMES A GROUP IS EMAILED WITH, wherever it goes: its first send, a reminder, more time and the
 * email sent again. When week 1 starts and the day to answer by ("" for none), no promised day (it names the group),
 * and the group as the place keeps it. The callers ask first what refuses it.
 */
export function groupOfferDays(group: OfferGroup, week1: string | null, replyBy: string | null): OfferDays {
  return { week1: said(week1), groupsBy: "", replyBy: said(replyBy), group: offerGroupLines(group) };
}

/** One group a decider may name, as the choice says it. */
export type OfferGroupChoice = {
  id: string;
  /** The group's name, as its email says it. */
  name: string;
  /** Its size: the intake's people in a group, else its own, else 15. */
  size: number;
  /** "{group} · {weekdays}, {start} to {end} · {campus}". */
  label: string;
  /** "{n} places left", "1 place left" or "{n} over": the group's size less its people and the open offers naming it. */
  places: string;
  /** Below zero once it is over: warns, never refuses. */
  left: number;
  /** The offer's confirm line: "Group: {group}, {weekdays} {start} to {end}, {campus}" (`offerGroupLine`). */
  line: string;
};

/**
 * The run's groups that still meet, in the order they are handed (the one order of groups, by when they meet), as the
 * decider's choice lists them, each with its places left: its size (the
 * intake's people in a group, else its own, else 15) less the people in it and every offer that names it and is not
 * answered yet (`openOffersByGroup`), the application being decided left out (it is the one being offered).
 */
export function offerGroupChoices(
  groups: readonly CourseGroupDoc[],
  applications: readonly Pick<IntakeApplicationDoc, "uid" | "result" | "reply" | "placeEnded">[],
  peoplePerGroup: number | null,
  exceptUid: string,
  /** Where each person holding an open offer is seated on the run (`seatsOfOpenOffers`): seated elsewhere, it counts nowhere. */
  seatedIn: ReadonlyMap<string, string>,
): OfferGroupChoice[] {
  const open = openOffersByGroup(applications.filter((app) => app.uid !== exceptUid), seatedIn);
  return groups
    .filter((group) => !group.archived)
    .map((group) => {
      const facts = groupFactsOf(group);
      const when = groupAnswerWhen(group.session);
      const size = groupSizeOf(group, peoplePerGroup);
      const left = size - groupCountOf({ memberCount: group.memberCount }) - (open.get(group.id) ?? 0);
      return {
        id: group.id,
        name: facts.name,
        size,
        label: [facts.name, when, facts.campus].filter(Boolean).join(" · "),
        places: groupPlacesWords(left),
        left,
        line: offerGroupLine({ name: facts.name, when: when ?? "", campus: facts.campus }),
      };
    });
}

/** A group's size and its places left with this offer in it, for the send's own count: below zero is over, which warns. */
export function placesLeftWithThis(
  group: CourseGroupDoc,
  applications: readonly Pick<IntakeApplicationDoc, "uid" | "result" | "reply" | "placeEnded">[],
  peoplePerGroup: number | null,
  exceptUid: string,
  /** As `offerGroupChoices` takes it, read in the send's own transaction. */
  seatedIn: ReadonlyMap<string, string>,
): { size: number; left: number } {
  const open = openOffersByGroup(applications.filter((app) => app.uid !== exceptUid), seatedIn);
  const size = groupSizeOf(group, peoplePerGroup);
  return { size, left: size - groupCountOf({ memberCount: group.memberCount }) - (open.get(group.id) ?? 0) - 1 };
}
