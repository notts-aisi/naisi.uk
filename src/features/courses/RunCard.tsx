"use client";

import Link from "next/link";
import ProgrammeMark from "@/components/ProgrammeMark";
import Card from "@/components/ui/Card";
import Chip, { type ChipTone } from "@/components/ui/Chip";
import ProgressRing from "@/components/ui/ProgressRing";
import type { MyRunEntry, MyRunMembership } from "@/app/api/courses/me/route";
import { endedWord } from "@/lib/courses/finishing/words";
import { facilitatorGuidePath } from "@/lib/courses/facilitatorGuide/model";
import { FACILITATOR_GUIDE, GUIDE_READERS_LINE } from "@/lib/courses/facilitatorGuide/words";
import { COURSE_RUN_STATUS_LABEL } from "@/lib/firestore/courses";
import styles from "./RunCard.module.css";

/**
 * One run on the `/learn` hub. Presentational — everything it renders comes
 * from the `/api/courses/me` row, including the current week, which the server
 * recomputes per request from `(run, now)` rather than storing.
 *
 * Plain `next/link`, never `TransitionLink`: that component's ~960ms exit
 * choreography belongs to the public site's page transitions and would read as
 * a hang on a hub whose whole job is getting out of the way.
 *
 * ── TWO KINDS OF CARD, AND WHY ONE OF THEM IS NOT A LINK ────────────────────
 * A run the caller holds a ROLE on opens: they are enrolled, facilitating,
 * reviewing or leading, and `/learn/[runId]` will let them in. A run they only
 * hold an OFFER on does not: accepting an application mints no enrolment (the
 * seat arrives when allocation publishes), so `runAccess`'s `canLearn` is
 * false, the run layout's `hasRunRole` is false, and the route would bounce
 * them straight back to the hub they came from.
 *
 * So the offer card is deliberately inert — a statement, not a door — and it
 * carries the sentence nothing else on the authed site was saying: you are in,
 * the group is still being worked out, and this is where it will appear. The
 * link test is `roles.length > 0`, which is the same predicate the layout
 * gates on (see MyRunEntry.roles); a card that opens onto a redirect is worse
 * than no card, because it reads as the software being broken.
 *
 * One row opens with no role: a place and no group yet, on a course of a
 * per-course term (`membership: "place"`). The run's layout lets such a
 * person in through that place's own door, so the card is a link to the
 * course's home, with no chip (they hold no role) and nothing more said.
 *
 * ── A FACILITATOR'S CARD HAS THREE DOORS ────────────────────────────────────
 * On a live run where the row names groups the caller facilitates
 * (`facilitates`, which the route sends for that row alone), the card is no
 * longer one big link: "Open the programme" is its own button, and under it
 * each group by name, its day and room, to the group's page, and
 * "Facilitator guide", to the course's guide, with who sees it. The route
 * names a group there only while the caller facilitates it live, which is
 * when the guide admits them. Every other card is as it was.
 */

type RunRole = MyRunEntry["roles"][number];

const ROLE_META: Record<
  RunRole,
  { label: string; tone: "accent" | "success" | "warning" | "neutral" }
> = {
  learner: { label: "Learner", tone: "accent" },
  facilitator: { label: "Facilitator", tone: "success" },
  reviewer: { label: "Reviewer", tone: "warning" },
  // Neutral, not danger: `danger` means something has gone wrong, and none of
  // these are that. A role is a fact about the member, never an alarm.
  lead: { label: "Track lead", tone: "neutral" },
};

/** Roles in a fixed order so a member's chips don't reshuffle between loads. */
const ROLE_ORDER: RunRole[] = ["learner", "facilitator", "reviewer", "lead"];

/**
 * The two memberships that are NOT a role. `enrolled` is absent because the
 * `Learner` / `Facilitator` role chip already says it, and `none` is absent
 * because a reviewer's row is about the run, not about them being on it.
 *
 * The copy is the whole point of this component's change, so it is written to
 * be read by someone who has an acceptance email open in another tab and is
 * checking whether the site agrees with it.
 */
const OFFER_META: Record<
  Extract<MyRunMembership, "offered" | "waitlisted">,
  { chip: string; tone: ChipTone; note: string }
