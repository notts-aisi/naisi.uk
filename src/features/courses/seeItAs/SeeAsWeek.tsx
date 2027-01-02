"use client";

import { useMemo } from "react";
import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import type { GuideLinks } from "@/lib/courses/guide/model";
import type { PredictionsView } from "@/lib/courses/predictions/wire";
import type { CourseRoutes } from "@/lib/courses/routes/model";
import type { SeeAsRole } from "@/lib/courses/seeItAs/roles";
import type { WeekBlock } from "@/lib/courses/weekBlocks/model";
import { wordRuleOf } from "@/lib/courses/weekBlocks/wordRule";
import type { CourseWeekDoc } from "@/lib/firestore/courses";
import { SeeAsWrites, useSeeAsStore } from "../memberWrites";
import { PageLinksProvider } from "../pageLinks";
import BlockWeek from "../weekBlocks/BlockWeek";
import WeekOneLine from "../weekBlocks/WeekOneLine";
import SeeAsSessionCard from "./SeeAsSessionCard";
import { seeAsPageLinks } from "./seeAsLinks";
import YourSessionCard from "../YourSessionCard";

/**
 * A WEEK IN "SEE IT AS": the member's own week page (`BlockWeek`), drawn for
 * a reader who is nobody from the payload the server built for them
 * (`src/lib/courses/seeItAs/payload.ts`), inside writes that keep everything
 * in this page (`useSeeAsStore`): what is typed, ticked, picked, sent or
 * finished shows as it would and is gone on reload. No hook here reads or
 * writes as whoever is signed in: not `WeekView`, not the overview's or the
 * ticks' hooks, not the session card's answers.
 *
 * Its links to other weeks, to the course home and to Start here and the
 * Glossary stay in "See it as", for the same reader and group
 * (`seeAsPageLinks`); its link to the progress page, which has no "See it as",
 * and the way back to My programmes before groups go out, are drawn and lead
 * nowhere.
 * The session card is drawn locked (`SeeAsSessionCard`), for a participant
 * in a group, as the member's page draws Home's card for them. The sealed
 * predictions card is the one the reader meets having sealed nothing
 * (`predictions`), sealed in the page if they seal it.
 *
 * Usable from a client page handed a week that is not stored (the editor's
 * own "See it as"): hand it the week and a payload, and nothing leaves the page.
 */
export type SeeAsWeekDoc = CourseWeekDoc & { blocks: WeekBlock[] };

export default function SeeAsWeek({
  runId,
  weekNumber,
  role,
  groupId,
  week,
  payload,
  guide = null,
  routes = null,
  predictions = null,
}: {
  runId: string;
  weekNumber: number;
  role: SeeAsRole;
  groupId: string | null;
  week: SeeAsWeekDoc;
  payload: OverviewPayload;
  guide?: GuideLinks | null;
  routes?: CourseRoutes | null;
  /** The sealed predictions card this reader meets on this week, having sealed nothing, or null. */
  predictions?: PredictionsView | null;
}) {
  const store = useSeeAsStore(runId, weekNumber, predictions, wordRuleOf(payload.wordRule));
  const links = useMemo(() => seeAsPageLinks(runId, role, groupId), [runId, groupId, role]);
  // As the member's page hands it: Home's card, for somebody placed in a group, never before groups go out.
  const placed = payload.enrolment?.role === "learner" && !payload.beforeGroups && payload.group !== null;
  return (
    <PageLinksProvider links={links}>
      <SeeAsWrites store={store}>
        <BlockWeek
          runId={runId}
          weekNumber={weekNumber}
          uid=""
          week={week}
          forked={payload.forkedWeekIds.includes(week.id)}
          payload={payload}
          ticks={store.ticks}
          onTick={store.onTick}
          ownRows={store.ownRows}
          sharedNotes={null}
          leadFirstName={payload.leadFirstNames ?? payload.leadFirstName ?? payload.programme?.leadFirstName ?? null}
          leadCards={payload.beforeGroups ? <WeekOneLine line={payload.beforeGroups.line} /> : null}
          guide={guide}
          routes={routes}
          sessionCard={
            placed ? (
              <SeeAsSessionCard data={payload} />
            ) : payload.placeNoGroup ? (
              // As the member's page hands it to somebody with a place and no group yet.
              <YourSessionCard line={payload.placeNoGroup.sessionLine} />
            ) : null
          }
          predictions={predictions}
        />
      </SeeAsWrites>
    </PageLinksProvider>
  );
}
