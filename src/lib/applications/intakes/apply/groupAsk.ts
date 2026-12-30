import { parseVisitReason } from "@/lib/courses/visitRequest/model";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import { GROUP_ASK_MOST, type GroupAskDoc } from "@/lib/firestore/courseMemberRequests";
import { groupCountOf, groupSizeOf } from "../placing/size";
import { GROUP_ASK_REFUSAL } from "./groupAskWords";

/**
 * ASKING FOR A DIFFERENT GROUP: the rules the person's route, their page,
 * the staff who decide it and every reader of an ask share. Pure.
 *
 * WHO MAY ASK: somebody Send groups asked to accept their group, who has not
 * (`groupAnswerStateOf` "asked", in `./groupAnswer.ts`). Asking accepts
 * nothing and moves nothing, and emails nobody: it waits under Needs you on
 * the intake's Offers view for the intake's lead or an admin.
 *
 * AN ASK IS OPEN (`groupAskIsOpen`) while it is stored as waiting for a
 * decision AND the person still sits, asked and not answered, in the group
 * they asked from: an active learner's seat of theirs on the run, told, in
 * that group, asked by a day and not accepted. Nothing about when the seat
 * was told is asked: a "You’ve moved" from Send groups tells a seat again
 * without ending the question it asked about the group they are in.
 * EVERYTHING THAT ENDS AN ASK CLOSES IT IN ITS OWN WRITE, withdrawn, by
 * whoever ended it (`closeOwnAsk` in `./groupAskStore.ts`): their own accept
 * or decline; a staff move of the seat to another group (the People tab, the
 * allocation board, `openAskBeforeStaffMove`); taking them off, "they’ve
 * left" recorded by staff, their own leave, and a put back on the board
 * (`waitingAsksIn`); the lead's Move and Write back decide it instead. So an
 * ask stored as waiting that fails the test above (a seat ended or moved by
 * something older than this rule) simply reads closed: no reader closes it,
 * and the next writer of that seat that could bring it back closes it first.
 * Every reader asks this one function: the person's page and their route
 * (and so "You’ve already asked."), the card, the Group pill, the line under
 * Needs you, the decision's own transaction, and "Remind everyone".
 *
 * PLACES LEFT (`groupPlacesLeft`): the group's size less the people who hold
 * a place in it, the placing board's count and size (`groupCountOf`,
 * `groupSizeOf`). Counts only, never a name. A group at or past its size can
 * still be ticked and asked for: capacity warns, never blocks. An open offer
 * naming a group is one more place taken here.
 */

/** What the person sends: the groups they could make (at least one), and an optional line. */
export type GroupAskPress = { tickedGroupIds: string[]; words: string };

function isGroupRef(value: unknown): value is string {
  return typeof value === "string" && value !== "" && value.length <= 200 && !value.includes("/") && value === value.trim();
}

/** The body `{ tickedGroupIds, words? }`, read whole before anything else is: any other field refuses it. */
export function parseGroupAskBody(raw: unknown): { ok: true; value: GroupAskPress } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: GROUP_ASK_REFUSAL.body };
  const body = raw as Record<string, unknown>;
  for (const key of Object.keys(body)) if (key !== "tickedGroupIds" && key !== "words") return { ok: false, error: GROUP_ASK_REFUSAL.body };
  const ids = body.tickedGroupIds;
  if (ids === undefined || (Array.isArray(ids) && ids.length === 0)) return { ok: false, error: GROUP_ASK_REFUSAL.tickOne };
  if (!Array.isArray(ids) || ids.length > GROUP_ASK_MOST || !ids.every(isGroupRef)) return { ok: false, error: GROUP_ASK_REFUSAL.notOffered };
  // The line they may add, held as a request's own words are: one line, capped, no link.
  const words = parseVisitReason(body.words);
  if (!words.ok) return words;
  return { ok: true, value: { tickedGroupIds: [...new Set(ids)], words: words.value } };
}

/**
 * The person's seat on the run, as much as an ask's standing reads, with `asked`: whether Send groups asked them to
 * accept their group and they have not (`groupAnswerAsked`, asked by the caller, which reads the seat).
 */
export type GroupAskSeat = Pick<CourseEnrolmentDoc, "uid" | "runId" | "role" | "status" | "groupId"> & { asked: boolean };

/** Whether this ask is open: stored as waiting, and its person is still asked about the group they asked from, on an active seat (see the note at the top). */
export function groupAskIsOpen(ask: Pick<GroupAskDoc, "status" | "runId" | "subjectUid" | "groupId">, seat: GroupAskSeat | null): boolean {
  if (ask.status !== "waiting" || !seat) return false;
  if (seat.uid !== ask.subjectUid || seat.runId !== ask.runId || seat.role !== "learner" || seat.status !== "active") return false;
  return seat.groupId === ask.groupId && seat.asked;
}

/**
 * A group's places left on the placing board's count and size, less the open offers that name it
 * (`openOffersByGroup`): below one is full, and can still be asked for or offered.
 */
export function groupPlacesLeft(group: { capacity: number | null; memberCount: number }, peoplePerGroup: number | null, openOffers = 0): number {
  return groupSizeOf(group, peoplePerGroup) - groupCountOf({ memberCount: group.memberCount }) - Math.max(0, openOffers);
}
