import { MOVE_LINK } from "@/lib/courses/staffMove/words";
import { VISIT_LINK } from "@/lib/courses/visit/words";
import type { PersonRow } from "./views";
import { ADDED_BY_HAND_NO_APPLICATION, OPEN_PEOPLE_IN_GROUPS, seeApplicationWords } from "./words";

/**
 * WHAT ONE ROW'S MORE MENU OFFERS on a programme's People tab: links to what
 * the viewer may already open. Where the link to their application would be,
 * somebody put on an intake's course by hand with no application on file
 * (`noApplication`) is given the words "Added by hand, no application" and no
 * link. Pure, so the table in the browser and the tests read the one list.
 */

/** One line of the menu: a link, or words drawn where a link would be. */
export type RowMenuItem = { kind: "link"; href: string; label: string } | { kind: "words"; label: string };

export function rowMenuOf(
  row: Pick<PersonRow, "firstName" | "applicationHref" | "noApplication" | "groupsHref" | "moveHref" | "visitHref">,
): RowMenuItem[] {
  const items: RowMenuItem[] = [];
  if (row.applicationHref) items.push({ kind: "link", href: row.applicationHref, label: seeApplicationWords(row.firstName) });
  else if (row.noApplication) items.push({ kind: "words", label: ADDED_BY_HAND_NO_APPLICATION });
  if (row.groupsHref) items.push({ kind: "link", href: row.groupsHref, label: OPEN_PEOPLE_IN_GROUPS });
  if (row.moveHref) items.push({ kind: "link", href: row.moveHref, label: MOVE_LINK });
  // A one-week visit is offered for exactly the place and the run a move is
  // (`placeTakesVisit` is `placeTakesMove`, and the run's refusals are the
  // same set), beside it: one decision on the server (`movingLinks`), which
  // the person's own page draws too.
  if (row.visitHref) items.push({ kind: "link", href: row.visitHref, label: VISIT_LINK });
  return items;
}
