import Link from "next/link";
import type { ReactNode } from "react";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import shared from "./editor.module.css";

/**
 * What a committee screen shows somebody it is not for.
 *
 * Rendered as ordinary HTML in place of the page, never as a redirect: a
 * person who followed a link here is told plainly what is and is not theirs,
 * with somewhere to go next.
 *
 * "No application form here" is the answer both for a form that does not
 * exist and for one the caller has no role on. Whether a form or a programme
 * exists is not something a stranger is told, so the two read the same.
 */

const FORMS_PATH = "/admin/admissions/forms";

/** The frame every refusal is drawn in. Exported for a page with a refusal of its own. */
export function Refusal({
  title,
  children,
  href,
  action,
}: {
  title: string;
  children: ReactNode;
  href: string;
  action: string;
}) {
  return (
    <ApplicationsRoot className={shared.page}>
      <section className={`${shared.card} ${shared.empty}`}>
        <h1 className={shared.cardTitle}>{title}</h1>
        <p className={shared.cardNote}>{children}</p>
        <div className={shared.emptyActions}>
          <Link href={href} className={shared.btn}>
            {action}
          </Link>
        </div>
      </section>
    </ApplicationsRoot>
  );
}

/** The way on from every page that turns an intake's reviewer away: its Review tab, in these words. */
export const GO_TO_REVIEW = "Go to Review";

/**
 * WHAT A REVIEWER IS SHOWN on a page of a programme that is its lead's and an
 * admin's, with the way back to what they are here for. On a combined form,
 * the programme's Applications tab, in the page's own words (`action`). On an
 * intake of a per-course term (`perCourse`), whose applications are read on
 * its Review tab, that tab, in the same words on every page.
 */
export function ReviewerRefusal({
  roundId,
  programmeId,
  perCourse = false,
  title,
  action = "Go to applications",
  children,
}: {
  roundId: string;
  programmeId: string;
  /** The programme is an intake of a per-course term. */
  perCourse?: boolean;
  title: string;
  /** The way back's words on a combined form. */
  action?: string;
  children: ReactNode;
}) {
  return (
    <Refusal
      title={title}
      href={`${FORMS_PATH}/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/${perCourse ? "review" : "applications"}`}
      action={perCourse ? GO_TO_REVIEW : action}
    >
      {children}
    </Refusal>
  );
}

export function NoFormHere() {
  return (
    <Refusal title="There is no application form here" href={FORMS_PATH} action="See application forms">
      It may have been removed, or the link may be wrong. The forms you work on are listed under
      Admissions.
    </Refusal>
  );
}

export function NoProgrammeHere({ roundId }: { roundId: string }) {
  return (
    <Refusal
      title="There is no programme here"
      href={`${FORMS_PATH}/${encodeURIComponent(roundId)}`}
      action="See this term’s programmes"
    >
      It may have been removed, or the link may be wrong. The programmes you work on are listed on
      the term’s page.
    </Refusal>
  );
}

export function FormIsAdminOnly({ roundId }: { roundId: string }) {
  return (
    <Refusal
      title="Only an admin can change the application form"
      href={`${FORMS_PATH}/${encodeURIComponent(roundId)}`}
      action="See this term’s programmes"
    >
      The form is the same for every programme, so its questions and dates are an admin’s to set.
      Ask an admin if one of your programme’s questions needs changing.
    </Refusal>
  );
}

export function SettingsAreTheLeads({ roundId, programmeId }: { roundId: string; programmeId: string }) {
  return (
    <Refusal
      title="Settings are the lead’s"
      href={`${FORMS_PATH}/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/applications`}
      action="Go to applications"
    >
      You review this programme’s applications. Its settings are changed by its lead or an admin.
    </Refusal>
  );
}
