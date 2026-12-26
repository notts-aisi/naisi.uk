"use client";

import type { OverviewPayload } from "@/app/api/courses/runs/[runId]/overview/route";
import NextSessionCards from "../nextSession/NextSessionCards";
import { CardRefresh } from "../nextSession/refresh";
import { useNextSessionAnswers } from "../nextSession/useNextSessionAnswers";

/**
 * THE SESSION CARD BESIDE A WEEK IN SECTIONS, on a laptop: the person's next
 * session, Home's own card (`NextSessionCards`, `home`), with its "Can't make
 * it" and the rest from the same server answers Home reads
 * (`useNextSessionAnswers`). Nothing can be pressed until the answers say
 * this is not an admin looking as the member, as on Home. Drawn only for
 * somebody holding a place in a group; on a phone the page leaves it to the
 * course's own page, where the card always is.
 */
export default function WeekSessionCard({ runId, data }: { runId: string; data: OverviewPayload }) {
  const learner = data.enrolment?.role === "learner" ? data.enrolment : null;
  const group = data.group ?? null;
  const { answers, reload } = useNextSessionAnswers(runId, learner !== null && group !== null);
  if (!learner || !group) return null;
  return (
    <CardRefresh.Provider value={reload}>
      <NextSessionCards runId={runId} data={data} answers={answers} locked={answers ? answers.viewAs : true} home calendar={learner.groupId === group.id} />
    </CardRefresh.Provider>
  );
}
