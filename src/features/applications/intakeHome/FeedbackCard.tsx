import Link from "next/link";
import Card from "@/components/ui/Card";
import MemberText from "@/components/ui/MemberText";
import type { HomeFeedbackCard } from "@/lib/surveys/feedbackTab/home";
import { FEEDBACK_WORDS, quoted } from "@/lib/surveys/feedbackTab/words";
import home from "./IntakeHome.module.css";
import styles from "./FeedbackCard.module.css";

/**
 * HOME'S "FEEDBACK" ON AN INTAKE, once a week's check-ins are fixed: that
 * week's check-in count, its reports, how many facilitators asked for a
 * hand, and one comment with the line that says whose it is not; "Open
 * feedback" leads to that week on the Feedback tab. Worked out by
 * `loadHomeFeedback`: nothing here decides what shows.
 */
export default function FeedbackCard({ card }: { card: HomeFeedbackCard }) {
  const rows = [
    { key: "check-in", label: card.checkIn.label, value: card.checkIn.value },
    { key: "reports", label: FEEDBACK_WORDS.home.reports, value: card.reports },
    ...(card.hand ? [{ key: "hand", label: FEEDBACK_WORDS.home.hand, value: card.hand }] : []),
  ];
  return (
    <Card as="section" padding="md" className={home.card} aria-labelledby="home-feedback">
      <div className={home.cardHead}>
        <h2 id="home-feedback" className={home.cardTitle}>
          {FEEDBACK_WORDS.home.title}
        </h2>
        <Link href={card.href} className={styles.open}>
          {FEEDBACK_WORDS.home.open}
        </Link>
      </div>
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div key={row.key} className={styles.row}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      {card.comment && (
        <figure className={styles.comment}>
          <blockquote className={styles.quote}>
            <MemberText text={quoted(card.comment.text)} />
          </blockquote>
          <figcaption className={styles.line}>{card.comment.line}</figcaption>
        </figure>
      )}
    </Card>
  );
}
