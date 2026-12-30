"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import Badge from "@/components/ui/Badge";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { askMidTermMoves } from "@/features/courses/askMidTermMoves";
import type { PlacePreview, Placement, PreviewResult } from "@/features/courses/useAllocation";
import type { ArchiveFixLinks } from "@/features/courses/groupPage/ArchiveGroup";
import { own } from "@/lib/applications/keys";
import type { CampusChoice } from "@/lib/applications/intakes/whenFree/counts";
import {
  PLACING_WARNING_KINDS,
  warningsOfPlacing,
  type BoardGroupView,
  type ChoiceView,
  type Line,
  type PersonView,
  type PlacingBoardView,
  type PlacingWarning,
  type PlacingWarningKind,
} from "@/lib/applications/intakes/placing/model";
import {
  ASK_ELSEWHERE,
  AT_ANOTHER_CAMPUS,
  BOARD,
  CLOSE,
  ELSEWHERE_REFUSAL,
  FACILITATOR,
  FILLED_IS_FREE,
  HOLD_BACK,
  MAIN_CAMPUS_IS_HERE,
  MORE_WHO_CAN_ALSO_GET_HERE,
  MOVE_TO,
  NOBODY_EMAILED_UNTIL_SENT,
  NOBODY_IS_EMAILED,
  NOT_PLACED_FREE,
  NOT_PLACED_HEADING,
  NOT_PLACED_YET,
  NO_ROOM_YET,
  PLACE_ANYWAY,
  PLACE_HERE,
  SHOW_ALL_CAMPUSES,
  SHOW_AS_LABEL,
  STOP_HOLDING_BACK,
  WEEK,
  WHEN_THEYRE_FREE,
  emailsLinkWords,
  leaveUnplacedWords,
  noMainCampusParts,
  panelLabel,
  placeInWords,
  weeklyDayWords,
} from "@/lib/applications/intakes/placing/words";
import { SEND_A_TEST, SENDING, SENDING_THE_TEST, askedWords, testSentWords, weeklySlotWords } from "@/lib/applications/intakes/whenFree/words";
import { PRESS_A_FREE_HOUR, START_AT_ANOTHER_TIME, hourHintWords, startOnWords } from "@/lib/applications/intakes/placing/startWords";
import type { WeekChartView } from "@/lib/courses/personPage/model";
import { maxWidth } from "@/theme/breakpoints";
import { Chart } from "./BoardPersonPanel";
import { PLACING_SHOW_PARAM, type PlacingShow } from "./boardShow";
import CampusSwitch from "./CampusSwitch";
import { GroupsFrame, groupsPath } from "./GroupsViews";
import { GO_TO_ALL_GROUPS, NO_GROUPS_INTAKE, RETRY, notMovedWords, panelFailedWords } from "./peopleInGroupsWords";
import PlacingWeek from "./PlacingWeek";
import RemoveGroup from "./RemoveGroup";
import SendGroups from "./SendGroups";
import StartGroupDialog, { type StartAt } from "./StartGroupDialog";
import SuggestGroups from "./SuggestGroups";
import WeekHours from "./WeekHours";
import styles from "./PlacingBoard.module.css";

/**
 * AN INTAKE'S PLACING BOARD, one campus at a time: the week of the people not
 * placed (with the campus switch), Not placed with a card for each, a column
 * for each group at the chosen campus and a short card for each group
 * elsewhere, and the foot, which counts every campus and stays in view.
 *
 * Everything drawn was worked out on the server for an admin or the intake's
 * lead (`loadPlacingBoard`) and arrives as counts and words: the switch only
 * chooses which of the four precomputed choices to show, and writes it to the
 * address (`?campus=`) and nowhere else. The one week that reaches the
 * browser is the panel's chart, read through its own gated route when a
 * panel first opens.
 *
 * PLACING: drag somebody to a group, or press their name and use "Place in"
 * or "Move to" in the panel (the way with no dragging, by press and by
 * keyboard). A placement goes through the run's own allocate route, and the
 * board is read again after it. Before it goes, a bar asks when a warning
 * holds (somebody placed where they said they cannot get to, a group already
 * at its size, two groups of theirs at the same time); nothing is written
 * until "Place anyway", and "Leave … unplaced" writes nothing. The press
 * tells the route which warnings were shown (`warningsSeen`), and the route
 * works them out again from what is stored then: one this board did not
 * show comes back as the bar, and nothing is written until it is said yes
 * to. Moving somebody already told their group asks first the question every
 * board asks before a move made mid-term (`askMidTermMoves`). Nobody is
 * emailed by anything here except "Ask if they can get elsewhere", which
 * says whom it emails.
 *
 * Below 60rem the person's panel is the kit's own sheet (`Modal`); wider, it
 * stands beside the board.
 *
 * STARTING A GROUP, at the campus being looked at (with every campus, none
 * until one is chosen in the dialog, which waits for it): a free hour of the
 * week pressed, the best time's "Start a group on {day}", the panel's "Start
 * a group at another time" (no day or time, the person ticked; offered to
 * somebody in no group and not held back), or a slot of the Week view, each
 * opening "Start a group" (`StartGroupDialog`), whose one press goes through
 * its own route. Nobody held back is put in from there.
 *
 * SHOWN AS THE BOARD OR THE WEEK (`PlacingWeek`: the groups on a calendar of
 * the week, beside Not placed, above the same foot), the choice kept in the
 * address (`?show=week`) and nowhere else.
 *
 * SEND GROUPS is in the foot (`SendGroups`), beside what is left: Publish for
 * this run, held to the board's own facts (`view.send`), with its dialog. A
 * group nobody holding a place is in has "Remove {group}" (`RemoveGroup`): an
 * admin is asked whether it goes for good, and the intake's lead archives it.
 */

