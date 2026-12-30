"use client";

import { createContext, useContext, useMemo } from "react";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import type { SeeAsHome as SeeAsHomeData } from "@/lib/courses/seeItAs/home";
import type { SeeAsRole } from "@/lib/courses/seeItAs/roles";
import { weekDocId } from "@/lib/firestore/courses";
import FacilitatorGroupPanelView, { type FacilitatorGroupPanelProps } from "../FacilitatorGroupPanelView";
import { SeeAsWrites, useSeeAsStore } from "../memberWrites";
import { PageLinksProvider } from "../pageLinks";
import RunHomeView, { type RunHomeCards } from "../RunHomeView";
import type { GroupRosterState } from "../useGroupRoster";
import type { WeekResult } from "../useWeek";
import ThisWeekCardView, { listsReadingsOf, type ThisWeekCardProps } from "../weekly/ThisWeekCardView";
import YourGroupView from "../weekly/YourGroupView";
import { seeAsPageLinks } from "./seeAsLinks";

/**
 * THE COURSE HOME IN "SEE IT AS": the member's own course home (`RunHomeView`),
 * drawn for a reader who is nobody from what the server built for them
 * (`src/lib/courses/seeItAs/home.ts`), inside writes that keep everything in
 * this page (`useSeeAsStore`, week 1's ticks as the home's own are). Never
 * the course home's shell (`RunHome`): no hook here reads the overview, the
 * ticks or the group's roster as whoever is signed in, and nothing copies
 * anything into My work.
 *
 * The cards the real home hands the view because they read their own routes
 * are drawn here from what the server read, and nothing else:
 *  - the updates: none (a course's updates are sent to its people);
 *  - this week's card: the week the server read for the card before the
 *    group first meets, the only week it lists readings from;
 *  - the group's card, for a participant: the group's facilitators, by the
 *    names everybody in the group reads, and nobody else;
 *  - a facilitator's card for their group: no people at all, under the bar's
 *    line that says names and work are not shown.
 * Every link leads within "See it as" or nowhere (`seeAsPageLinks`).
 */

/** What the reading cards are drawn from: the overview the view draws, and the week the server read. */
const Facts = createContext<{ data: OverviewPayload | null; firstWeek: SeeAsHomeData["firstWeek"] }>({ data: null, firstWeek: null });

/** A roster that has landed for the group, with nobody in it: no people drawn. */
function rosterOf(group: { id: string; name: string } | null, facilitators: GroupRosterState["facilitators"]): GroupRosterState {
  return { group, facilitators, members: [], notYetTold: false, notAnsweredYet: 0, memberCount: null, loading: false, error: null, reload: () => {} };
}

/** No updates: a course's updates are sent to its people. */
function NoUpdates() {
  return null;
}

/** This week's card, its readings (before the group first meets) from the week the server read, as the week's own hook would hand it. */
function SeeAsThisWeekCard(props: ThisWeekCardProps) {
  const { firstWeek } = useContext(Facts);
  let week: WeekResult = { status: "loading", week: null, forked: false, error: null };
  if (listsReadingsOf(props.variant, props.open)) {
    const read = firstWeek && firstWeek.weekNumber === props.weekNumber && firstWeek.week?.id === weekDocId(props.weekNumber) ? firstWeek : null;
    week = !read?.week
      ? { status: "missing", week: null, forked: read?.forked ?? false, error: null }
      : read.week.published
        ? { status: "ready", week: read.week, forked: read.forked, error: null }
        : { status: "unpublished", week: null, forked: read.forked, error: null };
  }
  return <ThisWeekCardView {...props} week={week} />;
}

/** The group's card for a participant: its facilitators, and nobody else in it. */
function SeeAsYourGroup(props: { groupId: string; groupName: string; selfUid: string | null; namesOnly: boolean; className?: string }) {
  const { data } = useContext(Facts);
  const group = data?.group && data.group.id === props.groupId ? data.group : null;
  const facilitators = (group?.facilitatorNames ?? []).map((name, index) => ({ uid: `${props.groupId}-${index}`, displayName: name }));
  return <YourGroupView {...props} roster={rosterOf(group ? { id: group.id, name: group.name } : null, facilitators)} />;
}

/** A facilitator's card for their group: no people part at all. */
function SeeAsFacilitatorGroupPanel(props: FacilitatorGroupPanelProps) {
  return <FacilitatorGroupPanelView {...props} roster={rosterOf(null, [])} />;
}

const SEE_AS_CARDS: RunHomeCards = {
  RunUpdates: NoUpdates,
  ThisWeekCard: SeeAsThisWeekCard,
  YourGroup: SeeAsYourGroup,
  FacilitatorGroupPanel: SeeAsFacilitatorGroupPanel,
};

export default function SeeAsHome({
  role,
  groupId,
  home,
}: {
  role: SeeAsRole;
  groupId: string | null;
  home: SeeAsHomeData;
}) {
  const { view, firstWeek } = home;
  const store = useSeeAsStore(view.runId, 1);
  const links = useMemo(() => seeAsPageLinks(view.runId, role, groupId), [view.runId, role, groupId]);
  const facts = useMemo(() => ({ data: view.data, firstWeek }), [view.data, firstWeek]);
  return (
    <PageLinksProvider links={links}>
      <SeeAsWrites store={store}>
        <Facts.Provider value={facts}>
          {/* The session card drawn locked: every answer a participant who has said nothing is offered, none pressable. */}
          <RunHomeView {...view} ticks={store.ticks} readingCards={SEE_AS_CARDS} sessionCardsLocked />
        </Facts.Provider>
      </SeeAsWrites>
    </PageLinksProvider>
  );
}
