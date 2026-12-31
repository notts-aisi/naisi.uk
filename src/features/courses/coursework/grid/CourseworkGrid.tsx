import Link from "next/link";
import ProgressBar from "@/components/ui/ProgressBar";
import type { GridView } from "@/lib/courses/coursework/gridLoad";
import { FEEDBACK_EMAILS, START_READING, WHAT_THE_WORDS_MEAN } from "@/lib/courses/coursework/gridWords";
import { COURSEWORK, GROUP, NAME, SHOW, WEEKS } from "@/lib/courses/coursework/words";
import FeedbackEmails from "./FeedbackEmails";
import GridTable from "./GridTable";
import Word from "./Word";
import styles from "./grid.module.css";

/**
 * AN INTAKE'S COURSEWORK TAB, for its lead and admins: the reading list's
 * week at the top with its counts and "Start reading", the feedback emails
 * beside it, the filters one at a time with their counts, then the grid (a
 * row a group, then its people, a week's one word in every cell, each cell
 * opening the reading view at that person and week), a line about what the
 * group rows count, and what the words mean. At phone width the grid gives
 * way to one week at a time.
 *
 * A server component, handed the loader's view and nothing else
 * (`loadCourseworkGrid`): names, words and addresses, never anything a
 * person wrote. Every filter and week is a plain link; only opening and
 * closing a group, and the feedback list, need the page's script.
 */

function Head({ view }: { view: GridView }) {
  const { head } = view;
  return (
    <section className={`${styles.card} ${styles.head}`} aria-labelledby="grid-head">
      <div className={styles.headTop}>
        <div className={styles.headText}>
          <h2 id="grid-head" className={styles.cardTitle}>
            {head.line}
          </h2>
          {head.weekNumber !== null && head.toRead && <p className={styles.line}>{head.toRead}</p>}
        </div>
        {head.weekNumber !== null && head.startHref && (
          <Link href={head.startHref} className={styles.primaryLink}>
            {START_READING}
          </Link>
        )}
      </div>
      {head.weekNumber !== null && head.of > 0 && <ProgressBar value={head.read} max={head.of} ariaLabel={head.line} tone="accent" size="sm" />}
      {view.stillWriting && <p className={styles.small}>{view.stillWriting}</p>}
    </section>
  );
}

/** At phone width: one week, each group with its count, then its people with their word. */
function OneWeek({ view }: { view: GridView }) {
  const week = view.week;
  if (!week) return null;
  const at = view.columns.findIndex((column) => column.weekNumber === week.weekNumber);
  return (
    <section className={styles.narrow} aria-labelledby="grid-week">
      <div className={styles.weekHead}>
        <h2 id="grid-week" className={styles.weekTitle}>
          {week.label}
        </h2>
        <nav aria-label={WEEKS} className={styles.weekSteps}>
          {week.previous && (
            <Link href={week.previous.href} className={styles.step}>
              {week.previous.label}
            </Link>
          )}
          {week.next && (
            <Link href={week.next.href} className={styles.step}>
              {week.next.label}
            </Link>
          )}
        </nav>
      </div>
      {view.sections.map((section) => (
        <div key={section.key} className={styles.phoneSection}>
          <h3 className={styles.phoneGroup}>
            <span className={styles.groupName}>{section.title}</span>
            {section.when && <span className={styles.groupWhen}>{section.when}</span>}
            {section.counts[at] && <span className={styles.phoneCount}>{section.counts[at]}</span>}
          </h3>
          <ul className={styles.people}>
            {section.rows.map((row) => {
              const cell = row.cells[at];
              const inner = (
                <>
                  <span className={styles.personName}>{row.name}</span>
                  {row.marks.map((mark) => (
                    <span key={mark} className={styles.pill}>
                      {mark}
                    </span>
                  ))}
                  {cell && <Word cell={cell} />}
                </>
              );
              return (
                <li key={row.uid} className={styles.personRow}>
                  {cell?.href ? (
                    <Link href={cell.href} className={styles.personLink} aria-label={cell.aria ?? undefined}>
                      {inner}
                    </Link>
                  ) : (
                    <span className={styles.personLink}>{inner}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}

export default function CourseworkGrid({ view }: { view: GridView }) {
  return (
    <div className={styles.page}>
      <div className={view.feedback ? `${styles.top} ${styles.topTwo}` : styles.top}>
        <Head view={view} />
        {view.feedback && <FeedbackEmails feedback={view.feedback} title={FEEDBACK_EMAILS} />}
      </div>

      <section className={`${styles.card} ${styles.gridCard}`} aria-label={COURSEWORK}>
        <div className={styles.bar}>
          <nav aria-label={SHOW}>
            <ul className={styles.shows}>
              {view.shows.map((show) => (
                <li key={show.show}>
                  <Link href={show.href} className={show.on ? `${styles.show} ${styles.showOn}` : styles.show} aria-current={show.on ? "page" : undefined}>
                    {show.label} <span className={styles.count}>{show.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={GROUP}>
            <ul className={styles.groups}>
              {view.groupLinks.map((link) => (
                <li key={link.key}>
                  <Link href={link.href} className={link.on ? `${styles.groupLink} ${styles.groupLinkOn}` : styles.groupLink} aria-current={link.on ? "page" : undefined}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {view.empty ? (
          <p className={styles.empty}>{view.empty}</p>
        ) : (
          <>
            <div className={styles.wide}>
              <GridTable columns={view.columns} sections={view.sections} label={COURSEWORK} nameHead={NAME} />
            </div>
            <OneWeek view={view} />
          </>
        )}
        {view.note && !view.empty && <p className={styles.small}>{view.note}</p>}

        <div className={styles.key}>
          <h2 className={styles.keyTitle}>{WHAT_THE_WORDS_MEAN}</h2>
          <ul className={styles.keyLines}>
            {view.key.map((line) => {
              const at = line.indexOf(": ");
              return (
                <li key={line}>
                  <strong>{line.slice(0, at + 1)}</strong>
                  {line.slice(at + 1)}
                </li>
              );
            })}
          </ul>
        </div>
      </section>
    </div>
  );
}
