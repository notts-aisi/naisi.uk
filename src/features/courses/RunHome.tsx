"use client";

import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Skeleton from "@/components/ui/Skeleton";
import FacilitatorGroupPanel from "./FacilitatorGroupPanel";
import RunUpdates from "./updates/RunUpdates";
import { useRunOverview } from "./useRunOverview";
import { useSyncTasks } from "./useSyncTasks";
import ThisWeekCard from "./weekly/ThisWeekCard";
import YourGroup from "./weekly/YourGroup";
import { useMaterialTicks } from "./weekly/useMaterialTicks";
import LiveMemberWrites from "./memberWritesLive";
import { OverviewRefresh } from "./nextSession/refresh";
import RunHomeView, { type RunHomeCards, type RunHomeProps } from "./RunHomeView";
import weekly from "./weekly/weekly.module.css";
import styles from "./RunHome.module.css";

/**
 * THE PROGRAMME HOME, AS THE SIGNED-IN PERSON READS IT: every hook that reads
 * or writes as them, and nothing drawn but the page while it loads and the
 * page that says it could not.
 *
 * It reads the overview (`useRunOverview`), their ticks (`useMaterialTicks`),
 * and copies their course weeks into My work (`useSyncTasks`), then hands
 * the page to `RunHomeView` with the cards that read their own routes (the
 * updates, this week's card, their group, each group they facilitate),
 * inside the live writes (`LiveMemberWrites`), so every press on the view's
 * cards is the route it always was. The view draws; it reads, writes and
 * imports nothing of anybody's, which is what lets "See it as" draw the same
 * view for a reader who is nobody.
 */

type Props = RunHomeProps;

/** The cards that read as whoever is signed in: the course home's own. */
const LIVE_CARDS: RunHomeCards = { RunUpdates, ThisWeekCard, YourGroup, FacilitatorGroupPanel };

// ---------------------------------------------------------------------------
// Loading state
// ---------------------------------------------------------------------------

function RunHomeSkeleton() {
  return (
    <div className={weekly.programme}>
      <div className={weekly.head}>
        <Skeleton width="12rem" height="0.875rem" ariaLabel="Loading this course…" />
        <Skeleton width="20rem" height="2.25rem" ariaLabel="" />
        <Skeleton width="24rem" height="1.25rem" ariaLabel="" />
      </div>
      <div className={styles.stack}>
        <Skeleton width="100%" height="10rem" radius="var(--radius-lg)" ariaLabel="" />
        <Skeleton width="100%" height="8rem" radius="var(--radius-lg)" ariaLabel="" />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// RunHome
// ---------------------------------------------------------------------------

export default function RunHome(props: Props) {
  const { runId, uid = null } = props;
  const { data, error, reload } = useRunOverview(runId);

  // Somebody taking part, on an active enrolment, ticks; nobody else does.
  const learner = data?.enrolment?.role === "learner" ? data.enrolment : null;
  // Week 1 takes ticks until the programme closes.
  const weekOneWork = data?.weeks.find((week) => week.weekNumber === 1)?.work ?? null;
  const weekOneTakesTicks = weekOneWork ? !weekOneWork.closed : true;
  const ticks = useMaterialTicks(runId, uid, 1, learner?.status === "active" && weekOneTakesTicks);

  /*
    P10, the primary mirror trigger. The gate is an ACTIVE ENROLMENT, the
    sync-tasks route's own: learner or facilitator, and nothing else. The
    anchor week is dedupe key material only (see useSyncTasks): never sent.
  */
  useSyncTasks(
    runId,
    data?.enrolment?.status === "active",
    data?.currentWeek?.anchorWeekNumber ?? null,
  );

  if (!data) {
    if (error) {
      return (
        <div className={styles.page}>
          <EmptyState
            title="Couldn't load this course"
            body={error.message}
            action={<Button onClick={reload}>Try again</Button>}
          />
        </div>
      );
    }
    return <RunHomeSkeleton />;
  }

  // Every write the view's cards make is the route it always was (`LiveMemberWrites`).
  return (
    <LiveMemberWrites>
      {/* A press on the session card that changes what the overview carries has it read again. */}
      <OverviewRefresh.Provider value={reload}>
        <RunHomeView {...props} data={data} ticks={ticks} readingCards={LIVE_CARDS} />
      </OverviewRefresh.Provider>
    </LiveMemberWrites>
  );
}
