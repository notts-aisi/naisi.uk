/**
 * THE ROW OF VIEWS ACROSS AN INTAKE'S ONE APPLICATIONS TAB, as a list: which
 * views there are, in their one order, where each goes, and the number each
 * carries. Pure, so the pages, a test and the review screen ask the same
 * list. No reads and no server import.
 *
 * Six views, links all of them, for the intake's deciders (an admin, or its
 * lead): To review (Review's My queue), All applications, Ready to send,
 * Offers, Email by stage and Questions (the Application form page, under
 * this label in the row alone). Three are views of the Review page, told
 * apart by the address (`review?view=`); the other three are pages of their
 * own. "Reviewers and batches" is a view of Review too, and not one of the
 * six: it is reached from the head of All applications, and the row draws
 * All applications as the view on screen while it is open.
 *
 * A reviewer has no row: their tab is their queue alone.
 */

/** A view of the Review page, as its address names it. */
export type ReviewView = "all" | "mine" | "batches" | "emails";

const REVIEW_VIEWS: readonly ReviewView[] = ["all", "mine", "batches", "emails"];

/**
 * The view an address asks for, as this reader may have it: a decider any of the four, All applications when the
 * address names none (or one that is not a view); a reviewer My queue, whatever the address says.
 */
export function reviewViewFor(decider: boolean, asked: unknown): ReviewView {
  if (!decider) return "mine";
  const named = Array.isArray(asked) ? asked[0] : asked;
  return REVIEW_VIEWS.find((view) => view === named) ?? "all";
}

/** The words of the link at the head of All applications. */
export const REVIEWERS_AND_BATCHES = "Reviewers and batches";

/** One of the six. */
export type ApplicationsView = "mine" | "all" | "ready" | "offers" | "emails" | "form";

/** The six, in their one order, with the row's words and where each goes under the intake's own address. */
export const APPLICATIONS_VIEWS: readonly { view: ApplicationsView; label: string; path: string }[] = [
  { view: "mine", label: "To review", path: "review?view=mine" },
  { view: "all", label: "All applications", path: "review?view=all" },
  { view: "ready", label: "Ready to send", path: "ready" },
  { view: "offers", label: "Offers", path: "offers" },
  { view: "emails", label: "Email by stage", path: "review?view=emails" },
  { view: "form", label: "Questions", path: "form" },
];

/** The view of the row a view of the Review page is drawn as: Reviewers and batches as All applications. */
export function rowViewOfReview(view: ReviewView): ApplicationsView {
  return view === "batches" ? "all" : view;
}

/**
 * The numbers some views carry; null draws none. Offers carries how many lines its Needs you has, drawn on the Offers
 * page itself, where they are worked out (the other pages draw it with no number: it reads the email log).
 */
export type ApplicationsViewCounts = { toReview: number | null; ready: number | null; offers?: number | null };

/** The six as links: their words, their addresses under `base` (the intake's own, no trailing slash), and their numbers. */
export function applicationsViewLinks(base: string, counts: ApplicationsViewCounts): { key: ApplicationsView; label: string; href: string; count?: number }[] {
  return APPLICATIONS_VIEWS.map(({ view, label, path }) => {
    const count = view === "mine" ? counts.toReview : view === "ready" ? counts.ready : view === "offers" ? (counts.offers ?? null) : null;
    return { key: view, label, href: `${base}/${path}`, ...(typeof count === "number" ? { count } : {}) };
  });
}
