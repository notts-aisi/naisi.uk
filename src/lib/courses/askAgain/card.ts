import { READING_STATE_LABEL } from "../coursework/pieceStateWords";
import type { HandedInKind } from "../coursework/pieceState";
import type { LeadNames } from "../leadNames";
import type { PersonAsk } from "./person";
import {
  ASK_THE_TEAM,
  CHANGE_UNTIL_READ,
  NEW_VERSION_SENT,
  NOT_SURE_WHATS_WANTED,
  OPEN_BOTH_VERSIONS,
  OPEN_YOUR_NEW_VERSION,
  READ_THANK_YOU,
  REMINDED_ONCE,
  WRITE_A_NEW_VERSION,
  YOUR_NEW_VERSION,
  askedLineWords,
  earlierHeadingWords,
  newVersionByWords,
  pieceTitleWords,
  readByWords,
  sentAndKeptWords,
  sentAtWords,
  wantedHeadingWords,
  whoCanSeeWords,
} from "./words";

/**
 * THE PERSON'S CARD FOR A PIECE ASKED FOR AGAIN, as words and addresses the
 * page draws as they are (`src/features/courses/askAgain/AskedAgainCard.tsx`).
 * Built on the server by `./own.ts` from the one whitelist (`./person.ts`)
 * and the piece's own words, for the person alone.
 *
 * THREE STATES: asked (nothing handed in since the latest ask), a new version
 * in (handed in since, not read yet), and read (read since it was handed in:
 * on the week's page only, at the piece; gone from the course home).
 *
 * WHAT IS NOT HERE: anything about the certificate. `certificateLine` is the
 * named place a later change fills, and is null here: nothing is drawn.
 *
 * A link the person handed in is drawn as words, never as a link.
 *
 * Pure.
 */

/** One version of the piece, as the card shows it: its words, a link as words, and when it was sent. */
export type VersionShown = { heading: string; when: string; text: string; link: string };

/**
 * WHAT A TASK'S OWN CARD ON THE WEEK'S PAGE NEEDS OF ITS LATEST ASK
 * (`weekBlocks/TaskCard.tsx`): when it was asked (ISO 8601), which is what the
 * card keeps a finish against, so a card drawn again for a later ask starts
 * clean; whether it is still open (nothing handed in since it), when the card
 * offers Finish again; and the task's latest finish (ISO 8601), the day the
 * card says it was finished.
 */
export type TaskAsk = {
  askedAt: string;
  open: boolean;
  finishedAt: string | null;
  /** The short answer as it stood when the ask was made (the ask's own copy, the person's own words), or null with no copy. */
  askedAnswer: string | null;
};

export type AskedAgainCardView = {
  pieceId: string;
  weekNumber: number;
  state: "asked" | "new-version" | "read";
  /** A task's latest ask, for its own card on the week's page; null for any other piece. */
  task: TaskAsk | null;
  /** "Your written answer", "Your task: …", "Your link: …". */
  title: string;
  /** "Asked again", on the asked state; null otherwise. */
  badge: string | null;
  asked: {
    line: string;
    wantedHeading: string;
    wanted: string;
    byDay: string;
    write: { label: string; href: string };
    /** "We’ll remind you once, the day before.", only while the reminder will come; null otherwise. */
    reminder: string | null;
    /** The certificate's line: a named place, nothing drawn yet. */
    certificateLine: null;
    earlier: VersionShown | null;
    whoCanSee: string;
    notSure: { lead: string; label: string; href: string };
  } | null;
  newVersion: {
    heading: string;
    sent: string;
    certificateLine: null;
    /** "You can change it until somebody reads it."; null for a task closed by a tick alone, which has nothing to change. */
    change: string | null;
    open: { label: string; href: string };
  } | null;
  read: {
    heading: string;
    line: string;
    certificateLine: null;
    /** The latest feedback on the piece since it was asked for again, signed. */
    feedback: { text: string; byName: string } | null;
    both: { label: string; earlier: VersionShown | null; latest: VersionShown | null };
  } | null;
};

/** One version's words and when they were sent, as `./own.ts` reads them. */
export type VersionWords = { text: string; link: string; sentAt: Date | null };

