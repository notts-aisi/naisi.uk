import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import type { EverybodyView } from "@/lib/applications/intakes/everybody/model";
import type { IntakeListView } from "@/lib/applications/people/intakeListView";
import type { PeopleView } from "@/lib/applications/people/views";
import type { SessionUser } from "@/lib/firebase/session";
import { loadTeamPersonPage } from "./load";
import type { TeamPersonView } from "./model";
import { personPanelOf, type PersonPanelView } from "./panel";

/**
 * ONE PERSON'S PANEL ON AN INTAKE, from what the People tab already read
 * (`loadHubPeopleTab`'s answer: its rows, its list and the list of everybody it
 * was worked out from) and, for somebody with a page on the course (a row of
 * the tab's own: holding a place or who gave it back), their page's own view
 * (`loadTeamPersonPage`), which asks its own gate and reads each part only for
 * a reader who may see it. Null for somebody who is no row of the list.
 *
 * WHAT IS READ: nothing for somebody with no place on the course; for anybody
 * else, what their page reads (the list of everybody again, among the rest).
 * `view`, when the caller already has the page's view, is used as it is.
 */
export async function loadPersonPanel(
  db: Firestore,
  actor: SessionUser,
  roundId: string,
  programmeId: string,
  uid: string,
  tab: { view: PeopleView; list: IntakeListView; everybody: EverybodyView },
  view?: TeamPersonView | null,
): Promise<PersonPanelView | null> {
  const row = tab.list.rows.find((each) => each.uid === uid);
  if (!row) return null;
  const person = tab.everybody.people.find((each) => each.uid === uid) ?? null;
  const pageRow = tab.view.rows.find((each) => each.uid === uid) ?? null;
  let page: TeamPersonView | null = view ?? null;
  if (pageRow && view === undefined) {
    const outcome = await loadTeamPersonPage(db, actor, roundId, programmeId, uid);
    page = outcome.status === "ok" ? outcome.view : null;
  }
  return personPanelOf({ row, person, view: pageRow ? page : null, page: pageRow?.personHref ?? null });
}
