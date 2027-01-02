import Link from "next/link";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import type { FacilitatorsWeekView } from "@/lib/surveys/feedbackTab/types";
import { FEEDBACK_WORDS, inForWeekWords, rowWords } from "@/lib/surveys/feedbackTab/words";
import styles from "./feedback.module.css";

/**
 * ON A PHONE, THE WEEK'S REPORTS AS ROWS UNDER FROM PARTICIPANTS, so a week
 * can be read in one go: each report its writer, its group and how it went,
 * marked as its card is, each a link to its card on From facilitators; then
 * each group with none in, with its named place for Remind. Drawn on a
 * phone alone; the laptop reads them on From facilitators.
 */
export default function PhoneReports({ week }: { week: FacilitatorsWeekView }) {
  if (week.cards.length === 0 && week.notIn.length === 0) return null;
  return (
    <Card as="section" padding="md" className={`${styles.phoneReports} ${styles.phoneOnly}`} aria-labelledby="feedback-phone-reports">
      <h3 id="feedback-phone-reports" className={styles.questionTitle}>
        {FEEDBACK_WORDS.reports}
      </h3>
      <p className={styles.questionSummary}>{inForWeekWords(week.counts.in, week.counts.of, week.weekNumber)}</p>
      <ul className={styles.rows}>
        {week.cards.map((card) => {
          const who = card.kind === "two-part" ? card.writerName : card.report.writerName;
          const said = card.kind === "two-part" ? rowWords(card.groupName, card.how) : card.report.groupName;
          return (
            <li key={card.id}>
              <Link href={`${week.href}#${card.anchorId}`} className={styles.row}>
                <span className={styles.headMain}>
                  <span className={styles.rowName}>{who}</span>
                  <span className={styles.rowLine}>{said}</span>
                </span>
                {card.wantsHand ? (
                  <Chip tone="warning" size="sm">
                    {FEEDBACK_WORDS.wantsHand}
                  </Chip>
                ) : card.isNew ? (
                  <Chip tone="accent" size="sm">
                    {FEEDBACK_WORDS.isNew}
                  </Chip>
                ) : null}
              </Link>
            </li>
          );
        })}
        {week.notIn.map((group) => (
          <li key={`${group.groupId}__${group.sessionKey}`} className={styles.row}>
            <span className={styles.headMain}>
              <span className={styles.rowName}>{group.title}</span>
              <span className={styles.rowLine}>{rowWords(group.groupName, FEEDBACK_WORDS.notInYet)}</span>
            </span>
            {group.remindSlot}
          </li>
        ))}
      </ul>
    </Card>
  );
}