/** A placement a bar is asking about: the warnings shown, those already said yes to, and the press's placements once the mid-term question has been asked. */
type Pending = { uid: string; groupId: string; warnings: PlacingWarning[]; seen: PlacingWarningKind[]; placements: Placement[] | null };

/** The panel's chart: not read yet, read (a chart, or none on file), or the read failed with its status. */
type ChartRead = { state: "reading" } | { state: "read"; chart: WeekChartView | null } | { state: "failed"; status: number | undefined };

/** Every person's chart, read once for the board: not yet, read, or failed with its status. */
type ChartsRead = { state: "read"; byUid: Record<string, WeekChartView | null> } | { state: "failed"; status: number | undefined } | null;

/** Below this the panel is a sheet over the page. */
const NARROW = maxWidth("lg");
const subscribeNarrow = (onChange: () => void) => {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
};
const narrowSnapshot = () => window.matchMedia(NARROW).matches;
const narrowServerSnapshot = () => false;

const TONE_CLASS: Record<Line["tone"], string> = {
  quiet: styles.quiet,
  caution: styles.caution,
  warn: styles.warn,
  danger: styles.danger,
};

const PILL_TONE = { quiet: "neutral", caution: "warning", warn: "warning", danger: "danger" } as const;

async function call(path: string, method: "POST" | "GET", body?: unknown): Promise<{ ok: boolean; status?: number; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, status: response.status, body: answer };
  } catch {
    return { ok: false, body: {} };
  }
}

/** The warnings the allocate route asked about, each a known kind with the bar's words; none when it asked nothing. */
function warningsFrom(body: Record<string, unknown>): PlacingWarning[] {
  if (!Array.isArray(body.warnings)) return [];
  return body.warnings.flatMap((each): PlacingWarning[] => {
    const raw = each as { kind?: unknown; words?: { lead?: unknown; rest?: unknown } } | null;
    const kind = PLACING_WARNING_KINDS.find((known) => known === raw?.kind);
    const lead = raw?.words?.lead;
    const rest = raw?.words?.rest;
    return kind && typeof lead === "string" && typeof rest === "string" ? [{ kind, words: { lead, rest } }] : [];
  });
}

/** The ask route's answer, counted: what the panel says back ("Emailed 1 person."). */
const tallyOf = (body: Record<string, unknown>) => {
  const n = (key: string) => (typeof body[key] === "number" && Number.isFinite(body[key]) ? Math.max(0, Math.floor(body[key] as number)) : 0);
  return { sent: n("sent"), failed: n("failed"), held: n("held"), suppressed: n("suppressed") };
};

/** The route's own sentence, or the site's plain one when it gave none. */
const problemOf = (body: Record<string, unknown>) => (typeof body.error === "string" && body.error ? body.error : "That didn’t go. Try again in a minute.");

function LineText({ line, className }: { line: Line | null; className?: string }) {
  if (!line) return null;
  return <span className={[styles.line, TONE_CLASS[line.tone], className ?? ""].filter(Boolean).join(" ")}>{line.text}</span>;
}

// ---------------------------------------------------------------------------
// Not placed
// ---------------------------------------------------------------------------

function PersonCard({ person, card, picked, onPick }: { person: PersonView; card: ChoiceView["cards"][string]; picked: boolean; onPick: () => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `person:${person.uid}` });
  return (
    <li ref={setNodeRef} {...listeners} className={[styles.card, picked ? styles.cardPicked : "", isDragging ? styles.dragging : ""].filter(Boolean).join(" ")}>
      <HydratedButton type="button" className={styles.name} onClick={onPick} aria-pressed={picked}>
        {person.name}
      </HydratedButton>
      <LineText line={card.status} />
      {card.groups ? <span className={styles.line}>{card.groups}</span> : null}
      <LineText line={person.worth} />
      {card.campus ? <span className={`${styles.line} ${styles.quiet}`}>{card.campus}</span> : null}
    </li>
  );
}

// ---------------------------------------------------------------------------
// A group
// ---------------------------------------------------------------------------

