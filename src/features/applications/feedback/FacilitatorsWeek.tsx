import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import MemberText from "@/components/ui/MemberText";
import ReportCard from "@/features/courses/report/ReportCard";
import type { FacilitatorsWeekView, NotInCard, ReportCardView } from "@/lib/surveys/feedbackTab/types";
import { FEEDBACK_WORDS, quoted } from "@/lib/surveys/feedbackTab/words";
import WeekHead from "./WeekHead";
import styles from "./feedback.module.css";

/**
 * FROM FACILITATORS, ONE WEEK, drawn from what the server worked out
 * (`facilitatorsWeekOf`): a card a report, wants a hand and new first, each
 * report in two parts with its three answers (never part one's notes about
 * people), an older report of the eight questions as today's card; then a
 * card for each session of the week that has ended with no report on it (a
 * group that meets twice may have one of each). Each card has
 * a named place, empty for now, where its next press goes (`followUpSlot`,
 * `remindSlot`).
 *
 * A server component; everything typed is drawn as text (`MemberText`).
 */
export default function FacilitatorsWeek({ heading, week }: { heading: string | null; week: FacilitatorsWeekView }) {
  const empty = week.cards.length === 0 && week.notIn.length === 0;
  return (
    <>
      <WeekHead heading={heading} line={week.line} />
      {empty && <p className={styles.empty}>{FEEDBACK_WORDS.nothingYet}</p>}
      {week.cards.length > 0 && (
        <div className={styles.reports}>
          {week.cards.map((card) => (card.kind === "two-part" ? <TwoPartCard key={card.id} card={card} /> : <EightCard key={card.id} card={card} />))}
        </div>
      )}
      {week.notIn.map((group) => (
        <NotIn key={`${group.groupId}__${group.sessionKey}`} group={group} />
      ))}
      <p className={styles.foot}>{FEEDBACK_WORDS.facilitatorsFoot}</p>
    </>
  );
}

function Marks({ card }: { card: ReportCardView }) {
  if (!card.wantsHand && !card.isNew) return null;
  return (
    <span className={styles.marks}>
      {card.wantsHand && (
        <Chip tone="warning" size="sm">
          {FEEDBACK_WORDS.wantsHand}
        </Chip>
      )}
      {card.isNew && (
        <Chip tone="accent" size="sm">
          {FEEDBACK_WORDS.isNew}
        </Chip>
      )}
    </span>
  );
}

function TwoPartCard({ card }: { card: Extract<ReportCardView, { kind: "two-part" }> }) {
  return (
    <Card as="article" padding="md" className={styles.report} id={card.anchorId} aria-labelledby={`${card.anchorId}-who`}>
      <div className={styles.reportHead}>
        <div className={styles.headMain}>
          <h3 id={`${card.anchorId}-who`} className={styles.questionTitle}>
            {card.writerName}
          </h3>
          <p className={styles.line}>{card.sent}</p>
        </div>
        <Marks card={card} />
      </div>
      <dl className={styles.answers}>
        {card.how && (
          <div className={styles.answer}>
            <dt>{FEEDBACK_WORDS.how}</dt>
            <dd>{card.how}</dd>
          </div>
        )}
        {card.forLead && (
          <div className={styles.answer}>
            <dt>{card.knowLabel}</dt>
            <dd>
              <MemberText text={quoted(card.forLead)} />
            </dd>
          </div>
        )}
        {card.hand && (
          <div className={styles.answer}>
            <dt>{FEEDBACK_WORDS.hand}</dt>
            <dd>{card.hand.wanted ? (card.hand.note ? <MemberText text={quoted(card.hand.note)} /> : FEEDBACK_WORDS.wantsHand) : FEEDBACK_WORDS.allFine}</dd>
          </div>
        )}
      </dl>
      {card.followUpSlot}
    </Card>
  );
}

function EightCard({ card }: { card: Extract<ReportCardView, { kind: "eight" }> }) {
  return (
    <div className={styles.eight}>
      <Marks card={card} />
      <ReportCard report={card.report} headingLevel={3} anchorId={card.anchorId} />
      {card.followUpSlot}
    </div>
  );
}

function NotIn({ group }: { group: NotInCard }) {
  return (
    <Card as="article" padding="md" className={styles.notIn} aria-label={group.title}>
      <div className={styles.headMain}>
        <h3 className={styles.questionTitle}>{group.title}</h3>
        <p className={styles.line}>{group.met}</p>
      </div>
      <span className={styles.marks}>
        <Chip tone="warning" size="sm">
          {FEEDBACK_WORDS.notInYet}
        </Chip>
        {group.remindSlot}
      </span>
    </Card>
  );
}
