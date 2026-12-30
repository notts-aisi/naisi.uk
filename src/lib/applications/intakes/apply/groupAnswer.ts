import type { GroupCampus } from "@/lib/courses/campus";
import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import type { PlacementWhere } from "@/lib/courses/placementEmail";
import type { CourseEnrolmentDoc } from "@/lib/firestore/courseEnrolments";
import type { IntakeApplicationDoc } from "./model";
import { NOT_AN_ANSWER, holdsAPlace } from "./replyRules";

/**
 * A PERSON'S ANSWER TO THEIR GROUP: whether their own seat asks one, and what
 * their own page shows of the group. Pure, so the page's reader, the route
 * that records the answer, the reply that gives the place back and the tests
 * ask one rule.
 *
 * ## Who is asked
 *
 * Send groups asks somebody to accept their group (the group email that takes
 * an answer, `src/lib/courses/sendGroups/`) when they accepted an offer that
 * named no group. Their seat then carries the day to answer by
 * (`groupReplyBy`) beside the told stamp, and once they accept, when and
 * which group (`groupAcceptedAt`, `groupAcceptedGroupId`). So, from their own
 * application and their own learner's seat on the intake's run:
 *
 *  - "asked": an offer said yes to and still held, a seat that is active, in
 *    a group, told, asked by a day and not answered;
 *  - "accepted": an active seat in a group, told, whose owner has accepted
 *    their group, whether or not it holds a day to answer by (a yes that
 *    seated them may have asked none). A move by staff after they accepted
 *    leaves it accepted: they are not asked again;
 *  - null for everybody else: no seat, a seat nobody has told, a place given
 *    back or ended, a seat left or taken off, a place given by hand or an
 *    invitation (neither is ever asked), a seat told with no question.
 *
 * A move by staff while they are asked leaves them asked about the group
 * they are in NOW: the page shows that group, and the answer is about it.
 */

export type GroupAnswerState = "asked" | "accepted";

/**
 * The person's own learner's seat, as much of it as this reads, with `told`: whether Send groups has told its owner
 * their group (`placementIsTold`, asked by the caller, which reads the seat).
 */
export type GroupAnswerSeat = Pick<CourseEnrolmentDoc, "role" | "status" | "groupId" | "groupReplyBy" | "groupAcceptedAt"> & { told: boolean };

/** The person's own application, as much of it as this reads. */
export type GroupAnswerApplication = Pick<IntakeApplicationDoc, "via" | "result" | "reply"> & {
  placeEnded?: IntakeApplicationDoc["placeEnded"];
};

/** Where their answer to their group stands, or null when nothing asks one of them (see the note at the top). */
export function groupAnswerStateOf(application: GroupAnswerApplication | null, seat: GroupAnswerSeat | null): GroupAnswerState | null {
  if (!application || !seat) return null;
  // Only an offer they said yes to, and still hold, is ever asked about its group.
  if (application.via === "hand") return null;
  if (application.result?.outcome !== "accept" || application.reply?.answer !== "coming" || !holdsAPlace(application)) return null;
  if (seat.role !== "learner" || seat.status !== "active" || seat.groupId === null || !seat.told) return null;
  if (seat.groupAcceptedAt !== undefined) return "accepted";
  return seat.groupReplyBy === undefined ? null : "asked";
}

// ---------------------------------------------------------------------------
// What the page shows of the group
// ---------------------------------------------------------------------------

/**
 * THE GROUP'S BOX, as the person's own page draws it: its name, when it
 * meets each week ("Wednesdays, 2pm to 3:30pm"), where (the campus, with the room
 * under it, or "Online" and never a link), its facilitators' names (the
 * names they go by; empty leaves the row out), and the session it meets from
 * ("Wed 3 Mar"). Every field is a string already said: what leaves the server
 * is what is drawn.
 */
export type GroupBox = {
  name: string;
  when: string | null;
  campus: string | null;
  room: string | null;
  facilitators: string[];
  firstSession: string | null;
};

