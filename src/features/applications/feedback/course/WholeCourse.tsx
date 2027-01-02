import Link from "next/link";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import SeeWho from "@/features/surveys/charts/SeeWho";
import type { AfterCard, BeforeCard, CourseQuestion, LeavingCard, WholeCourseView } from "@/lib/surveys/feedbackTab/course";
import { COURSE_WORDS } from "@/lib/surveys/feedbackTab/courseWords";
import { CHART_WORDS, RESULT_WORDS, showAllWords, whoseLabelWords } from "@/lib/surveys/words";
import styles from "./wholeCourse.module.css";

/**
 * THE WHOLE COURSE, drawn from what the server worked out (`wholeCoursePage`):
 * the surveys before and after, how each reading landed, anonymous feedback
 * (an admin's alone: the lead is handed none, so none is drawn), and why
 * people gave a place back or left. A server component: nothing here decides
 * what a reader may see. Its one piece of the browser is "Whose is this?"
 * beside an admin's leaving answers (`SeeWho`), which names nobody until the
 * survey's own route has recorded the opening.
 */

/** The first few of a list, the rest behind a press that needs no script. */
const SHOWN = 5;

function Bars({ question }: { question: CourseQuestion }) {
  return (
    <>
      {question.groups.map((group, at) => (
        <div key={`${question.id}-${at}`} className={styles.group}>
          {group.heading && <p className={styles.groupHead}>{group.heading}</p>}
          <ul className={styles.bars}>
            {group.bars.map((bar, index) => (
              <li key={`${bar.label}-${index}`} className={styles.barRow}>
                <span className={styles.barLabel}>{bar.label}</span>
                <span className={styles.barTrack} aria-hidden="true">
                  <span className={styles.barFill} style={{ width: `${Math.min(100, Math.max(0, bar.share))}%` }} />
                </span>
                <span className={styles.barCount}>{bar.words}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

function Before({ card }: { card: BeforeCard }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="whole-course-before">
      <div className={styles.head}>
        <div>
          <h2 id="whole-course-before" className={styles.title}>
            {COURSE_WORDS.before}
          </h2>
          <p className={styles.muted}>
            {card.state === "sent" ? card.answered : card.state === "not-sent" ? COURSE_WORDS.notSent : COURSE_WORDS.notMade}
          </p>
        </div>
        {card.state === "sent" && (
          <Link href={card.href} className={styles.action}>
            {COURSE_WORDS.readEvery}
          </Link>
        )}
      </div>
      {card.state === "sent" && card.questions.length > 0 && (
        <div className={styles.questions}>
          {card.questions.map((question, at) => (
            <details key={question.id} className={styles.fold} open={at === 0}>
              <summary className={styles.foldHead}>{question.title}</summary>
              <Bars question={question} />
            </details>
          ))}
        </div>
      )}
    </Card>
  );
}

function After({ card }: { card: AfterCard }) {
  const line = card.state === "not-made" ? COURSE_WORDS.notMade : (card.answered ?? COURSE_WORDS.notSent);
  const waiting = card.state === "not-made" || card.changes === null;
  // Every question's results once somebody has answered, else an admin's way to its questions.
  const link =
    card.state === "not-made"
      ? null
      : card.resultsHref
        ? { href: card.resultsHref, words: COURSE_WORDS.readEvery }
        : card.questionsHref
          ? { href: card.questionsHref, words: COURSE_WORDS.seeQuestions }
          : null;
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="whole-course-after">
      <div className={styles.head}>
        <div>
          <h2 id="whole-course-after" className={styles.title}>
            {COURSE_WORDS.after}
          </h2>
          <p className={styles.muted}>{line}</p>
        </div>
        {link && (
          <Link href={link.href} className={styles.action}>
            {link.words}
          </Link>
        )}
      </div>
      {waiting ? (
        <div className={styles.waiting}>
          <p className={styles.waitingTitle}>{COURSE_WORDS.changedTitle}</p>
          <p className={styles.muted}>
            {COURSE_WORDS.changedAsks}
            {card.state !== "not-made" && card.form ? ` ${COURSE_WORDS.changedForm}` : ""}
          </p>
        </div>
      ) : card.namesOff ? (
        <p className={styles.muted}>{RESULT_WORDS.namesOff}</p>
      ) : (
        <div className={styles.questions}>
          {card.changes?.map((change, at) => (
            <details key={change.id} className={styles.fold} open={at === 0}>
              <summary className={styles.foldHead}>{change.title}</summary>
              {change.lines.map((words) => (
                <p key={words} className={styles.muted}>
                  {words}
                </p>
              ))}
              {change.rows.length > 0 && (
                <ul className={styles.plainList}>
                  {change.rows.map((row) => (
                    <li key={row.label}>
                      <span className={styles.rowLabel}>{row.label}</span> <span className={styles.muted}>{row.words}</span>
                    </li>
                  ))}
                </ul>
              )}
              {change.table.length > 0 && (
                <div className={styles.scroll}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th scope="col">
                          <span className={styles.srOnly}>Answer</span>
                        </th>
                        <th scope="col">{RESULT_WORDS.then}</th>
                        <th scope="col">{RESULT_WORDS.now}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {change.table.map((option) => (
                        <tr key={option.label}>
                          <th scope="row">{option.label}</th>
                          <td>{option.before}</td>
                          <td>{option.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </details>
          ))}
        </div>
      )}
    </Card>
  );
}

function Quotes({ items, whose }: { items: { text: string; key: string | null }[]; whose: { surveyId: string; questionId: string } | null }) {
  // An admin's "Whose is this?" keeps what it opened: its item is keyed by the answer it came from, so what was
  // opened never sits beside another answer when the list is drawn again; the rest keep no state.
  const item = (entry: { text: string; key: string | null }, at: number) => (
    <li key={whose && entry.key ? `whose-${entry.key}` : `quote-${at}`} className={styles.quote}>
      <p className={styles.quoteText}>{`“${entry.text}”`}</p>
      {whose && entry.key && (
        <SeeWho
          surveyId={whose.surveyId}
          question={whose.questionId}
          target={{ comment: entry.key }}
          choice={{ who: "", as: "", beforeFirstSession: false }}
          label={CHART_WORDS.whose}
          ariaLabel={whoseLabelWords(entry.text)}
          layout="comment"
        />
      )}
    </li>
  );
  const first = items.slice(0, SHOWN);
  const rest = items.slice(SHOWN);
  return (
    <>
      <ul className={styles.quotes}>{first.map(item)}</ul>
      {rest.length > 0 && (
        <details className={styles.more}>
          <summary>{showAllWords(items.length)}</summary>
          <ul className={styles.quotes}>{rest.map((entry, at) => item(entry, at + SHOWN))}</ul>
        </details>
      )}
    </>
  );
}

function Leaving({ card }: { card: LeavingCard }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="whole-course-leaving">
      <div className={styles.head}>
        <h2 id="whole-course-leaving" className={styles.title}>
          {COURSE_WORDS.leaving} <span className={styles.count}>{card.count}</span>
        </h2>
      </div>
      <p className={styles.muted}>{card.line}</p>
      {card.comments?.map((question) => (
        <div key={question.questionId} className={styles.group}>
          <p className={styles.groupHead}>{question.title}</p>
          <Quotes items={question.items} whose={card.surveyId ? { surveyId: card.surveyId, questionId: question.questionId } : null} />
        </div>
      ))}
      {card.below && <p className={styles.muted}>{card.below}</p>}
      {card.gaveBack && <p className={`${styles.muted} ${styles.rule}`}>{card.gaveBack}</p>}
    </Card>
  );
}

export default function WholeCourse({ view }: { view: WholeCourseView }) {
  return (
    <>
      <div className={styles.pair}>
        <Before card={view.before} />
        <After card={view.after} />
      </div>
      {view.readings && (
        <Card as="section" padding="md" className={styles.card} aria-labelledby="whole-course-readings">
          <div className={styles.head}>
            <h2 id="whole-course-readings" className={styles.title}>
              {COURSE_WORDS.readings}
            </h2>
            <span className={styles.order}>{COURSE_WORDS.byWeek}</span>
          </div>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{COURSE_WORDS.reading}</th>
                  <th scope="col">{COURSE_WORDS.week}</th>
                  <th scope="col">{COURSE_WORDS.rated}</th>
                </tr>
              </thead>
              <tbody>
                {view.readings.map((row, at) => (
                  <tr key={`reading-${at}`}>
                    <th scope="row" className={styles.readingTitle}>
                      {row.title}
                    </th>
                    <td>{row.weekNumber}</td>
                    <td>
                      {row.rated ?? (
                        <>
                          <span className={styles.floor}>{COURSE_WORDS.showsFrom}</span>
                          <span className={styles.soFar}>{row.soFar}</span>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <div className={styles.pair}>
        {view.anonymous && (
          <Card as="section" padding="md" className={styles.card} aria-labelledby="whole-course-anonymous">
            <div className={styles.head}>
              <h2 id="whole-course-anonymous" className={styles.title}>
                {COURSE_WORDS.anonymous} <span className={styles.count}>{view.anonymous.count}</span>
              </h2>
              <Chip tone="outline" size="sm">
                {COURSE_WORDS.onlyAdmins}
              </Chip>
            </div>
            <p className={styles.muted}>{COURSE_WORDS.anonymousLine}</p>
            {view.anonymous.entries.length > 0 && <Quotes items={view.anonymous.entries.map((text) => ({ text, key: null }))} whose={null} />}
          </Card>
        )}
        <Leaving card={view.leaving} />
      </div>
      <p className={styles.foot}>{view.foot}</p>
    </>
  );
}