function MemberRow({ member, onPick, picked }: { member: BoardGroupView["members"][number]; onPick: (uid: string) => void; picked: boolean }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `person:${member.uid}`, disabled: !member.movable });
  return (
    <li ref={member.movable ? setNodeRef : undefined} {...(member.movable ? listeners : {})} className={[styles.member, isDragging ? styles.dragging : ""].filter(Boolean).join(" ")}>
      {member.movable ? (
        <HydratedButton type="button" className={styles.name} onClick={() => onPick(member.uid)} aria-pressed={picked}>
          {member.name}
        </HydratedButton>
      ) : (
        <span className={styles.memberName}>{member.name}</span>
      )}
      {member.facilitator ? (
        <Badge tone="live" className={styles.pill}>
          {FACILITATOR}
        </Badge>
      ) : null}
      <span className={styles.twoLine}>
        <LineText line={member.time} />
        <LineText line={member.campus} />
      </span>
    </li>
  );
}

function GroupHead({ group }: { group: BoardGroupView }) {
  return (
    <div className={styles.groupHead}>
      <h3 className={styles.groupName}>{group.name}</h3>
      {group.day ? <span className={styles.strong}>{group.day}</span> : null}
      {group.time ? <span className={styles.strong}>{group.time}</span> : null}
      {group.room ? <span className={styles.line}>{group.room}</span> : <span className={`${styles.line} ${styles.warn}`}>{NO_ROOM_YET}</span>}
      {group.campus ? <span className={styles.line}>{group.campus}</span> : null}
      <span className={styles.line}>{group.countLine}</span>
    </div>
  );
}

