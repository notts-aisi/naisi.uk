import { joinsLaterWords, newFromWeekWords } from "@/lib/courses/staffMove/joins";
import { readingHref } from "@/lib/courses/coursework/reading";
import { VISITING_CHIP, awayAtWords } from "@/lib/courses/visit/words";
import type { ReactNode } from "react";
import Link from "next/link";
import InitialsChip from "@/components/ui/InitialsChip";
import { tilePartsOfDay } from "@/app/(app)/dashboard/homeWords";
import { ArrowRight } from "@/app/(app)/dashboard/icons";
import type { TicketFacts } from "@/features/courses/sessionChange/cardFacts";
import type {
  GroupMark,
  GroupPersonRow,
  GroupVisitorRow,
  GroupRegisterRow,
  GroupReviewRow,
} from "@/lib/courses/facilitatorGroup";
import {
  CANCELLED,
  DID_NOT_HAPPEN,
  GROUP_MARK_WORDS,
  NAMES_ONLY,
  NOBODY_IN_GROUP,
  NO_MORE_SESSIONS,
  NOTHING_TO_REVIEW,
  PACE,
  REGISTERS,
  REVIEW,
  REVIEW_EXERCISES,
  SEE_IT,
  TAKE_THE_REGISTER,
  TO_REVIEW,
  WEEKS_AND_SCHEDULE,
  YOUR_GROUP,
  cameWords,
  expectedWords,
  finishedWeeksWords,
  finishedWord,
  firstRegisterWords,
  groupMarkWords,
  notAnsweredYetLine,
  notFinishedWord,
  paceWords,
  reviewWeekWords,
  sentWords,
  todayWord,
} from "@/lib/courses/facilitatorPageWords";
import { MARK_LETTER, ROOM_CHANGED } from "@/lib/courses/memberPageWords";
import { JOIN_ONLINE, LINK_IS_HERE, dayWords } from "@/lib/courses/sessionChange/words";
import { FOR_JOINING_ONLINE } from "@/lib/courses/joiningOnline/words";
import { NAMES_WHEN_GROUPS_GO_OUT } from "@/features/courses/groupNamesWords";
import { ATTENDANCE_STATUS_LABEL, type AttendanceStatus } from "@/lib/firestore/courseAttendance";
import weekly from "@/features/courses/weekly/weekly.module.css";
import { STARTS_WITH_AN_EXPLAINER, facilitatorLineWords, scheduledByWords } from "@/lib/courses/explainers/words";
import { NO_GUIDE_LINKS, type GuideLinksView } from "@/lib/courses/facilitatorGuide/links";
import { FACILITATOR_GUIDE } from "@/lib/courses/facilitatorGuide/words";
import { PeopleIcon } from "./icons";
import styles from "./facilitator.module.css";

/**
 * THE CARDS OF A FACILITATOR'S GROUP PAGE, drawn on the server from what the page worked out
 * (`src/lib/courses/facilitatorGroup.ts`): the session ticket, the group's
 * people with each finished register's marks, the registers, the work to
 * review and the pace. The updates and the notes have cards of their own.
 *
 * Names only: no card here takes an address, because none is handed one.
 */

// ---------------------------------------------------------------------------
// The session ticket
// ---------------------------------------------------------------------------

/**
 * The next session, as a ticket: its date on the stub, "Tonight · week 3"
 * over "Tue 17 Nov, 6pm", its room, how many are expected, and "Take the
 * register". The session's own week: a session moved for one week shows its
 * new day, time and room, and an online week its link to join.
 *
 * THE FACILITATOR GUIDE, beside "Take the register": "Facilitator guide for
 * week 3" when the session's week has something in the course's facilitator
 * guide, and "Facilitator guide", to the guide's course page with every week,
 * whenever the guide has anything in it, so last week's guide is still a tap
 * away once the ticket has moved on to the next session.
 *
 * Not drawn: who can't make it (the register says it, which "Take the
 * register" opens).
 *
 * AN EXPLAINER at the start of the session, when an admin scheduled one from
 * a week's review: "Starts with an explainer", how long, what about and who
 * gives it, then the week as planned, and under the ticket who scheduled it
 * and from which week's review. Never the review itself.
 */
