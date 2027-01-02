import { leadsInWords, leadsVerb, type LeadNames } from "@/lib/courses/leadNames";

/**
 * THE WORDS OF THE WHOLE COURSE, the third view of an intake's Feedback tab,
 * for its lead and co-leads and admins. Pure: words only, one function for
 * each sentence that takes a value, so a test can hold each.
 */

export const COURSE_WORDS = {
  before: "Before the course",
  after: "After the course",
  readEvery: "Read every question",
  seeQuestions: "See the questions",
  notMade: "Not made yet.",
  notSent: "Not sent yet",
  changedTitle: "What changed will show here",
  changedAsks: "It asks the same questions again, then how the course went. Each answer will sit beside the one from before.",
  changedForm: "An anonymous form at the end asks what to keep, change and drop.",
  readings: "How each reading landed",
  byWeek: "By week",
  reading: "Reading",
  week: "Week",
  /** The third column's heading, read by a screen reader and drawn on a laptop. */
  rated: "Rated",
  showsFrom: "Shows from 3",
  anonymous: "Anonymous feedback",
  onlyAdmins: "Only admins see this",
  anonymousLine: "Sent from the foot of any page, naming this course. No name is kept.",
  leaving: "Why people gave a place back or left",
  leadLeavingLine: "From the leaving survey, without names. Only NAISI’s admins can see who said what.",
  foot: "Totals about readings show from 3 answers. In the surveys before and after the course, only NAISI’s admins can see who said what, and each opening is recorded.",
} as const;

/** "14 of 17 answered". */
export function courseAnsweredWords(answered: number, of: number): string {
  return `${answered} of ${of} answered`;
}

/** "9 of 14", beside a bar. */
export function barOfWords(count: number, of: number): string {
  return `${count} of ${of}`;
}

/** "Rated 4.2 of 5 by 7", a reading once three have rated it. */
export function ratedWords(average: number, ratings: number): string {
  return `Rated ${(Math.round(average * 10) / 10).toFixed(1)} of 5 by ${ratings}`;
}

/** A reading below the floor: "{n} answers so far", "1 answer so far" for one. */
export function soFarWords(ratings: number): string {
  return `${ratings} ${ratings === 1 ? "answer" : "answers"} so far`;
}

/**
 * What an admin reads over the leaving survey's answers: "From the leaving
 * survey. You see names because you’re an admin. Ada, who leads the course,
 * sees the same answers without them. The survey says so." Every lead who
 * stands is named, the verbs agreeing; with none, that sentence is left out.
 */
export function adminLeavingLine(leads: LeadNames): string {
  const named = leadsInWords(leads);
  const lead = named
    ? ` ${named}, who ${leadsVerb(leads, "leads", "lead")} the course, ${leadsVerb(leads, "sees", "see")} the same answers without them.`
    : "";
  return `From the leaving survey. You see names because you’re an admin.${lead} The survey says so.`;
}

/** Under the comments floor, for the lead: "3 answered. Their words show from 5." */
export function leadBelowFloorWords(answered: number, from: number): string {
  return `${answered} answered. Their words show from ${from}.`;
}

/** "{n} people gave a place back before the course began. What they said is on Applications.", "person" for one. */
export function gaveBackWords(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"} gave a place back before the course began. What they said is on Applications.`;
}
