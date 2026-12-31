import Link from "next/link";
import Chip from "@/components/ui/Chip";
import ViewLinks from "@/components/ui/ViewLinks";
import { personColumnsOf, type SessionsCell, type SessionsTabModel } from "@/lib/courses/sessionsTab/build";
import {
  BY_PERSON,
  BY_SESSION,
  GROUP_HEAD,
  SESSIONS_LEAD,
  SESSIONS_TITLE,
  WAITING_FOR_YOU,
  placedWords,
  sessionsFootWords,
  waitingWords,
} from "@/lib/courses/sessionsTab/words";
import { OPEN_REQUESTS } from "@/lib/courses/registerCorrection/pageWords";
import ByPerson from "./ByPerson";
import { TonePill } from "./TonePill";
import styles from "./SessionsTab.module.css";

/**
 * AN INTAKE'S SESSIONS TAB, drawn: "Every session", By session or By person
 * (each its own address, `?view=person`), worked out on the server
 * (`loadSessionsTab`). A server component: it hands the person list, which
 * filters in the browser, only plain data.
 *
 * By session is a group a row and a week a column; every cell opens that
 * session's register on the group's register page, for this week, a past one
 * or one to come. "Waiting for you" is the requests the head counts, with the
 * way to the Requests page.
 */
export default function SessionsTab({
  model,
  view,
  base,
  waiting,
  requestsHref,
  initialGroup,
}: {
  model: SessionsTabModel;
  view: "session" | "person";
  /** The intake's own address, with no trailing slash. */
  base: string;
  /** Requests waiting for this reader on the run, as the head counts them. */
  waiting: number;
  /** The Requests page narrowed to the run, or null. */
  requestsHref: string | null;
  /** The group By person opens on: a group's id, or "all". */
  initialGroup: string;
}) {
  const views = [
    { key: "session", label: BY_SESSION, href: `${base}/sessions` },
    { key: "person", label: BY_PERSON, href: `${base}/sessions?view=person` },
  ];
  const showWaiting = waiting > 0 && requestsHref !== null;
  return (
    <div className={styles.page}>
      {view === "session" && showWaiting && (
        <section className={styles.card} aria-labelledby="sessions-waiting">
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle} id="sessions-waiting">
              <span className={styles.waitingTitle}>
                {WAITING_FOR_YOU}
                <Chip tone="accent" size="sm">
                  {String(waiting)}
                </Chip>
              </span>
            </h2>
            <Link href={requestsHref} className={styles.link}>
              {OPEN_REQUESTS}
            </Link>
          </div>
        </section>
      )}
      <section className={styles.card} aria-labelledby="sessions-every">
        <div className={styles.cardHead}>
          <div>
            <h2 className={styles.cardTitle} id="sessions-every">
              {SESSIONS_TITLE}
            </h2>
            <p className={styles.cardLead}>{SESSIONS_LEAD}</p>
          </div>
          <div className={styles.headSide}>
            {view === "person" && showWaiting && (
              <Link href={requestsHref} className={styles.link}>
                {waitingWords(waiting)}
              </Link>
            )}
            <ViewLinks views={views} current={view} ariaLabel="Views" />
          </div>
        </div>
        {view === "session" ? (
          <BySession model={model} />
        ) : (
          <ByPerson
            columns={personColumnsOf(model.columns).map((column) => ({ key: column.key, head: column.head, now: column.now }))}
            rows={model.people}
            groups={model.groupChoices}
            initialGroup={initialGroup}
          />
        )}
      </section>
    </div>
  );
}

/** By session: a group a row, a week a column, each cell its session's register. */
function BySession({ model }: { model: SessionsTabModel }) {
  return (
    <>
      <div className={styles.scroll} tabIndex={0} role="region" aria-label={`${SESSIONS_TITLE}, ${BY_SESSION.toLowerCase()}`}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={`${styles.head} ${styles.first}`}>
                {GROUP_HEAD}
              </th>
              {model.columns.map((column) => (
                <th key={column.key} scope="col" className={column.now ? `${styles.head} ${styles.nowCol}` : styles.head}>
                  {column.head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {model.groups.map((group) => {
              const placed = placedWords(group.placed);
              return (
                <tr key={group.id} className={styles.row}>
                  <th scope="row" className={`${styles.groupHead} ${styles.first}`}>
                    <span className={styles.groupName}>{group.name}</span>
                    {group.slot && <span className={styles.groupLine}>{group.slot}</span>}
                    {group.facilitators && <span className={styles.groupLine}>{group.facilitators}</span>}
                    {placed && <span className={`${styles.groupLine} ${styles.groupNote}`}>{placed}</span>}
                  </th>
                  {group.cells.map((cell, index) => (
                    <td key={model.columns[index].key} className={model.columns[index].now ? `${styles.cell} ${styles.nowCol}` : styles.cell}>
                      <SessionCell cell={cell} />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.foot}>{sessionsFootWords(model.projectWeeks)}</p>
    </>
  );
}

function SessionCell({ cell }: { cell: SessionsCell }) {
  const body = (
    <>
      <span className={cell.tone === "quiet" ? `${styles.cellHead} ${styles.quiet}` : styles.cellHead}>
        <TonePill tone={cell.tone}>{cell.head}</TonePill>
      </span>
      {cell.detail && <span className={styles.cellDetail}>{cell.detail}</span>}
    </>
  );
  return cell.href ? (
    <Link href={cell.href} className={styles.cellLink}>
      {body}
    </Link>
  ) : (
    <span className={styles.cellText}>{body}</span>
  );
}