export type CardInput = {
  pieceId: string;
  kind: HandedInKind;
  /** The block's own title: a task's, a link box's label; "" for a written answer. */
  title: string;
  weekNumber: number;
  /** Where the piece is on its week's page. */
  href: string;
  state: "asked" | "new-version" | "read";
  ask: PersonAsk;
  /** The version asked about, or null when it is no longer kept. */
  earlier: VersionWords | null;
  /** The new version, for "Open both versions": a task or a link box as it stands now; a written answer as last sent (the version the team read), never words typed since and not sent. */
  latest: VersionWords | null;
  /** The piece's latest hand-in: the new version's, for the new-version state; the one asked about, for the asked state. */
  newVersionAt: Date | null;
  /** Who read the new version and on which day, for the read state. */
  readBy: { name: string | null; day: string } | null;
  feedback: { text: string; byName: string } | null;
  /** Every lead of the course, by first name, the lead first, for who can see this; empty or null with none. */
  leadName: LeadNames;
  /** Whether the piece is a facilitator's own work, which only the lead and the admins read. */
  ownWork: boolean;
  /** Whether the one reminder is still to come and its job is running now. */
  remind: boolean;
  /** Where "Ask the team" goes. */
  askTheTeamHref: string;
  /** A task closed by a tick alone: nothing to change once handed in again, and no versions to open. */
  tickAlone?: boolean;
};

function shown(heading: string, version: VersionWords | null, kept: boolean): VersionShown | null {
  if (!version) return null;
  return { heading, when: kept ? sentAndKeptWords(version.sentAt) : version.sentAt ? sentAtWords(version.sentAt) : "", text: version.text, link: version.link };
}

/** THE CARD, in the state it is in. */
export function askedAgainCardOf(input: CardInput): AskedAgainCardView {
  const base = {
    pieceId: input.pieceId,
    weekNumber: input.weekNumber,
    state: input.state,
    title: pieceTitleWords(input.kind, input.title),
    badge: input.state === "asked" ? READING_STATE_LABEL["asked-again"] : null,
    task:
      input.kind === "task"
        ? {
            askedAt: input.ask.at.toISOString(),
            open: input.state === "asked",
            finishedAt: input.newVersionAt ? input.newVersionAt.toISOString() : null,
            askedAnswer: input.ask.copy ? input.ask.copy.text : null,
          }
        : null,
    asked: null,
    newVersion: null,
    read: null,
  };
  if (input.state === "asked") {
    return {
      ...base,
      asked: {
        line: askedLineWords(input.ask),
        wantedHeading: wantedHeadingWords(input.ask.askerFirstName),
        wanted: input.ask.wanted,
        byDay: newVersionByWords(input.ask.wantedBy),
        write: { label: WRITE_A_NEW_VERSION, href: input.href },
        reminder: input.remind ? REMINDED_ONCE : null,
        certificateLine: null,
        earlier: shown(earlierHeadingWords(input.kind), input.earlier, true),
        whoCanSee: whoCanSeeWords(input.leadName, { ownWork: input.ownWork }),
        notSure: { lead: NOT_SURE_WHATS_WANTED, label: ASK_THE_TEAM, href: input.askTheTeamHref },
      },
    };
  }
  if (input.state === "new-version") {
    return {
      ...base,
      newVersion: {
        heading: NEW_VERSION_SENT,
        sent: input.newVersionAt ? sentAtWords(input.newVersionAt) : "",
        certificateLine: null,
        // A task closed by a tick alone has nothing to change: the line is left out.
        change: input.tickAlone ? null : CHANGE_UNTIL_READ,
        open: { label: OPEN_YOUR_NEW_VERSION, href: input.href },
      },
    };
  }
  return {
    ...base,
    read: {
      heading: READ_THANK_YOU,
      line: readByWords(input.readBy?.name ?? null, input.readBy?.day ?? ""),
      certificateLine: null,
      feedback: input.feedback,
      both: {
        label: OPEN_BOTH_VERSIONS,
        // A task closed by a tick alone has no versions to open: with neither, "Open both versions" is not drawn.
        earlier: input.tickAlone ? null : shown(earlierHeadingWords(input.kind), input.earlier, true),
        latest: input.tickAlone ? null : shown(YOUR_NEW_VERSION, input.latest, false),
      },
    },
  };
}