export function FacilitatorTicket({
  facts,
  eyebrow,
  heading,
  roomChanged,
  expected,
  registerHref,
  guide = null,
  guideContents = null,
  guideSentence = null,
  explainer = null,
}: {
  facts: TicketFacts;
  eyebrow: string;
  heading: string;
  roomChanged: boolean;
  /** People expected; null draws no line (nobody told yet). */
  expected: number | null;
  registerHref: string;
  /**
   * "Facilitator guide for week 3" and where it leads, or null
   * when the session's week has nothing in the course's facilitator guide.
   */
  guide?: { href: string; label: string } | null;
  /**
   * "Facilitator guide" and the guide's course page, every week and the
   * course's own documents, or null when the guide has nothing loaded.
   */
  guideContents?: { href: string; label: string } | null;
  /**
   * The sentence in place of the week's link ("Week 3’s plan isn’t in the
   * guide yet. Maya or an admin loads it."), or in place of both links when
   * nothing is loaded for the course; null with none.
   */
  guideSentence?: string | null;
  /**
   * The explainer the session starts with, named as this reader sees people
   * (`by` and `scheduledBy`, null once an account is gone), or null.
   */
  explainer?: { minutes: number; topic: string; by: string | null; scheduledBy: string | null; fromWeekNumber: number } | null;
}) {
  const tile = tilePartsOfDay(facts.dateKey);
  const modeChip =
    facts.mode === "virtual" ? (
      <span className={weekly.liveChip}>Online this week</span>
    ) : facts.mode === "in-person" ? (
      <span className={weekly.plainChip}>In person this week</span>
    ) : null;
  return (
    <>
    <section className={weekly.ticket} aria-label="Your next session" data-testid="session-card">
      {/* The stub and the body side by side, as the facilitator's group page draws them: the
          ticket's frame is a column since Home's row of buttons sits under both. */}
      <div className={weekly.ticketRow}>
      {tile && (
        <time className={weekly.stub} dateTime={facts.dateKey}>
          <span className={weekly.stubWeekday}>{tile.weekday}</span>
          <span className={weekly.stubDay}>{tile.day}</span>
          <span className={weekly.stubMonth}>{tile.month}</span>
        </time>
      )}
      <div className={weekly.ticketMain}>
        <div className={weekly.ticketBody}>
          <p className={weekly.ticketEyebrow}>{eyebrow}</p>
          <h2 className={weekly.ticketWhen}>{heading}</h2>
          {(facts.room || modeChip) && (
            <div className={weekly.ticketFacts}>
              {facts.room && <p className={styles.ticketRoomMuted}>{facts.room}</p>}
              {roomChanged && facts.room && <span className={weekly.warnChip}>{ROOM_CHANGED}</span>}
              {modeChip}
            </div>
          )}
          {facts.mode === "virtual" && !facts.joinUrl && facts.missing && <p className={weekly.ticketNote}>{facts.missing}</p>}
          {expected !== null && (
            <div className={styles.ticketPeople}>
              <span className={styles.ticketPerson}>
                <PeopleIcon />
                <span>{expectedWords(expected)}</span>
              </span>
            </div>
          )}
          {explainer && (
            <div className={styles.explainerBox}>
              <span className={styles.explainerChip}>{STARTS_WITH_AN_EXPLAINER}</span>
              <p className={styles.explainerText}>{facilitatorLineWords(explainer.minutes, explainer.topic, explainer.by)}</p>
            </div>
          )}
          <div className={styles.ticketButtons}>
            <Link href={registerHref} className={styles.buttonPrimary}>
              {TAKE_THE_REGISTER}
            </Link>
            {guide && (
              <Link href={guide.href} className={styles.ticketGuide}>
                <span>{guide.label}</span>
                <ArrowRight />
              </Link>
            )}
            {guideSentence && <p className={styles.guideSentence}>{guideSentence}</p>}
            {guideContents && (
              <Link href={guideContents.href} className={styles.ticketGuide}>
                <span>{guideContents.label}</span>
                <ArrowRight />
              </Link>
            )}
            {facts.joinUrl && (
              <a className={styles.buttonGhost} href={facts.joinUrl} target="_blank" rel="noopener noreferrer">
                {JOIN_ONLINE}
              </a>
            )}
          </div>
          {facts.joinUrl && (
            <p className={weekly.ticketNote}>
              {facts.joinFor === "joining-online" ? `${FOR_JOINING_ONLINE} ` : ""}
              {LINK_IS_HERE}
            </p>
          )}
        </div>
      </div>
      </div>
    </section>
    {explainer && <p className={styles.explainerLine}>{scheduledByWords(explainer.scheduledBy, explainer.fromWeekNumber)}</p>}
    </>
  );
}

