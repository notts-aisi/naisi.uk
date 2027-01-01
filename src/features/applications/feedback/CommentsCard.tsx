"use client";

import { useState } from "react";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import { HydratedButton } from "@/components/ui/Hydrated";
import type { CommentsQuestionView } from "@/lib/surveys/feedbackTab/types";
import { FEEDBACK_WORDS, questionCountWords, quoted } from "@/lib/surveys/feedbackTab/words";
import styles from "./feedback.module.css";

/**
 * "IN THEIR WORDS": a week's comments, question by question, in the order of
 * their words, never who wrote them. Where the week is new to the reader
 * (fixed after their last look, the same rule for an admin and the lead),
 * every comment is marked New and the card can show only those ("New since
 * you last looked"). On a phone the first question shows and the rest are
 * folded.
 *
 * Handed words and marks alone (`participantsWeekOf`); the switch is the only
 * thing that runs here, and it reads and writes nothing.
 */
export default function CommentsCard({ total, fresh, questions }: { total: number; fresh: number; questions: CommentsQuestionView[] }) {
  const [onlyNew, setOnlyNew] = useState(false);
  // Only while there is something new to show: the switch is drawn only then, so the list is never emptied with no way back.
  const newOnly = onlyNew && fresh > 0;
  const shown = (question: CommentsQuestionView) => (newOnly ? question.comments.filter((comment) => comment.isNew) : question.comments);
  const list = (question: CommentsQuestionView) => (
    <ul className={styles.quotes}>
      {shown(question).map((comment, at) => (
        <li key={`${at}-${comment.text}`} className={styles.quote}>
          <span>{quoted(comment.text)}</span>
          {comment.isNew && (
            <Chip tone="accent" size="sm">
              {FEEDBACK_WORDS.isNew}
            </Chip>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <Card as="section" padding="md" className={styles.comments} aria-labelledby="feedback-comments">
      <div className={styles.commentsHead}>
        <h3 id="feedback-comments" className={styles.questionTitle}>
          {FEEDBACK_WORDS.inTheirWords} <Chip size="sm">{total}</Chip>
        </h3>
        {fresh > 0 && (
          <div className={styles.filters} role="group" aria-label={FEEDBACK_WORDS.inTheirWords}>
            <HydratedButton type="button" className={styles.filter} aria-pressed={!newOnly} onClick={() => setOnlyNew(false)}>
              {FEEDBACK_WORDS.all} <span className={styles.filterCount}>{total}</span>
            </HydratedButton>
            <HydratedButton type="button" className={styles.filter} aria-pressed={newOnly} onClick={() => setOnlyNew(true)}>
              {FEEDBACK_WORDS.newSince} <span className={styles.filterCount}>{fresh}</span>
            </HydratedButton>
          </div>
        )}
      </div>
      <div className={`${styles.commentCols} ${styles.wideOnly}`}>
        {questions.map((question) => (
          <section key={question.id} className={styles.commentCol} aria-label={question.title}>
            <h4 className={styles.commentTitle}>{question.title}</h4>
            {list(question)}
          </section>
        ))}
      </div>
      <div className={styles.phoneOnly}>
        {questions.map((question, at) => (
          <details key={question.id} className={styles.fold} open={at === 0}>
            <summary className={styles.foldSummary}>
              <span className={styles.commentTitle}>{questionCountWords(question.title, shown(question).length)}</span>
            </summary>
            {list(question)}
          </details>
        ))}
      </div>
    </Card>
  );
}
