import type { ReactNode } from "react";
import Link from "next/link";
import Chip, { type ChipTone } from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import { hubPageOpens } from "@/lib/applications/intakes/hubPages";
import { editWeekPath } from "@/lib/courses/weekEditor/paths";
import { EDITOR_WORDS } from "@/lib/courses/weekEditor/words/page";
import type { WeekPlanView } from "@/lib/courses/weekPlanEdit/view";
import { BREAK_WORD, NO_WEEKS_YET } from "@/lib/courses/weekPlanEdit/words";
import type { WeeksTab, WeeksTabWeek } from "@/lib/courses/weeksTab/load";
import type { OutlineRow } from "@/lib/courses/weeksTab/outline";
import { OUTLINE_WORDS } from "@/lib/courses/weeksTab/outlineWords";
import { weekNotesPath, weekReviewPath, weeksPath } from "@/lib/courses/weeksTab/paths";
import {
  NO_OWNER,
  NOTES_LINK,
  REVIEW_ADMINS_ONLY,
  REVIEW_LINK,
  STATE_WORDS,
  WEEKS_IN_ORDER,
  firstSessionWords,
  readyByWords,
  weekWords,
} from "@/lib/courses/weeksTab/words";
import { LeftBehind, MatchPages, PlanRowControls } from "../WeekPlanControls";
import styles from "../weeks.module.css";
import plans from "../weekPlan.module.css";
import own from "./outline.module.css";

/**
 * AN INTAKE'S WEEKS, AS AN OUTLINE: one row a week, in the plan's order with
 * its breaks between, each saying
 *  - the week's number and title ("No title yet" while it has none), a link
 *    to the week's own page on the tab, as the list's row always was, and
 *    under it what is in it ("{n} sections · {time}", or "Nothing in it"),
 *    the week's first session, the day to have it ready by and its owner,
 *    and who has it open when somebody else does ("{name} is editing");
 *  - For participants: Ready, Draft or Empty, then "Open to participants"
 *    where the one function opens it to them, or what a draft still lacks;
 *  - For facilitators, to an admin: whether the course's guide holds the
 *    week's session plan, and nothing at all while the guide could not be
 *    read. The intake's lead is drawn no column, and one line under the
 *    weeks says why;
 *  - Edit, to the week editor, or "Read it" while somebody else has it open
 *    (the editor opens read only then); a week's review and notes where they
 *    open, as on the list; and the plan's Move up, Move down and Remove….
 *
 * Each link's name begins with the words drawn on it, then says which week
 * ("Edit: week {n}, {title}"), so no two links on the tab share a name.
 *
 * Under the weeks: a page left after the plan's last week, Match the plan to
 * the pages, the plan's own line, and where the weeks meet. Add a week and
 * Add a break are in the head (`OutlineHead`).
 *
 * A server component: every word comes from the loaders, nothing about
 * anybody but the owner's name and the name of whoever has a week open.
 */

const TONE: Record<OutlineRow["state"], ChipTone> = { ready: "success", draft: "warning", empty: "neutral" };

