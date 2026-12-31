import StartHere from "@/features/courses/guide/StartHere";
import { reflectionReadersFor } from "@/features/courses/guide/door";
import { openGuidePage } from "@/features/courses/guide/pageGate";
import { seeItAsLinkFor } from "@/features/courses/seeItAs/link";
import { loadRunGuide, startHereFactsFor } from "@/lib/courses/guide/load";
import { fillStartHere } from "@/lib/courses/guide/slots";
import { onThisSiteWords } from "@/lib/courses/guide/words";

/**
 * A programme's Start here: the run's own
 * document (`loadRunGuide`), open to exactly the people the run's week 1
 * opens to (`openGuidePage`). The box under "Reflections." names who reads
 * this reader's reflections from records: their group's facilitators and every
 * lead of the programme, or the line's general form before they have a group.
 * A date its words name (`{first day}`) is filled as the page draws, from
 * the run the gate already holds and the course's day-before time
 * (`fillStartHere`); nothing filled is stored.
 */

export const dynamic = "force-dynamic";

export default async function StartHerePage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const page = await openGuidePage(runId, "start-here");
  const [guide, readers] = page.db
    ? await Promise.all([loadRunGuide(page.db, page.access.run.id), reflectionReadersFor(page.db, page.access)])
    : [{ startHere: null, glossary: null }, { facilitatorFirstNames: [], asFacilitator: false }];
  // "See it as" this page, for an admin or the run's lead, never in a view-as session.
  const seeItAs = await seeItAsLinkFor(page.access, { kind: "start-here" }).catch(() => null);
  const startHere = guide.startHere && page.db ? fillStartHere(guide.startHere, await startHereFactsFor(page.db, page.access.run, guide.startHere)) : guide.startHere;
  return (
    <StartHere
      backHref={page.backHref}
      programmeName={page.programmeName}
      eyebrow={page.eyebrow}
      doc={startHere}
      onThisSite={onThisSiteWords({ ...readers, leadFirstName: page.leadFirstNames })}
      glossaryHref={guide.glossary ? `/learn/${encodeURIComponent(runId)}/glossary` : null}
      {...(seeItAs ? { seeItAsHref: seeItAs } : {})}
    />
  );
}
