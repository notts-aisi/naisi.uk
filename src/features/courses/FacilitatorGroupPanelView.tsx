"use client";

import Link from "./PageLink";
import Card from "@/components/ui/Card";
import InitialsChip from "@/components/ui/InitialsChip";
import MemberName from "@/components/ui/MemberName";
import Skeleton from "@/components/ui/Skeleton";
import { clockWords } from "@/lib/courses/sessionChange/words";
import { NOBODY_IN_GROUP, notAnsweredYetLine, openGroupWords } from "@/lib/courses/facilitatorPageWords";
import { weekGuideLink, type FacilitatorGuideProp } from "@/lib/courses/facilitatorGuide/links";
import { NAMES_WHEN_GROUPS_GO_OUT } from "./groupNamesWords";
import { weekHref } from "./links";
import type { OverviewGroup } from "@/app/api/courses/runs/[runId]/overview/route";
import type { GroupRosterState } from "./useGroupRoster";
import styles from "./FacilitatorGroupPanel.module.css";

/**
 * ONE FACILITATED GROUP'S CARD: when it meets, who is in it, and the tools for
 * running it (the roster, the register, the review queue, its own email lane).
 *
 * ── WHY IT IS ITS OWN COMPONENT ─────────────────────────────────────────────
 * Each card needs its own roster fetch, and a hook cannot be called in a loop.
 * The run home used to draw at most one of these, so the hook sat at the top
 * of the page, and a facilitator holding two groups got nothing at all.
 *
 * ── WHY IT NOW DRAWS A SCHEDULE ─────────────────────────────────────────────
 * Holding two groups is ordinary here, and two groups can be paced apart: one
 * on the run's clock, one three weeks behind. The page's hero can only name
 * one week, and for a facilitator with no placement of their own it names the
 * RUN's, which is nobody's. So each card carries its own group's week, its own
 * date range and its own next session, resolved server-side through
 * `resolveGroupCalendar` and travelling on `OverviewGroup.calendar`.
 *
 * That is the difference the card exists to show. Two cards, two week numbers,
 * two date ranges, and a line saying so on whichever group has left the run's
 * schedule.
 *
 * The cohort-wide link (announcements) is passed in rather than derived here,
 * and only the first card is asked to draw it: it addresses the RUN, and
 * repeating it under every group would read as separate lanes.
 *
 * Both email links open Messages, set to the group or the cohort, where
 * Messages would start with that audience for the person reading; the run's
 * own email pages stay the way in everywhere else, until they go
 * (`src/lib/messages/handover.ts`).
 *
 * THE DRAWING, from the roster it is handed: `FacilitatorGroupPanel` reads
 * the group's roster and draws this; "See it as" draws this with no roster
 * to show, so no person in the group is named.
 */

export type FacilitatorGroupPanelProps = {
  runId: string;
  group: OverviewGroup;
  /**
   * Week numbers that are actually authored and published on this run. The
   * card picks its OWN group's week out of this list rather than being handed
   * a week: a facilitator holding two groups a fortnight apart would otherwise
   * get the same "Open week 5 materials" link on both cards, one of which is
   * three weeks ahead of the room it sits under.
   */
  publishedWeekNumbers: readonly number[];
  showCohortLinks: boolean;
  /**
   * Messages set to this group, where Messages would start with it for the
   * person reading (`messagesEntriesFor`); null keeps "Email the group" on
   * the group's own email page.
   */
  emailGroupHref?: string | null;
  /** Messages set to the run's cohort, in the same way; null keeps the run's own page. */
  emailCohortHref?: string | null;
  /**
   * The course's facilitator guide, handed by the server page only to
   * somebody the guide admits: "Facilitator guide for week 2", for the week
   * of this group's next session, when that week is loaded. Null draws none.
   */
  facilitatorGuide?: FacilitatorGuideProp | null;
};

export type FacilitatorGroupPanelViewProps = FacilitatorGroupPanelProps & {
  /** The group's roster as read, or one with no group in it, which draws no people. */
  roster: GroupRosterState;
};

