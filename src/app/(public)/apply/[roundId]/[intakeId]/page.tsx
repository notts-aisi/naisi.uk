import type { Metadata } from "next";
import ConfirmEmailButton from "@/features/applications/applyIntake/ConfirmEmailButton";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import ApplyCard, { Body } from "@/features/applications/applyIntake/ApplyCard";
import IntakeApply from "@/features/applications/applyIntake/IntakeApply";
import * as W from "@/features/applications/applyIntake/words";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import { loadApplyContext, readerOf } from "@/lib/applications/intakes/apply/context";
import { loadApplyPage } from "@/lib/applications/intakes/apply/view";
import { placeEndedWords } from "@/lib/applications/intakes/apply/ownOutcome";
import { saidCannot } from "@/features/applications/applyIntake/outcomeWords";
import { SEE_YOUR_PLACE } from "@/lib/applications/intakes/byHand/words";
import { termRefusesWrites } from "@/lib/applications/intakes/writable";
import { intakeTaking } from "@/lib/applications/intakes/apply/window";
import { formatRoundDate } from "@/lib/admissions/window";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";
import form from "@/features/applications/apply/form.module.css";

/**
 * `/apply/<term>/<course>`: applying to one course of a term whose courses
 * each take their own applications. A sibling of `/apply/[roundId]`, which
 * stays the combined form's and is untouched.
 *
 * In `(public)` and not `(app)`, for the combined form's reason: applying is
 * open to any signed-in account INCLUDING a pending one, and the member
 * layout sends a pending account away. It is not a protected prefix either: a
 * signed-out visitor reads what the course is and gets a sign-in card with the
 * return address in the link.
 *
 * EVERYTHING IS READ LIVE, ON THE SERVER, from the stored term: whether the
 * intake is taking applications now is never taken from the public course page
 * (which may be half an hour old) or from anything the browser sends. A page
 * that cannot show a form shows one plain sentence and no form.
 *
 * A VIEW-AS SESSION sees the existing notice and nothing of the member's: the
 * check is made before the first read of anything of theirs.
 *
 * SOMEBODY HOLDING A PLACE the page shows them (reached in a way
 * `@/lib/applications/intakes/apply/placeCard` turns on: given by hand, an
 * accepted offer or an accepted invitation) reads that place, "You have a
 * place on {course}, {term}.", and "See your place" to their own page for it,
 * while it holds: on their record, and on their own seat on the course's run
 * once they have one (a seat they left, were taken off or finished holds
 * nothing).
 */

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Apply",
  robots: { index: false, follow: true },
};

type Params = { params: Promise<{ roundId: string; intakeId: string }> };

