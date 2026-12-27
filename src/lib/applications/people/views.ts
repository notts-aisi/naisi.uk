/**
 * WHAT A PROGRAMME'S PEOPLE TAB IS SENT, field by field.
 *
 * Built on the server (`./load.ts`, from `./model.ts`) for the programme's
 * lead and admins. Names, the degree line, the group, the reply to "I'm
 * coming" with its day, when they are free as fit marks, where their place
 * stands and why it was given back. Never an email address, never what
 * anybody wrote under access requirements, never a painted week, never an
 * answer to a question: the types below have no field that could carry one.
 *
 * Type-only, so the client component imports it.
 */

/** The filters over the table, in the board's order. */
export type PeopleFilter = "everyone" | "coming" | "havent-said" | "not-said-free" | "gave-back" | "invited";

export const PEOPLE_FILTERS: readonly PeopleFilter[] = [
  "everyone",
  "coming",
  "havent-said",
  "not-said-free",
  "gave-back",
  "invited",
];

/**
 * Where the person's place stands, from the application form's one answer:
 *  - `holding`: they hold a place on the programme (`holdsPlaceOn`);
 *  - `gave-back`: they held one here, or were invited here, and gave it back;
 *  - `invited`: an invitation to the programme is waiting for their answer.
 */
export type PersonCategory = "holding" | "gave-back" | "invited";

/** "Coming?": "Yes, Mon 26 Oct", "Not yet" or "No". */
export type PersonComing =
  | { kind: "yes"; on: string | null }
  | { kind: "not-yet" }
  /** The form asked people to confirm by a day, it has passed, and they have not said they are coming. */
  | { kind: "not-confirmed"; by: string }
  | { kind: "no" }
  /**
   * Nobody asked them: an intake's place that no offer and no invitation gave
   * (put on the course by hand). Neither a yes nor a "haven't said".
   */
  | { kind: "not-asked" };

/** "When they're free", as fit marks against the run's groups that have a weekly time. */
export type PersonFree =
  /** "Fits A, B, D": the groups whose whole weekly session their week covers. */
  | { kind: "fits"; tags: string[] }
  /** "Fits none of the 4 times". */
  | { kind: "fits-none"; times: number }
  /** "Not said": they sent the form with no week painted. */
  | { kind: "not-said" }
  /** They painted a week, and no group of the run has a weekly time yet. */
  | { kind: "no-times" }
  /**
   * An intake of a per-course term: when they are free is kept on their own
   * record, which no staff screen reads yet, so the tab draws no column for it.
   */
  | { kind: "not-on-file" };

/** The Status column. */
export type PersonStatus =
  | { kind: "holding" }
  /** Their reason as the committee reads it, and the day, "Mon 26 Oct". */
  | { kind: "gave-back"; reason: string | null; on: string | null }
  /**
   * They left the programme's run after it was theirs, on this day: by
   * themselves ("Left the programme"), or taken off it by staff ("Taken off
   * the programme", as the hand-over panel and their own page say it).
   */
  | { kind: "left"; on: string | null; by: "themselves" | "staff" }
  /** Invited and not answered yet: the day to answer by and the day they were invited. */
  | { kind: "invited"; until: string | null; on: string | null };

export type PersonRow = {
  uid: string;
  /** The name the committee's screens read them by. */
  name: string;
  /** What a menu item calls them: "See Ella’s application". */
  firstName: string;
  /** "BA Philosophy · Graduating 2028". Empty when they gave none. */
  detail: string;
  category: PersonCategory;
  /** "Group B", or null for "Not in a group". */
  group: string | null;
  coming: PersonComing;
  free: PersonFree;
  status: PersonStatus;
  /** Their page on the programme (`.../people/[uid]`), which their name opens. */
  personHref: string;
  /** Their application on this programme's review screen. Null for the viewer's own. */
  applicationHref: string | null;
  /**
   * An intake's row only, and only when true: ADDED BY HAND, a place no offer
   * and no invitation gave and no application of theirs on file, so the row
   * says "Added by hand, no application" where the link to one would be.
   */
  addedByHand?: true;
  /** People in groups, where somebody holding a place is put in a group or moved. Null otherwise. */
  groupsHref: string | null;
  /**
   * Their page for moving them to another group for good, mid-term: offered
   * for somebody in a group of the run whom Publish has told, on a run with
   * more than one group that is not an incubator's. Null otherwise.
   */
  moveHref: string | null;
  /**
   * Their page for a one-week visit to another group's session: offered
   * exactly where `moveHref` is (`movingLinks`). Null otherwise.
   */
  visitHref: string | null;
};

export type PeopleCounts = Record<PeopleFilter, number>;

export type PeopleView = {
  roundId: string;
  programmeId: string;
  /** "AGI Strategy". */
  programmeName: string;
  /** An admin, or the programme's lead. */
  viewer: "admin" | "lead";
  /**
   * Why there is no list: decisions have not gone out, so nobody holds a
   * place yet. Null when there is a list (which can still be empty).
   */
  blank: "not-sent" | null;
  /** "30 hold a place; 2 gave theirs back." */
  sentence: string;
  /**
   * While the form asks people to confirm their place by a day: who has not
   * yet, in a sentence (`confirmSentence`), and whether the day has passed.
   * Null when a place is presumed.
   */
  confirm: { sentence: string; overdue: boolean } | null;
  /** Each filter's count, by the one function the table filters by (`rowMatches`). */
  counts: PeopleCounts;
  rows: PersonRow[];
  /**
   * Present for an intake of a per-course term (`./intake.ts`). Nobody's week
   * is read for staff there, so the table draws no "When they’re free" column
   * or filter; no degree line is read, so the search speaks of names alone;
   * and the line saying what a lead is shown is not drawn, since an intake's
   * lead reads its applicants' addresses on Review.
   */
  perCourse?: true;
};
