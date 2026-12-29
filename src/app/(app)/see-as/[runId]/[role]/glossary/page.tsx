import Glossary from "@/features/courses/guide/Glossary";
import SeeAsBar from "@/features/courses/seeItAs/SeeAsBar";
import { openSeeAsPage } from "@/features/courses/seeItAs/open";
import styles from "@/features/courses/seeItAs/seeAs.module.css";
import { guideEyebrow } from "@/lib/courses/guide/words";
import { loadRunGuide } from "@/lib/courses/guide/load";
import { placeBeforeGroups, seeAsAccess, seeAsDoor } from "@/lib/courses/seeItAs/reader";
import { seeAsPath } from "@/lib/courses/seeItAs/roles";
import { cannotOpenWords } from "@/lib/courses/seeItAs/words";

/**
 * A COURSE'S GLOSSARY, SEEN AS ONE OF FOUR READERS ("See it as"), for an
 * admin or the course's lead (`openSeeAsPage`): the run's own document, as
 * everybody it opens to reads it, open to exactly the people the run's week
 * 1 opens to (`guideDoor`, asked of the reader).
 */

export const dynamic = "force-dynamic";

export default async function SeeAsGlossaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string; role: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  const [{ runId, role: roleParam }, query] = await Promise.all([params, searchParams]);
  const asked = (Array.isArray(query.group) ? query.group[0] : query.group) ?? null;
  const open = await openSeeAsPage(runId, roleParam, { kind: "glossary" }, asked);
  const { db, seeAs, role, group } = open;
  const place = role === "no-group" ? await placeBeforeGroups(db, seeAs) : null;
  if (seeAsDoor(seeAsAccess(seeAs, role, place)) === null) {
    return (
      <>
        <SeeAsBar {...open.bar} />
        <p className={styles.cannot}>{cannotOpenWords(role)}</p>
      </>
    );
  }
  const guide = await loadRunGuide(db, seeAs.run.id);
  const programmeName = seeAs.programme?.shortName || seeAs.run.courseTitle || "Your programme";
  return (
    <>
      <SeeAsBar {...open.bar} />
      <Glossary
        backHref={seeAsPath(seeAs.run.id, role, { kind: "week", weekNumber: 1 }, group?.id ?? null)}
        programmeName={programmeName}
        eyebrow={guideEyebrow(seeAs.programme?.kind ?? null, programmeName)}
        doc={guide.glossary}
      />
    </>
  );
}