export default async function ApplyIntakePage({ params }: Params) {
  const { roundId, intakeId } = await params;
  const here = `/apply/${encodeURIComponent(roundId)}/${encodeURIComponent(intakeId)}`;
  const next = encodeURIComponent(here);
  const db = getAdminDb();
  const user = await getCurrentUser();
  const viewingAs = markerIsLive(await getImpersonator(), user?.uid ?? null);

  const missing = (
    <ApplyCard title={W.NOT_HERE_TITLE} actions={[{ href: "/courses", label: W.SEE_COURSES }]}>
      <Body>{W.NOT_HERE_BODY}</Body>
    </ApplyCard>
  );
  if (!db) return missing;

  if (user && viewingAs) {
    return (
      <ApplyCard title={VIEW_AS_NOTICE.title}>
        <Body>{VIEW_AS_NOTICE.body}</Body>
      </ApplyCard>
    );
  }
  if (user?.role === "rejected") {
    return (
      <ApplyCard title={W.REJECTED_TITLE}>
        <Body>{W.REJECTED_BODY}</Body>
      </ApplyCard>
    );
  }

  const now = new Date();
  if (!user) {
    // A signed-out visitor is drawn a gate or a closed card: the term and the run are all that takes, and no question set is read.
    const loaded = await loadApplyContext(db, readerOf(db), roundId, intakeId, now, { withSets: false });
    if (!loaded.ok) return missing;
    const { context } = loaded;
    // An intake that was never switched on is no intake to somebody with no application to it.
    if (context.entry.applications === "draft") return missing;
    const taking = intakeTaking(context.view, now);
    const label = W.applyingFor(context.entry.name, context.term.round.label);
    if (!taking.ok || termRefusesWrites(context.stored) !== null) {
      return <Closed course={context.entry.name} sentence={taking.ok ? "" : taking.sentence} why={taking.ok ? "closed" : taking.why} opens={context.view.opensAt ? formatRoundDate(context.view.opensAt) : null} term={context.term.round.label} />;
    }
    return (
      <ApplyCard
        title={W.GATE_TITLE}
        actions={[
          { href: `/login?next=${next}`, label: W.GATE_SIGN_IN },
          { href: `/register?next=${next}`, label: "Create an account" },
        ]}
      >
        <Body>{label}</Body>
        <Body>{W.GATE_BODY}</Body>
      </ApplyCard>
    );
  }

  const page = await loadApplyPage(
    db,
    { uid: user.uid, email: user.email ?? null, role: user.role, displayName: user.displayName ?? null },
    roundId,
    intakeId,
    now,
  );
  if (page.state === "missing") return missing;
  // Their place, said as the email that gave it says it, and their own page for it: no other sentence.
  if (page.state === "place") return <ApplyCard title={page.title} actions={[{ href: page.href, label: SEE_YOUR_PLACE }]} />;
  // Their place given back or ended, on a course taking applications: the sentence their own page says about it, by
  // the function that writes it there, and the page's own way on. No form, and no other sentence.
  if (page.state === "place-gone") {
    const title = placeEndedWords(page, page.course) ?? saidCannot(page.cannotOn, false);
    return <ApplyCard title={title} actions={[{ href: "/courses", label: W.SEE_COURSES }]} />;
  }
  if (page.state === "no-profile") {
    return (
      <ApplyCard title={W.NO_PROFILE_TITLE} actions={[{ href: `/register?next=${next}`, label: W.NO_PROFILE_GO }]}>
        <Body>{W.NO_PROFILE_BODY}</Body>
      </ApplyCard>
    );
  }
  if (page.state === "unavailable") {
    const there = `/applications/${encodeURIComponent(roundId)}/${encodeURIComponent(intakeId)}`;
    if (page.sent) {
      return (
        <ApplyCard title={W.SENT_ALREADY} actions={[{ href: there, label: W.SEE_YOUR_APPLICATION }]}>
          <Body>{page.keptBack ? W.keptBackReadLater(W.onlyTheCheckLeft(page.confirm)) : W.WHILE_WE_READ}</Body>
          {page.confirm ? <div className={form.stateBody}><ConfirmEmailButton target={page.confirm} /></div> : null}
        </ApplyCard>
      );
    }
    return (
      <Closed
        course={page.course}
        term={page.term}
        sentence={page.sentence}
        why={page.why}
        opens={page.opensLabel}
        startedHref={page.started ? there : null}
      />
    );
  }
  return (
    <ApplicationsRoot className={`${form.tokens} ${form.root}`}>
      <IntakeApply {...page.props} />
    </ApplicationsRoot>
  );
}

function Closed({
  course,
  term,
  sentence,
  why,
  opens,
  startedHref,
}: {
  course: string;
  term: string;
  sentence: string;
  why: string;
  opens: string | null;
  startedHref?: string | null;
}) {
  const title =
    why === "not-yet" ? W.NOT_YET_TITLE : why === "invitation" ? W.INVITATION_TITLE : why === "closed" ? W.CLOSED_TITLE : W.UNAVAILABLE_TITLE;
  return (
    <ApplyCard title={title} actions={startedHref ? [{ href: startedHref, label: W.READ_WHAT_YOU_WROTE }] : [{ href: "/courses", label: W.SEE_COURSES }]}>
      {startedHref ? (
        <Body>{W.STARTED_NOT_SENT}</Body>
      ) : (
        <Body>
          {W.applyingFor(course, term)}. {why === "not-yet" ? W.opensLine(opens) : sentence || "Applications for this course have closed."}
        </Body>
      )}
    </ApplyCard>
  );
}
