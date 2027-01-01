import Link from "next/link";
import type { ReactNode } from "react";
import Card from "@/components/ui/Card";
import type { BarView, ParticipantsWeekView, QuestionView } from "@/lib/surveys/feedbackTab/types";
import { FEEDBACK_WORDS } from "@/lib/surveys/feedbackTab/words";
import CommentsCard from "./CommentsCard";
import WeekHead from "./WeekHead";
import styles from "./feedback.module.css";

/**
 * FROM PARTICIPANTS, ONE WEEK, drawn from what the server worked out
 * (`participantsWeekOf`): its head with how many answered and the way to its
 * reports; each choice question as bars with numbers; the comments in their
 * words; an admin's way to each group's check-in; the line that says the
 * floors. On a phone each question after the first is folded to one bar
 * until it is opened.
 *
 * A server component: the comments' card is the one part that runs in the
 * browser, to switch between All and New, and it is handed words alone. It
 * is keyed by the week, because a press of another week changes only
 * `?week=` and the router keeps the page's components mounted through it.
 */
export default function ParticipantsWeek({ heading, week, phoneReports = null }: { heading: string | null; week: ParticipantsWeekView; phoneReports?: ReactNode }) {
  return (
    <>
      <WeekHead
        heading={heading}
        line={week.line}
        phoneLine={week.phoneLine}
        press={
          week.reports && (
            <Link href={week.reports.href} className={`${styles.press} ${styles.pressWide}`}>
              {week.reports.words}
            </Link>
          )
        }
      />
      {week.state === "waiting" && <p className={styles.empty}>{FEEDBACK_WORDS.noCheckInYet}</p>}
      {week.state === "none" && <p className={styles.empty}>{FEEDBACK_WORDS.noCheckIn}</p>}
      {week.questions.length > 0 && (
        <>
          <div className={`${styles.questions} ${styles.wideOnly}`}>
            {week.questions.map((question) => (
              <Card key={question.id} as="section" padding="md" className={styles.question} aria-label={question.title}>
                <h3 className={styles.questionTitle}>{question.title}</h3>
                <p className={styles.questionSummary}>{question.summary}</p>
                <Bars bars={question.bars} />
              </Card>
            ))}
          </div>
          <Card as="section" padding="md" className={`${styles.folds} ${styles.phoneOnly}`}>
            {week.questions.map((question, at) => (
              <Fold key={question.id} question={question} open={at === 0} />
            ))}
          </Card>
        </>
      )}
      {week.comments && (
        // Keyed by the week: a press of another week (only `?week=` changes) starts its card afresh, on All.
        <CommentsCard key={`week-${week.weekNumber}`} total={week.comments.total} fresh={week.comments.fresh} questions={week.comments.questions} />
      )}
      {phoneReports}
      {week.groups && week.groups.length > 0 && (
        <details className={styles.groups}>
          <summary className={styles.groupsSummary}>{FEEDBACK_WORDS.eachGroup}</summary>
          <ul className={styles.groupList}>
            {week.groups.map((group) => (
              <li key={group.href} className={styles.groupRow}>
                <span>{group.answered ? `${group.groupName} · ${group.answered}` : group.groupName}</span>
                <Link href={group.href} className={styles.groupLink}>
                  {FEEDBACK_WORDS.results}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {week.reports && (
        <Link href={week.reports.href} className={`${styles.press} ${styles.phoneOnly}`}>
          {week.reports.words}
        </Link>
      )}
      <p className={`${styles.foot} ${styles["foot--wide"]}`}>{FEEDBACK_WORDS.participantsFoot}</p>
      <p className={`${styles.foot} ${styles["foot--phone"]}`}>{FEEDBACK_WORDS.participantsFootPhone}</p>
    </>
  );
}

/** A question's bars: its words, the bar, its number. The bar's length repeats the number, never says it alone. */
function Bars({ bars }: { bars: readonly BarView[] }) {
  return (
    <ul className={styles.bars}>
      {bars.map((bar) => (
        <li key={bar.label} className={styles.barRow}>
          <span className={styles.barLabel}>{bar.label}</span>
          <span className={styles.barTrack} aria-hidden="true">
            <span className={styles.barFill} style={{ width: `${Math.round(bar.share * 100)}%` }} />
          </span>
          <span className={styles.barCount}>{bar.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** On a phone: a question as one bar until it is opened. */
function Fold({ question, open }: { question: QuestionView; open: boolean }) {
  return (
    <details className={styles.fold} open={open}>
      <summary className={styles.foldSummary}>
        <span className={styles.foldTitle}>{question.title}</span>
        <span className={styles.foldLine}>{open ? question.summary : question.folded}</span>
        {!open && question.foldedBar && (
          <span className={styles.barRow}>
            <span className={styles.barTrack} aria-hidden="true">
              <span className={styles.barFill} style={{ width: `${question.foldedBar.of > 0 ? Math.round((question.foldedBar.count / question.foldedBar.of) * 100) : 0}%` }} />
            </span>
            <span className={styles.barCount}>{question.foldedBar.words}</span>
          </span>
        )}
      </summary>
      <Bars bars={question.bars} />
    </details>
  );
}
