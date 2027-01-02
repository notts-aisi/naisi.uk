import { redirect } from "next/navigation";
import SeeAsBar from "@/features/courses/seeItAs/SeeAsBar";
import SeeAsWeek from "@/features/courses/seeItAs/SeeAsWeek";
import { openSeeAsPage } from "@/features/courses/seeItAs/open";
import styles from "@/features/courses/seeItAs/seeAs.module.css";
import { resolveWeekDoc } from "@/lib/courses/groupResolve";
import { seeAsPayload } from "@/lib/courses/seeItAs/payload";
import { seeAsPredictions } from "@/lib/courses/seeItAs/predictions";
import { opensWeek, placeOfNobody, seeAsAccess, seeAsDoor } from "@/lib/courses/seeItAs/reader";
import { seeAsPath, weekNumberOfParam } from "@/lib/courses/seeItAs/roles";
import { opensToReaderOf, seeAsWeekOf } from "@/lib/courses/seeItAs/week";
import { NOT_OPEN_YET_LINE, cannotOpenWords, noWeekWords, olderWeekWords } from "@/lib/courses/seeItAs/words";
import { isBlockWeek } from "@/lib/courses/weekBlocks/model";
import { weekDocId } from "@/lib/firestore/courses";

/**
 * A COURSE'S WEEK, SEEN AS ONE OF FOUR READERS ("See it as"), for an admin or
 * the course's lead (`openSeeAsPage`). Drawn by the member's own week page
 * for a reader who is nobody, with nothing done, from the run's own
 * documents (`seeAsPayload`), the week as the reader's group reads it
 * (`resolveWeekDoc`: the group's own copy when it has one), with the sealed
 * predictions card the reader meets on this week having sealed nothing
 * (`seeAsPredictions`). Typing and ticking work, held in the page
 * (`SeeAsWeek`). The group is in the query (`?group=`), and the router keeps
 * a page's components across a change of query alone, so `SeeAsWeek` is
 * keyed by the group: what was typed or ticked for one group is never drawn
 * for another, as the bar says when the group is changed from it.
 *
 * Whether the reader opens this week at all is the member's pages' own answer
 * (`seeAsDoor`, `opensWeek`); where they cannot, the page says so in one line.
 * A week that is not open to people taking part yet (the payload's own
 * answer for the week, `weekSchedule`) is still drawn, so staff can see a
 * week before it opens, under one staff line that says so; a facilitator
 * reads it as their own page draws it, with no line.
 */

export const dynamic = "force-dynamic";

export default async function SeeAsWeekPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string; role: string; n: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  const [{ runId, role: roleParam, n }, query] = await Promise.all([params, searchParams]);
  const asked = (Array.isArray(query.group) ? query.group[0] : query.group) ?? null;
  const asWeek = weekNumberOfParam(n);
  const open = await openSeeAsPage(runId, roleParam, { kind: "week", weekNumber: asWeek ?? 1 }, asked);
  const { db, seeAs, role, group } = open;
  // One spelling of a week ("3", never "03"); anything else is week 1.
  if (asWeek === null) redirect(seeAsPath(seeAs.run.id, role, { kind: "week", weekNumber: 1 }, asked));
  const weekNumber = asWeek;
  const frame = (content: React.ReactNode) => (
    <>
      <SeeAsBar {...open.bar} />
      {content}
    </>
  );

  const place = role === "no-group" ? await placeOfNobody(db, seeAs) : null;
  const door = seeAsDoor(seeAsAccess(seeAs, role, place));
  if (!opensWeek(door, weekNumber)) return frame(<p className={styles.cannot}>{cannotOpenWords(role)}</p>);

  const resolved = await resolveWeekDoc(db, seeAs.run.id, group?.id ?? null, weekDocId(weekNumber));
  const stored = resolved.week;
  if (!stored) return frame(<p className={styles.cannot}>{noWeekWords(weekNumber)}</p>);
  if (!isBlockWeek(stored)) return frame(<p className={styles.cannot}>{olderWeekWords(weekNumber)}</p>);

  const [payload, predictions] = await Promise.all([
    seeAsPayload(db, seeAs, role, group, place),
    seeAsPredictions(db, seeAs, role, group, weekNumber, new Date()),
  ]);
  if (!payload) return frame(<p className={styles.cannot}>{cannotOpenWords(role)}</p>);
  // Open to the reader by the payload's own answer; a facilitator reads every week, as on their own page.
  const opensToReader = opensToReaderOf(role, payload, weekNumber);
  return frame(
    <>
      {!opensToReader && <p className={styles.staffNote}>{NOT_OPEN_YET_LINE}</p>}
      <SeeAsWeek
      key={`group ${group?.id ?? ""}`}
      runId={seeAs.run.id}
      weekNumber={weekNumber}
      role={role}
      groupId={group?.id ?? null}
      week={seeAsWeekOf(stored, weekNumber)}
      payload={payload}
      guide={seeAs.guide}
      routes={seeAs.routes}
      predictions={predictions}
      />
    </>,
  );
}
