import type { Firestore } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { assertNotImpersonating } from "@/lib/firebase/impersonation";
import { requireApplicant } from "@/lib/admissions/applicantSession";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { approveAfterAcceptedInvitation } from "@/lib/applications/accounts/afterReply";
import { handOverAfterAcceptedInvitation } from "@/lib/applications/handover/onAcceptance";
import { isId } from "@/lib/applications/keys";
import { loadForm, loadOwnApplication } from "@/lib/applications/repo";
import { projectApplicationForOwner } from "@/lib/applications/applicant/project";
import {
  APPLICANT_RATE_LIMITS,
  TOO_MANY_ATTEMPTS,
  readJsonBody,
  tooManyAttempts,
} from "@/lib/applications/applicant/requests";
import { ApplicantError, FORM_NOT_FOUND } from "@/lib/applications/applicant/store";
import { isFormVisible } from "@/lib/applications/applicant/window";
import { reasonInWords } from "@/lib/applications/status/reasons";
import { recordReply } from "@/lib/applications/status/record";
import { parseReplyRequest } from "@/lib/applications/status/replies";
import { standingOf } from "@/lib/applications/status/standing";
import { isInTerm } from "@/lib/applications/decisions";
import { leaveRun } from "@/lib/courses/leaveRun";
import { leaveSecondPlaces } from "@/lib/courses/leaveSecondPlaces";
import { leaveClosedLine } from "@/lib/courses/leavingWords";
import { readPlaceOnRun } from "@/lib/courses/placeOnRun";
import { ENROLMENT_LIMITS } from "@/lib/firestore/courseEnrolments";

/**
 * An applicant's reply to what decision day told them.
 *
 * The body is `{ reply }`, one of four: `coming` and `cant-make-it` from
 * somebody who holds a place, `accept-invitation` and `decline-invitation`
 * from somebody who was invited. What each does, and every refusal, is
 * decided in `src/lib/applications/status/replies.ts` against the caller's
 * own application as it stands inside the transaction that writes it.
 *
 * The two replies that give something back (`cant-make-it`,
 * `decline-invitation`) also carry `reason: { kind, other }`: one of a short
 * list, with a few words of the person's own for "Other"
 * (`src/lib/applications/status/reasons.ts`). It is required, it is checked
 * with the rest of the body before any document is read, and it is stored on
 * the caller's own application with the reply, for the committee to read.
 *
 * ## What it touches
 *
 * The caller's OWN application, addressed by the session's uid, and the
 * form's counters when the reply moves the application's status. For
 * somebody in a group, what the leave touches as well: their own seat on the
 * run their programme names, and what leaving moves with it (below). It reads
 * no decision and no review, which is why it cannot be asked about anybody's
 * outcome but the one already published on the caller's own document.
 *
 * ## Accepting an invitation approves an account that is still waiting
 *
 * The one reply that turns an invitation into a place (`tookPlace`) is an
 * acceptance, so once it has been written the caller's own account is
 * approved if it was waiting, in the name of the admin who sent the
 * decisions. That happens AFTER the reply's transaction has committed and
 * can never fail the reply: the rule, and why, is in
 * `src/lib/applications/accounts/afterReply.ts`. No other reply, and no
 * other kind of account, is touched.
 *
 * ## And hands them over to their programme's run
 *
 * After the same commit, and just as unable to fail the reply, the place
 * just taken is put on the list its programme's run's allocation board
 * reads (`src/lib/applications/handover/onAcceptance.ts`), as an admin's
 * Hand over would put it there. Nobody is placed in a group and nobody is
 * emailed: somebody still places them, and Publish tells them.
 *
 * ## "I can’t make it" from somebody in a group is leaving the programme
 *
 * Once Publish has told somebody their group, giving the place back is
 * leaving the programme, and this is the second door to the one leave
 * "Leave the programme" on their programme page makes. Whether they are in
 * such a group, and whether they may leave it, is `readPlaceOnRun`'s answer
 * (`src/lib/courses/placeOnRun.ts`, which asks the leave's own
 * `leavePathFor`); what leaving writes is the leave's own `leaveRun`
 * (`src/lib/courses/leaveRun.ts`): they leave their group at once, the day is
 * recorded, their place on the form goes back in the same transaction, and
 * the reason they chose here is kept where leaving keeps one (with their seat
 * on the run, for the programme's lead and admins), not on the application.
 * Whatever leaving refuses (after the run's last session, a seat that is not
 * theirs to leave) is refused here in the same words. Somebody accepted and
 * not in such a group (not placed yet, or placed and not told) gives their
 * place back below, as before groups went out.
 *
 * ## A second place goes with the first
 *
 * Somebody an admin gave a second place (an exception) can be in a group of
 * another programme's run too. A reply that takes them out of the term
 * leaves the application withdrawn, and then they hold no place on any
 * programme of the form, so every group of the form's other runs they have
 * been told about is left as well, through the same leave and with the same
 * reason (`src/lib/courses/leaveSecondPlaces.ts`).
 *
 * ## What it does not do
 *
 * It emails nobody, but for the leave's own email to somebody who has just
 * left their group, one for each group left.
 *
 * ## A form a stranger may not learn about
 *
 * A form that is still a draft, or has been archived, answers a caller with
 * no application on it exactly as a form that does not exist. Somebody who
 * did apply on it can still reply, as they can still read their page.
 */

type Ctx = { params: Promise<{ roundId: string }> };

