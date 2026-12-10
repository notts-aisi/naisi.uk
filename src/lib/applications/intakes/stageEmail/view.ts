import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import type { SessionUser } from "@/lib/firebase/session";
import { namesFor } from "../../editor/people";
import { isId, own } from "../../keys";
import { canEmailByStage } from "../access";
import { readerOf } from "../apply/context";
import { isIdPart } from "../collections";
import { INTAKE_STAGE_EMAILS_COLLECTION } from "../staffCollections";
import {
  NOT_FOUND_ERROR,
  ON_HOLD_NOTE,
  STAGE_EMAIL_LIMITS,
  STAGE_GROUPS,
  STAGE_GROUP_LABEL,
  type StageGroup,
} from "./model";
import { openStage, peopleIn, readPeople } from "./read";
import { sharedInboxAddress } from "../testDestination";
import { claimIsDone, normaliseStageEmail, tallyOf } from "./record";

/**
 * WHAT THE "EMAIL BY STAGE" VIEW OF AN INTAKE'S REVIEW TAB IS DRAWN FROM, for
 * a decider alone. Counts, and the list of what has been sent from this tab.
 *
 * THE PAYLOAD, FIELD BY FIELD (`StageView`):
 *  - `courseName`, `termLabel`: names of the intake and its term;
 *  - `replyTo`: the address replies go to, or null;
 *  - `groups[]`: `id`, `label`, `count` (who a send would reach right now),
 *    `note` (a sentence for the one group that needs it);
 *  - `sent[]`: one row per record that was sent, newest first: `id`, `group`,
 *    `groupLabel`, `subject`, `body`, `sentBy` (a NAME, read from the account;
 *    the record stores an account id), `sentOn` (a London date and time),
 *    `reached` (went), `held` (kept back by the suppression list), `missed`
 *    (did not go and could be sent again now).
 * It carries no recipient's address and no recipient's name.
 */

export type StageView = {
  courseName: string;
  termLabel: string;
  /** The address replies go to, read where the email door reads it, or null when the site is set to none. */
  replyTo: string | null;
  /** The society's shared inbox, which a test can be sent to beside the decider's own address, or null when none is set. */
  sharedInbox: string | null;
  groups: { id: StageGroup; label: string; count: number; note: string | null }[];
  sent: {
    id: string;
    group: StageGroup | null;
    groupLabel: string;
    subject: string;
    body: string;
    sentBy: string;
    sentOn: string;
    reached: number;
    held: number;
    missed: number;
  }[];
};

export type StageAnswer = { ok: true; value: StageView } | { ok: false; status: 404; error: string };

const GONE = "A former member";

export async function readStageView(db: Firestore, actor: SessionUser, termId: string, intakeId: string, now: Date = new Date()): Promise<StageAnswer> {
  const notFound = (): StageAnswer => ({ ok: false, status: 404, error: NOT_FOUND_ERROR });
  if (!isId(termId) || !isIdPart(intakeId)) return notFound();
  const reader = readerOf(db);
  const open = await openStage(db, reader, termId, intakeId, now);
  if (!open || !canEmailByStage(actor, open.access)) return notFound();
  const [people, records] = await Promise.all([
    readPeople(db, reader, open, actor),
    db.collection(INTAKE_STAGE_EMAILS_COLLECTION).where("termId", "==", termId).where("intakeId", "==", intakeId).get(),
  ]);
  const sentRecords = records.docs
    .map((doc) => normaliseStageEmail(doc.id, doc.data()))
    .filter((record): record is NonNullable<typeof record> => record !== null && record.termId === termId && record.intakeId === intakeId && record.wasSent)
    .sort((a, b) => (b.sentAt?.getTime() ?? 0) - (a.sentAt?.getTime() ?? 0))
    .slice(0, STAGE_EMAIL_LIMITS.listed);
  const names = await namesFor(db, sentRecords.map((record) => record.sentByUid ?? ""));
  return {
    ok: true,
    value: {
      courseName: open.context.entry.name,
      termLabel: open.context.term.round.label,
      replyTo: (process.env.EMAIL_DEFAULT_REPLY_TO ?? "").trim() || null,
      sharedInbox: sharedInboxAddress(),
      groups: STAGE_GROUPS.map((id) => ({
        id,
        label: STAGE_GROUP_LABEL[id],
        count: peopleIn(people, id).length,
        note: id === "on-hold" ? ON_HOLD_NOTE : null,
      })),
      sent: sentRecords.map((record) => {
        const standing = tallyOf(record);
        const stillThere = record.group ? new Set(peopleIn(people, record.group).map((person) => person.uid)) : new Set<string>();
        // "Missed" is who could be sent it right now: named on the record, not done, and still in the group.
        const missed = record.recipientUids.filter((uid) => stillThere.has(uid) && !claimIsDone(own(record.claims, uid))).length;
        return {
          id: record.id,
          group: record.group,
          groupLabel: record.group ? STAGE_GROUP_LABEL[record.group] : "A group that cannot be read",
          subject: record.subject,
          body: record.body,
          sentBy: record.sentByUid ? (names.get(record.sentByUid) ?? GONE) : GONE,
          sentOn: record.sentAt ? formatSiteDate(record.sentAt, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "",
          reached: standing.sent,
          held: standing.held,
          missed,
        };
      }),
    },
  };
}
