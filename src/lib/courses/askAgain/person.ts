import type { AskCopy, AskEntry, AskReason, AskerRole } from "./model";
import type { HandedInKind } from "../coursework/pieceState";

/**
 * WHAT OF AN ASK THE PERSON IT IS ABOUT MAY BE TOLD: the ONE whitelist the
 * person's card (`./own.ts`) and the ask's emails build from. Who asked (a
 * name by the names rule for the person, never a uid) and as what, when, why
 * (as the reason clause the person reads), what is wanted, the day, and the
 * version asked about. Never anything else of the team's: not the asker's
 * account, not the version the team read, not a read mark, a point-out, a
 * rating, the team's note or any reading of the person's writing
 * (`tests/course-ask-again.test.mjs` holds the fields to this list).
 *
 * Pure: no reads.
 */

/** The fields the person may be told, in order. */
export const PERSON_ASK_FIELDS = ["askerName", "askerFirstName", "part", "at", "why", "wanted", "wantedBy", "kind", "aboutSavedAt", "copy"] as const;

export type PersonAsk = {
  /** Who asked, by the names rule for the person; null when that account is gone or holds no name. */
  askerName: string | null;
  /** The first word of the name they go by, or null. */
  askerFirstName: string | null;
  /** As what they asked. */
  part: AskerRole;
  at: Date;
  why: AskReason;
  wanted: string;
  /** A London day, "YYYY-MM-DD". */
  wantedBy: string;
  kind: HandedInKind;
  /** The written answer's version asked about, or null. */
  aboutSavedAt: Date | null;
  /** What a task or a link box held when it was asked for, or null. */
  copy: AskCopy | null;
};

/** The asker's name as the person reads it, or null for an account gone or with no name. */
export type AskerNames = { name: string; firstName: string } | null;

/** THE ONE WHITELIST: an ask as the person may be told it. */
export function askForThePerson(ask: AskEntry, asker: AskerNames): PersonAsk {
  const name = asker?.name.trim() ?? "";
  const first = asker?.firstName.trim() ?? "";
  return {
    askerName: name || null,
    askerFirstName: first || (name ? name.split(/\s+/)[0] : "") || null,
    part: ask.byRole,
    at: ask.at,
    why: ask.why,
    wanted: ask.wanted,
    wantedBy: ask.wantedBy,
    kind: ask.kind,
    aboutSavedAt: ask.aboutSavedAt,
    copy: ask.copy ? { text: ask.copy.text, linkUrl: ask.copy.linkUrl, handedInAt: ask.copy.handedInAt } : null,
  };
}