export default function OutlineWeeks({
  tab,
  rows,
  roundId,
  programmeId,
  review,
  plan,
  planWeeks,
}: {
  tab: WeeksTab;
  /** Each week's outline row, by the week's document id (`loadOutline`). */
  rows: ReadonlyMap<string, OutlineRow>;
  roundId: string;
  programmeId: string;
  /** Who is looking, and when: each week whose first session has started offers its review. */
  review: { viewer: "admin" | "lead"; now: Date };
  /** The run's week plan with its controls, or null when it could not be read. */
  plan: WeekPlanView | null;
  /**
   * For an admin, the week numbers whose session plan the course's guide
   * holds, or "not read" when the guide could not be read (the column then
   * says nothing of any week); null for the intake's lead, who is drawn no
   * column.
   */
  planWeeks: ReadonlySet<number> | "not read" | null;
}) {
  const facilitators = planWeeks !== null;
  const rowClass = facilitators ? own.row : `${own.row} ${own.rowLead}`;

  /** One week's row, then its controls from the plan. */
  function weekRow(week: WeeksTabWeek, controls: ReactNode) {
    const row = rows.get(week.weekId);
    if (!row) return null;
    const editing = row.editing;
    const started = week.firstStartsAt !== null && week.firstStartsAt.getTime() <= review.now.getTime();
    const readyBy = readyByWords(week.readyBy);
    const name = (drawn: string) => OUTLINE_WORDS.linkName(drawn, week.weekNumber, row.title);
    return (
      <li key={week.weekId} className={rowClass}>
        <span className={own.number}>
          <span aria-hidden="true">{week.weekNumber}</span>
          <span className={own.hidden}>{weekWords(week.weekNumber)}</span>
        </span>
        <div className={own.cell}>
          <Link
            href={weeksPath(roundId, programmeId, week.weekId)}
            className={own.titleLink}
            aria-label={OUTLINE_WORDS.titleLinkName(row.title || OUTLINE_WORDS.noTitleYet, week.weekNumber)}
          >
            {row.title ? row.title : <span className={own.untitled}>{OUTLINE_WORDS.noTitleYet}</span>}
          </Link>
          {row.contents !== null && <span className={own.quiet}>{row.contents}</span>}
          <span className={own.meta}>
            <span>{firstSessionWords(week.firstSession)}</span>
            {readyBy && <span>{readyBy}</span>}
            <span className={own.owner}>
              {week.owner ? (
                <>
                  <InitialsChip name={week.owner.name} uid={week.owner.uid} size="sm" />
                  <span>{week.owner.name}</span>
                </>
              ) : (
                NO_OWNER
              )}
            </span>
          </span>
          {editing && (
            <span className={own.editing}>
              <InitialsChip name={editing.name} uid={editing.uid} size="sm" />
              <span>{OUTLINE_WORDS.editing(editing.name)}</span>
            </span>
          )}
        </div>
        <div className={own.cell}>
          <span className={own.cellLabel}>{OUTLINE_WORDS.forParticipants}</span>
          <Chip tone={TONE[row.state]}>{STATE_WORDS[row.state]}</Chip>
          {row.open && <span className={own.quiet}>{OUTLINE_WORDS.openToParticipants}</span>}
          {row.missing && <span className={own.missing}>{row.missing}</span>}
        </div>
        {/* The guide not read: the column holds its place and says nothing, never that a week has no plan. */}
        {planWeeks === "not read" && <div className={own.cell} />}
        {planWeeks !== null && planWeeks !== "not read" && (
          <div className={own.cell}>
            <span className={own.cellLabel}>{OUTLINE_WORDS.forFacilitators}</span>
            {planWeeks.has(week.weekNumber) ? (
              <Chip tone="success">{OUTLINE_WORDS.planLoaded}</Chip>
            ) : (
              <Chip tone="outline">{OUTLINE_WORDS.noPlanYet}</Chip>
            )}
          </div>
        )}
        <div className={own.actions}>
          <div className={own.actionLinks}>
            {/* The week editor opens read only while somebody else holds the week, so the way in says so. */}
            {editing ? (
              <Link href={editWeekPath(tab.runId, week.weekId)} className={styles.reviewLink} aria-label={name(OUTLINE_WORDS.readIt)}>
                {OUTLINE_WORDS.readIt}
              </Link>
            ) : (
              <Link href={editWeekPath(tab.runId, week.weekId)} className={styles.reviewLink} aria-label={name(EDITOR_WORDS.edit)}>
                {EDITOR_WORDS.edit}
              </Link>
            )}
            {/* A week's review and its notes, drawn only where an intake's pages open (`hubPageOpens`), as on the list. */}
            {started && hubPageOpens(true, "weeks/[weekId]/review") && (
              <>
                {review.viewer === "admin" ? (
                  <Link href={weekReviewPath(roundId, programmeId, week.weekId)} className={styles.reviewLink} aria-label={name(REVIEW_LINK)}>
                    {REVIEW_LINK}
                  </Link>
                ) : (
                  <span className={styles.reviewNote}>{REVIEW_ADMINS_ONLY}</span>
                )}
              </>
            )}
            {started && hubPageOpens(true, "weeks/[weekId]/notes") && (
              <Link href={weekNotesPath(roundId, programmeId, week.weekId)} className={styles.reviewLink} aria-label={name(NOTES_LINK)}>
                {NOTES_LINK}
              </Link>
            )}
          </div>
          {controls}
        </div>
      </li>
    );
  }

  const none = plan ? plan.entries.length === 0 : tab.weeks.length === 0;
  return (
    <nav aria-label="Weeks" className={own.card}>
      {none ? (
        <p className={own.line}>{NO_WEEKS_YET}</p>
      ) : (
        <>
          <div className={facilitators ? own.columns : `${own.columns} ${own.columnsLead}`} aria-hidden="true">
            <span>{OUTLINE_WORDS.columnWeek}</span>
            <span>{OUTLINE_WORDS.columnTitle}</span>
            <span>{OUTLINE_WORDS.forParticipants}</span>
            {facilitators && <span>{OUTLINE_WORDS.forFacilitators}</span>}
          </div>
          <ol aria-label={WEEKS_IN_ORDER} className={own.rows}>
            {plan
              ? plan.entries.map((entry) => {
                  if (entry.kind === "break") {
                    return (
                      <li key={`break-${entry.index}`} className={own.breakRow}>
                        <span className={plans.breakLine}>
                          <span className={plans.breakWord}>{BREAK_WORD}</span>
                          <span className={plans.breakLabel}>{entry.label}</span>
                          <span className={plans.breakDays}>{entry.range}</span>
                        </span>
                        <PlanRowControls
                          runId={plan.runId}
                          planKey={plan.planKey}
                          index={entry.index}
                          entry={{ kind: "break", label: entry.label }}
                          up={entry.up}
                          down={entry.down}
                          remove={entry.remove}
                          laterWeeks={entry.laterWeeks}
                          anybodyOnRun={plan.anybodyOnRun}
                          upNotices={entry.upNotices}
                          downNotices={entry.downNotices}
                          removeNotices={entry.removeNotices}
                        />
                      </li>
                    );
                  }
                  const week = tab.weeks.find((each) => each.weekNumber === entry.weekNumber);
                  if (!week) return null;
                  return weekRow(
                    week,
                    <PlanRowControls
                      runId={plan.runId}
                      planKey={plan.planKey}
                      index={entry.index}
                      entry={{ kind: "week", weekNumber: entry.weekNumber, title: entry.title, hasPage: entry.hasPage }}
                      up={entry.up}
                      down={entry.down}
                      remove={entry.remove}
                      laterWeeks={entry.laterWeeks}
                      anybodyOnRun={plan.anybodyOnRun}
                      upNotices={entry.upNotices}
                      downNotices={entry.downNotices}
                      removeNotices={entry.removeNotices}
                    />,
                  );
                })
              : tab.weeks.map((week) => weekRow(week, null))}
          </ol>
        </>
      )}
      <div className={own.after}>
        {plan && (
          <>
            {plan.leftBehind.map((page) => (
              <LeftBehind key={page.weekId} runId={plan.runId} planKey={plan.planKey} {...page} />
            ))}
            {plan.matchPages && <MatchPages runId={plan.runId} planKey={plan.planKey} />}
            <p className={plans.planLine}>{plan.line}</p>
          </>
        )}
        {!facilitators && <p className={own.line}>{OUTLINE_WORDS.facilitatorsForLead}</p>}
        <p className={own.line}>{tab.meets}</p>
      </div>
    </nav>
  );
}