/** The guide under a card with no ticket: the sentence, then the guide's course page, as the ticket draws them. */
function GuideRow({ guide }: { guide: GuideLinksView }) {
  if (!guide.standing && !guide.sentence && !guide.week) return null;
  return (
    <div className={styles.ticketButtons}>
      {guide.week && (
        <Link href={guide.week.href} className={styles.ticketGuide}>
          <span>{guide.week.label}</span>
          <ArrowRight />
        </Link>
      )}
      {guide.sentence && <p className={styles.guideSentence}>{guide.sentence}</p>}
      {guide.standing && (
        <Link href={guide.standing.href} className={styles.ticketGuide}>
          <span>{guide.standing.label}</span>
          <ArrowRight />
        </Link>
      )}
    </div>
  );
}

/**
 * Where the ticket would be once the group's last session is over: the
 * sentence Home says, so the page never just stops above "Your group", and
 * the facilitator guide still a tap away.
 */
export function NoMoreSessionsCard({ guide = NO_GUIDE_LINKS }: { guide?: GuideLinksView }) {
  return (
    <section className={weekly.card} aria-label="Your next session" data-testid="session-card">
      <p className={weekly.cardLine}>{NO_MORE_SESSIONS}</p>
      <GuideRow guide={guide} />
    </section>
  );
}

/**
 * Where the ticket would be for a group with no dates yet: the facilitator
 * guide alone, so it is a tap away before anything is planned. Nothing when
 * the guide's rule draws nothing.
 */
