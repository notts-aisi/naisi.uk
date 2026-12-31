import MemberText from "@/components/ui/MemberText";
import { londonDayLabel } from "@/lib/courses/londonLabels";
import type { RunReportView } from "@/lib/courses/sessionReports/readers";
import { RUN_REPORTS_WORDS, howWords, sentWords } from "@/lib/courses/sessionReports/words";
import styles from "./sessionReport.module.css";

/** "covering for Josh", "covering for Priya and Sam", by the first word of each name. */
function coveringForWords(names: readonly string[]): string {
  const first = names.map((name) => name.trim().split(/\s+/)[0] ?? "").filter(Boolean);
  const joined = first.length <= 1 ? (first[0] ?? "") : `${first.slice(0, -1).join(", ")} and ${first[first.length - 1]}`;
  return `covering for ${joined}`;
}

/**
 * ONE SESSION REPORT, READ: its group and writer, the day of its session and
 * when it was sent, then each answer that says something, in the form's
 * order. An answer left empty is left out rather than drawn blank.
 *
 * A report in two parts (on a course an intake names) draws how it went in
 * its words, what the lead should know, the hand asked for with what would
 * help, and the writer's notes about people, one line a person with the
 * note under it.
 *
 * No directive: drawn on the server from a view the server built for a
 * reader its page has already let read it (the programme's lead and admins,
 * or the writer, of their own). Everything typed is drawn as text
 * (`MemberText`), never as markup.
 */
export default function ReportCard({
  report,
  headingLevel = 3,
  anchorId,
}: {
  report: RunReportView;
  headingLevel?: 3 | 4;
  /** The report's own anchor on a page that lists reports (`reportAnchorId`), for a link to this one report. */
  anchorId?: string;
}) {
  const Heading = headingLevel === 4 ? "h4" : "h3";
  const meta = [report.sessionAt ? londonDayLabel(report.sessionAt) : "", sentWords(report.sentAt, report.updatedAt)]
    .filter(Boolean)
    .join(" · ");
  return (
    <article
      id={anchorId}
      className={styles.card}
      aria-label={`${report.groupName}, ${report.writerName}${report.coveringFor.length > 0 ? `, ${coveringForWords(report.coveringFor)}` : ""}`}
    >
      <div className={styles.cardHead}>
        <Heading className={styles.cardTitle}>
          {report.groupName} · {report.writerName}
          {/* Written by whoever took the session's register in a facilitator's place. */}
          {report.coveringFor.length > 0 && `, ${coveringForWords(report.coveringFor)}`}
        </Heading>
        {meta && <p className={styles.cardMeta}>{meta}</p>}
      </div>
      <dl className={styles.answers}>
        {report.twoPart?.how && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.how}</dt>
            <dd className={styles.answerText}>{report.twoPart.how}</dd>
          </div>
        )}
        {report.how !== null && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.how}</dt>
            <dd className={styles.answerText}>{howWords(report.how)}</dd>
          </div>
        )}
        {report.wentWell && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.wentWell}</dt>
            <dd className={styles.answerText}>
              <MemberText text={report.wentWell} />
            </dd>
          </div>
        )}
        {report.didnt && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.didnt}</dt>
            <dd className={styles.answerText}>
              <MemberText text={report.didnt} />
            </dd>
          </div>
        )}
        {report.unclear.length > 0 && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.unclear}</dt>
            <dd className={styles.answerText}>
              <ul className={styles.answerList}>
                {report.unclear.map((title, index) => (
                  <li key={`${index}:${title}`} className={styles.answerItem}>
                    {title}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {report.engaged.length > 0 && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.engaged}</dt>
            <dd className={styles.answerText}>
              <ul className={styles.answerList}>
                {report.engaged.map((entry, index) => (
                  <li key={`${index}:${entry.name}`} className={styles.answerItem}>
                    <span className={styles.person}>{entry.name}</span>
                    {entry.note ? <>: {entry.note}</> : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {report.notRead.length > 0 && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.notRead}</dt>
            <dd className={styles.answerText}>
              <ul className={styles.answerList}>
                {report.notRead.map((name, index) => (
                  <li key={`${index}:${name}`} className={styles.answerItem}>
                    <span className={styles.person}>{name}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {report.needsHand.length > 0 && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.needsHand}</dt>
            <dd className={styles.answerText}>
              <ul className={styles.answerList}>
                {report.needsHand.map((entry, index) => (
                  <li key={`${index}:${entry.name}`} className={styles.answerItem}>
                    <span className={styles.person}>{entry.name}</span>
                    {entry.note ? <>: {entry.note}</> : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {report.forLead && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.forLead}</dt>
            <dd className={styles.answerText}>
              <MemberText text={report.forLead} />
            </dd>
          </div>
        )}
        {report.twoPart?.wantsHand === true && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.handAsked}</dt>
            <dd className={styles.answerText}>{report.twoPart.handNote ? <MemberText text={report.twoPart.handNote} /> : null}</dd>
          </div>
        )}
        {report.twoPart && report.twoPart.mentions.length > 0 && (
          <div className={styles.answer}>
            <dt className={styles.answerName}>{RUN_REPORTS_WORDS.mentioned}</dt>
            <dd className={styles.answerText}>
              <ul className={styles.answerList}>
                {report.twoPart.mentions.map((entry, index) => (
                  <li key={`${index}:${entry.line}`} className={styles.answerItem}>
                    <span className={styles.person}>{entry.line}</span>
                    {entry.note ? (
                      <>
                        {" "}
                        <MemberText text={entry.note} />
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </article>
  );
}