/** The group's answer on the page: where it stands, the group shown, the day to answer by and the day they accepted. */
export type GroupShown = {
  state: GroupAnswerState;
  /** The group the page shows, the one they are in now: accepting it sends this back, so a move since is caught. */
  groupId: string;
  box: GroupBox;
  /** "Thu 25 Feb": the day to answer by, while it is today or later and they have not answered, nor asked for a different group with the ask open. Nothing lapses after it. */
  replyBy: string | null;
  /** "{day}": the day they accepted their group, once they have. */
  acceptedOn: string | null;
  /**
   * While an ask of theirs for a different group is open: the day they asked ("{day}", or null with none on
   * record). The page then says so, with Accept and Decline quietly under it and no way to ask again. Null otherwise.
   */
  asking: { on: string | null } | null;
  /** Whether another group of the course still meets, so they may ask for a different one: the card offers that only then. */
  anotherGroup: boolean;
  /**
   * Once settled, how: they accepted this group ("accepting"), their yes to the offer that named it settled it
   * ("offer"), or a move to a group they asked for put them here ("moving"). Null while asked, and for somebody moved by staff after accepting another group: the page then says
   * nothing of an acceptance over a box they did not accept.
   */
  settledBy: "accepting" | "moving" | "offer" | null;
};

/** The box's word for a group that meets online, never with a link. */
export const ONLINE = "Online";

/**
 * Where the box says the group meets: the campus, with the room under it; an
 * online group "Online" alone. A room whose text is not printed (it reads as
 * a link) is left out, as the group email leaves it out.
 */
export function groupWhereOf(where: PlacementWhere | null, campus: GroupCampus | null): { campus: string | null; room: string | null } {
  if (campus === "online" || where?.kind === "online") return { campus: ONLINE, room: null };
  const room = where?.kind === "room" && where.room.trim() ? where.room.trim() : null;
  return { campus: campus ? CAMPUS_LABEL[campus] : null, room };
}

// ---------------------------------------------------------------------------
// The answer
// ---------------------------------------------------------------------------

export type ParsedGroupAnswer = { ok: true; groupId: string } | { ok: false; error: string };

/**
 * A request body as `{ answer: "accept", groupId }`: the one answer this takes, and the group the page showed (an id:
 * no "/", at most 200 characters). Checked before any document is read. Anything else is not an answer.
 */
export function parseGroupAnswerBody(raw: unknown): ParsedGroupAnswer {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: NOT_AN_ANSWER };
  const { answer, groupId } = raw as Record<string, unknown>;
  if (answer !== "accept") return { ok: false, error: NOT_AN_ANSWER };
  if (typeof groupId !== "string" || groupId.length === 0 || groupId.length > 200 || groupId.includes("/") || groupId !== groupId.trim()) {
    return { ok: false, error: NOT_AN_ANSWER };
  }
  return { ok: true, groupId };
}

// ---------------------------------------------------------------------------
// The addresses
// ---------------------------------------------------------------------------

const term = (termId: string) => encodeURIComponent(termId);
const intake = (intakeId: string) => encodeURIComponent(intakeId);

/**
 * THE PERSON'S OWN APPLICATION PAGE ON THE INTAKE, where the group email's
 * three buttons and its push lead (`groupAnswerPagePath` in
 * `src/lib/courses/sendGroups/answerEmail.ts` is this function), and the
 * root of every address of theirs below. ONE address in the code: a change
 * here changes the email the test to yourself is held to.
 */
export function ownApplicationPath(termId: string, intakeId: string): string {
  return `/applications/${term(termId)}/${intake(intakeId)}`;
}

/**
 * "I’d like a different group": the page that asks which other groups they
 * could make, under their own page. ONE address, here, for the group card and
 * for an offer that names a group.
 */
export function groupAskHref(termId: string, intakeId: string): string {
  return `${ownApplicationPath(termId, intakeId)}/different-group`;
}

/** Where "Accept this group" posts, for a person asked about the group they were placed in. */
export function groupAnswerRoute(termId: string, intakeId: string): string {
  return `/api/admissions/forms/${term(termId)}/intakes/${intake(intakeId)}/application/group`;
}

/** Where "Send my ask" posts, on the page `groupAskHref` names. */
export function groupAskRoute(termId: string, intakeId: string): string {
  return `${groupAnswerRoute(termId, intakeId)}/ask`;
}

/** Where "Decline" posts "cannot" after the give-back question: the person's reply to their place. */
export function replyRoute(termId: string, intakeId: string): string {
  return `/api/admissions/forms/${term(termId)}/intakes/${intake(intakeId)}/application/reply`;
}
