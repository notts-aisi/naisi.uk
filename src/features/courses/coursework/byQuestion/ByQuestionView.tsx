import Link from "next/link";
import ProgressBar from "@/components/ui/ProgressBar";
import type { ByQuestionView as View } from "@/lib/courses/coursework/byQuestionLoad";
import {
  BY_PERSON,
  BY_QUESTION,
  KEYS_MOVE_LINE,
  NOTHING_HANDED_IN_YET,
  ONLY_THE_ANSWER_IS_RATED,
  PRESS_A_NUMBER_LINE,
  WHOSE_WORK,
  weekQuestionsWords,
} from "@/lib/courses/coursework/byQuestionWords";
import { GROUP, NOTHING_TO_WRITE_THIS_WEEK, WAYS_TO_READ, backToWords, weekColumnWords } from "@/lib/courses/coursework/words";
import { PICK_LINES_TO_READ_OUT } from "@/lib/courses/facilitatorWeek/words";
import ByQuestionColumn from "./ByQuestionColumn";
import styles from "./byQuestion.module.css";

/**
 * READING BY QUESTION ON AN INTAKE, the page's frame (drawn on the server):
 * the way back, the week, the switch between By person and By question, how
 * much of the week is read, the question open, the week's questions on the
 * left with how much of each is read, the filters, the lead's and admins'
 * choice of group, and the column itself (`ByQuestionColumn`, in the
 * browser). Every link is a plain link, so the page moves before its scripts
 * arrive.
 *
 * It draws only what the loader handed it (`loadByQuestion`): a facilitator
 * is handed no rating and no line about numbers, so nothing here decides who
 * sees what.
 */
export default function ByQuestionView({ view }: { view: View }) {
  const { piece } = view;
  return (
    <div className={styles.page}>
      <nav className={styles.crumbs} aria-label={backToWords(view.crumb.label)}>
        {view.programmeName && view.programmeName !== view.crumb.label && (
          <>
            <span>{view.programmeName}</span>
            <span aria-hidden="true">›</span>
          </>
        )}
        <Link href={view.crumb.href}>{view.crumb.label}</Link>
        <span aria-hidden="true">›</span>
        <span>{weekColumnWords(view.weekNumber)}</span>
      </nav>
      <header className={styles.head}>
        <h1 className={styles.title}>{view.weekTitle || weekColumnWords(view.weekNumber)}</h1>
        <div className={styles.headRow}>
          <nav aria-label={WAYS_TO_READ}>
            <ul className={styles.switch} role="list">
              <li>
                {view.personHref ? (
                  <Link href={view.personHref} className={styles.switchOff}>
                    {BY_PERSON}
                  </Link>
                ) : (
                  <span className={styles.switchOff}>{BY_PERSON}</span>
                )}
              </li>
              <li>
                <span className={styles.switchOn} aria-current="page">
                  {BY_QUESTION}
                </span>
              </li>
            </ul>
          </nav>
          {view.weekRead.of > 0 && (
            <div className={styles.progress}>
              <ProgressBar value={view.weekRead.read} max={view.weekRead.of} ariaLabel={view.weekRead.line} size="sm" />
              <span className={styles.progressLine}>{view.weekRead.line}</span>
            </div>
          )}
        </div>
      </header>

      {piece ? (
        <section className={styles.question} aria-labelledby="bq-question">
          <p className={styles.questionHead}>{piece.head}</p>
          <p id="bq-question" className={styles.questionText}>
            {piece.text}
          </p>
        </section>
      ) : (
        <p className={styles.quiet}>{NOTHING_TO_WRITE_THIS_WEEK}</p>
      )}

      {piece && (
        <div className={styles.layout}>
          <nav className={styles.list} aria-labelledby="bq-list">
            <p id="bq-list" className={styles.listHead}>
              {weekQuestionsWords(view.weekNumber)}
            </p>
            <ul role="list" className={styles.listItems}>
              {view.pieces.map((each) => (
                <li key={each.id}>
                  <Link href={each.href} className={each.current ? `${styles.who} ${styles.whoOn}` : styles.who} aria-current={each.current ? "page" : undefined}>
                    <span className={styles.whoLabel}>{each.label}</span>
                    {each.title && <span className={styles.whoTitle}>{each.title}</span>}
                    <span className={styles.whoCount}>{each.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {view.rater && <p className={styles.quiet}>{ONLY_THE_ANSWER_IS_RATED}</p>}
          </nav>

          <div className={styles.main}>
            <div className={styles.bar}>
              <nav aria-label={WHOSE_WORK}>
                <ul className={styles.filters} role="list">
                  {view.shows.map((each) => (
                    <li key={each.show}>
                      <Link href={each.href} className={each.on ? `${styles.filter} ${styles.filterOn}` : styles.filter} aria-current={each.on ? "page" : undefined}>
                        {each.label} <span className={styles.count}>{each.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              {view.groups && (
                <nav aria-label={GROUP}>
                  <ul className={styles.filters} role="list">
                    {view.groups.map((each) => (
                      <li key={each.key}>
                        <Link href={each.href} className={each.on ? `${styles.filter} ${styles.filterOn}` : styles.filter} aria-current={each.on ? "page" : undefined}>
                          {each.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </div>
            <p className={styles.quiet}>{view.rates ? PRESS_A_NUMBER_LINE : KEYS_MOVE_LINE}</p>
            {view.cards.length === 0 ? (
              <p className={styles.quiet}>{NOTHING_HANDED_IN_YET}</p>
            ) : (
              // Keyed by the week and the question: the router keeps a page's parts when only the address's query
              // changes, so another question (or week) in the list on the left starts its column afresh, never
              // with what was pressed on the one before. A filter or a group keeps it: the same question's cards.
              <ByQuestionColumn
                key={`column ${view.weekId} ${piece.id}`}
                runId={view.runId}
                weekId={view.weekId}
                weekNumber={view.weekNumber}
                viewerFirstName={view.viewerFirstName}
                piece={{ id: piece.id }}
                show={view.show}
                cards={view.cards}
              />
            )}
            {view.ownLine && <p className={styles.quiet}>{view.ownLine}</p>}
            {view.readOut && (
              <p className={styles.quiet}>
                {view.readOut.line} <Link href={view.readOut.href}>{PICK_LINES_TO_READ_OUT}</Link>
              </p>
            )}
          </div>
        </div>
      )}

      <p className={styles.foot}>
        <Link href={view.back.href}>{backToWords(view.back.label)}</Link>
      </p>
    </div>
  );
}
