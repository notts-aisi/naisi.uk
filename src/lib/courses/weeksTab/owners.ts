/**
 * WHO OWNS A WEEK, AS EVERY PAGE SHOWS IT: the type of one owner to choose
 * from, and the one answer to who a week is shown as owned by. Read on the
 * server by the Weeks tab (`load.ts`) and in the browser by the week
 * editor's page, so both say the same owner.
 *
 * Pure, with no server import.
 */

export type WeekOwner = {
  uid: string;
  /** Their name as the reader is shown it, as the lead's tabs name people. */
  name: string;
  /**
   * The programme's lead, who every week starts as owned by (stored as null); a co-lead or a helper otherwise,
   * stored by their account.
   */
  lead: boolean;
};

/**
 * Who a week is shown as owned by: the stored owner while they are still one
 * to choose from, otherwise the programme's lead, otherwise nobody yet.
 */
export function shownOwner(week: { ownerUid: string | null } | null, owners: readonly WeekOwner[]): WeekOwner | null {
  const stored = week?.ownerUid ? owners.find((owner) => owner.uid === week.ownerUid) : undefined;
  return stored ?? owners.find((owner) => owner.lead) ?? null;
}
