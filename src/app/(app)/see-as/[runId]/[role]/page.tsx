import SeeAsBar from "@/features/courses/seeItAs/SeeAsBar";
import SeeAsHome from "@/features/courses/seeItAs/SeeAsHome";
import { openSeeAsPage } from "@/features/courses/seeItAs/open";
import styles from "@/features/courses/seeItAs/seeAs.module.css";
import { seeAsHome } from "@/lib/courses/seeItAs/home";
import { placeOfNobody } from "@/lib/courses/seeItAs/reader";
import { cannotOpenWords } from "@/lib/courses/seeItAs/words";

/**
 * A COURSE'S HOME, SEEN AS ONE OF FOUR READERS ("See it as"), for an admin or
 * the course's lead (`openSeeAsPage`). Drawn by the member's own course home
 * (`RunHomeView`) for a reader who is nobody, from the run's own documents
 * (`seeAsHome`): a participant placed in the chosen group with nothing done,
 * a facilitator of it with nobody in it, a co-facilitator as a participant,
 * and somebody with a place and no group yet as the learning space answers
 * them: on a course of a per-course term the home opens to them, with "Your
 * session" where the session card goes and each week open as the one
 * function says; on a combined form it does not open (week 1 alone does,
 * through its door), and the page says so in one line. Answering the time question and Add to calendar work, held in the
 * page (`SeeAsHome`).
 *
 * The group is in the query (`?group=`), and the router keeps a page's
 * components across a change of query alone, so `SeeAsHome` is keyed by the
 * group: what was answered or pressed for one group is never drawn for
 * another, as the bar says when the group is changed from it.
 */

export const dynamic = "force-dynamic";

export default async function SeeAsHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string; role: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  const [{ runId, role: roleParam }, query] = await Promise.all([params, searchParams]);
  const asked = (Array.isArray(query.group) ? query.group[0] : query.group) ?? null;
  const open = await openSeeAsPage(runId, roleParam, { kind: "home" }, asked);
  const { db, seeAs, role, group } = open;
  const place = role === "no-group" ? await placeOfNobody(db, seeAs) : null;
  const home = await seeAsHome(db, seeAs, role, group, place, new Date());
  return (
    <>
      <SeeAsBar {...open.bar} />
      {home ? <SeeAsHome key={`group ${group?.id ?? ""}`} role={role} groupId={group?.id ?? null} home={home} /> :<p className={styles.cannot}>{cannotOpenWords(role)}</p>}
    </>
  );
}
