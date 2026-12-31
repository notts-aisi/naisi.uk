import { redirect } from "next/navigation";
import ProgrammeMark from "@/components/ProgrammeMark";
import ConfirmFree from "@/features/applications/applyIntake/ConfirmFree";
import freeStyles from "@/features/applications/applyIntake/free.module.css";
import { VIEW_AS_NOTICE } from "@/features/applications/viewAsNotice";
import styles from "@/features/courses/facilitating/Facilitating.module.css";
import InvitationAnswer from "@/features/courses/facilitating/InvitationAnswer";
import own from "@/features/courses/facilitating/Invitation.module.css";
import { isAddressableId } from "@/lib/addressableId";
import { loadInvitationPage, type InvitationCourseLine, type InvitationPageModel } from "@/lib/courses/facilitating/invitationPage";
import * as I from "@/lib/courses/facilitating/invitationWords";
import { courseAndTerm } from "@/lib/courses/facilitating/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { getImpersonator, markerIsLive } from "@/lib/firebase/impersonation";
import { getCurrentUser } from "@/lib/firebase/session";

/**
 * THE PAGE AN INVITATION TO FACILITATE OPENS: "Would you run a group this
 * term?", the course's weeks and week 1, the sender's own line, the person's
 * own campuses and week (the free page's own parts, saved through the
 * person's own route, `POST /api/availability/usual/right`), why they would
 * like to facilitate, and "I can’t this term" or "Send".
 *
 * FOR THE PERSON INVITED, SIGNED IN, AND NOBODY ELSE. Anybody else is told
 * the page is somebody else's, in the ask page's own words, and shown nothing
 * of the invitation, the same as for an address that names none. Their own
 * invitation on a course no longer on the site draws the heading and the
 * sentence that it has closed, under the course line while there is a course
 * to name, never the form. A view-as
 * session sees the notice and nothing of the member's is read. Every value is
 * from records (`loadInvitationPage`), and the client parts take fields,
 * never a document.
 *
 * After yes: "You’re facilitating {course}." with the sentence that says
 * when they will hear about their group, and "Open the facilitator guide"
 * only while the guide's own gate admits them. After no: the ask page's own
 * two sentences. Nothing on it emails anybody.
 */

export const dynamic = "force-dynamic";

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.page}>
      <h1 className={styles.heading}>{title}</h1>
      {children}
    </div>
  );
}

function CourseLine({ courseLine }: { courseLine: InvitationCourseLine }) {
  return (
    <p className={own.courseLine}>
      <ProgrammeMark shown={courseLine.shownCrest} size={28} />
      <span>{courseAndTerm(courseLine.courseName, courseLine.term)}</span>
    </p>
  );
}

export default async function InvitedToFacilitatePage({ params }: { params: Promise<{ inviteId: string }> }) {
  const [{ inviteId }, user] = await Promise.all([params, getCurrentUser()]);
  if (!user) redirect("/login");

  if (markerIsLive(await getImpersonator(), user.uid)) {
    return (
      <Shell title={I.NOT_YOURS_HEADING}>
        <p className={styles.closedTitle}>{VIEW_AS_NOTICE.title}</p>
        <p className={styles.text}>{VIEW_AS_NOTICE.body}</p>
      </Shell>
    );
  }

  const db = getAdminDb();
  const model: InvitationPageModel =
    db && isAddressableId(inviteId) ? await loadInvitationPage(db, user, inviteId, new Date()) : { kind: "not-yours" };

  if (model.kind === "not-yours") {
    return (
      <Shell title={I.NOT_YOURS_HEADING}>
        <p className={styles.text}>{I.NOT_YOURS}</p>
      </Shell>
    );
  }

  if (model.kind === "closed") {
    return (
      <div className={styles.page}>
        {model.courseLine ? <CourseLine courseLine={model.courseLine} /> : null}
        <h1 className={styles.heading}>{I.PAGE_HEADING}</h1>
        <p className={styles.closed} role="status">
          {I.CLOSED}
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div>
        <CourseLine courseLine={model} />
        <h1 className={styles.heading} tabIndex={-1} id="facilitate-heading">
          {model.state === "yes" ? I.facilitatingHeading(model.courseName) : I.PAGE_HEADING}
        </h1>
        {model.state === "open" ? <p className={own.lede}>{I.pageLede(model.weeks, model.from)}</p> : null}
      </div>

      {model.state === "open" ? (
        <>
          {model.line ? (
            <figure className={own.quote}>
              <blockquote>“{model.line}”</blockquote>
              {model.senderName ? <figcaption>{I.senderUnder(model.senderName, model.senderLeads)}</figcaption> : null}
            </figure>
          ) : null}
          <h2 className={own.sectionTitle}>{I.WHICH_CAMPUSES}</h2>
          <div className={freeStyles.form}>
            <ConfirmFree usual={model.usual} campuses={model.campuses} applicationWeek={null} placeBy={null} confirmedOn={model.confirmedOn} />
          </div>
          <InvitationAnswer inviteId={model.inviteId} readsLine={I.readsYourAnswers(model.leadFirst)} />
        </>
      ) : model.state === "yes" ? (
        <>
          <p className={own.after}>{I.GROUP_LATER}</p>
          {model.guideHref ? (
            <a className={styles.guideLink} href={model.guideHref}>
              {I.OPEN_THE_GUIDE}
            </a>
          ) : null}
        </>
      ) : (
        <div className={styles.closed} role="status">
          <p className={styles.closedTitle}>{I.SAID_NO_HEADING}</p>
          <p className={styles.text}>{I.saidNoText(model.courseName)}</p>
        </div>
      )}
    </div>
  );
}
