/**
 * WHAT SENDING AN INTAKE'S GROUPS MEETS, as its placing board works it out
 * (`placingBoardOf` in `./model.ts` fills `SendFacts` with the board's own
 * rules), so the foot, the button, the dialog and the press can never come
 * to different answers.
 *
 * ## What stops groups being sent
 *
 * Three things, and only these, each the foot's own clause:
 *
 *  - somebody holding a place who is in no group that still meets and is not
 *    held back (`heldNow`): "place or hold back the {n}";
 *  - a group that still meets, does not meet online and has no room
 *    (`needsARoom`): "give {group} a room";
 *  - a group that still meets with nobody holding a place sitting in it (a
 *    facilitator who holds no place does not fill it): "fill or remove
 *    {group}".
 *
 * `sendStops` is the one place they are read, by the board's foot and, on
 * the server, by the press (`src/lib/courses/sendGroups/intake.ts`).
 *
 * ## What only warns
 *
 * A group with no facilitator, somebody placed who can make only part of
 * their group's session, somebody placed none of whose time is in it, and
 * somebody placed where they said they cannot get to. Each is said in the
 * dialog, and none stops the press.
 *
 * Counts and names only: nothing here is a week.
 *
 * Pure, with no import.
 */

/** A group, as a sentence names it. */
export type SendGroupRef = { id: string; name: string };

/** A person, as a sentence names them. */
export type SendPersonRef = { uid: string; name: string };

/**
 * HOW SOMEBODY CAME TO HOLD THEIR PLACE, read off their own application on
 * the intake, for the one choice of the email that tells them their group
 * (`groupEmailFor` in `src/lib/courses/sendGroups/choose.ts`): an offer, an
 * invitation, a place given by hand, or nothing on file that says.
 * `namedGroup`: the offer named their group (their own yes then seated and
 * told them, so a group email never asks them about it). `saidYes`: they said yes to the offer or the invitation.
 */
export type SendPlace = { via: "offer" | "invitation" | "hand" | "none"; namedGroup: boolean; saidYes: boolean };

export type SendFacts = {
  /**
   * The people a press would tell their group: those placed and not told it
   * yet (less anybody whose offer is not answered), and those holding a place
   * still to place (not held back). The number on the button until the
   * press's own count is read.
   */
  holding: number;
  /** Placed in a group that still meets, whether or not they have answered their offer. */
  placed: number;
  /**
   * Placed in a group that still meets before they answered their offer: the
   * press leaves them out of what it owes and of its count until they say yes,
   * and tells them on the first press after.
   */
  unanswered: SendPersonRef[];
  /** Holding a place, in no group that still meets, and not held back. */
  notPlaced: SendPersonRef[];
  /**
   * Held back, each with whether they have no times on file (`noTimes`), and
   * with times, whether no group that still meets has a time they are free
   * for (`noGroupFits`), and, when some do, whether every one of those is at
   * a campus they said they cannot get to (`noneTheyCanGetTo`).
   */
  heldBack: (SendPersonRef & { noTimes: boolean; noGroupFits: boolean; noneTheyCanGetTo: boolean })[];
  /** How many groups still meet. */
  groups: number;
  /** One of them meets online. */
  online: boolean;
  /** Groups that still meet with nobody holding a place in them. */
  empty: SendGroupRef[];
  /** Groups that still meet, do not meet online and have no room. */
  noRoom: SendGroupRef[];
  /** Groups that still meet with no facilitator. */
  noFacilitator: SendGroupRef[];
  /** People placed who can make only part of their group's session, by how much they can make, in minutes. */
  partFit: { minutes: number; people: SendPersonRef[] }[];
  /** People placed none of whose time is in their group's session, with their group's name. */
  clashes: (SendPersonRef & { group: string })[];
  /** People placed where they said they cannot get to. */
  cannotGetThere: SendPersonRef[];
  /**
   * How each person placed in a group that still meets came to hold their
   * place (`SendPlace`), by uid: what the press hands the choice of their
   * email. Read off what the board already reads; never a second read.
   */
  places: ({ uid: string } & SendPlace)[];
  /**
   * The day the last press that asked anybody to accept their group asked
   * them to answer by, kept on the intake, while it is today or later in
   * London; null otherwise. The dialog opens with it.
   */
  groupReplyBy: string | null;
};

/** A group that still meets needs a room unless it meets online. */
export function needsARoom(group: { room: string; campus: string | null }): boolean {
  return group.campus !== "online" && !group.room.trim();
}

/** What stops groups being sent, as the foot's sentence names it. */
export type SendStops = { notPlaced: number; noRoom: string[]; empty: string[] };

/** The three things that stop groups being sent, read off the board's facts. */
export function sendStops(facts: Pick<SendFacts, "notPlaced" | "noRoom" | "empty">): SendStops {
  return {
    notPlaced: facts.notPlaced.length,
    noRoom: facts.noRoom.map((group) => group.name),
    empty: facts.empty.map((group) => group.name),
  };
}

/** Whether anything stops groups being sent. */
export function stopsSending(stops: SendStops): boolean {
  return stops.notPlaced > 0 || stops.noRoom.length > 0 || stops.empty.length > 0;
}