/**
 * The groups of a second place, left after the reply has committed. The
 * reply's own answer never depends on them: a failure is logged, the answer
 * is the reply's, and the next press of the same reply asks again. Safe to
 * repeat, because `leaveSecondPlaces` acts only on a seat that is somebody's
 * active learner seat in a group they have been told about.
 */
async function leaveSecondPlacesQuietly(db: Firestore, input: Parameters<typeof leaveSecondPlaces>[1]): Promise<void> {
  try {
    await leaveSecondPlaces(db, input);
  } catch (err) {
    console.error("[applications] reply: leaving a second place's group failed", input.form.round.id, input.user.uid, err);
  }
}

export async function POST(req: Request, ctx: Ctx) {
  const blocked = await assertNotImpersonating();
  if (blocked) return blocked;

  const { roundId } = await ctx.params;

  // Before the session is looked up, so a flood costs nothing but a count.
  const limits = APPLICANT_RATE_LIMITS;
  const ipHit = rateLimit(`applications:reply:ip:${clientIp(req)}`, limits.sendIpMax, limits.windowMs);
  if (!ipHit.ok) {
    return NextResponse.json(
      { error: TOO_MANY_ATTEMPTS },
      { status: 429, headers: { "Retry-After": String(ipHit.retryAfterSeconds) } },
    );
  }

  const caller = await requireApplicant();
  if (caller instanceof NextResponse) return caller;
  const { user, db } = caller;

  const uidHit = rateLimit(`applications:reply:uid:${user.uid}`, limits.sendUidMax, limits.windowMs);
  if (!uidHit.ok) return tooManyAttempts(uidHit.retryAfterSeconds);

  // The body is checked before any document is read.
  const parsed = parseReplyRequest(await readJsonBody(req));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { request } = parsed;

  // Set once the form is in hand: whether a caller with no application on it
  // may be told that it exists.
  let hidden = true;
  try {
    const now = new Date();
    const form = isId(roundId) ? await loadForm(db, roundId) : null;
    if (!form) return NextResponse.json({ error: FORM_NOT_FOUND }, { status: 404 });
    hidden = !isFormVisible(form, now);

    // "I can’t make it" from somebody in a group Publish has told them about
    // takes the one leave, decided and written by the leave's own functions.
    if (request.reply === "cant-make-it") {
      const held = await loadOwnApplication(db, form, user.uid);
      const standing = held ? standingOf(held) : null;
      // The programme their place is on, from the one member of the standing that carries a place.
      const placeOn = standing?.kind === "place" ? standing.programmeId : null;
      const onRun = placeOn ? await readPlaceOnRun(db, form, placeOn, user.uid, now) : null;
      if (onRun?.kind === "in-a-group") {
        if ("closed" in onRun.leave) {
          return NextResponse.json(
            { error: leaveClosedLine(onRun.leave, onRun.run.courseTitle) },
            { status: 409 },
          );
        }
        const said = reasonInWords(request.reason);
        const left = await leaveRun(db, {
          run: onRun.run,
          path: onRun.leave.path,
          user,
          reason: said ? said.slice(0, ENROLMENT_LIMITS.dropOutReason) : null,
          now,
        });
        if (left.kind === "left") {
          const mine = await loadOwnApplication(db, form, user.uid);
          if (mine && !isInTerm(mine)) {
            await leaveSecondPlacesQuietly(db, { form, user, leftProgrammeId: placeOn, reason: said ? said.slice(0, ENROLMENT_LIMITS.dropOutReason) : null, now });
          }
          return NextResponse.json({
            ok: true,
            changed: left.dropped,
            application: mine ? projectApplicationForOwner(mine) : null,
          });
        }
        // The seat changed between the read above and the leave's own (an
        // admin moved them a moment ago): nothing was written, and the reply
        // is the one made by somebody who is not in a group.
      }
    }

    const recorded = await recordReply(db, form, user.uid, request, now);
    // Out of the term, by this reply or by one before it: any told group of the form's other runs goes with it.
    // Asked whether or not this reply changed anything, so pressing again finishes a leave that failed.
    if (request.reply === "cant-make-it") {
      const after = await loadOwnApplication(db, form, user.uid);
      if (after && !isInTerm(after)) {
        const said = reasonInWords(request.reason);
        await leaveSecondPlacesQuietly(db, { form, user, leftProgrammeId: null, reason: said ? said.slice(0, ENROLMENT_LIMITS.dropOutReason) : null, now });
      }
    }
    // After the reply has committed. It answers, and never throws.
    if (recorded.tookPlace) {
      await approveAfterAcceptedInvitation(db, form, user.uid);
      // On the run's list for somebody to place; nobody is put in a group.
      await handOverAfterAcceptedInvitation(db, form, user.uid);
    }

    const mine = await loadOwnApplication(db, form, user.uid);
    return NextResponse.json({
      ok: true,
      changed: recorded.changed,
      application: mine ? projectApplicationForOwner(mine) : null,
    });
  } catch (err) {
    if (err instanceof ApplicantError) {
      // No application of theirs on a form they may not be told about.
      if (hidden && err.status === 404) {
        return NextResponse.json({ error: FORM_NOT_FOUND }, { status: 404 });
      }
      return err.toResponse();
    }
    console.error("[applications] reply failed", roundId, err);
    return NextResponse.json({ error: "Could not record your reply." }, { status: 500 });
  }
}
