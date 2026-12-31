import type { ReactNode } from "react";
import Link from "next/link";
import AttendanceGrid from "@/features/courses/AttendanceGrid";
import SessionRegister from "@/features/courses/sessionRegister/SessionRegister";
import JoiningOnlineBox from "@/features/courses/facilitator/JoiningOnlineBox";
import facilitator from "@/features/courses/facilitator/facilitator.module.css";
import weekly from "@/features/courses/weekly/weekly.module.css";
import { NAMES_WHEN_GROUPS_GO_OUT } from "@/features/courses/groupNamesWords";
import { registerTitle } from "@/lib/courses/facilitatorPageWords";
import { NO_GUIDE_LINKS, type GuideLinksView } from "@/lib/courses/facilitatorGuide/links";
import { ArrowRight } from "@/app/(app)/dashboard/icons";
import { loadRegisterMembers, type RegisterGate } from "@/lib/courses/registerAccess";
import { registerKindOf } from "@/lib/courses/registerLine/choose";
import { joiningOnlineBox } from "@/lib/courses/meetingLink/box";
import { givenSessionLink } from "@/lib/courses/meetingLink/givenSession";
import { GIVEN_SESSION_LINK_LINE, JOIN_ONLINE } from "@/lib/courses/registerCover/pageWords";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import type { SessionUser } from "@/lib/firebase/session";
import type { CourseRunDoc } from "@/lib/firestore/courses";

/**
 * ONE GROUP'S REGISTER, as a page: the register's own two doors draw this,
 * the facilitator's under `/learn/[runId]/group/[groupId]/register` and the
 * one under the programme's group page for an admin and the programme's
 * lead. The page that draws it has asked its own gate first, and the
 * register's routes ask theirs again on every read and every tap.
 *
 * WHAT EACH READER IS SHOWN:
 *  - the group's facilitators and admins: the register as it always was,
 *    the box about who is joining online at the top, and the way back to the
 *    group;
 *  - the programme's lead and a run's track leads: the same register, with
 *    no notes (the grid offers no box for one), and the line saying whose
 *    place the first line takes;
 *  - SOMEBODY GIVEN ONE SESSION: that session's column only (the read sends
 *    nothing else), names only, no notes, no box about joining online, and no
 *    way into the group's page: the group's name is not a link. While the
 *    grant holds, that one session's meeting link, when it has one
 *    (`givenSessionLink`, through the one answer about who sees a link), so
 *    they can run it online; never in an email.
 *
 * WHICH REGISTER: asked once, here, of `registerKindOf`. A course an intake
 * names draws the register taken one session at a time, a line a person
 * (`SessionRegister`); every other course, a combined form's and Autumn 2026
 * included, draws the grid exactly as it always was (`AttendanceGrid`). The
 * grid is handed to the new register too, for a session of an intake's
 * course that was taken the older way before it existed.
 */
