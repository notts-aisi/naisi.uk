import Link from "next/link";
import AnswerText from "@/components/answers/AnswerText";
import type { OutcomeCard as Card } from "@/lib/applications/intakes/apply/ownOutcome";
import OutcomeReply from "./OutcomeReply";
import * as W from "./outcomeWords";
import styles from "./outcome.module.css";

/**
 * ONE OUTCOME, DRAWN AS THE CARD A PERSON MEETS: a place, a meeting, another
 * course, an invitation, the waiting list, not this time, or (with no card at
 * all) closed. A meeting with a day and a time shows them, in London time,
 * with the place or the link; the waiting list says what its email says, and
 * nothing more.
 *
 * It is handed what `readOutcomeCard` read from the person's own record and
 * draws exactly that: the decider's words are plain text (`AnswerText`, never
 * HTML), a booking link is the address the site's link rule found a target
 * for, opened in a new tab with the rel `AnswerLink` sets. A Server Component
 * with one client island for the buttons (`OutcomeReply`).
 */

type Props = { card: Card; termId: string; intakeId: string };

const Chip = ({ kind, children }: { kind: "Accept" | "Interview" | "Suggest" | "Invitation" | "Plain"; children: string }) => (
  <span className={`${styles.chip} ${kind === "Plain" ? "" : styles[`chip${kind}`]}`}>{children}</span>
);

export default function OutcomeCard({ card, termId, intakeId }: Props) {
  switch (card.kind) {
    case "decline":
      return <p className={styles.closedLine}>{W.CLOSED_LINE}</p>;

    case "accept":
      return (
        <section className={`${styles.card} ${styles.accept}`} aria-label={W.CHIP.accept}>
          <Chip kind="Accept">{W.CHIP.accept}</Chip>
          <h2 className={styles.title}>{W.ACCEPT_TITLE}</h2>
          <p className={styles.body}>{W.acceptBody(card.course)}</p>
          <OutcomeReply termId={termId} intakeId={intakeId} mode="accept" said={card.reply} />
        </section>
      );

    case "invitation":
      return (
        <section className={`${styles.card} ${styles.invitation}`} aria-label={W.CHIP.invitation}>
          <Chip kind="Invitation">{W.CHIP.invitation}</Chip>
          <h2 className={styles.title}>{W.inviteTitle(card.course)}</h2>
          <p className={styles.body}>{W.INVITE_BODY}</p>
          <OutcomeReply termId={termId} intakeId={intakeId} mode="invitation" said={card.reply} />
        </section>
      );

    case "interview":
      return (
        <section className={`${styles.card} ${styles.interview}`} aria-label={W.CHIP.interview}>
          <Chip kind="Interview">{W.CHIP.interview}</Chip>
          <h2 className={styles.title}>{W.INTERVIEW_TITLE}</h2>
          {card.meeting ? (
            <>
              <p className={styles.body}>{W.INTERVIEW_FIRST}</p>
              <div className={styles.meeting}>
                <strong className={styles.meetingWhen}>{card.meeting.when}</strong>
                <span>{W.MEETING_HOW[card.meeting.mode]}</span>
                {card.meeting.mode === "in-person" ? (
                  <span className={styles.meetingWhere}>{card.meeting.place}</span>
                ) : card.meeting.link ? (
                  <a href={card.meeting.link.href} target="_blank" rel="noopener noreferrer nofollow" className={`${styles.link} ${styles.meetingWhere}`}>
                    {card.meeting.link.text}
                    <span className="visually-hidden">{" (opens in a new tab)"}</span>
                  </a>
                ) : null}
              </div>
            </>
          ) : null}
          {card.message.trim() ? <AnswerText text={card.message} className={styles.message} /> : null}
          {card.link ? (
            <a href={card.link.href} target="_blank" rel="noopener noreferrer nofollow" className={styles.link}>
              {W.bookATimeOn(card.link.host)}
              <span className="visually-hidden">{" (opens in a new tab)"}</span>
              <span aria-hidden="true"> ↗</span>
            </a>
          ) : null}
          {card.meeting ? <p className={styles.body}>{W.INTERVIEW_CANT_MAKE_IT}</p> : null}
        </section>
      );

    case "waiting-list":
      return (
        <section className={styles.card}>
          <p className={styles.lead}>{W.WAITING_LIST_FIRST}</p>
          {card.message.trim() ? <AnswerText text={card.message} className={styles.message} /> : null}
          <p className={styles.body}>{W.WAITING_LIST_WE_WILL_EMAIL}</p>
          <p className={styles.body}>{W.WAITING_LIST_NO_LONGER}</p>
        </section>
      );

    case "suggest": {
      const other = card.other;
      return (
        <section className={`${styles.card} ${styles.suggest}`} aria-label={W.CHIP.suggest}>
          <Chip kind="Suggest">{W.CHIP.suggest}</Chip>
          <h2 className={styles.title}>{W.suggestTitle(other ? other.name : null)}</h2>
          {card.message.trim() ? <AnswerText text={card.message} className={styles.message} /> : null}
          <p className={styles.body}>{W.SAVED_ANSWERS_LINE}</p>
          {other && other.href ? (
            <Link href={other.href} className={styles.primary}>
              {other.action === "apply"
                ? W.applyFor(other.name)
                : other.action === "tell-me"
                  ? W.TELL_ME_WHEN_OPEN
                  : other.action === "next"
                    ? W.TELL_ME_NEXT
                    : W.SEE_INVITATION}
            </Link>
          ) : null}
        </section>
      );
    }

    case "not-this-time":
      return (
        <section className={styles.card} aria-label={W.CHIP.notThisTime}>
          <Chip kind="Plain">{W.CHIP.notThisTime}</Chip>
          <h2 className={styles.title}>{W.NOT_THIS_TIME_TITLE}</h2>
          {card.message.trim() ? <AnswerText text={card.message} className={styles.message} /> : null}
          <p className={styles.body}>{W.NOT_THIS_TIME_TAIL}</p>
          <Link href="/events" className={styles.link}>
            {W.SEE_EVENTS}
          </Link>
        </section>
      );
  }
}
