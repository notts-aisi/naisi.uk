import Link from "next/link";
import Chip from "@/components/ui/Chip";
import InitialsChip from "@/components/ui/InitialsChip";
import PersonNotes from "@/features/admin/memberNotes/PersonNotes";
import { RoleButtons } from "@/features/applications/people/RoleActions";
import TakeOffDoor from "@/features/courses/takeOff/TakeOffDoor";
import type { AddRoles } from "@/lib/applications/intakes/byHand/dialog";
import { hasRoleLines } from "@/lib/applications/people/roleActions";
import { PANEL_WORDS, panelHeadingId, type PersonPanelView } from "@/lib/courses/personPage/panel";
import { NO_REGISTERS } from "@/lib/courses/personPage/words";
import FromFacilitators from "./FromFacilitators";
import PanelMore from "./PanelMore";
import styles from "./PersonPanel.module.css";

/**
 * ONE PERSON'S PANEL ON AN INTAKE, drawn from the view the server worked out
 * (`personPanelOf`): beside the People list on a laptop (`as="panel"`, with a
 * close), and on a phone as the top of their page (`as="page"`), where "More"
 * opens the actions that exist (`PanelActions`, the page's foot). A part the
 * view does not hold is not drawn.
 *
 * In this order: the name and pills; the group line; the actions
 * (Swap a week, Move); From facilitators (the notes facilitators left after
 * the course's sessions, for an admin and the course's leads, where any
 * stands); Sessions; Work; How they joined; the team's notes (the notes' own
 * component, with its quiet line beside the field); then the roles and Take
 * off the course.
 *
 * NOT DRAWN, each for a later piece of work, and nothing stands in its place:
 * where they stand on the certificate (a notice under the group line); "When
 * {first} is free" (no staff reader of an intake's week yet); "Write to
 * {first}" and "Messages" (Messages for an intake); "Make facilitator"; earlier
 * terms; flags.
 */
