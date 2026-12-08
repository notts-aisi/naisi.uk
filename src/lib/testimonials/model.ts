/**
 * A TESTIMONIAL: the words of a past fellow, typed in by an admin with that
 * person's consent, kept under a course.
 *
 * No account id of the person quoted is stored. Each line of what shows
 * beside the quote carries its own Shown or Hidden switch, and a hidden
 * value stays stored for admins only. The history is appended by every
 * change and never edited. Pure: no import that reaches the server, so the
 * admin screen shares these types and limits.
 */

/** The lines that can show beside a quote, in the order the screen lists them. */
export const FIELD_KEYS = ["name", "school", "year", "courseTerm", "linkedin", "website"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

/** The two lines that are addresses, kept only when they can be opened. */
export const LINK_KEYS = ["linkedin", "website"] as const satisfies readonly FieldKey[];

export type TestimonialField = { value: string; shown: boolean };

/** One thing that happened to a testimonial. `what` names fields, never their values. */
export type HistoryLine = {
  byUid: string;
  /** An ISO instant. */
  at: string;
  what: string;
  /** Why, when a reason was given (always, for switching a line off). Empty otherwise. */
  why: string;
};

export type Consent = {
  /** A civil date, YYYY-MM-DD. */
  on: string;
  /** A short line: "by email", "in person". */
  how: string;
};

export type TestimonialDoc = {
  id: string;
  courseId: string;
  quote: string;
  /** The term the person took the course in, as it reads under the quote: "Autumn 2026". */
  intakeLabel: string;
  published: boolean;
  order: number;
  consent: Consent;
  fields: Record<FieldKey, TestimonialField>;
  history: HistoryLine[];
};

/** Limits on every string, and on how many one course holds. */
export const LIMITS = {
  quote: 600,
  intakeLabel: 60,
  consentHow: 120,
  reason: 200,
  what: 300,
  history: 500,
  perCourse: 30,
  field: {
    name: 80,
    school: 120,
    year: 40,
    courseTerm: 120,
    linkedin: 300,
    website: 300,
  } satisfies Record<FieldKey, number>,
} as const;

/** What the person typed to confirm a delete. */
export const DELETE_CONFIRMATION = "delete";

export function blankFields(): Record<FieldKey, TestimonialField> {
  return {
    name: { value: "", shown: false },
    school: { value: "", shown: false },
    year: { value: "", shown: false },
    courseTerm: { value: "", shown: false },
    linkedin: { value: "", shown: false },
    website: { value: "", shown: false },
  };
}