> = {
  offered: {
    chip: "Place offered",
    tone: "success",
    note: "You're in. We're still finalising groups — your group and your first session time will appear here once they're set.",
  },
  waitlisted: {
    chip: "Waitlisted",
    tone: "warning",
    note: "You're on the waitlist. If a place comes free we'll email you, and it will show up here.",
  },
};

function offerMeta(membership: MyRunMembership) {
  return membership === "offered" || membership === "waitlisted"
    ? OFFER_META[membership]
    : null;
}

/**
 * `timeZone: "UTC"` because a run's `startDate` is a civil date parsed at UTC
 * midnight — a date, not an instant, and re-zoning it can only move it.
 */
const START_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
});

type Props = {
  /**
   * `startDate` is OPTIONAL and additive: the pinned `/api/courses/me` payload
   * doesn't carry it today, so the pre-start line degrades to "Starts soon"
   * rather than inventing a date. Nothing needs changing here when the route
   * starts sending it.
   */
  entry: MyRunEntry & { startDate?: string };
};

/**
 * The one line that answers "where am I on this?".
 *
 * A cancelled run short-circuits everything: a cohort that was called off must
 * never be described as being on week 3, however healthy its week plan still
 * looks.
 */
function statusLine(entry: Props["entry"]): string {
  if (entry.status === "cancelled") return "Cancelled";

  const week = entry.currentWeek;
  // Once a run is over, "Finished" only where the member's own finished
  // record says so (`entry.finished`); for everybody else it has "Ended".
  if (!week) {
    return entry.status === "completed"
      ? endedWord(entry.finished === true)
      : COURSE_RUN_STATUS_LABEL[entry.status];
  }

  if (week.phase === "before") {
    if (!entry.startDate) return "Starts soon";
    const parsed = new Date(`${entry.startDate}T00:00:00Z`);
    return Number.isNaN(parsed.getTime())
      ? "Starts soon"
      : `Starts ${START_DATE_FORMAT.format(parsed)}`;
  }

  if (week.phase === "after") return endedWord(entry.finished === true);

  // Running. A break slot has no week number — it names itself ("Reading
  // week") and anchors to the week before it, which is why the fallback uses
  // the anchor rather than zero.
  if (week.breakLabel) return week.breakLabel;
  const number = week.weekNumber ?? week.anchorWeekNumber;
  if (number < 1) return "Starting this week";
  return entry.totalWeeks > 0
    ? `Week ${number} of ${entry.totalWeeks}`
    : `Week ${number}`;
}