function GroupColumn({
  group,
  pickedPerson,
  pending,
  pendingName,
  onPick,
  onPlaceHere,
  busy,
  remove,
}: {
  group: BoardGroupView;
  pickedPerson: PersonView | null;
  pending: boolean;
  pendingName: string;
  onPick: (uid: string) => void;
  onPlaceHere: () => void;
  busy: boolean;
  /** "Remove {group}", on a group nobody holding a place is in; null on every other. */
  remove: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}` });
  const fit = pickedPerson ? (own(pickedPerson.fits, group.id) ?? null) : null;
  const folded = pickedPerson !== null && fit !== null && !fit.lit && pickedPerson.groupId !== group.id;
  if (folded && fit) {
    return (
      <section ref={setNodeRef} className={[styles.column, styles.folded, isOver ? styles.over : ""].filter(Boolean).join(" ")} aria-label={group.name}>
        <h3 className={styles.groupName}>{group.name}</h3>
        {group.day ? <span className={styles.line}>{group.day}</span> : null}
        {group.time ? <span className={styles.line}>{group.time}</span> : null}
        <span className={styles.line}>{group.countLine}</span>
        <LineText line={fit.time} />
      </section>
    );
  }
  const lit = pickedPerson !== null && fit !== null && fit.lit && pickedPerson.groupId !== group.id;
  return (
    <section ref={setNodeRef} className={[styles.column, lit ? styles.lit : "", isOver ? styles.over : ""].filter(Boolean).join(" ")} aria-label={group.name}>
      <GroupHead group={group} />
      {lit && fit ? (
        <HydratedButton type="button" className={styles.placeHere} onClick={onPlaceHere} disabled={busy}>
          <span className={styles.strong}>{PLACE_HERE}</span>
          <LineText line={fit.time} />
        </HydratedButton>
      ) : null}
      {group.note ? (
        <div className={styles.note}>
          {group.note.heading ? <span className={`${styles.strong} ${styles.warn}`}>{group.note.heading}</span> : null}
          {group.note.lines.map((line) => (
            <span key={line} className={styles.line}>
              {line}
            </span>
          ))}
        </div>
      ) : null}
      <ul className={styles.members}>
        {group.members.map((member) => (
          <MemberRow key={member.uid} member={member} onPick={onPick} picked={pickedPerson?.uid === member.uid} />
        ))}
        {pending ? (
          <li className={`${styles.member} ${styles.dashed}`}>
            <span className={styles.memberName}>{pendingName}</span>
            <span className={`${styles.line} ${styles.quiet}`}>{NOT_PLACED_YET}</span>
          </li>
        ) : null}
      </ul>
      <p className={[styles.drop, group.over ? styles.warn : ""].filter(Boolean).join(" ")}>{group.left}</p>
      {remove}
    </section>
  );
}

function QuietCard({ group, remove }: { group: BoardGroupView; remove: ReactNode }) {
  return (
    <li className={styles.quietCard}>
      <span className={styles.groupName}>{group.name}</span>
      {group.day ? <span className={styles.line}>{group.day}</span> : null}
      {group.time ? <span className={styles.strong}>{group.time}</span> : null}
      {group.room ? <span className={styles.line}>{group.room}</span> : null}
      {group.campus ? <span className={styles.line}>{group.campus}</span> : null}
      <span className={styles.line}>{group.countLine}</span>
      {group.problems.map((problem) => (
        <LineText key={problem.text} line={problem} />
      ))}
      {remove}
    </li>
  );
}

/** Above a campus's list: how many people not placed have no main campus on file, with the switch's own way to All. */
function NoMainCampusLine({ count, onAll }: { count: number; onAll: () => void }) {
  const parts = noMainCampusParts(count);
  return (
    <p className={`${styles.line} ${styles.quiet}`}>
      {parts.before}
      <HydratedButton type="button" className={styles.inlineLink} onClick={onAll}>
        {parts.all}
      </HydratedButton>
      {parts.after}
    </p>
  );
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------

function Panel({
  view,
  person,
  chart,
  busy,
  inSheet,
  onClose,
  onRetry,
  onPlace,
  onHold,
  onStartElsewhere,
  roundApi,
}: {
  view: PlacingBoardView;
  person: PersonView;
  chart: ChartRead;
  busy: boolean;
  /** Drawn inside the kit's sheet, which keeps Escape and the keyboard itself. */
  inSheet: boolean;
  onClose: () => void;
  onRetry: () => void;
  onPlace: (groupId: string) => void;
  onHold: (held: boolean) => void;
  /** "Start a group at another time", with this person ticked. */
  onStartElsewhere: () => void;
  roundApi: string;
}) {
  const router = useRouter();
  const [moveOpen, setMoveOpen] = useState(false);
  const [sending, setSending] = useState<"test" | "ask" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [asked, setAsked] = useState<Record<string, unknown> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Opening the panel takes the keyboard into it; closing it gives the keyboard back to the name pressed.
  useEffect(() => {
    const pressed = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus();
    return () => {
      if (pressed?.isConnected) pressed.focus();
    };
  }, []);

  useEffect(() => {
    if (inSheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, inSheet]);

  const best = person.best && person.best !== person.groupId ? (own(view.groups, person.best) ?? null) : null;
  const sendTest = async () => {
    setSending("test");
    setProblem(null);
    setNote(null);
    const answer = await call(`${roundApi}/placing/ask-elsewhere/test`, "POST", {});
    setSending(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    setNote(testSentWords(String(answer.body.sentTo ?? "")));
    router.refresh();
  };
  const ask = async () => {
    setSending("ask");
    setProblem(null);
    setAsked(null);
    const answer = await call(`${roundApi}/placing/ask-elsewhere`, "POST", { uid: person.uid });
    setSending(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    setAsked(answer.body);
  };

  const failed = chart.state === "failed" ? chart : null;
  const drawn = chart.state === "read" ? chart.chart : null;
  // An ask that went is not pressed again from this panel; one that did not go may be.
  const askWent = asked !== null && tallyOf(asked).sent > 0;

  return (
    <aside className={inSheet ? styles.panelInSheet : styles.panel} aria-label={panelLabel(person.name)}>
      <div className={styles.panelHead}>
        <div className={styles.panelTitle}>
          <h3 ref={heading} tabIndex={-1} className={styles.panelName}>
            {person.name}
          </h3>
          <span className={`${styles.line} ${styles.quiet}`}>{person.where}</span>
        </div>
        <HydratedButton type="button" className={styles.close} onClick={onClose} aria-label={CLOSE}>
          ×
        </HydratedButton>
      </div>
      <div className={styles.panelBody}>
        <h4 className={styles.panelHeading}>{WHEN_THEYRE_FREE}</h4>
        {drawn ? <Chart chart={drawn} current={person.groupId} name={person.name} onPick={null} disabled /> : null}
        {failed ? (
          <div className={styles.failed}>
            <p className={styles.line} role="alert">
              {panelFailedWords(failed.status)}
            </p>
            <HydratedUiButton variant="secondary" onClick={onRetry}>
              {RETRY}
            </HydratedUiButton>
          </div>
        ) : null}
        <p className={`${styles.line} ${styles.quiet}`}>
          {drawn ? `${FILLED_IS_FREE} ` : ""}
          {person.confirmed}
        </p>
        {best ? (
          <HydratedUiButton fullWidth disabled={busy} onClick={() => onPlace(best.id)}>
            {placeInWords(best.name)}
          </HydratedUiButton>
        ) : null}
        <HydratedUiButton variant="secondary" fullWidth aria-expanded={moveOpen} onClick={() => setMoveOpen((open) => !open)}>
          {MOVE_TO}
        </HydratedUiButton>
        {moveOpen ? (
          <ul className={styles.moveList}>
            {view.groupOrder.map((id) => {
              const group = own(view.groups, id);
              const fit = own(person.fits, id);
              if (!group || !fit) return null;
              return (
                <li key={id}>
                  <HydratedButton type="button" className={styles.moveRow} disabled={busy || person.groupId === id} onClick={() => onPlace(id)}>
                    <span>{group.name}</span>
                    <LineText line={fit.time} />
                  </HydratedButton>
                </li>
              );
            })}
            {person.groupId === null && !person.heldBack ? (
              <li>
                <HydratedButton type="button" className={styles.moveRow} disabled={busy} onClick={onStartElsewhere}>
                  <span>{START_AT_ANOTHER_TIME}</span>
                </HydratedButton>
              </li>
            ) : null}
            {person.groupId === null ? (
              <li>
                <HydratedButton type="button" className={styles.moveRow} disabled={busy} onClick={() => onHold(!person.heldBack)}>
                  <span>{person.heldBack ? STOP_HOLDING_BACK : HOLD_BACK}</span>
                </HydratedButton>
              </li>
            ) : null}
          </ul>
        ) : null}
        <p className={`${styles.line} ${styles.quiet}`}>{NOBODY_EMAILED_UNTIL_SENT}</p>
        {person.noGroupPossible ? (
          <div className={styles.ask}>
            {view.askElsewhereTested ? (
              <HydratedUiButton variant="secondary" fullWidth disabled={sending !== null || askWent} onClick={() => void ask()}>
                {sending === "ask" ? SENDING : ASK_ELSEWHERE}
              </HydratedUiButton>
            ) : (
              <HydratedUiButton variant="secondary" fullWidth disabled={sending !== null} onClick={() => void sendTest()}>
                {sending === "test" ? SENDING_THE_TEST : SEND_A_TEST}
              </HydratedUiButton>
            )}
            <span className={`${styles.line} ${styles.quiet}`}>{emailsLinkWords(person.name)}</span>
            {view.askElsewhereTested ? null : <span className={`${styles.line} ${styles.quiet}`}>{ELSEWHERE_REFUSAL.testFirst}</span>}
            {note ? <p className={styles.line} role="status">{note}</p> : null}
            {asked ? (
              <p className={styles.line} role="status">
                {askedWords(tallyOf(asked))}
              </p>
            ) : null}
          </div>
        ) : null}
        {problem ? (
          <p className={`${styles.line} ${styles.danger}`} role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// The board
// ---------------------------------------------------------------------------

export default function PlacingBoard({
  view,
  views,
  show: shownAs = "board",
  admin = false,
}: {
  view: PlacingBoardView;
  views: ReactNode;
  show?: PlacingShow;
  /** An admin is looking, as the server page decided from the session: only an admin is asked whether an empty group goes for good. */
  admin?: boolean;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<CampusChoice>(view.choice);
  const [showAs, setShowAs] = useState<PlacingShow>(shownAs);
  const [starting, setStarting] = useState<StartAt | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [pickedUid, setPickedUid] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [charts, setCharts] = useState<ChartsRead>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const narrow = useSyncExternalStore(subscribeNarrow, narrowSnapshot, narrowServerSnapshot);

  const shown = view.choices.find((each) => each.choice === choice) ?? view.choices[0];
  const picked = pickedUid ? (own(view.people, pickedUid) ?? null) : null;
  const roundApi = `/api/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}`;
  const allocatePath = `/api/courses/runs/${encodeURIComponent(view.runId)}/allocate`;
  const boardHref = groupsPath(view.roundId, view.programmeId);
  const programmeBase = `/admin/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}`;
  // "Remove {group}" on a group nobody holding a place is in: the remedy for an empty group, which stops groups being sent.
  const emptyIds = new Set(view.send.empty.map((group) => group.id));
  const removeFor = (group: BoardGroupView) => {
    if (!emptyIds.has(group.id)) return null;
    const links: ArchiveFixLinks = {
      people: boardHref,
      register: `${programmeBase}/groups/${encodeURIComponent(group.id)}/register`,
      person: `${programmeBase}/people`,
      self: `${programmeBase}/groups/${encodeURIComponent(group.id)}`,
    };
    return <RemoveGroup groupId={group.id} groupName={group.name} admin={admin} links={links} className={styles.link} />;
  };

  // The panel's chart: read once, when a panel first opens; read again by "Try again" after a read that failed.
  useEffect(() => {
    if (!picked || charts !== null) return;
    let cancelled = false;
    void call(`${roundApi}/placing/weeks`, "GET").then((answer) => {
      if (cancelled) return;
      const read = answer.ok && answer.body.charts && typeof answer.body.charts === "object" ? (answer.body.charts as Record<string, WeekChartView | null>) : null;
      setCharts(read ? { state: "read", byUid: read } : { state: "failed", status: answer.status });
    });
    return () => {
      cancelled = true;
    };
  }, [picked, charts, roundApi]);

  const choose = (next: CampusChoice) => {
    setChoice(next);
    try {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("campus");
      else url.searchParams.set("campus", next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // The address keeps its old choice; the board shows the new one.
    }
  };

  // Board or Week: kept in the address (`?show=week`) and nowhere else, as the campus is.
  const showIn = (next: PlacingShow) => {
    setShowAs(next);
    try {
      const url = new URL(window.location.href);
      if (next === "board") url.searchParams.delete(PLACING_SHOW_PARAM);
      else url.searchParams.set(PLACING_SHOW_PARAM, next);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // The address keeps its old choice; the page shows the new one.
    }
  };

  // A new group starts at the campus being looked at; with every campus, the dialog waits for one to be chosen.
  const campusHere = choice === "all" ? null : choice;
  const startAt = (weekday: number | null, from: number | null, minutes: number, withUid: string | null = null) => {
    setSaid(null);
    setStarting({ weekday, from, minutes, campus: campusHere, withUid });
  };
  const hourHint = (weekday: number, start: number) => hourHintWords(weeklySlotWords(weekday, start, view.start.minutes));

  // Everything went: say so and read the board again. The allocate route ends a hold on anybody it places, in the same write.
  const started = (message: string) => {
    setStarting(null);
    setPickedUid(null);
    setSaid(message);
    router.refresh();
  };

  /** The route's preview, for the question every board asks before a move made mid-term. */
  const preview = async (asking: Placement[]): Promise<PreviewResult> => {
    const said = await call(allocatePath, "POST", { placements: asking, preview: true });
    return said.ok && Array.isArray(said.body.preview) ? { ok: true, preview: said.body.preview as PlacePreview[] } : { ok: false, error: problemOf(said.body) };
  };

  /**
   * A press: once, for somebody already told their group, the question every
   * board asks before a move made mid-term (`askMidTermMoves`), whose refusal
   * is said before anything is pressed; then the run's own route, told which
   * warnings were shown and said yes to (`seen`). A warning the route finds
   * that is not among them comes back as the bar, with nothing written. The
   * route ends a hold on somebody it places, in the same write.
   */
  const press = async (uid: string, groupId: string, seen: PlacingWarningKind[], asked: Placement[] | null) => {
    const person = own(view.people, uid);
    const group = own(view.groups, groupId);
    setPending(null);
    setBusy(true);
    setProblem(null);
    let placements = asked;
    if (!placements) {
      const said = await askMidTermMoves([{ uid, groupId }], {
        told: () => person?.told === true,
        preview,
        confirm: (question) => window.confirm(question),
      });
      if (!said.go) {
        setBusy(false);
        if (said.error) setProblem(said.error);
        return;
      }
      const known = said.refused[0];
      if (known) {
        setBusy(false);
        return setProblem(notMovedWords(person?.name ?? "", group?.name ?? "", known.reason, known.words));
      }
      placements = said.placements;
    }
    const answer = await call(allocatePath, "POST", { placements, warningsSeen: seen });
    const asking = answer.ok ? [] : warningsFrom(answer.body);
    if (asking.length > 0) {
      setBusy(false);
      return setPending({ uid, groupId, warnings: asking, seen, placements });
    }
    if (!answer.ok) {
      setBusy(false);
      return setProblem(problemOf(answer.body));
    }
    const rejected = Array.isArray(answer.body.rejected) ? (answer.body.rejected as { uid: string; reason: string; words?: string }[]) : [];
    const refusal = rejected.find((each) => each.uid === uid);
    if (refusal) {
      setBusy(false);
      return setProblem(notMovedWords(person?.name ?? "", group?.name ?? "", refusal.reason, refusal.words));
    }
    setBusy(false);
    setPickedUid(null);
    router.refresh();
  };

  /** "Place anyway": the same press, with the bar's warnings said yes to. */
  const placeAnyway = (asking: Pending) =>
    void press(asking.uid, asking.groupId, [...new Set([...asking.seen, ...asking.warnings.map((warning) => warning.kind)])], asking.placements);

  const attempt = (uid: string, groupId: string) => {
    const person = own(view.people, uid);
    const group = own(view.groups, groupId);
    if (!person || !group || person.groupId === groupId) return;
    setProblem(null);
    // The second press of the same placement while its bar asks is "Place anyway".
    if (pending && pending.uid === uid && pending.groupId === groupId) return placeAnyway(pending);
    const warnings = warningsOfPlacing(view, uid, groupId);
    if (warnings.length > 0) setPending({ uid, groupId, warnings, seen: [], placements: null });
    else void press(uid, groupId, [], null);
  };

  const hold = async (uid: string, held: boolean) => {
    setBusy(true);
    setProblem(null);
    const answer = await call(`${roundApi}/placing/hold`, "POST", { uid, held });
    setBusy(false);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    router.refresh();
  };

  const onDragStart = (event: DragStartEvent) => setDragging(String(event.active.id).replace(/^person:/, ""));
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const uid = String(event.active.id).replace(/^person:/, "");
    const over = event.over ? String(event.over.id) : "";
    if (over.startsWith("group:")) attempt(uid, over.slice("group:".length));
  };

  /** The person's panel: beside the board, or inside the kit's sheet below 60rem. */
  const panelFor = (person: PersonView, inSheet: boolean, close: () => void) => (
    <Panel
      key={person.uid}
      view={view}
      person={person}
      chart={charts === null ? { state: "reading" } : charts.state === "read" ? { state: "read", chart: own(charts.byUid, person.uid) ?? null } : charts}
      busy={busy}
      inSheet={inSheet}
      onClose={close}
      onRetry={() => setCharts(null)}
      onPlace={(groupId) => attempt(person.uid, groupId)}
      onHold={(held) => void hold(person.uid, held)}
      onStartElsewhere={() => startAt(null, null, view.start.minutes, person.uid)}
      roundApi={roundApi}
    />
  );

  const pendingPerson = pending ? (own(view.people, pending.uid) ?? null) : null;
  const quiet = shown.quiet.map((id) => own(view.groups, id)).filter((group): group is BoardGroupView => Boolean(group));
  const columns = shown.columns.map((id) => own(view.groups, id)).filter((group): group is BoardGroupView => Boolean(group));
  const draggingName = dragging ? (own(view.people, dragging)?.name ?? null) : null;
  const options = view.choices.map((each) => ({ value: each.choice, label: each.label, count: each.count }));

  const beside = (
    <div className={styles.beside}>
      <span className={styles.placed}>{view.placedLine}</span>
      <span className={styles.showAs} role="group" aria-label={SHOW_AS_LABEL}>
        {(["board", "week"] as const).map((each) => (
          <HydratedButton
            key={each}
            type="button"
            className={[styles.showAsChoice, showAs === each ? styles.showAsChosen : ""].filter(Boolean).join(" ")}
            aria-pressed={showAs === each}
            onClick={() => showIn(each)}
          >
            {each === "board" ? BOARD : WEEK}
          </HydratedButton>
        ))}
      </span>
    </div>
  );

  const switcher = (
    <div className={styles.switchRow}>
      <CampusSwitch options={options} value={choice} onChange={choose} />
      {shown.split ? (
        <span className={styles.legend}>
          <span className={styles.legendItem}>
            <span className={styles.keyMain} aria-hidden="true" />
            {MAIN_CAMPUS_IS_HERE}
          </span>
          <span className={styles.legendItem}>
            <span className={styles.keyAlso} aria-hidden="true" />
            {MORE_WHO_CAN_ALSO_GET_HERE}
          </span>
        </span>
      ) : null}
    </div>
  );

  const notPlacedSection = (
    <section className={styles.notPlaced} aria-labelledby="placing-not-placed">
      <div className={styles.notPlacedHead}>
        <h3 id="placing-not-placed" className={styles.groupName}>
          {NOT_PLACED_HEADING}
        </h3>
        <Badge tone="warning">{shown.notPlacedCount}</Badge>
      </div>
      <p className={`${styles.line} ${styles.quiet}`}>{shown.notPlacedLine}</p>
      {shown.noMainCampus > 0 ? <NoMainCampusLine count={shown.noMainCampus} onAll={() => choose("all")} /> : null}
      {view.heldBackLine ? <p className={`${styles.line} ${styles.quiet}`}>{view.heldBackLine}</p> : null}
      {shown.sections.map((section) => (
        <div key={section.heading ?? "everybody"} className={styles.section}>
          {section.heading ? <h4 className={styles.sectionHeading}>{section.heading}</h4> : null}
          <ul className={styles.cards}>
            {section.uids.map((uid) => {
              const person = own(view.people, uid);
              const card = own(shown.cards, uid);
              if (!person || !card) return null;
              return <PersonCard key={uid} person={person} card={card} picked={pickedUid === uid} onPick={() => setPickedUid(pickedUid === uid ? null : uid)} />;
            })}
          </ul>
        </div>
      ))}
      {shown.elsewhere.map((line) => (
        <p key={line} className={`${styles.line} ${styles.quiet}`}>
          {line}
        </p>
      ))}
      {view.offers ? <p className={`${styles.line} ${styles.quiet}`}>{view.offers}</p> : null}
    </section>
  );

  // Beside the board (or the week) from 60rem up; below, the kit's sheet, drawn after the board.
  const panel = picked && !narrow ? panelFor(picked, false, () => setPickedUid(null)) : null;

  return (
    <GroupsFrame views={views} beside={beside}>
      <div className={styles.page}>
        {showAs === "board" ? (
          <section className={styles.weekCard} aria-labelledby="placing-week-title">
            <div className={styles.weekHead}>
              <h2 id="placing-week-title" className={styles.title}>
                {NOT_PLACED_FREE}
              </h2>
              <p className={styles.pressLine}>{PRESS_A_FREE_HOUR}</p>
            </div>
            {switcher}
            <div className={styles.weekTable}>
              <WeekHours
                caption={NOT_PLACED_FREE}
                hours={view.hours}
                days={view.days}
                cells={shown.cells}
                groups={shown.outlines}
                of={shown.of}
                split={shown.split}
                onHour={(weekday, start) => startAt(weekday, start, view.start.minutes)}
                hourHint={hourHint}
              />
            </div>
            {shown.best ? (
              <div className={styles.bestRow}>
                <p className={styles.best}>
                  <strong>{shown.best.slot}</strong>
                  {shown.best.rest}
                </p>
                <HydratedButton type="button" className={styles.link} onClick={() => shown.best && startAt(shown.best.weekday, shown.best.from, shown.best.minutes)}>
                  {startOnWords(weeklyDayWords(shown.best.weekday))}
                </HydratedButton>
              </div>
            ) : null}
          </section>
        ) : null}
        {said ? (
          <p className={`${styles.line} ${styles.said}`} role="status">
            {said}
          </p>
        ) : null}

        {pending && pendingPerson ? (
          <Notice
            tone="warning"
            role="alert"
            title={pending.warnings.map((warning) => warning.words.lead).join(" ")}
            actions={
              <>
                <HydratedUiButton variant="secondary" disabled={busy} onClick={() => setPending(null)}>
                  {leaveUnplacedWords(pendingPerson.firstName)}
                </HydratedUiButton>
                <HydratedUiButton disabled={busy} onClick={() => placeAnyway(pending)}>
                  {PLACE_ANYWAY}
                </HydratedUiButton>
              </>
            }
          >
            {NOBODY_IS_EMAILED}
          </Notice>
        ) : null}
        {problem ? (
          <p className={`${styles.line} ${styles.danger}`} role="alert">
            {problem}
          </p>
        ) : null}

        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          {showAs === "week" ? (
            <div className={styles.boardRow}>
              <PlacingWeek view={view} shown={shown} switcher={switcher} notPlaced={notPlacedSection} onStart={(weekday, start) => startAt(weekday, start, view.start.minutes)} />
              {panel}
            </div>
          ) : (
            <div className={styles.boardRow}>
              <div className={styles.board}>
                {notPlacedSection}

                {view.noGroups ? (
                  <section className={styles.noGroups}>
                    <p className={styles.line}>{NO_GROUPS_INTAKE}</p>
                    <Link href={`${boardHref}/sessions`} className={styles.link}>
                      {GO_TO_ALL_GROUPS}
                    </Link>
                  </section>
                ) : (
                  <div className={styles.columns}>
                    {columns.map((group) => (
                      <GroupColumn
                        key={group.id}
                        group={group}
                        pickedPerson={picked}
                        pending={pending?.groupId === group.id}
                        pendingName={pendingPerson?.name ?? ""}
                        onPick={(uid) => setPickedUid(pickedUid === uid ? null : uid)}
                        onPlaceHere={() => picked && attempt(picked.uid, group.id)}
                        busy={busy}
                        remove={removeFor(group)}
                      />
                    ))}
                  </div>
                )}

                {quiet.length > 0 ? (
                  <aside className={styles.elsewhere} aria-labelledby="placing-elsewhere">
                    <h3 id="placing-elsewhere" className={styles.sectionHeading}>
                      {AT_ANOTHER_CAMPUS}
                    </h3>
                    <ul className={styles.quietList}>
                      {quiet.map((group) => (
                        <QuietCard key={group.id} group={group} remove={removeFor(group)} />
                      ))}
                    </ul>
                    <HydratedButton type="button" className={styles.link} onClick={() => choose("all")}>
                      {SHOW_ALL_CAMPUSES}
                    </HydratedButton>
                  </aside>
                ) : null}
              </div>

              {panel}
            </div>
          )}
          <DragOverlay>{draggingName ? <span className={styles.ghost}>{draggingName}</span> : null}</DragOverlay>
        </DndContext>
        {/* While a bar asks, the sheet steps aside so the bar can be read and answered; it comes back after "Leave … unplaced". It steps aside for "Start a group" too, and comes back after "Not now". */}
        {picked && narrow && !pending && !starting ? (
          <Modal open onClose={() => setPickedUid(null)} ariaLabel={panelLabel(picked.name)} sheet side>
            {(dismiss) => panelFor(picked, true, dismiss)}
          </Modal>
        ) : null}

        {/* The foot counts every campus and stays in view: what is left, and Send groups beside it, once there is a group. */}
        {view.foot.pills.length > 0 || !view.noGroups ? (
          <footer className={`${styles.foot} ${styles.footRow}`}>
            <div className={styles.footWords}>
              {view.foot.pills.length > 0 ? (
                <ul className={styles.pills}>
                  {view.foot.pills.map((pill) => (
                    <li key={pill.text}>
                      <Badge tone={PILL_TONE[pill.tone]}>{pill.text}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
              {view.foot.sentence ? <p className={`${styles.line} ${styles.quiet}`}>{view.foot.sentence}</p> : null}
            </div>
            <SuggestGroups roundId={view.roundId} programmeId={view.programmeId} />
            {view.noGroups ? null : <SendGroups runId={view.runId} send={view.send} admin={admin} />}
          </footer>
        ) : null}
        {starting ? (
          <StartGroupDialog
            view={view}
            at={starting}
            onClose={(made) => {
              setStarting(null);
              if (made) router.refresh();
            }}
            onStarted={(message) => started(message)}
          />
        ) : null}
      </div>
    </GroupsFrame>
  );
}
