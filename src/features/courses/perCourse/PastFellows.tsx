/**
 * THE PLACE FOR "FROM PAST FELLOWS": the drifting row of what earlier
 * fellows said about a course, between the three cards and the questions on
 * a course's page.
 *
 * It renders nothing today. The package that builds the testimonials and
 * their reader fills it in: it takes the course's id, reads what may be
 * shown on a public page, and draws its own section (with the heading "From
 * past fellows") when there is something to show. Until then a course's page
 * has no such section, and nothing about the page changes when this does.
 */
export default async function PastFellows({ courseId }: { courseId: string }) {
  void courseId;
  return null;
}
