"use client";

import { useGroupRoster, type GroupRosterState } from "../useGroupRoster";
import YourGroupView from "./YourGroupView";

/**
 * "Your group": the people
 * in the reader's group and its facilitators, by the first names they go by,
 * and nothing else about anybody.
 *
 * Read through the group's roster route, which answers a member of the group
 * (once Publish has told them their group), its facilitators and admins, and
 * only with names: no address, no profile. The reader comes first, marked
 * "(you)"; everybody else in the order the route gives.
 *
 * NOBODY IS NAMED TO THEMSELVES. A facilitator who holds a place in the group
 * is one of its people, marked "(you)", and is left out of its facilitators
 * here, as the page's head, its ticket and Publish's placement email leave
 * them out (`facilitatorNames` in the overview route). The line names the
 * others, and is not drawn when the reader is the group's only facilitator.
 */

type Props = {
  groupId: string;
  groupName: string;
  /** The reader's own uid, for "(you)". */
  selfUid: string | null;
  /** "Names only. Nobody here sees your email address.", as the board before the start draws it. */
  namesOnly: boolean;
  className?: string;
  /**
   * The group's roster when the page already reads it (Home, whose last week's survey card names who steps
   * out from the same answer), so the route is asked once; without it, the card asks for its own.
   */
  roster?: GroupRosterState;
};

/** The card as a member's own pages draw it: the roster read here, unless the page hands the one it read; the drawing is `YourGroupView`. */
export default function YourGroup({ roster: given, ...props }: Props) {
  const fetched = useGroupRoster(given ? "" : props.groupId);
  return <YourGroupView {...props} roster={given ?? fetched} />;
}
