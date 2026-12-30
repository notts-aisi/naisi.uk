"use client";

import { useGroupRoster } from "./useGroupRoster";
import FacilitatorGroupPanelView, { type FacilitatorGroupPanelProps } from "./FacilitatorGroupPanelView";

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
 * The drawing is `FacilitatorGroupPanelView`; this reads the group's roster
 * for it, as the facilitator reading their own page.
 */
export default function FacilitatorGroupPanel(props: FacilitatorGroupPanelProps) {
  /*
    The shared hook, the same one the facilitator group page and the email
    composer read from. It carries a manual refresh and a null-vs-zero member
    count that this page uses neither of; what it removes is the second copy of
    the fetch, the stale-response guard and the error copy.
  */
  const roster = useGroupRoster(props.group.id);
  return <FacilitatorGroupPanelView {...props} roster={roster} />;
}