export default function RunCard({ entry }: Props) {
  const roles = ROLE_ORDER.filter((role) => entry.roles.includes(role));
  const meta = [entry.label, entry.academicYear].filter(Boolean).join(" · ");
  const offer = offerMeta(entry.membership);
  // Same predicate as the run layout's `hasRunRole`, and a place with no group
  // yet, which the layout lets in through its own door: see the module comment.
  const linked = roles.length > 0 || entry.membership === "place";

  /**
   * The ring shows the COHORT's progress through the run — the week everyone
   * is on, out of the weeks there are. That is the only completion figure the
   * hub payload carries honestly; per-item completion lives in `courseProgress`
   * and reaching for it here would be a query per card for a number this
   * surface has never claimed to show.
   *
   * A break slot anchors to the last taught week, so the ring holds its
   * position rather than emptying while the cohort reads.
   */
  const week = entry.currentWeek;
  const ringWeek =
    entry.status !== "cancelled" && week?.phase === "running" && entry.totalWeeks > 0
      ? week.anchorWeekNumber
      : 0;

  /**
   * The offer note is a promise about a cohort that is still ahead of them, so
   * it is withdrawn the moment the cohort isn't. Three ways a run stops being
   * ahead, and the calendar one matters as much as the status: `statusLine`
   * already reports a run whose last week has passed as over ("Ended", or
   * "Finished" for somebody who finished it) whatever the status field still
   * says, and a card that reads "Ended / your group will appear here" is the
   * same class of lie this component exists to end.
   * The CHIP survives all three — they did hold a place, and the card is the
   * only record of it they have.
   */
  const showOfferNote =
    entry.status !== "cancelled" &&
    entry.status !== "completed" &&
    week?.phase !== "after";

  const className = [styles.card, offer ? styles.offer : ""].filter(Boolean).join(" ");
  // The groups the caller facilitates on a live run, for the card's own links.
  const facilitates = linked && !entry.archived ? (entry.facilitates ?? []) : [];
  const body = (
    <>
      {/* The run's crest (or the emblem in its place), decorative beside its
          name: `shownCrest` is the route's answer from the crest resolver. */}
      <div className={styles.head}>
        <ProgrammeMark shown={entry.shownCrest} size={44} />
        <div className={styles.names}>
          <h3 className={styles.title}>{entry.courseTitle}</h3>
          {meta && <p className={styles.meta}>{meta}</p>}
        </div>
      </div>

      {(roles.length > 0 || offer) && (
        <div className={styles.chips}>
          {roles.map((role) => (
            <Chip key={role} tone={ROLE_META[role].tone} size="sm">
              {ROLE_META[role].label}
            </Chip>
          ))}
          {offer && (
            <Chip tone={offer.tone} size="sm">
              {offer.chip}
            </Chip>
          )}
        </div>
      )}

      <div className={styles.statusRow}>
        {ringWeek >= 1 && (
          <ProgressRing
            value={ringWeek}
            max={entry.totalWeeks}
            size={24}
            // Normally silent: the line beside it already reads "Week 3 of
            // 8", and naming the same numbers twice is noise. A break slot
            // is the exception — the line names the break instead, so the
            // ring becomes the only place those numbers appear.
            ariaLabel={
              week?.breakLabel ? `Week ${ringWeek} of ${entry.totalWeeks}` : undefined
            }
          />
        )}
        <p className={styles.status}>{statusLine(entry)}</p>
      </div>
      {entry.groupName && <p className={styles.group}>{entry.groupName}</p>}

      {offer && showOfferNote && <p className={styles.note}>{offer.note}</p>}
    </>
  );

  // A facilitator's card: the programme, each group and the guide, each its
  // own link, inside a card that is not one (see the module comment).
  if (facilitates.length > 0) {
    const runHref = `/learn/${encodeURIComponent(entry.runId)}`;
    return (
      <Card as="article" padding="md" className={className}>
        {body}
        <Link href={runHref} className={styles.openProgramme}>
          Open the programme
        </Link>
        <ul className={styles.doors} role="list">
          {facilitates.map((group) => {
            const line = [group.slot, group.room].filter(Boolean).join(" · ");
            return (
              <li key={group.groupId}>
                <Link className={styles.door} href={`${runHref}/group/${encodeURIComponent(group.groupId)}`}>
                  <span className={styles.doorWords}>
                    <span className={styles.doorName}>{group.name || "Your group"}</span>
                    {line && <span className={styles.doorLine}>{line}</span>}
                  </span>
                  <span className={styles.doorArrow} aria-hidden="true">
                    →
                  </span>
                </Link>
              </li>
            );
          })}
          <li>
            <Link className={styles.door} href={facilitatorGuidePath(entry.courseId)}>
              <span className={styles.doorWords}>
                <span className={styles.doorName}>{FACILITATOR_GUIDE}</span>
                <span className={styles.doorLine}>{GUIDE_READERS_LINE}</span>
              </span>
              <span className={styles.doorArrow} aria-hidden="true">
                →
              </span>
            </Link>
          </li>
        </ul>
      </Card>
    );
  }

  // An offer opens onto nothing (see the module comment), so it is rendered as
  // the bare card, an article, rather than wrapped in an anchor to a route
  // that redirects.
  if (!linked) {
    return (
      <Card as="article" padding="md" className={className}>
        {body}
      </Card>
    );
  }

  // Inside its link the card is a div, never an article: a link whose content
  // is an article has no accessible name in Chromium, so the card would be an
  // unnamed link (`tests/link-wraps-no-article.test.mjs` holds the tree to it).
  return (
    <Link href={`/learn/${encodeURIComponent(entry.runId)}`} className={styles.link}>
      <Card as="div" padding="md" interactive className={className}>
        {body}
      </Card>
    </Link>
  );
}
