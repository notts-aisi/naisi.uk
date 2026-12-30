/**
 * THE WORDS OF AN INTAKE'S OFFERS VIEW, for its deciders alone: the head, the
 * line under each name, the table's columns, filters and foot, and the
 * waiting list under it. Pure, so the loader, the screen and a test read the
 * same ones. Applicants never read any of them.
 *
 * The four pills' own words are beside their answers
 * (`./offerStands.ts`), never here.
 */

/** The four columns of pills, in their one order, with their headings. */
export const OFFER_COLUMNS = [
  { key: "review", label: "Course review" },
  { key: "decision", label: "Decision" },
  { key: "place", label: "Place" },
  { key: "group", label: "Group" },
] as const;

export type OfferColumn = (typeof OFFER_COLUMNS)[number]["key"];

export const OFFERS_WORDS = {
  title: "Where everybody stands",
  find: "Find a person",
  name: "Name",
  any: "Any",
  filters: "Filter by where they stand",
  /** The foot's second sentence, always. */
  never: "Applicants never see this.",
  showMore: "Show more",
  nobody: "Nobody has applied yet.",
  noMatch: "Nobody here matches what is chosen.",
  waitingTitle: "Waiting list",
  waitingLede: "Each has been emailed to say so. Offer a place from here by hand, when there’s one to give.",
  waitingNobody: "Nobody is on the waiting list.",
  inviteToInterview: "Invite to interview",
  offerAPlace: "Offer a place",
} as const;

/** How many rows are drawn at first, and added by each "Show more". */
export const OFFERS_PAGE_SIZE = 25;

/** "Showing {shown} of {of}, what needs you first." */
export function showingOffers(shown: number, of: number): string {
  return `Showing ${shown} of ${of}, what needs you first.`;
}

/**
 * The head's sentence: who has not answered about their place, then the places left, counting those decided and
 * waiting in Ready to send. With no number of places set, the first sentence alone.
 *
 *  - "{n} people haven’t answered about their place. {left} places are left, counting the {ready} ready to send."
 *  - one of each: "1 person hasn’t answered about their place. 1 place is left."
 *  - "Nobody has a place waiting for their answer. No places are left, counting the {ready} ready to send."
 *  - over the number set: "{over} more places are offered than there are, counting the {ready} ready to send."
 */
export function offersHead(unanswered: number, places: { left: number; ready: number } | null): string {
  const first =
    unanswered === 0
      ? "Nobody has a place waiting for their answer."
      : unanswered === 1
        ? "1 person hasn’t answered about their place."
        : `${unanswered} people haven’t answered about their place.`;
  if (!places) return first;
  const { left, ready } = places;
  const counted =
    left > 1
      ? `${left} places are left`
      : left === 1
        ? "1 place is left"
        : left === 0
          ? "No places are left"
          : `${-left} more ${left === -1 ? "place is" : "places are"} offered than there are`;
  return `${first} ${counted}${ready > 0 ? `, counting the ${ready} ready to send` : ""}.`;
}

/** The line under a name: a place sent before the groups are made, "Early decision, {day}". */
export const earlyDecision = (day: string | null) => (day ? `Early decision, ${day}` : "Early decision");
/** Decided, and waiting in Ready to send. */
export const IN_READY_TO_SEND = "In Ready to send";
/** "Invited {day}": invited to interview, and nothing decided since. */
export const invitedOn = (day: string | null) => (day ? `Invited ${day}` : "Invited to interview");
/** "Applied {day}": nothing decided yet. */
export const appliedOn = (day: string | null) => (day ? `Applied ${day}` : "Applied");
/** "Told {day}": turned down, and emailed to say so. */
export const toldOn = (day: string | null) => (day ? `Told ${day}` : "Told");
/** Declined as spam or not eligible, which emails nobody: "Decided {day}, no email". */
export const decidedNoEmail = (day: string | null) => (day ? `Decided ${day}, no email` : "Decided, no email");

const ORDINAL_WORDS = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth"];

/** "First on the waiting list", "Second on the waiting list", …, then "11th on the waiting list". */
export function onTheWaitingList(position: number): string {
  const word = ORDINAL_WORDS[position - 1];
  if (word) return `${word} on the waiting list`;
  const tens = position % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : position % 10 === 1 ? "st" : position % 10 === 2 ? "nd" : position % 10 === 3 ? "rd" : "th";
  return `${position}${suffix} on the waiting list`;
}

/** Under the Group pill once their group is told: "{group}, {weekdays} {start}", the group alone with no day and time yet. */
export const toldGroupLine = (group: string, slot: string) => (slot ? `${group}, ${slot}` : group);
/** The Place pill's line: "Reply by {day}", past the day "Was due {day}", declined "On {day}". */
export const replyByLine = (day: string) => `Reply by ${day}`;
export const wasDueLine = (day: string) => `Was due ${day}`;
export const declinedOnLine = (day: string) => `On ${day}`;

/**
 * The Place pill's line under a place staff ended: who recorded it and when, as the person's page says it ("Taken off
 * by …", "Recorded as left by …"). Taken off: "By {name} on {day}"; recorded as left: "Recorded by {name} on {day}".
 * Either part alone ("On {day}", "By {name}"), or nothing when neither is known.
 */
export function endedLine(how: "left" | "taken-off", by: string | null, day: string | null): string | null {
  const name = by?.trim() || null;
  if (!name) return day ? declinedOnLine(day) : null;
  const who = how === "left" ? `Recorded by ${name}` : `By ${name}`;
  return day ? `${who} on ${day}` : who;
}

/** How often an application was read, in words: "once", "twice", "three times", then "{n} times". */
function times(n: number): string {
  if (n === 1) return "once";
  if (n === 2) return "twice";
  if (n === 3) return "three times";
  return `${n} times`;
}

/**
 * A waiting list row's line: how often it was read and its average as All applications shows it. "Read twice,
 * average {average}.", "Read once, not scored.", "Not read yet."
 */
export function readAndAverage(reads: number, average: string | null): string {
  if (reads === 0) return "Not read yet.";
  return `Read ${times(reads)}, ${average === null ? "not scored" : `average ${average}`}.`;
}