export default function PersonPanel({
  as,
  panel,
  termId,
  intakeId,
  roles,
  closeHref,
}: {
  as: "panel" | "page";
  panel: PersonPanelView;
  termId: string;
  intakeId: string;
  /** What giving a role needs, for an admin and the intake's leads; null draws no role. */
  roles: AddRoles | null;
  /** Where the panel's close goes: the list without `?person=`. */
  closeHref?: string;
}) {
  const id = (part: string) => (part === "name" ? panelHeadingId(panel.uid) : `panel-${part}-${panel.uid}`);
  const quick = panel.visit || panel.move;
  const roleButtons = roles && hasRoleLines(roles, panel.uid) ? (
    <RoleButtons termId={termId} intakeId={intakeId} roles={roles} person={{ uid: panel.uid, name: panel.name, firstName: panel.firstName, pills: panel.pills }} />
  ) : null;
  const takeOff = panel.takeOff ? (
    <TakeOffDoor runId={panel.takeOff.runId} uid={panel.uid} label={panel.takeOff.label} className={`${styles.button} ${styles.danger}`} />
  ) : null;
  const quickLinks = (
    <>
      {panel.visit ? (
        <Link href={panel.visit} className={`${styles.button} ${styles.primary}`}>
          {PANEL_WORDS.swapAWeek}
        </Link>
      ) : null}
      {panel.move ? (
        <Link href={panel.move} className={styles.button}>
          {PANEL_WORDS.move}
        </Link>
      ) : null}
    </>
  );

  return (
    <section className={as === "panel" ? styles.panel : styles.pagePanel} aria-labelledby={id("name")}>
      <div className={styles.head}>
        {as === "panel" ? <InitialsChip name={panel.name} uid={panel.uid} size="lg" /> : null}
        <div className={styles.headText}>
          {as === "panel" ? (
            <h2 id={id("name")} className={styles.name} tabIndex={-1}>
              {panel.name}
            </h2>
          ) : (
            <h1 id={id("name")} className={styles.pageName}>
              {panel.name}
            </h1>
          )}
          {panel.pills.length > 0 ? (
            <span className={styles.pills}>
              {panel.pills.map((pill) => (
                <Chip key={pill.label} tone={pill.tone} size="sm">
                  {pill.label}
                </Chip>
              ))}
            </span>
          ) : null}
          {panel.under ? <span className={styles.quiet}>{panel.under}</span> : null}
        </div>
        {as === "panel" && closeHref ? (
          <Link href={closeHref} scroll={false} className={styles.close} aria-label={`${PANEL_WORDS.close}: ${panel.name}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Link>
        ) : null}
      </div>
      {panel.group ? <p className={styles.group}>{panel.group}</p> : null}
      {/* Where they stand on the certificate goes here, once the certificate rule is built. */}

      {as === "panel" && quick ? <div className={styles.actions}>{quickLinks}</div> : null}

      {/* FROM FACILITATORS: the notes facilitators left after the course's sessions, for an admin and its leads. */}
      {panel.fromFacilitators ? (
        <div className={styles.part}>
          <FromFacilitators card={panel.fromFacilitators} id={id("from-facilitators")} heading="h3" />
        </div>
      ) : null}

      {panel.sessions ? (
        <div className={styles.part} aria-labelledby={id("sessions")} role="group">
          <div className={styles.partHead}>
            <h3 id={id("sessions")} className={styles.partTitle}>
              {PANEL_WORDS.sessions}
            </h3>
            <span className={styles.quiet}>{panel.sessions.count}</span>
          </div>
          {panel.sessions.lines.length === 0 ? <p className={styles.quiet}>{NO_REGISTERS}</p> : null}
          <ul className={styles.lines}>
            {panel.sessions.lines.map((line) => (
              <li key={line.key} className={styles.line}>
                <span className={styles.lineWhen}>{line.when}</span>
                <span className={styles.lineSaid}>
                  {line.said}
                  {line.chips.map((chip) => (
                    <Chip key={chip} size="sm">
                      {chip}
                    </Chip>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {panel.work ? (
        <div className={styles.part} aria-labelledby={id("work")} role="group">
          <div className={styles.partHead}>
            <h3 id={id("work")} className={styles.partTitle}>
              {PANEL_WORDS.work}
            </h3>
            {panel.work.read ? (
              <Link href={panel.work.read} className={styles.partLink} aria-label={as === "page" ? PANEL_WORDS.readWork(panel.firstName) : undefined}>
                {as === "page" ? PANEL_WORDS.open : PANEL_WORDS.readWork(panel.firstName)}
              </Link>
            ) : null}
          </div>
          <dl className={styles.facts}>
            {panel.work.lines.map((line) => (
              <div key={line.label} className={styles.fact}>
                <dt>{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      {/* "When {first} is free" goes here, once an intake's week is read for staff. */}

      {panel.joined ? (
        <div className={styles.part} aria-labelledby={id("joined")} role="group">
          <div className={styles.partHead}>
            <h3 id={id("joined")} className={styles.partTitle}>
              {PANEL_WORDS.joinedTitle(panel.firstName)}
            </h3>
            {panel.joined.application?.href ? (
              <Link href={panel.joined.application.href} className={styles.partLink} aria-label={as === "page" ? panel.joined.application.label : undefined}>
                {as === "page" ? PANEL_WORDS.open : panel.joined.application.label}
              </Link>
            ) : null}
          </div>
          {panel.joined.lines.length > 0 ? (
            <dl className={styles.facts}>
              {panel.joined.lines.map((line) => (
                <div key={line.label} className={styles.fact}>
                  <dt>{line.label}</dt>
                  <dd>{line.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {panel.joined.application && !panel.joined.application.href ? <p className={styles.quiet}>{panel.joined.application.label}</p> : null}
        </div>
      ) : null}

      {/* On the phone page the notes are the page's own card below this, drawn once. */}
      {as === "panel" && panel.notes ? (
        <div className={styles.part}>
          <PersonNotes
            uid={panel.uid}
            firstName={panel.notes.firstName}
            place={{ run: panel.notes.runId }}
            {...(panel.notes.lead ? { lead: panel.notes.lead } : { draft: "run" as const })}
          />
        </div>
      ) : null}

      {/* "Messages" and "Write to {first}" go here, once an intake's people can be written to. */}

      {as === "panel" && (roleButtons || takeOff || panel.page) ? (
        <div className={styles.foot}>
          {roleButtons}
          {takeOff}
          {panel.page ? (
            <Link href={panel.page} className={styles.partLink}>
              {PANEL_WORDS.openPage(panel.firstName)}
            </Link>
          ) : null}
        </div>
      ) : null}

    </section>
  );
}

/**
 * THE PHONE PAGE'S FOOT: "More", opening the actions that exist for this
 * person (Swap a week, Move, the roles, Take off the course), drawn at the
 * foot of their page. Nothing when there is none.
 */
export function PanelActions({ panel, termId, intakeId, roles }: { panel: PersonPanelView; termId: string; intakeId: string; roles: AddRoles | null }) {
  const roleButtons = roles && hasRoleLines(roles, panel.uid) ? (
    <RoleButtons termId={termId} intakeId={intakeId} roles={roles} person={{ uid: panel.uid, name: panel.name, firstName: panel.firstName, pills: panel.pills }} />
  ) : null;
  if (!panel.visit && !panel.move && !panel.takeOff && !roleButtons) return null;
  return (
    <PanelMore label={PANEL_WORDS.more}>
      {panel.visit ? (
        <Link href={panel.visit} className={`${styles.button} ${styles.primary}`}>
          {PANEL_WORDS.swapAWeek}
        </Link>
      ) : null}
      {panel.move ? (
        <Link href={panel.move} className={styles.button}>
          {PANEL_WORDS.move}
        </Link>
      ) : null}
      {roleButtons}
      {panel.takeOff ? (
        <TakeOffDoor runId={panel.takeOff.runId} uid={panel.uid} label={panel.takeOff.label} className={`${styles.button} ${styles.danger}`} />
      ) : null}
    </PanelMore>
  );
}