/**
 * Module scoped: constructing an `Intl.DateTimeFormat` is expensive relative
 * to using one (the `weekPlan.ts` precedent). `timeZone: "UTC"` because these
 * are civil dates parsed at UTC midnight, dates rather than instants, and
 * re-zoning one can only move it.
 */
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});

const WEEKDAY_DAY_MONTH = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  weekday: "long",
  day: "numeric",
  month: "long",
});

function formatDateKey(dateKey: string, format: Intl.DateTimeFormat): string | null {
  if (!dateKey) return null;
  const parsed = new Date(`${dateKey}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : format.format(parsed);
}

/**
 * The card's headline for this group's position: a week counter while it is
 * running, the break's own name during one, and an honest sentence at either
 * end of term. Null when the group has no usable calendar at all, on which the
 * card falls back to saying nothing rather than inventing a week.
 */
function weekLine(calendar: OverviewGroup["calendar"]): string | null {
  const current = calendar.currentWeek;
  if (!current) return null;

  if (current.phase === "before") {
    const when = formatDateKey(calendar.firstSessionDate, DAY_MONTH);
    return when ? `First session ${when}` : "Not started yet";
  }
  if (current.phase === "after") return "This group has finished";
  if (current.breakLabel) return current.breakLabel;

  const number = current.weekNumber ?? current.anchorWeekNumber;
  if (number < 1) return null;
  return calendar.totalWeeks > 0
    ? `Week ${number} of ${calendar.totalWeeks}`
    : `Week ${number}`;
}

/** "26 October to 6 December", or null when the group has no dated sessions. */
function rangeLine(calendar: OverviewGroup["calendar"]): string | null {
  const first = formatDateKey(calendar.firstSessionDate, DAY_MONTH);
  const last = formatDateKey(calendar.lastSessionDate, DAY_MONTH);
  if (!first || !last) return null;
  return first === last ? first : `${first} to ${last}`;
}

/**
 * The week THIS group's materials link should open: the week it is on, the
 * week it will return to during a break, week 1 before it starts. Null when
 * the group has no calendar, or when that week has not been published.
 */
function materialsWeek(
  calendar: OverviewGroup["calendar"],
  published: readonly number[],
): number | null {
  const current = calendar.currentWeek;
  if (!current) return null;
  const number =
    current.phase === "before"
      ? 1
      : (current.weekNumber ??
        (current.anchorWeekNumber > 0 ? current.anchorWeekNumber : 0));
  if (number < 1) return null;
  return published.includes(number) ? number : null;
}

/** "Next: Tuesday 3 November, 6pm". Null once the term is over. */
function nextLine(calendar: OverviewGroup["calendar"]): string | null {
  const next = calendar.nextSession;
  if (!next) return null;
  const when = formatDateKey(next.dateKey, WEEKDAY_DAY_MONTH);
  if (!when) return null;
  const at = clockWords(next.startTimeLocal);
  return at ? `Next: ${when}, ${at}` : `Next: ${when}`;
}

export default function FacilitatorGroupPanelView({
  runId,
  group,
  publishedWeekNumbers,
  showCohortLinks,
  emailGroupHref = null,
  emailCohortHref = null,
  facilitatorGuide = null,
  roster,
}: FacilitatorGroupPanelViewProps) {
  const groupHref = `/learn/${encodeURIComponent(runId)}/group/${encodeURIComponent(group.id)}`;

  const week = weekLine(group.calendar);
  const range = rangeLine(group.calendar);
  const next = nextLine(group.calendar);
  const showSchedule = Boolean(week || range || next);
  const targetWeekNumber = materialsWeek(group.calendar, publishedWeekNumbers);
  // The guide for the week this group meets next, when that week is loaded.
  const guideWeek = weekGuideLink(facilitatorGuide, group.calendar.nextSession?.weekNumber ?? null);

  return (
    <Card as="section" padding="md" className={styles.panel}>
      <h3 className={styles.panelTitle}>You facilitate {group.name}</h3>

      {/* THIS group's calendar, never the run's. See the header. */}
      {showSchedule && (
        <div className={styles.schedule}>
          {week && <p className={styles.scheduleWeek}>{week}</p>}
          {range && <p className={styles.scheduleLine}>{range}</p>}
          {next && <p className={styles.scheduleLine}>{next}</p>}
          {group.calendar.source === "group" && (
            <p className={styles.scheduleOwnPace}>
              This group runs on its own schedule, not the cohort&apos;s.
            </p>
          )}
        </div>
      )}

      {roster.loading && (
        <Skeleton lines={2} height="1.25rem" ariaLabel="Loading the roster…" />
      )}
      {roster.error && <p className={styles.panelNote}>{roster.error.message}</p>}
      {roster.group &&
        (roster.members.length === 0 ? (
          <p className={styles.panelNote}>
            {roster.notYetTold
              ? NAMES_WHEN_GROUPS_GO_OUT
              : roster.notAnsweredYet > 0
                ? `${NOBODY_IN_GROUP} ${notAnsweredYetLine(roster.notAnsweredYet)}`
                : "No one is placed in this group yet."}
          </p>
        ) : (
          /* Names only, because the roster route sends nothing else, and this is a
             cohort surface. InitialsChip is decorative and aria-hidden, so the
             name always renders beside it. Then how many more were asked to
             accept the group and have not answered, never who. */
          <>
          <ul className={styles.roster}>
            {roster.members.map((member) => (
              <li key={member.uid} className={styles.rosterItem}>
                <InitialsChip name={member.displayName} uid={member.uid} size="sm" />
                <span>
                  <MemberName name={member.displayName} />
                </span>
              </li>
            ))}
          </ul>
          {roster.notAnsweredYet > 0 && <p className={styles.panelNote}>{notAnsweredYetLine(roster.notAnsweredYet)}</p>}
          </>
        ))}

      {/* The group's own page, by its name: the register and the roster
          are there. Unconditional: a facilitator's own tools stay reachable
          in a week nobody has published yet. */}
      <Link className={styles.panelLink} href={groupHref}>
        {openGroupWords(group.name)}
        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
      </Link>

      {guideWeek && (
        <Link className={styles.panelLink} href={guideWeek.href}>
          {guideWeek.label}
          <span className={styles.arrow} aria-hidden="true">
            →
          </span>
        </Link>
      )}

      {/* Messages, set to this group, does what the group's email page did,
          its phone notification included; the old page stays the way in
          where Messages would not start with the group (`emailGroupHref`). */}
      <Link className={styles.panelLink} href={emailGroupHref ?? `${groupHref}/email`}>
        Email the group
        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
      </Link>

      {/* Unconditional, unlike the materials link below: the review queue is
          where a facilitator's own work is, and it stays reachable even in a
          week nobody has published yet. */}
      <Link className={styles.panelLink} href={`${groupHref}/review`}>
        Review exercises
        <span className={styles.arrow} aria-hidden="true">
          →
        </span>
      </Link>

      {/* Only for someone who staffs the RUN (see the `canEmailCohort` prop
          on RunHome). A group facilitator has the link above and not this one:
          their room is theirs, the cohort is not. */}
      {showCohortLinks && (
        <Link
          className={styles.panelLink}
          href={emailCohortHref ?? `/learn/${encodeURIComponent(runId)}/email`}
        >
          Email the whole cohort
          <span className={styles.arrow} aria-hidden="true">
            →
          </span>
        </Link>
      )}

      {targetWeekNumber !== null && (
        <Link
          className={styles.panelLink}
          href={weekHref(runId, targetWeekNumber)}
        >
          Open week {targetWeekNumber} materials
          <span className={styles.arrow} aria-hidden="true">
            →
          </span>
        </Link>
      )}
    </Card>
  );
}
