import Link from "next/link";
import Card from "@/components/ui/Card";
import Chip from "@/components/ui/Chip";
import EmptyState from "@/components/ui/EmptyState";
import shared from "@/features/applications/editor/editor.module.css";
import type { GroupsCard, IntakeHomeView, NeedLine, PeopleCard, ThisWeekView } from "@/lib/applications/intakes/home/load";
import SetUpChecklist from "@/features/applications/intakeSetUp/SetUpChecklist";
import type { LineSentence, Milestone } from "@/lib/applications/intakes/stands";
import styles from "./IntakeHome.module.css";
import LinePress from "./LinePress";
import FeedbackCard from "./FeedbackCard";
import WorkToRead from "./WorkToRead";

/**
 * AN INTAKE'S HOME, drawn from what the server worked out
 * (`loadIntakeHome`): the milestone line, Needs you, This week or the groups,
 * and People. A server component: only a line's press runs in the browser
 * (`LinePress`, handed the route the server named and its words), and
 * nothing else is handed to one but the drawing.
 */
export default function IntakeHome({ home }: { home: IntakeHomeView }) {
  return (
    <div className={styles.home}>
      <MilestoneLine milestones={home.milestones} sentence={home.sentence} />
      {home.setUp && <SetUpChecklist setUp={home.setUp} />}
      <NeedsYou lines={home.needsYou} />
      {home.thisWeek && <ThisWeek week={home.thisWeek} />}
      {home.workToRead && <WorkToRead card={home.workToRead} />}
      {home.feedback && <FeedbackCard card={home.feedback} />}
      {home.groups && <Groups card={home.groups} />}
      <People card={home.people} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// The milestone line
// ---------------------------------------------------------------------------

const STATE_WORDS: Record<Milestone["state"], string> = { done: "done", now: "now", "to-come": "to come" };

function Circle({ milestone }: { milestone: Milestone }) {
  return (
    <span className={`${styles.circle} ${styles[`circle-${milestone.state}`]}`} aria-hidden="true">
      {milestone.state === "done" ? (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12l5 5L20 7" />
        </svg>
      ) : (
        milestone.ring
      )}
    </span>
  );
}

/**
 * Every milestone, done, now or to come, and one sentence under it. On a
 * laptop the line runs across (and scrolls inside itself where it does not
 * fit); on a phone it folds to the milestone that is now, with the whole line
 * running down behind "See the whole line".
 */
function MilestoneLine({ milestones, sentence }: { milestones: Milestone[]; sentence: LineSentence }) {
  const now = milestones.find((milestone) => milestone.state === "now") ?? null;
  const line = (
    <p className={styles.sentence}>
      <strong>{sentence.lead}</strong>
      {sentence.rest ? ` ${sentence.rest}` : ""}
    </p>
  );
  // A cancelled course has no milestones: its sentence alone says where it stands.
  if (milestones.length === 0) {
    return (
      <Card as="section" padding="md" className={styles.lineCard} aria-label="Where this course stands">
        {line}
      </Card>
    );
  }
  return (
    <Card as="section" padding="md" className={styles.lineCard} aria-label="Where this course stands">
      <div className={styles.wide}>
        <ol className={styles.line} style={{ ["--milestones" as string]: milestones.length }}>
          {milestones.map((milestone) => (
            <li key={milestone.key} className={`${styles.step} ${styles[`step-${milestone.state}`]}`} aria-current={milestone.state === "now" ? "step" : undefined}>
              <Circle milestone={milestone} />
              <span className={styles.stepLabel}>{milestone.label}</span>
              <span className={styles.stepWhen}>{milestone.when}</span>
              <span className={styles.srOnly}>{STATE_WORDS[milestone.state]}</span>
            </li>
          ))}
        </ol>
        {line}
      </div>
      <div className={styles.narrow}>
        {now && (
          <div className={styles.nowRow}>
            <Circle milestone={now} />
            <div>
              <p className={styles.nowLabel}>
                {now.label} · {now.when}
              </p>
              {line}
            </div>
          </div>
        )}
        <details className={styles.whole}>
          <summary className={styles.wholeSummary}>See the whole line</summary>
          <ol className={styles.down}>
            {milestones.map((milestone) => (
              <li key={milestone.key} className={`${styles.downStep} ${styles[`step-${milestone.state}`]}`} aria-current={milestone.state === "now" ? "step" : undefined}>
                <Circle milestone={milestone} />
                <span>
                  <span className={styles.stepLabel}>{milestone.label}</span>
                  <span className={styles.downWhen}>{milestone.when}</span>
                  <span className={styles.srOnly}>{STATE_WORDS[milestone.state]}</span>
                </span>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Needs you
// ---------------------------------------------------------------------------

function NeedsYou({ lines }: { lines: NeedLine[] }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="needs-you">
      <div className={styles.cardHead}>
        <h2 id="needs-you" className={styles.cardTitle}>
          Needs you
        </h2>
        {lines.length > 0 && (
          <span className={styles.cardAside}>{lines.length === 1 ? "1 thing" : `${lines.length} things, most pressing first`}</span>
        )}
      </div>
      {lines.length === 0 ? (
        // One quiet line: the card's heading already says what the list is.
        <EmptyState size="line" title="Nothing needs you." body="Registers left unfinished, weeks not ready and requests to decide show here." />
      ) : (
        <ul className={styles.needs}>
          {lines.map((line) => {
            const link = (
              <Link href={line.action.href} className={`${shared.btn} ${styles.needAction}`}>
                {line.action.label}
              </Link>
            );
            return (
              <li key={line.key} className={styles.need}>
                <span className={`${styles.needDot} ${styles[`dot-${line.tone}`]}`} aria-hidden="true" />
                <div className={styles.needText}>
                  <p className={styles.needTitle}>{line.title}</p>
                  {line.detail && <p className={styles.needDetail}>{line.detail}</p>}
                </div>
                {line.press ? (
                  // A line done from Home itself: its way to where it is, and its press, side by side.
                  <div className={styles.needActions}>
                    {link}
                    <LinePress
                      label={line.press.label}
                      busyLabel={line.press.busy}
                      failed={line.press.failed}
                      action={line.press.action}
                      method={line.press.method}
                      className={line.press.quiet ? `${shared.btn} ${shared.btnQuiet} ${styles.needAction}` : `${shared.btn} ${styles.needAction}`}
                    />
                  </div>
                ) : (
                  link
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// This week
// ---------------------------------------------------------------------------

function ThisWeek({ week }: { week: ThisWeekView }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="this-week">
      <div className={styles.cardHead}>
        <div>
          <h2 id="this-week" className={styles.cardTitle}>
            This week
          </h2>
          <p className={styles.cardSub}>{week.title}</p>
        </div>
        <Link href={week.allHref} className={styles.textLink}>
          All sessions
        </Link>
      </div>
      {week.rows.length === 0 ? (
        <EmptyState size="card" title="No sessions this week" body={week.nextWeek ?? undefined} />
      ) : (
        <div className={styles.tableBox}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">When</th>
                <th scope="col">Room</th>
                <th scope="col">Register</th>
                {week.showsCheckIn && <th scope="col">Check-in</th>}
                <th scope="col">Report</th>
              </tr>
            </thead>
            <tbody>
              {week.rows.map((row) => (
                <tr key={row.groupId}>
                  <th scope="row" className={styles.rowName}>
                    <Link href={row.groupHref}>{row.group}</Link>
                  </th>
                  <td data-label="When">{row.when}</td>
                  <td data-label="Room">{row.room}</td>
                  <td data-label="Register">
                    {row.register.tone ? (
                      <Chip tone={row.register.tone} dot={row.register.dot}>
                        {row.register.label}
                      </Chip>
                    ) : (
                      <span className={styles.quiet}>{row.register.label}</span>
                    )}
                  </td>
                  {week.showsCheckIn && <td data-label="Check-in">{row.checkIn ? `${row.checkIn} answered` : ""}</td>}
                  <td data-label="Report">{row.report === "in" ? "In" : row.report === "not-yet" ? "Not yet" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// The groups, while they are being made
// ---------------------------------------------------------------------------

function Groups({ card }: { card: GroupsCard }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="groups">
      <div className={styles.cardHead}>
        <div>
          <h2 id="groups" className={styles.cardTitle}>
            Groups
          </h2>
          <p className={styles.cardSub}>{`${card.placed} of ${card.coming} placed`}</p>
        </div>
        <Link href={card.href} className={shared.btn}>
          Open placing
        </Link>
      </div>
      {card.rows.length === 0 ? (
        <EmptyState size="card" title="No groups yet" body="Groups are added on All groups, then people are placed in them." />
      ) : (
        <div className={styles.tableBox}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Group</th>
                <th scope="col">When</th>
                <th scope="col">Room</th>
                <th scope="col">Facilitator</th>
                <th scope="col">Places</th>
              </tr>
            </thead>
            <tbody>
              {card.rows.map((row) => (
                <tr key={row.groupId}>
                  <th scope="row" className={styles.rowName}>
                    <Link href={row.groupHref}>{row.group}</Link>
                  </th>
                  <td data-label="When">{row.when ?? ""}</td>
                  <td data-label="Room">{row.room ?? <Chip tone="warning">No room</Chip>}</td>
                  <td data-label="Facilitator">{row.facilitators}</td>
                  <td data-label="Places">{row.capacity === null ? `${row.people}` : `${row.people} of ${row.capacity}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

function People({ card }: { card: PeopleCard }) {
  return (
    <Card as="section" padding="md" className={styles.card} aria-labelledby="people">
      <div className={styles.cardHead}>
        <h2 id="people" className={styles.cardTitle}>
          People <Chip tone="neutral" size="sm">{String(card.total)}</Chip>
        </h2>
      </div>
      <ul className={styles.counts} aria-label="People by role">
        {card.filters.map((filter) => (
          <li key={filter.key}>
            <Chip tone={filter.key === "everybody" ? "accent" : "neutral"} count={filter.count}>
              {filter.label}
            </Chip>
          </li>
        ))}
      </ul>
      {card.rows.length === 0 ? (
        <EmptyState size="card" title="Nobody on this course yet" body="Its lead, reviewers and the people offered a place show here." />
      ) : (
        <div className={styles.tableBox}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">On this course as</th>
                <th scope="col">Group</th>
              </tr>
            </thead>
            <tbody>
              {card.rows.map((row) => (
                <tr key={row.uid}>
                  <th scope="row" className={styles.rowName}>
                    {row.href ? <Link href={row.href}>{row.name}</Link> : row.name}
                  </th>
                  <td data-label="On this course as">
                    <span className={styles.pills}>
                      {row.pills.map((pill) => (
                        <Chip key={pill.label} tone={pill.tone} size="sm">
                          {pill.label}
                        </Chip>
                      ))}
                    </span>
                    {row.note && <span className={styles.pillNote}>{row.note}</span>}
                  </td>
                  <td data-label="Group">{row.group}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={styles.cardFoot}>
        <span className={styles.quiet}>{`Showing ${card.rows.length} of ${card.total}`}</span>
        {/* Only while there are more people than the card draws. */}
        {card.href && (
          <Link href={card.href} className={styles.textLink}>
            See everybody
          </Link>
        )}
      </div>
    </Card>
  );
}
