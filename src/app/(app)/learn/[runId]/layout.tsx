import { redirect } from "next/navigation";
import { getRunAccess, getSessionUser, holdsGivenSessionOn } from "@/features/courses/runAccess";

/**
 * The gate on one run's learning space. Everything under `/learn/[runId]`
 * passes through here, so a new route in this tree inherits "you hold SOME
 * role on this run" for free and only has to narrow.
 *
 * WHAT THIS LAYOUT DOES NOT DO — pass data down. Next.js layouts render their
 * children as an opaque `children` prop; there is no props channel to a page.
 * That is why `getRunAccess` is `cache()`-wrapped: the page calls it again and
 * gets the same object back with no second Firestore read. Do not try to
 * thread the access object through context either — the pages below are a mix
 * of server and client components, and a provider would push the whole subtree
 * client-side to solve a problem the request cache already solves.
 *
 * WHO PASSES: anyone with any role on the run — enrolled member, facilitator,
 * admissions reviewer, track lead, admin. Reviewers and track leads pass ON
 * PURPOSE: `/admissions` is theirs. They get NO cohort surface, and every page
 * that is a cohort surface narrows to `canLearn` itself (a gate that admitted
 * a reviewer to the run home would be the only thing standing between the
 * admissions lane and the cohort).
 *
 * Somebody who LEFT the run themselves passes too (`hasLeft`), for the one
 * thing still theirs: the page that tells them they left, which the run home
 * draws, and the notes and reading list pages draw in their own stead. Every
 * cohort surface still narrows to `canLearn`, which leaving takes away.
 *
 * Somebody GIVEN ONE SESSION of the run by an admin or a lead (any approved
 * account, who may hold no other role here) passes while the grant holds,
 * for that session's register and report and nothing else
 * (`holdsGivenSessionOn`): the register's and the report's pages ask their
 * own gates for that one session, and every other page narrows.
 *
 * Somebody HOLDING A PLACE whom Publish has not told yet passes too, once
 * week 1 is ready (`beforeGroups`, week 1's door), for week 1's page
 * and nothing else: the week page draws week 1 for them, and every other
 * page here, the run home included, narrows to `canLearn` (or its own
 * predicate) and sends them away.
 *
 * Redirects, never 403s: a member who guesses a run id learns nothing about
 * whether that run exists.
 */

export const dynamic = "force-dynamic";

export default async function RunLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ runId: string }>;
}) {
  const { runId } = await params;

  const access = await getRunAccess(runId);
  if (!access) {
    // Null is "no session" OR "no such run" — deliberately fused in
    // `getRunAccess` so run ids stay unenumerable. Only the destination
    // differs, and the session read is already memoised, so telling the two
    // apart here is free. `next` matches the proxy's convention so signing in
    // lands them where they were headed.
    const user = await getSessionUser();
    redirect(
      user ? "/learn" : `/login?next=${encodeURIComponent(`/learn/${runId}`)}`,
    );
  }

  const hasRunRole =
    access.canLearn ||
    access.isReviewer ||
    access.isTrackLead ||
    access.hasLeft ||
    Boolean(access.beforeGroups) ||
    // A place and no group yet, on a course of a per-course term: through
    // its door, to the course's home, its weeks, Start here and the
    // Glossary; every other page here narrows to `canLearn` and sends them away.
    Boolean(access.placeNoGroup) ||
    // The course's lead on a per-course term: every week of their own
    // course, Start here and the Glossary, to read; every other page here
    // narrows to its own predicate and sends them away.
    Boolean(access.intakeLead) ||
    // Somebody GIVEN one session of the run, while it holds: through to that
    // session's register and report, which ask their own gate, and nothing
    // else, since every other page here narrows to its own predicate. Asked
    // only of somebody the run admits no other way.
    (await holdsGivenSessionOn(runId, access.user.uid));
  if (!hasRunRole) redirect("/learn");

  return <>{children}</>;
}
