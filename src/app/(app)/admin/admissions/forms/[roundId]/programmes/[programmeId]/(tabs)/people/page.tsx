import { NoProgrammeHere, ReviewerRefusal } from "@/features/applications/editor/Refusals";
import shared from "@/features/applications/editor/editor.module.css";
import AddSomebody from "@/features/applications/people/AddSomebody";
import ProgrammePeople from "@/features/applications/people/ProgrammePeople";
import { peopleFlagColumn } from "@/lib/applications/adminFlags/lists";
import { loadAddDialog } from "@/lib/applications/intakes/byHand/dialog";
import { loadHubProgrammePeople } from "@/lib/applications/people/hubLoad";
import { NOT_YOURS_TITLE, NOT_YOURS_WHY, NOT_YOURS_WHY_INTAKE, notSentWords } from "@/lib/applications/people/words";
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
 * AN INTAKE'S TAB ALSO OFFERS "ADD SOMEBODY" (`AddSomebody`), to an admin and
 * the intake's lead (`loadAddDialog`, its own gate), with the groups a place
 * can be given in as the placing board says them, and what giving a role there
 * needs: who may hold one (uids of admins and SU-recognised committee, whom
 * both readers may already read), and who leads and reviews now.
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
    return (
      <ReviewerRefusal roundId={roundId} programmeId={programmeId} perCourse={outcome.perCourse === true} title={NOT_YOURS_TITLE}>
        {outcome.perCourse ? NOT_YOURS_WHY_INTAKE : NOT_YOURS_WHY}
      </ReviewerRefusal>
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
  // An admin's flag column, read by its own POST, which records each drawing: only an admin's page carries the key.
  // An intake draws it from the start; a programme of a combined form only once its course is over, as "For next
  // time" with a tick on each row, which an intake's becomes then too.
  const column = view.viewer === "admin" ? await peopleFlagColumn(db, user, roundId, programmeId) : null;
  const adminFlags = column ? { flags: { forNextTime: column.forNextTime, self: user.uid } } : {};
  // An intake's tab offers "Add somebody" to an admin and its lead: the dialog's groups, as the placing board says them.
  const adding = view.perCourse ? await loadAddDialog(db, user, roundId, programmeId) : null;
  return (
    <>
      {adding ? (
        <AddSomebody
          termId={adding.termId}
          intakeId={adding.intakeId}
          groups={adding.groups}
          groupsOut={adding.groupsOut}
          tested={adding.tested}
          roles={adding.roles}
        />
      ) : null}
      <ProgrammePeople key={person ?? ""} view={view} person={person} {...adminFlags} />
    </>
  );
}
