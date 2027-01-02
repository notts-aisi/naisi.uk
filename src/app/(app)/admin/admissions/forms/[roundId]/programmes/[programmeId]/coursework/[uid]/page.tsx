import { NoProgrammeHere, Refusal } from "@/features/applications/editor/Refusals";
import shared from "@/features/applications/editor/editor.module.css";
import NotYours from "@/features/applications/groups/NotYours";
import RunBlank from "@/features/applications/groups/RunBlank";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import ReadingView, { NoWeekToRead } from "@/features/courses/coursework/ReadingView";
import DeskView from "@/features/courses/coursework/desk/DeskView";
import PersonBeside from "@/features/courses/courseworkClaude/PersonBeside";
import { isAddressableId } from "@/lib/addressableId";
import { loadDesk } from "@/lib/courses/coursework/deskLoad";
import { NO_GROUP } from "@/lib/courses/coursework/grid";
import { loadPersonCoursework } from "@/lib/courses/coursework/load";
import {
  BACK_TO_COURSEWORK,
  FACILITATING,
  NOT_IN_A_GROUP_YET,
  NOT_TOLD_YET,
  PERSON_NOT_HERE_TITLE,
  personNotHereWords,
} from "@/lib/courses/coursework/words";
import { getAdminDb } from "@/lib/firebase/admin";
import { requireAdmissionsPage } from "@/lib/firebase/pageGates";

/**
 * ONE PERSON'S WEEK ON A PROGRAMME (the reading view, Fri 13 Nov 2026), at
 * `.../programmes/[programmeId]/coursework/[uid]?week=N`, reached from a
 * name or a cell on the Coursework tab, from the group's page, from the page
 * of one question and from the older address of a person's written answer,
 * which forwards here: one week of everything they did (`ReadingView`), with
 * the way to the previous and next person of their section of the tab and to
 * the previous and next week. With no week named it opens the newest week
 * they have anything in, else the newest that has begun for them.
 *
 * FOR AN ADMIN AND THE PROGRAMME'S LEAD (`loadPersonCoursework`, through
 * `loadHubProgrammeRun`: a programme on a combined form or an intake of a
 * per-course term), decided from the term before the run is read, as it
 * always was; a reviewer is told it is the lead's and an admin's. The person
 * must hold a place on the programme or facilitate one of its run's groups,
 * or the page says, calmly, that they do not. Everything about the week is
 * read by the loader the facilitator's side shares (`readPersonWeek`), behind
 * the readers every page asks: private notes for an admin alone here, never
 * the lead; ratings for the team for an admin or the lead on work they may
 * review; Claude's draft grade and the sealed prediction's row for an admin
 * alone. Nothing here writes.
 *
 * ON AN INTAKE OF A PER-COURSE TERM it is drawn as the desk
 * (`src/features/courses/coursework/desk/`, read by `loadDesk` over the same
 * view): who is left in the chosen group on the left (`?group=`, "All
 * groups" by default), the person's week in large type, and the panel with
 * one Save and next. It mounts no first-read beacon: work is read when
 * somebody saves it. A programme of a combined form keeps `ReadingView`
 * exactly as it was.
 *
 * THIS PAGE STANDS ALONE, as a single application does: it is outside the
 * `(tabs)` route group beside it, so it is drawn with no programme head and
 * no tabs, and carries its own way back to the tab.
 *
 * THE COLUMN FOR WHAT THE TEAM KEEPS ABOUT A PERSON (`beside`,
 * `PersonBeside`), under the week: for an admin (privacy v13), notes about
 * this person written from this run, "Draft a note with Claude" and Pangram
 * on their answers; for the programme's lead (privacy v15), only the notes
 * kept for admins and the programme's leads, and the lead's own, through the
 * programme's route, which asks the lead's place again. Never Claude or
 * Pangram for the lead, and nothing at all on the lead's own page. An
 * intake's lead is drawn the same column, through the same route, which
 * serves a term of either kind. An admin's column is the same on both kinds
 * of term (the admins' notes route and Pangram's, run by run).
 */

export const dynamic = "force-dynamic";

export default async function PersonCourseworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string; programmeId: string; uid: string }>;
  searchParams?: Promise<{ week?: string | string[]; group?: string | string[] }>;
}) {
  const [{ roundId, programmeId, uid }, query, user] = await Promise.all([
    params,
    searchParams ?? Promise.resolve({} as { week?: string | string[]; group?: string | string[] }),
    requireAdmissionsPage(),
  ]);
  const db = getAdminDb();
  const outcome = db && isAddressableId(uid) ? await loadPersonCoursework(db, user, roundId, programmeId, uid, query.week ?? null) : null;
  const tabPath = `/admin/admissions/forms/${encodeURIComponent(roundId)}/programmes/${encodeURIComponent(programmeId)}/coursework`;
  if (!db || !outcome || outcome.status === "none") return <NoProgrammeHere roundId={roundId} />;
  // A reviewer goes back to what they are here for: an intake's Review tab, or the combined form's Applications.
  if (outcome.status === "not-yours") return <NotYours roundId={roundId} programmeId={programmeId} tab="Coursework" perCourse={outcome.perCourse === true} />;
  if (outcome.status === "blank") {
    return (
      <ApplicationsRoot className={shared.page}>
        <RunBlank view={outcome.view} />
      </ApplicationsRoot>
    );
  }
  if (outcome.status === "not-here") {
    return (
      <Refusal title={PERSON_NOT_HERE_TITLE} href={tabPath} action={`Go to ${BACK_TO_COURSEWORK}`}>
        {personNotHereWords(outcome.programmeName)}
      </Refusal>
    );
  }
  const { view } = outcome;
  const viewer = view.viewer === "admin" ? "admin" : "lead";
  // The lead's own page has nothing beside it: notes about somebody are never shown to them.
  // Every other page gives the lead the column, an intake's lead as a programme's: it reads
  // the programme's notes route, which serves a term of either kind under the one notes rule.
  const beside =
    viewer === "lead" && view.self ? null : (
      <PersonBeside
        roundId={view.roundId}
        programmeId={view.programmeId}
        runId={view.runId}
        uid={view.person.uid}
        name={view.person.name}
        viewer={viewer}
        self={view.self}
      />
    );
  return (
    <ApplicationsRoot className={shared.page}>
      {outcome.status === "no-weeks" ? (
        // A run with no week written as blocks: the person, and the column beside them, as ever.
        <NoWeekToRead
          name={outcome.view.person.name}
          eyebrow={[outcome.view.programmeName, outcome.view.person.groupName ?? NOT_IN_A_GROUP_YET].filter(Boolean).join(" · ")}
          marks={[...(outcome.view.person.facilitating ? [FACILITATING] : []), ...(outcome.view.person.notToldYet ? [NOT_TOLD_YET] : [])]}
          crumb={outcome.view.crumb}
          beside={beside}
        />
      ) : outcome.perCourse && outcome.door ? (
        <DeskView
          desk={await loadDesk(db, user, {
            view: outcome.view,
            run: outcome.door.run,
            groups: outcome.door.groups,
            seats: outcome.door.seats,
            facts: outcome.door.facts,
            people: outcome.door.people,
            base: `${tabPath}`,
            chosen:
              typeof query.group === "string" && (query.group === NO_GROUP || outcome.door.groups.some((group) => group.id === query.group)) ? query.group : "all",
            notAnsweredYet: 0,
          })}
          beside={beside}
        />
      ) : (
        <ReadingView view={outcome.view} beside={beside} />
      )}
    </ApplicationsRoot>
  );
}