export function GuideOnlyCard({ guide }: { guide: GuideLinksView }) {
  if (!guide.standing && !guide.sentence && !guide.week) return null;
  return (
    <section className={weekly.card} aria-label={FACILITATOR_GUIDE}>
      <GuideRow guide={guide} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Your group
// ---------------------------------------------------------------------------

const MARK_CLASS: Record<AttendanceStatus, string> = {
  present: styles.markPresent,
  late: styles.markLate,
  "left-early": styles.markLate,
  excused: styles.markExcused,
  absent: styles.markAbsent,
};

function markWord(mark: GroupMark): string {
  if (mark.kind === "mark" && mark.mark) return ATTENDANCE_STATUS_LABEL[mark.mark];
  return GROUP_MARK_WORDS[mark.kind === "mark" ? "not-marked" : mark.kind];
}

function Marks({ marks }: { marks: GroupMark[] }) {
  if (marks.length === 0) return null;
  return (
    <span className={styles.marks}>
      {marks.map((mark) => (
        <span
          key={mark.weekNumber}
          className={[styles.mark, mark.kind === "mark" && mark.mark ? MARK_CLASS[mark.mark] : ""].filter(Boolean).join(" ")}
          role="img"
          aria-label={groupMarkWords(mark.weekNumber, markWord(mark))}
          title={markWord(mark)}
        >
          {mark.kind === "mark" && mark.mark ? MARK_LETTER[mark.mark] : ""}
        </span>
      ))}
    </span>
  );
}

/**
 * "Your group": everybody taking part, by name, with each finished
 * register's mark; then, last and faded under a dashed rule, everybody who
 * left, with "Left Fri 13 Nov" and the marks they had. Names only.
 */
export function GroupPeopleCard({
  people,
  leavers,
  finishedWeeks,
  notYetTold,
  notAnsweredYet = 0,
  groupName = "",
  personBase = null,
  unlinked = [],
  visitors = [],
  readBase = null,
}: {
  people: GroupPersonRow[];
  leavers: GroupPersonRow[];
  finishedWeeks: number[];
  notYetTold: boolean;
  /** How many were asked to accept the group and have not answered: one quiet line after the list, naming nobody. */
  notAnsweredYet?: number;
  /** The group's name, for the line under somebody joining it from a later week. */
  groupName?: string;
  /**
   * The group's people pages, before the person (".../people"), for a
   * facilitator of the group: each name taking part opens that person's page
   * as their facilitator sees them. Left out, names are plain text.
   */
  personBase?: string | null;
  /** Whose names stay plain text though `personBase` is given: the reader's own, and the group's facilitators', whose page is not the reader's to open. */
  unlinked?: readonly string[];
  /** Somebody from another group at the next session for one week, with their line and chip. */
  visitors?: GroupVisitorRow[];
  /** The group's reading view, before a person (".../coursework"): a visitor's name opens the week they visit. Null: plain text. */
  readBase?: string | null;
}) {
  const meta = finishedWeeksWords(finishedWeeks);
  return (
    <section className={weekly.card} aria-labelledby="group-people" data-testid="group-roster">
      <div className={weekly.cardHead}>
        <h2 id="group-people" className={weekly.cardTitle}>
          {YOUR_GROUP}
        </h2>
        {meta && <span className={weekly.cardMeta}>{meta}</span>}
      </div>
      {people.length === 0 && leavers.length === 0 ? (
        <p className={weekly.cardLine}>{notYetTold ? NAMES_WHEN_GROUPS_GO_OUT : NOBODY_IN_GROUP}</p>
      ) : (
        <ul className={styles.people} aria-label="Members of this group">
          {people.map((person) => (
            <li key={person.uid} className={styles.person}>
              <InitialsChip name={person.name} uid={person.uid} size="lg" />
              <span className={styles.personText}>
                {personBase && !person.joins && !unlinked.includes(person.uid) ? (
                  <Link href={`${personBase}/${encodeURIComponent(person.uid)}`} className={`${styles.personName} ${styles.personLink}`}>
                    {person.name}
                  </Link>
                ) : (
                  <span className={styles.personName}>{person.name}</span>
                )}
                {person.joins && <span className={styles.personNote}>{joinsLaterWords(groupName, person.joins)}</span>}
                {person.awayAt && (
                  <span className={styles.personNote}>
                    {awayAtWords(person.awayAt)}
                  </span>
                )}
              </span>
              {person.joins ? <span className={styles.personNote}>{newFromWeekWords(person.joins.fromWeek)}</span> : <Marks marks={person.marks} />}
            </li>
          ))}
          {visitors.map((person) => (
            <li key={`visiting-${person.uid}`} className={styles.person}>
              <InitialsChip name={person.name} uid={person.uid} size="lg" />
              <span className={styles.personText}>
                {readBase ? (
                  <Link href={readingHref(readBase, person.uid, person.weekNumber)} className={styles.personName}>
                    {person.name}
                  </Link>
                ) : (
                  <span className={styles.personName}>{person.name}</span>
                )}
                <span className={styles.personNote}>{person.line}</span>
              </span>
              <span className={styles.personNote}>{VISITING_CHIP}</span>
            </li>
          ))}
          {leavers.map((person) => (
            <li key={person.uid} className={`${styles.person} ${styles.personLeft}`}>
              <span className={styles.personFaded}>
                <InitialsChip name={person.name} uid={person.uid} size="lg" />
              </span>
              <span className={styles.personText}>
                <span className={`${styles.personName} ${styles.personNameLeft}`}>{person.name}</span>
                <span className={styles.personNote}>{person.left}</span>
              </span>
              <Marks marks={person.marks} />
            </li>
          ))}
        </ul>
      )}
      {notAnsweredYet > 0 && <p className={weekly.cardLine}>{notAnsweredYetLine(notAnsweredYet)}</p>}
      <p className={styles.cardFootLine}>{NAMES_ONLY}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Registers
// ---------------------------------------------------------------------------

/** "TUE 3 NOV" by the stylesheet's capitals. */
function registerDay(dateKey: string): string {
  return dayWords(dateKey);
}

function RegisterState({ row, scheduled, href }: { row: GroupRegisterRow; scheduled: boolean; href: string }): ReactNode {
  switch (row.state) {
    case "finished":
      return (
        <>
          <span className={styles.okChip}>{finishedWord(scheduled)}</span>
          {row.of > 0 && <span className={styles.registerCame}>{cameWords(row.came, row.of)}</span>}
          <Link href={href} className={styles.seeIt}>
            {SEE_IT}
          </Link>
        </>
      );
    case "not-finished":
      return (
        <>
          <span className={styles.warnChip}>{notFinishedWord(scheduled)}</span>
          <Link href={href} className={styles.seeIt}>
            {SEE_IT}
          </Link>
        </>
      );
    case "not-held":
      return (
        <>
          <span className={styles.plainChip}>{DID_NOT_HAPPEN}</span>
          <Link href={href} className={styles.seeIt}>
            {SEE_IT}
          </Link>
        </>
      );
    case "cancelled":
      return <span className={styles.plainChip}>{CANCELLED}</span>;
    case "today":
      return <span className={styles.liveChip}>{todayWord(row.startTimeLocal)}</span>;
  }
}

/** "Registers": each session from the first to today's, with its state and how many came. */
export function GroupRegistersCard({
  registers,
  scheduled,
  registerHref,
  firstSessionDateKey,
}: {
  registers: GroupRegisterRow[];
  scheduled: boolean;
  registerHref: string;
  firstSessionDateKey: string;
}) {
  return (
    <section className={weekly.card} aria-labelledby="group-registers">
      <div className={weekly.cardHead}>
        <h2 id="group-registers" className={weekly.cardTitle}>
          {REGISTERS}
        </h2>
      </div>
      {registers.length === 0 ? (
        <p className={weekly.cardLine}>{firstRegisterWords(firstSessionDateKey)}</p>
      ) : (
        <ul className={styles.registers}>
          {registers.map((row) => (
            <li key={row.weekNumber} className={styles.register}>
              <span className={styles.registerWhen}>
                <span className={styles.registerWeek}>Week {row.weekNumber}</span>
                <span className={styles.registerDate}>{registerDay(row.dateKey)}</span>
              </span>
              <span className={styles.registerState}>
                <RegisterState row={row} scheduled={scheduled} href={registerHref} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// To review
// ---------------------------------------------------------------------------

/** "To review": each person's exercises waiting for a review, newest first, each with "Review". */
export function ToReviewCard({ rows, reviewHref }: { rows: GroupReviewRow[]; reviewHref: (weekNumber: number | null) => string }) {
  return (
    <section className={weekly.card} aria-labelledby="group-to-review">
      <div className={weekly.cardHead}>
        <h2 id="group-to-review" className={weekly.cardTitle}>
          {TO_REVIEW}
        </h2>
        {rows.length > 0 && <span className={styles.countChip}>{rows.length}</span>}
      </div>
      {rows.length === 0 ? (
        <p className={weekly.cardLine}>{NOTHING_TO_REVIEW}</p>
      ) : (
        <ul className={styles.reviews}>
          {rows.map((row) => (
            <li key={`${row.uid} ${row.weekNumber}`} className={styles.review}>
              <InitialsChip name={row.name} uid={row.uid} size="md" />
              <span className={styles.reviewText}>
                <span className={styles.personName}>{row.name}</span>
                <span className={styles.reviewMetaWrap}>
                  <span className={styles.reviewMeta}>
                    {[reviewWeekWords(row.weekNumber, row.count), sentWords(row.sentDateKey)]
                      .filter(Boolean)
                      .map((part, index) => (
                        <span key={part} className={styles.reviewPart}>
                          <span className={styles.reviewSep} aria-hidden="true">
                            ·
                          </span>
                          {index > 0 && <span className={weekly.srOnly}>, </span>}
                          {part}
                        </span>
                      ))}
                  </span>
                </span>
              </span>
              <Link
                href={reviewHref(row.weekNumber)}
                className={styles.buttonGhost}
                aria-label={`${REVIEW} ${row.name}, ${reviewWeekWords(row.weekNumber, row.count).toLowerCase()}`}
              >
                {REVIEW}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className={weekly.cardFoot}>
        <Link href={reviewHref(null)} className={styles.cardFootLink}>
          {REVIEW_EXERCISES}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Pace
// ---------------------------------------------------------------------------

/** "Pace": where the group is against its programme, and the way to the group's own weeks. */
export function PaceCard({ weeksBehind, editHref }: { weeksBehind: number; editHref: string | null }) {
  return (
    <section className={weekly.card} aria-labelledby="group-pace">
      <div className={weekly.cardHead}>
        <h2 id="group-pace" className={weekly.cardTitle}>
          {PACE}
        </h2>
      </div>
      <p className={styles.paceLine}>{paceWords(weeksBehind)}</p>
      {editHref && (
        <div className={weekly.cardFoot}>
          <Link href={editHref} className={styles.cardFootLink}>
            {WEEKS_AND_SCHEDULE}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      )}
    </section>
  );
}