export default async function RegisterPageBody({
  gated,
  user,
  run,
  backHref,
  session,
  reportHref,
  didntHappen,
  requestsBase = null,
  guide = null,
  handOut = null,
}: {
  gated: Extract<RegisterGate, { ok: true }>;
  user: SessionUser;
  run: CourseRunDoc;
  /** The way back to the group's page, or null for somebody who may not open it. */
  backHref: string | null;
  /** The session the address names (`?session=w02`), when it names one. */
  session: string | null;
  /** The session report's page for this group. */
  reportHref: string;
  /** Where "It didn't happen" lives for this reader, in words with its link, or null. */
  didntHappen: { href: string; words: string } | null;
  /** The Requests page, for a reader who decides requests and can open it; null elsewhere. */
  requestsBase?: string | null;
  /**
   * The facilitator guide above the table, worked out by the page from the
   * guide's own gate and never the register's (the facilitator's door only),
   * read beside the register's own reads; null draws nothing.
   */
  guide?: Promise<GuideLinksView> | null;
  /**
   * The row to the pathways and cases page at the session that hands the
   * slips out: whether tonight can be such an evening is read beside the
   * register's own reads, and on such an evening the row comes as a slot in
   * its own `Suspense`, read after the register is sent. Null, or a read that
   * draws nothing, adds nothing. The register draws it beside the check-in.
   */
  handOut?: Promise<ReactNode> | null;
}) {
  const db = getAdminDb();
  const groupName = gated.group.name || "Group";
  const onlyGiven = !gated.isAdmin && !gated.facilitates && !gated.leads;
  // Before Publish has told anybody their group the register has no row and
  // draws nothing, so the page says when the names come, in the boards'
  // sentence. The rows are the register's own (`loadRegisterMembers`).
  const roster = db
    ? await loadRegisterMembers(db, gated.runId, gated.group.id, { isAdmin: gated.isAdmin, staff: gated.isAdmin || gated.leadsProgramme })
    : { members: [], notYetTold: false };
  const namesToCome = roster.members.length === 0 && roster.notYetTold;
  // Somebody given the session in the address runs it: its link, while the grant holds.
  const link =
    onlyGiven && session && gated.givenSessions.includes(session)
      ? givenSessionLink({ run, group: gated.group, viewer: user, sessionKey: session, givenSessions: gated.givenSessions })
      : null;
  // The box at the top, named as the register names its rows for this
  // reader: never for somebody given one session. Nothing is offered to press
  // in a view-as session, where nothing is written.
  const [joiningOnline, viewAs, guideView, handOutRow, kind] = await Promise.all([
    db && !onlyGiven
      ? joiningOnlineBox(db, {
          run,
          group: gated.group,
          people: roster.members.map((member) => ({ uid: member.uid, name: member.displayName })),
          now: new Date(),
        }).catch(() => [])
      : Promise.resolve([]),
    getImpersonator().then((marker) => markerIsLive(marker, user.uid)),
    guide ?? Promise.resolve(NO_GUIDE_LINKS),
    handOut ?? Promise.resolve(null),
    db ? registerKindOf(db, gated.runId) : Promise.resolve("grid" as const),
  ]);
  const grid = (
    <AttendanceGrid groupId={gated.group.id} runId={gated.runId} reportHref={reportHref} session={session} didntHappen={didntHappen} requestsBase={requestsBase} {...(handOutRow ? { handOut: handOutRow } : {})} />
  );

  return (
    <div className={`${facilitator.page} ${facilitator.registerPage}`}>
      <div className={`${weekly.bar} ${facilitator.phoneBar}`}>
        <div className={weekly.barStart}>
          {backHref ? (
            <Link href={backHref} className={weekly.back}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={weekly.icon}>
                <path d="M15 6l-6 6 6 6" />
              </svg>
              <span>{groupName}</span>
            </Link>
          ) : (
            <span className={weekly.barTitle}>{groupName}</span>
          )}
        </div>
        <div className={weekly.barEnd} />
      </div>

      <header className={facilitator.registerHead}>
        {backHref ? (
          <Link href={backHref} className={`${facilitator.crumb} ${facilitator.crumbDesk}`}>
            {groupName}
          </Link>
        ) : (
          <span className={`${facilitator.crumb} ${facilitator.crumbDesk}`}>{groupName}</span>
        )}
        <h1 className={weekly.title}>{registerTitle(groupName)}</h1>
      </header>

      {/* Who is joining a session online, and the field for its link. */}
      {!onlyGiven && <JoiningOnlineBox groupId={gated.group.id} sessions={joiningOnline} canAdd={!viewAs} />}

      {link && (
        <p className={weekly.cardLine} data-testid="given-session-link">
          {GIVEN_SESSION_LINK_LINE}{" "}
          <a href={link} target="_blank" rel="noopener noreferrer" className={facilitator.button}>
            {JOIN_ONLINE}
          </a>
        </p>
      )}

      {namesToCome && <p className={weekly.cardLine}>{NAMES_WHEN_GROUPS_GO_OUT}</p>}

      {/* The facilitator guide for the register's week, above the table. */}
      {(guideView.week || guideView.sentence || guideView.standing) && (
        <div className={facilitator.registerGuide}>
          {guideView.week && (
            <Link href={guideView.week.href} className={facilitator.ticketGuide}>
              <span>{guideView.week.label}</span>
              <ArrowRight />
            </Link>
          )}
          {guideView.sentence && <p className={facilitator.guideSentence}>{guideView.sentence}</p>}
          {guideView.standing && (
            <Link href={guideView.standing.href} className={facilitator.ticketGuide}>
              <span>{guideView.standing.label}</span>
              <ArrowRight />
            </Link>
          )}
        </div>
      )}

      {/* The register owns its own week controls and its own horizontal
          overflow: a wide table handles its own responsiveness rather than
          widening the shell (the `.mainWide` rule). */}
      {kind === "line" ? (
        <SessionRegister
          groupId={gated.group.id}
          viewerUid={user.uid}
          session={session}
          reportHref={reportHref}
          // Check-ins are not made for a course an intake names yet (the check-in's own question, `checkInProgrammeOf`).
          checkInHref={null}
          requestsBase={requestsBase}
          didntHappen={didntHappen}
          olderWay={grid}
          {...(handOutRow ? { handOut: handOutRow } : {})}
        />
      ) : (
        grid
      )}
    </div>
  );
}

/** "w03" or "w03-2" from the address, or null. */
export function sessionParamOf(raw: string | string[] | undefined): string | null {
  return typeof raw === "string" && /^w\d{2}(?:-\d)?$/.test(raw) ? raw : null;
}
