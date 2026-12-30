"use client";

import Button from "@/components/ui/Button";
import {
  MOVED_LEAD,
  NOTHING_TO_SEND,
  PUBLISH_ADMIN_ONLY,
  PUBLISH_ONLY_ADMINS,
  emptyGroupsLine,
  gaveBackLine,
  moreLine,
  movedPersonWords,
  noAddressLine,
  notesNeededLine,
  publishAudienceLine,
  publishButtonLabel,
  refusalsFor,
  testLine,
} from "@/lib/courses/publishWords";
import type { PublishSummary } from "./useAllocation";
import styles from "./AllocationPublish.module.css";

/**
 * The Publish area of a run's allocation board: who a press emails, the last
 * test, "Send a test to me" and "Publish and send 37 emails".
 *
 * IT DRAWS WHAT THE SERVER WORKED OUT, and decides nothing. The number on the
 * button, the people and facilitators it reaches, what would stop it and the
 * last test all come from the board's read (`PublishSummary`), which is the
 * plan Publish itself reads, and every sentence comes from
 * `src/lib/courses/publishWords.ts`. The board's handlers do the pressing.
 *
 * PUBLISH IS LOCKED until a test of the wording in force has been sent, as
 * the server holds it, while an email cannot be written, and while somebody
 * placed outside the times they gave has no note or "Send without a note". A press that
 * would send nothing says so instead of offering to send 0, and needs no
 * test. A run the application form fills holds nothing for a track lead,
 * who is told why.
 *
 * ONLY AN ADMIN PRESSES. `admin` is what the server page decided from the
 * session, never the browser's guess; anybody else (a programme's lead, a
 * run's track lead) reads everything an admin reads, in words that say an
 * admin publishes, and one line (`PUBLISH_ONLY_ADMINS`) where the two buttons
 * are. The publish and test routes refuse them with the same sentence, so
 * the line is not the lock.
 */

type Props = {
  summary: PublishSummary;
  /** ISO instant of the last publish, or null. */
  publishedAt: string | null;
  busy: boolean;
  testing: boolean;
  /** What the last test came to, when the server's own line does not say it (held, or the do-not-email list). */
  testNote: string | null;
  /** Why the last test or press did not go. */
  problem: string | null;
  /** What the last press did, a sentence each. */
  result: string[];
  onTest: () => void;
  onPublish: () => void;
  /** An admin is looking, as the server page decided from the session: only an admin is offered the buttons. */
  admin: boolean;
  /**
   * A sentence under the line of who a press reaches: what happens after
   * Publish, on Publish's own page. The run's allocation board passes none.
   */
  note?: string;
};

/** "Tue 27 Oct at 5:38pm", in London, as the course pages write a moment. */
function publishedWhen(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", ...options }).format(at);
  const [hour, minute] = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  const clock = `${twelve}${minute === 0 ? "" : `:${String(minute).padStart(2, "0")}`}${hour < 12 ? "am" : "pm"}`;
  return `${part({ weekday: "short", day: "numeric", month: "short" })} at ${clock}`;
}

function Tick() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function AllocationPublish({
  summary,
  publishedAt,
  busy,
  testing,
  testNote,
  problem,
  result,
  onTest,
  onPublish,
  admin,
  note,
}: Props) {
  const reader = admin ? "admin" : "lead";
  const sends = summary.emails > 0;
  const fresh = summary.test.state === "fresh";
  const notesNeeded = summary.notesNeeded ?? [];
  const blocked = summary.refusals.length > 0 || notesNeeded.length > 0 || (sends && !fresh);

  return (
    <section className={styles.publish} aria-labelledby="allocation-publish-title">
      <div className={styles.words}>
        <h3 id="allocation-publish-title" className={styles.title}>
          {publishAudienceLine(
            summary.people,
            summary.facilitators,
            summary.joined ?? 0,
            summary.moved?.length ?? 0,
            summary.left ?? 0,
          )}
        </h3>
        {note && !summary.adminOnly ? <p className={styles.line}>{note}</p> : null}

        {summary.adminOnly ? (
          <p className={styles.line}>{PUBLISH_ADMIN_ONLY}</p>
        ) : (
          <>
            {sends ? null : <p className={styles.line}>{NOTHING_TO_SEND}</p>}
            {/* Listed apart from the people a press tells their group: each
                is sent "You’ve moved", never their first email again. */}
            {summary.moved && summary.moved.length > 0 ? (
              <div className={styles.line}>
                <p>{MOVED_LEAD}</p>
                <ul>
                  {summary.moved.map((moved, at) => (
                    <li key={at}>{movedPersonWords(moved)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {summary.more > 0 ? <p className={styles.line}>{moreLine(summary.more, reader)}</p> : null}
            {summary.noAddress.length > 0 ? (
              <p className={styles.lineWarn}>{noAddressLine(summary.noAddress)}</p>
            ) : null}
            {summary.emptyGroups.length > 0 ? (
              <p className={styles.line}>{emptyGroupsLine(summary.emptyGroups)}</p>
            ) : null}
            {/* Their cards say "Gave their place back": the press leaves them
                out, and Remove frees the seat each still holds. */}
            {summary.gaveBack && summary.gaveBack > 0 ? (
              <p className={styles.lineWarn}>{gaveBackLine(summary.gaveBack)}</p>
            ) : null}
            {notesNeeded.length > 0 ? <p className={styles.lineWarn}>{notesNeededLine(notesNeeded, reader)}</p> : null}
            {refusalsFor(summary.refusals, reader).map((sentence) => (
              <p key={sentence} className={styles.lineWarn}>
                {sentence}
              </p>
            ))}
            {sends ? (
              <p className={fresh ? styles.lineOk : summary.test.state === "stale" || summary.test.state === "site-stale" ? styles.lineWarn : styles.line}>
                {fresh ? <Tick /> : null}
                <span>{testLine(summary.test, reader)}</span>
              </p>
            ) : null}
            {testNote ? (
              <p className={styles.lineWarn} role="status">
                {testNote}
              </p>
            ) : null}
            {publishedAt ? (
              <p className={styles.line}>
                Published {publishedWhen(publishedAt)}. Publishing again emails only the people and facilitators who
                have not been told.
              </p>
            ) : null}
            {result.length > 0 ? (
              <div className={styles.result} role="status">
                {result.map((line) => (
                  <p key={line} className={styles.resultLine}>
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
            {problem ? (
              <p className={styles.problem} role="alert">
                {problem}
              </p>
            ) : null}
          </>
        )}
      </div>

      {!admin ? (
        <p className={styles.adminsPublish}>{PUBLISH_ONLY_ADMINS}</p>
      ) : summary.adminOnly ? null : (
        <div className={styles.actions}>
          <Button variant="secondary" onClick={onTest} disabled={busy || testing || !sends}>
            {testing ? "Sending the test…" : "Send a test to me"}
          </Button>
          <Button onClick={onPublish} disabled={busy || testing || blocked}>
            {publishButtonLabel(summary.emails)}
          </Button>
        </div>
      )}
    </section>
  );
}
