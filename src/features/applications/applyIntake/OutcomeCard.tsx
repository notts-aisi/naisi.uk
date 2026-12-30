import Link from "next/link";
import AnswerText from "@/components/answers/AnswerText";
import { groupAnswerRoute, groupAskHref, replyRoute } from "@/lib/applications/intakes/apply/groupAnswer";
import { askedOn, movedAsAskedOn } from "@/lib/applications/intakes/apply/groupAskWords";
import type { OutcomeCard as Card } from "@/lib/applications/intakes/apply/ownOutcome";
import GroupAnswer from "./GroupAnswer";
import OutcomeReply from "./OutcomeReply";
import { CHECK_WHEN_FREE } from "./freeWords";
import * as W from "./outcomeWords";
import styles from "./outcome.module.css";

/**
 * ONE OUTCOME, DRAWN AS THE CARD A PERSON MEETS: a place, a meeting, another
 * course, an invitation, the waiting list, not this time, a place withdrawn
 * before they answered (what its email said, and no buttons), or (with no
 * card at all) closed. A place given back is the line that says so, and nothing
 * more. A meeting with a day and a time shows them, in London time, with the
 * place or the link; the waiting list says what its email says, and nothing
 * more.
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
  // A place staff ended: the first sentence of the email that told them, and nothing to answer or wait for.
  if ((card.kind === "accept" || card.kind === "invitation" || card.kind === "hand") && card.ended) {
    return (
      <section className={styles.card}>
        <p className={styles.said}>{card.ended}</p>
      </section>
    );
  }
  switch (card.kind) {
    case "decline":
      return <p className={styles.closedLine}>{W.CLOSED_LINE}</p>;

    case "withdrawn":
      // A place withdrawn before they answered: what its email told them, and no buttons. Nothing is left to answer here.
      return card.said ? (
        <section className={styles.card} aria-label={W.YOUR_PLACE}>
          <p className={styles.lead}>{card.said}</p>
        </section>
      ) : (
        <p className={styles.closedLine}>{W.CLOSED_LINE}</p>
      );

    case "hand":
      // A place given by hand: what its email said, but its last sentence, and "I can't make it", which gives it back
      // as it gives back any place. Once given back, what they told us, in the words a place given back has.
      if (card.reply?.answer === "cannot") {
        return (
          <section className={styles.card}>
            <p className={styles.said}>{W.saidCannot(card.reply.label, card.reply.placeGone === true)}</p>
          </section>
        );
      }
      return (
        <section className={`${styles.card} ${styles.offer}`} aria-label={W.YOUR_PLACE}>
          {card.sentences.map((sentence, at) => (
            <p key={at} className={at === 0 ? styles.lead : styles.body}>
              {sentence}
            </p>
          ))}
          <OutcomeReply termId={termId} intakeId={intakeId} mode="hand" said={card.reply} />
        </section>
      );

    case "accept": {
      // A place given back says what they told us and what became of the place, in the words that answer has always
      // had, and nothing that says they are in.
      if (card.reply?.answer === "cannot") {
        return (
          <section className={styles.card}>
            <p className={styles.said}>{W.saidCannot(card.reply.label, card.reply.placeGone === true)}</p>
          </section>
        );
      }
      // A place that names a group, not answered yet: the offer's lead, the group as it was sent (no facilitator's name
      // until they accept), the day to answer by and its three choices, the first its own words. A group that no longer
      // meets: the sentence that says so in place of the box and the choices, and Decline alone.
      const offered = card.offered;
      if (offered) {
        const yes = { route: replyRoute(termId, intakeId), body: { answer: "coming", groupId: offered.groupId } };
        return (
          <section className={`${styles.card} ${styles.offer}`} aria-label={W.YOUR_PLACE}>
            <p className={styles.lead}>{W.offerLead(card.offer.week1)}</p>
            <GroupAnswer
              box={offered.box}
              replyBy={card.offer.replyBy}
              formId={intakeId}
              gone={offered.gone ? W.OFFER_GROUP_GONE : null}
              choices={{
                accept: yes,
                acceptLabel: W.OFFER_ACCEPT_PLACE_AND_GROUP,
                // Only opens the page that asks which groups: nothing is accepted until "Send my ask" there.
                differentHref: offered.different ? groupAskHref(termId, intakeId) : null,
                declineRoute: replyRoute(termId, intakeId),
              }}
            />
          </section>
        );
      }
      // Their group, once Send groups has asked them to accept it: the day they accepted their place, the group, the
      // day to answer by and the three choices. Once they accept it, the day they did and the group alone: leaving is
      // their course page's own Leave from then on.
      const group = card.group;
      if (group) {
        return (
          <section className={`${styles.card} ${styles.offer}`} aria-label={W.YOUR_GROUP}>
            {group.state === "asked" ? (
              <p className={styles.lead}>{W.groupReadyLead(card.reply?.on ?? null)}</p>
            ) : group.settledBy === "moving" ? (
              <p className={styles.said}>{movedAsAskedOn(group.acceptedOn)}</p>
            ) : group.settledBy === "offer" ? (
              <p className={styles.said}>{W.acceptedPlaceAndGroupOn(group.box.name, group.acceptedOn)}</p>
            ) : group.settledBy === "accepting" ? (
              <p className={styles.said}>{W.acceptedGroupOn(group.acceptedOn)}</p>
            ) : null}
            <GroupAnswer
              box={group.box}
              replyBy={group.replyBy}
              formId={intakeId}
              choices={
                group.state === "asked"
                  ? {
                      accept: { route: groupAnswerRoute(termId, intakeId), body: { answer: "accept", groupId: group.groupId } },
                      // Only while another group of the course still meets: with none, there is nothing to ask for.
                      differentHref: group.anotherGroup ? groupAskHref(termId, intakeId) : null,
                      declineRoute: replyRoute(termId, intakeId),
                      // An ask for a different group, while it is open: what they asked and that their place is safe, over Accept and Decline.
                      openAsk: group.asking ? askedOn(group.asking.on) : null,
                    }
                  : null
              }
            />
          </section>
        );
      }
      // A place offered before the groups are made: when the course starts, the day the group is promised by, the
      // two steps, the day to answer by, and the two choices. Once accepted, the day they did, and Decline alone.
      const accepted = card.reply?.answer === "coming" ? card.reply : null;
      const { offer } = card;
      return (
        <section className={`${styles.card} ${styles.offer}`} aria-label={W.YOUR_PLACE}>
          <p className={styles.lead}>{W.offerLead(offer.week1)}</p>
          {accepted ? <p className={styles.said}>{W.acceptedOn(accepted.on)}</p> : null}
          {/* Somebody already placed in a group is promised nothing here, on any day: no group "by" a day or "by email",
              and no steps that say a group email is coming. This page has no words for their group yet. The way to
              check their week stays, while that page is theirs to open. */}
          {offer.inAGroup ? (
            offer.checkFree ? (
              <p className={styles.body}>
                <Link href={offer.checkFree} className={styles.link}>
                  {CHECK_WHEN_FREE}
                </Link>
              </p>
            ) : null
          ) : (
            <div className={styles.promise}>
              <h2 className={styles.promiseTitle}>{W.groupPromise(offer.groupsBy)}</h2>
              <ol className={styles.steps}>
                {W.OFFER_STEPS.map((step, at) => {
                  // Once accepted, the first step is the way to check their week, while that page is theirs to open.
                  const link = at === 0 ? offer.checkFree : null;
                  return (
                    <li key={at} className={link ? `${styles.step} ${styles.stepWithLink}` : styles.step}>
                      <span className={styles.stepNumber} aria-hidden="true">
                        {at + 1}
                      </span>
                      {link ? (
                        <Link href={link} className={`${styles.link} ${styles.stepLink}`}>
                          {CHECK_WHEN_FREE}
                        </Link>
                      ) : (
                        <span>{step}</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
          {!accepted && offer.replyBy ? (
            <p className={styles.body}>
              {W.PLEASE_ANSWER_BY} <strong className={styles.answerBy}>{offer.replyBy}</strong>.
            </p>
          ) : null}
          <OutcomeReply termId={termId} intakeId={intakeId} mode="offer" said={card.reply} />
        </section>
      );
    }

    case "invitation":
      return (
        <section className={`${styles.card} ${styles.invitation}`} aria-label={W.CHIP.invitation}>
          <Chip kind="Invitation">{W.CHIP.invitation}</Chip>
          <h2 className={styles.title}>{W.inviteTitle(card.course)}</h2>
          <p className={styles.body}>{W.INVITE_BODY}</p>
          <OutcomeReply termId={termId} intakeId={intakeId} mode="invitation" said={card.reply} />
          {card.checkFree ? (
            <Link href={card.checkFree} className={`${styles.link} ${styles.stepLink}`}>
              {CHECK_WHEN_FREE}
            </Link>
          ) : null}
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
