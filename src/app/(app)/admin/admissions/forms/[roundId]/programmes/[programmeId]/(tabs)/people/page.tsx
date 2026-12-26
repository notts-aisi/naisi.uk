import { NoProgrammeHere, Refusal } from "@/features/applications/editor/Refusals";
import shared from "@/features/applications/editor/editor.module.css";
import ProgrammePeople from "@/features/applications/people/ProgrammePeople";
import { loadHubProgrammePeople } from "@/lib/applications/people/hubLoad";
import { GO_TO_REVIEW, NOT_YOURS_TITLE, NOT_YOURS_WHY, NOT_YOURS_WHY_INTAKE, notSentWords } from "@/lib/applications/people/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * One programme's People tab: everyone who holds a place on
 * it or gave it back, with their group, their reply to "I'm coming" and its
 * day, when they are free as fit marks against the run's groups, and where
 * their place stands.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadHubProgrammePeople`), decided
 * from the term before anybody is read. A reviewer is told the tab is the
 * lead's and an admin's; somebody with no role on the programme is told there
 * is no programme here, whether or not it exists.
 *
 * A TERM OF EITHER KIND: a programme on a combined form is read by the tab's
 * own loader as before; an intake of a per-course term from the list of
 * everybody on the course, drawn in the same table with no "When they’re
 * free" column (nobody's week is read for staff there) and no degree line.
 * An intake's reviewer is refused in words true of that tab, and sent to the
 * intake's Review, which they open, rather than to Applications.
 *
 * Every row and every count is worked out on the server, from records, and
 * the table only draws them and filters them. A lead is sent names, degree
 * lines and replies, never an email address or anything written under access
 * requirements; an admin is sent the same, and reads those where they always
 * have.
 *
 * `?person=<uid>` opens the tab on one person's row, drawn: the filter that
 * holds it, the search set to the name it already carries, and enough pages
 * (`openedOn`). Where search sends a lead (`src/lib/search/load.ts`). A uid
 * that is no row here opens the tab as usual, saying nothing about it.
 */
export default async function ProgrammePeoplePage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string }>;
  searchParams?: Promise<{ person?: string | string[] }>;
}) {
  const [{ roundId, programmeId }, user] = await Promise.all([params, requireAdmissionsPage()]);
  const personParam = (await (searchParams ?? Promise.resolve({} as { person?: string | string[] }))).person;
  const db = getAdminDb();
  const outcome = db ? await loadHubProgrammePeople(db, user, roundId, programmeId) : null;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  if (outcome.status === "not-yours") {
    const base = `/admin/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}`;
    return outcome.perCourse ? (
      <Refusal title={NOT_YOURS_TITLE} href={`${base}/review`} action={GO_TO_REVIEW}>
        {NOT_YOURS_WHY_INTAKE}
      </Refusal>
    ) : (
      <Refusal title={NOT_YOURS_TITLE} href={`${base}/applications`} action="Go to applications">
        {NOT_YOURS_WHY}
      </Refusal>
    );
  }
  const { view } = outcome;
  if (view.blank === "not-sent") {
    return (
      <section className={`${shared.card} ${shared.empty}`}>
        <p className={shared.cardNote}>{notSentWords(view.programmeName)}</p>
      </section>
    );
  }
  // One person's row, among the rows the tab has loaded: nothing more is read or sent.
  const person = typeof personParam === "string" && view.rows.some((row) => row.uid === personParam) ? personParam : null;
  return <ProgrammePeople key={person ?? ""} view={view} person={person} />;
}
