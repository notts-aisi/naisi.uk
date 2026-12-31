import StartHere from "@/features/courses/guide/StartHere";
import { facilitatorFirstNamesOf } from "@/features/courses/guide/door";
import SeeAsBar from "@/features/courses/seeItAs/SeeAsBar";
import { openSeeAsPage } from "@/features/courses/seeItAs/open";
import styles from "@/features/courses/seeItAs/seeAs.module.css";
import { guideEyebrow, onThisSiteWords } from "@/lib/courses/guide/words";
import { loadRunGuide, startHereFactsFor } from "@/lib/courses/guide/load";
import { fillStartHere } from "@/lib/courses/guide/slots";
import { placeOfNobody, seeAsAccess, seeAsDoor } from "@/lib/courses/seeItAs/reader";
import { seeAsPath } from "@/lib/courses/seeItAs/roles";
import { cannotOpenWords } from "@/lib/courses/seeItAs/words";

/**
 * A COURSE'S START HERE, SEEN AS ONE OF FOUR READERS ("See it as"), for an
 * admin or the course's lead (`openSeeAsPage`): the run's own document, open
 * to exactly the people its week 1 opens to (`guideDoor`, asked of the
 * reader), with the "On this site:" box naming who reads that reader's
 * reflections as the member's own Start here names them
 * (`onThisSiteWords`): a participant's group's facilitators and the lead, a
 * facilitator's own read by the lead and admins, and before a group, the
 * line's general form. A date its words name is filled from the run's own
 * dates and the course's day-before time as the member's page fills it
 * (`fillStartHere`).
 */

export const dynamic = "force-dynamic";

export default async function SeeAsStartHerePage({
  params,
  searchParams,
}: {
  params: Promise<{ runId: string; role: string }>;
  searchParams: Promise<{ group?: string | string[] }>;
}) {
  const [{ runId, role: roleParam }, query] = await Promise.all([params, searchParams]);
  const asked = (Array.isArray(query.group) ? query.group[0] : query.group) ?? null;
  const open = await openSeeAsPage(runId, roleParam, { kind: "start-here" }, asked);
  const { db, seeAs, role, group } = open;
  const place = role === "no-group" ? await placeOfNobody(db, seeAs) : null;
  if (seeAsDoor(seeAsAccess(seeAs, role, place)) === null) {
    return (
      <>
        <SeeAsBar {...open.bar} />
        <p className={styles.cannot}>{cannotOpenWords(role)}</p>
      </>
    );
  }
  const [guide, facilitatorFirstNames] = await Promise.all([
    loadRunGuide(db, seeAs.run.id),
    role === "participant" || role === "co-facilitator" ? facilitatorFirstNamesOf(db, group) : Promise.resolve([]),
  ]);
  const programmeName = seeAs.programme?.shortName || seeAs.run.courseTitle || "Your programme";
  const startHere = guide.startHere ? fillStartHere(guide.startHere, await startHereFactsFor(db, seeAs.run, guide.startHere, seeAs.courseDoc)) : null;
  return (
    <>
      <SeeAsBar {...open.bar} />
      <StartHere
        backHref={seeAsPath(seeAs.run.id, role, { kind: "week", weekNumber: 1 }, group?.id ?? null)}
        programmeName={programmeName}
        eyebrow={guideEyebrow(seeAs.programme?.kind ?? null, programmeName)}
        doc={startHere}
        onThisSite={onThisSiteWords({ facilitatorFirstNames, leadFirstName: seeAs.leadFirstNames, asFacilitator: role === "facilitator" })}
        glossaryHref={guide.glossary ? seeAsPath(seeAs.run.id, role, { kind: "glossary" }, group?.id ?? null) : null}
      />
    </>
  );
}
