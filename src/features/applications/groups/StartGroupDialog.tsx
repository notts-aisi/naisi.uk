"use client";

import { useEffect, useId, useState } from "react";
import ChoiceCards from "@/components/ui/ChoiceCards";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import Notice from "@/components/ui/Notice";
import OptionRow from "@/components/ui/OptionRow";
import Select from "@/components/ui/Select";
import { useStackedButtons } from "@/components/ui/useStackedButtons";
import { DialogFrame } from "@/features/applications/editor/controls";
import shared from "@/features/applications/editor/editor.module.css";
import { minuteLabel } from "@/lib/admissions/availability";
import { WEEK_FROM_MONDAY } from "@/lib/applications/handover/times";
import { own } from "@/lib/applications/keys";
import { PLACING_WARNING_KINDS, newGroupWarningWords, type Line, type PlacingBoardView, type PlacingWarningKind } from "@/lib/applications/intakes/placing/model";
import { groupCountOf } from "@/lib/applications/intakes/placing/size";
import type { SlotPlaced, SlotView } from "@/lib/applications/intakes/placing/slot";
import {
  CHOOSE_A_CAMPUS,
  FROM,
  NOBODY_PUT_IN,
  NOT_NOW,
  PLACING_UNSURE,
  ROOM_LATER,
  STARTING,
  START_THE_GROUP,
  TO,
  facilitatorNotSetWords,
  facilitatorUnsureWords,
  putInWords,
  someInWords,
  startTitle,
  tooFewWords,
} from "@/lib/applications/intakes/placing/startWords";
import { FACILITATOR, NOBODY_IS_EMAILED, NO_FACILITATOR_YET, placesLeftWords, weeklyDayWords, type BarWords } from "@/lib/applications/intakes/placing/words";
import { FEWEST_TO_START } from "@/lib/applications/intakes/whenFree/counts";
import { hourWords } from "@/lib/applications/intakes/whenFree/words";
import { GROUP_CAMPUSES, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS, CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { NEEDS_AVAILABILITY_FIRST } from "@/lib/courses/facilitating/words";
import { CLOSE, DAY, NAME, PLACES, REFUSAL } from "@/lib/courses/groupTimes/words";
import { ROOM } from "@/lib/courses/roomWords";
import { notMovedWords } from "./peopleInGroupsWords";
import styles from "./StartGroupDialog.module.css";

/**
 * "START A GROUP AT {CAMPUS}", over an intake's placing board: a day, a from
 * and a to (only ends that make a length a new group may last), the campus
 * (the four cards, the board's campus chosen to start; from every campus,
 * none, and "Start the group" stays shut until one is chosen), who could come
 * and who can't get there, the name, places, room and facilitator, and "Put
 * these {n} people in it now", ticked to start.
 *
 * Who could come is read from the server (`GET .../placing/slot`, the placing
 * reader's gate) each time the day, the times or the campus change: the count
 * is the board's grid's own for the slot less anybody held back, who is named
 * "Held back" under it and never put in, and no week reaches the browser.
 * Before the press it shows the board's own bars for the people it would put
 * in (a campus they said they cannot get to, two groups of theirs at once).
 *
 * "Start the group" is one press (`POST .../placing/start`), telling the
 * route which warnings were shown for whom (`warningsSeen`). A warning the
 * route finds that was not shown comes back as the question, with nothing
 * made, and is shown here as a bar; the next press names it and goes through.
 * Otherwise the group, its campus and room, its facilitator, then the people,
 * each through the code that owns it. Nobody is emailed. When it all went,
 * the dialog closes and the board is read again; when the group was made and
 * a later part was not, the dialog says what was and what was not (a part that
 * stopped part way: check the board), and Close reads the board again.
 */

/** Where the dialog opens: a slot, or no day and time (from a person's panel), the campus and the person it was opened for. */
export type StartAt = {
  weekday: number | null;
  /** Minutes past midnight, or null. */
  from: number | null;
  minutes: number;
  campus: GroupCampus | null;
  withUid: string | null;
};

/** The start route's answer, as the dialog reads it. */
export type StartAnswer = {
  ok: true;
  groupName: string;
  message: string;
  facilitator: { uid: string; set: boolean; error: string | null; unsure: boolean } | null;
  placing: { placed: string[]; refused: { uid: string; reason: string; words?: string }[]; error: string | null; unsure: boolean } | null;
};

/** One bar shown before the press: whom it is about, its kind, and the board's words. */
export type ShownBar = { uid: string; kind: PlacingWarningKind; words: BarWords };

/** The route's question, read field by field: each warning a known kind with the bar's words. */
export function startWarningsFrom(raw: unknown): ShownBar[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((each): ShownBar[] => {
    const read = each as { uid?: unknown; kind?: unknown; words?: { lead?: unknown; rest?: unknown } } | null;
    const kind = PLACING_WARNING_KINDS.find((known) => known === read?.kind);
    const lead = read?.words?.lead;
    const rest = read?.words?.rest;
    return kind && typeof read?.uid === "string" && typeof lead === "string" && typeof rest === "string" ? [{ uid: read.uid, kind, words: { lead, rest } }] : [];
  });
}

/** The bars for the people it would put in, worded for the group as it stands in the dialog. */
export function barsFor(people: readonly SlotPlaced[], group: { name: string; weekday: number; campus: GroupCampus | null }): ShownBar[] {
  return people.flatMap((person) =>
    person.warnings.flatMap((warning) => {
      const worded = newGroupWarningWords(person.name, warning, group);
      return worded ? [{ uid: person.uid, kind: worded.kind, words: worded.words }] : [];
    }),
  );
}

/** What the press tells the route it showed: for each person, the kinds of bar shown. */
export function seenOf(bars: readonly ShownBar[]): { uid: string; kinds: PlacingWarningKind[] }[] {
  const byUid = new Map<string, PlacingWarningKind[]>();
  for (const bar of bars) {
    const kinds = byUid.get(bar.uid) ?? [];
    if (!kinds.includes(bar.kind)) kinds.push(bar.kind);
    byUid.set(bar.uid, kinds);
  }
  return [...byUid].map(([uid, kinds]) => ({ uid, kinds }));
}

/** A question the route asked after a press: its bars, for the slot and the name then on screen. */
export type Asked = { query: string; name: string; bars: ShownBar[] };

/**
 * The route's question, while it still applies: for the slot and the very
 * name on screen when it came back, and only while people are put in; never
 * twice what the shown bars already say. A name changed since drops it, so no
 * bar names a group as it no longer is; the next press does not name it as
 * shown, and the route asks again with the new name.
 */
export function questionBars(asked: Asked | null, now: { query: string | null; name: string; putIn: boolean }, shown: readonly ShownBar[]): ShownBar[] {
  if (!asked || !now.putIn || asked.query !== now.query || asked.name !== now.name) return [];
  return asked.bars.filter((bar) => !shown.some((each) => each.uid === bar.uid && each.kind === bar.kind));
}

/** "Start the group" can be pressed: a day, a start and a campus chosen, who could come read for them, a name, and places that read as a number or none. */
export function readyToStart(input: { weekday: number | null; from: number | null; campus: GroupCampus | null; slotRead: boolean; name: string; places: number | null | undefined }): boolean {
  return input.weekday !== null && input.from !== null && input.campus !== null && input.slotRead && input.name.trim() !== "" && input.places !== undefined;
}

/**
 * How many the group would hold once started, as the board counts a column
 * (`groupCountOf`: the people who hold a place in it, each once): the people
 * put in, and the facilitator only when starting it places them, that is when
 * they hold a place on the course and sit in no group (the facilitators route
 * then places them here). A facilitator who holds no place, or one placed in
 * another group, takes none of its places.
 */
export function startCount(view: Pick<PlacingBoardView, "people">, ticked: readonly string[], facilitatorUid: string): number {
  const placesThem = facilitatorUid !== "" && own(view.people, facilitatorUid)?.groupId === null;
  return groupCountOf({ holders: placesThem ? [...ticked, facilitatorUid] : ticked });
}

const TONE_CLASS: Record<Line["tone"], string> = { quiet: styles.quiet, caution: styles.caution, warn: styles.warn, danger: styles.danger };

const CAMPUS_OPTIONS = GROUP_CAMPUSES.map((value) => ({ value, label: CAMPUS_LABEL[value] }));

/** The places typed: a whole number, null for none, or undefined when it is neither. */
function placesOf(text: string): number | null | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  return /^\d{1,3}$/.test(trimmed) ? Number(trimmed) : undefined;
}

/** Everything the dialog says once the group is made and something after it was not done. */
export function partWords(answer: StartAnswer, nameOf: (uid: string) => string): string[] {
  const lines = [answer.message];
  const facilitator = answer.facilitator;
  if (facilitator && !facilitator.set) {
    lines.push(facilitator.unsure ? facilitatorUnsureWords(nameOf(facilitator.uid)) : facilitatorNotSetWords(nameOf(facilitator.uid), facilitator.error));
  }
  const placing = answer.placing;
  if (placing) {
    const asked = placing.placed.length + placing.refused.length;
    // A part that stopped part way is never said not to be done.
    if (placing.unsure) lines.push(PLACING_UNSURE);
    else if (placing.error !== null || (placing.placed.length === 0 && placing.refused.length === 0)) lines.push(NOBODY_PUT_IN);
    else if (placing.refused.length > 0) {
      lines.push(someInWords(placing.placed.length, asked));
      for (const each of placing.refused) lines.push(notMovedWords(nameOf(each.uid), answer.groupName, each.reason, each.words));
    }
  }
  lines.push(NOBODY_IS_EMAILED);
  return lines;
}

/** Whether every part of a start went. */
export function allWent(answer: StartAnswer): boolean {
  const facilitator = answer.facilitator === null || answer.facilitator.set;
  const placing =
    answer.placing === null || (!answer.placing.unsure && answer.placing.error === null && answer.placing.refused.length === 0 && answer.placing.placed.length > 0);
  return facilitator && placing;
}

export default function StartGroupDialog({
  view,
  at,
  onClose,
  onStarted,
}: {
  view: PlacingBoardView;
  at: StartAt;
  /** Closed with nothing made, or after a part failed (then the board is read again). */
  onClose: (made: boolean) => void;
  /** Everything went: the sentence to say. */
  onStarted: (message: string) => void;
}) {
  const id = useId();
  const stacked = useStackedButtons();
  const start = view.start;
  const roundApi = `/api/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}`;
  const [weekday, setWeekday] = useState<number | null>(at.weekday);
  const [from, setFrom] = useState<number | null>(at.from);
  const [minutes, setMinutes] = useState(start.lengths.includes(at.minutes) ? at.minutes : (start.lengths[0] ?? at.minutes));
  const [campus, setCampus] = useState<GroupCampus | null>(at.campus);
  const [name, setName] = useState(start.nextName);
  const [places, setPlaces] = useState(String(start.places));
  const [room, setRoom] = useState("");
  const [facilitatorUid, setFacilitatorUid] = useState("");
  const [putIn, setPutIn] = useState(true);
  const [loaded, setLoaded] = useState<{ query: string; slot: SlotView | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [answer, setAnswer] = useState<StartAnswer | null>(null);
  // The route's question after a press: the bars it found that were not shown, for the slot and name then on screen.
  const [asked, setAsked] = useState<Asked | null>(null);

  // The question for who could come, while a day, a start and a campus are chosen.
  const query =
    weekday === null || from === null || campus === null
      ? null
      : new URLSearchParams({ day: String(weekday), from: minuteLabel(from), minutes: String(minutes), campus, with: at.withUid ?? "" }).toString();

  // Who could come, read again whenever the day, the times or the campus change.
  useEffect(() => {
    if (query === null) return;
    let cancelled = false;
    void fetch(`${roundApi}/placing/slot?${query}`, { cache: "no-store" })
      .then(async (response) => ({ ok: response.ok, body: (await response.json().catch(() => ({}))) as { slot?: SlotView; error?: string } }))
      .catch(() => ({ ok: false, body: {} as { slot?: SlotView; error?: string } }))
      .then((read) => {
        if (cancelled) return;
        setLoaded({ query, slot: read.ok && read.body.slot ? read.body.slot : null });
        setProblem(read.ok ? null : (read.body.error ?? "That didn’t load. Try again in a minute."));
      });
    return () => {
      cancelled = true;
    };
  }, [query, roundApi]);

  // Only the answer to the question now on screen counts: an older one is never shown or put in.
  const slot = query !== null && loaded?.query === query ? loaded.slot : null;
  const pinned = at.withUid ? (own(view.people, at.withUid) ?? null) : null;
  const people: SlotPlaced[] = slot ? slot.people : pinned && !pinned.heldBack ? [{ uid: pinned.uid, name: pinned.name, line: null, warnings: [] }] : [];
  const ticked = putIn ? people.map((person) => person.uid) : [];
  const placesNumber = placesOf(places);
  const holding = startCount(view, ticked, facilitatorUid);
  const over = typeof placesNumber === "number" && holding > placesNumber ? placesLeftWords(holding, placesNumber) : null;
  // The board's bars for the people it would put in, and any the route asked after a press for this same slot.
  const shownBars = slot && putIn && weekday !== null ? barsFor(people, { name: name.trim(), weekday, campus }) : [];
  const askedBars = questionBars(asked, { query, name, putIn }, shownBars);
  const bars = [...shownBars, ...askedBars];
  const facilitatorLine = facilitatorUid && slot ? (slot.facilitators.find((each) => each.uid === facilitatorUid)?.line ?? null) : null;
  const nameOf = (uid: string) =>
    people.find((person) => person.uid === uid)?.name ?? own(view.people, uid)?.name ?? start.facilitators.find((each) => each.uid === uid)?.name ?? "That person";

  async function confirm() {
    if (weekday === null || from === null || campus === null || placesNumber === undefined) return;
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`${roundApi}/placing/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          weekday,
          start: minuteLabel(from),
          minutes,
          places: placesNumber,
          campus,
          room,
          facilitatorUid: facilitatorUid || null,
          place: ticked,
          warningsSeen: seenOf(bars),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as Partial<StartAnswer> & { error?: string; warnings?: unknown };
      // A warning that was not shown: the question, nothing made. Shown as a bar; the next press names it.
      const question = response.status === 409 ? startWarningsFrom(body.warnings) : [];
      if (question.length > 0 && query !== null) {
        setAsked({ query, name, bars: question });
        return;
      }
      if (!response.ok || body.ok !== true) {
        setProblem(body.error ?? "That didn’t save. Try again in a minute.");
        return;
      }
      const made = body as StartAnswer;
      if (allWent(made)) onStarted(made.message);
      else setAnswer(made);
    } catch {
      setProblem("That didn’t save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  // After a press that made the group and left something undone: what was, what was not, and Close.
  if (answer) {
    return (
      <DialogFrame
        open
        width="md"
        title={startTitle(campus)}
        onClose={() => onClose(true)}
        actions={
          <HydratedUiButton variant="secondary" onClick={() => onClose(true)}>
            {CLOSE}
          </HydratedUiButton>
        }
      >
        <div className={styles.result} role="status">
          {partWords(answer, nameOf).map((line) => (
            <p key={line} className={shared.dialogText}>
              {line}
            </p>
          ))}
        </div>
      </DialogFrame>
    );
  }

  const ends = from === null ? [] : start.lengths.map((length) => ({ length, label: hourWords((from + length) % (24 * 60)) }));
  // A start opened on a time the list does not offer keeps it among the choices.
  const starts =
    from === null || start.starts.some((each) => each.value === minuteLabel(from))
      ? start.starts
      : [...start.starts, { value: minuteLabel(from), label: hourWords(from) }].sort((a, b) => a.value.localeCompare(b.value));
  // Who could come is read before the press, so the people put in are the ones on screen; never with no campus.
  const ready = readyToStart({ weekday, from, campus, slotRead: slot !== null, name, places: placesNumber });
  const notNow = (
    <HydratedUiButton key="not-now" variant="secondary" disabled={busy} onClick={() => onClose(false)}>
      {NOT_NOW}
    </HydratedUiButton>
  );
  const go = (
    <HydratedUiButton key="go" disabled={busy || !ready} onClick={() => void confirm()}>
      {busy ? STARTING : START_THE_GROUP}
    </HydratedUiButton>
  );

  return (
    <DialogFrame open width="md" title={startTitle(campus)} onClose={() => onClose(false)} actions={stacked ? [go, notNow] : [notNow, go]}>
      <div className={shared.dialogFields}>
        <div className={styles.when}>
          <div className={shared.field}>
            <label className={shared.label} htmlFor={`${id}-day`}>
              {DAY}
            </label>
            <Select id={`${id}-day`} className={shared.select} value={weekday === null ? "" : String(weekday)} onChange={(event) => setWeekday(event.target.value === "" ? null : Number(event.target.value))}>
              {weekday === null ? <option value="" /> : null}
              {WEEK_FROM_MONDAY.map((day) => (
                <option key={day} value={day}>
                  {weeklyDayWords(day)}
                </option>
              ))}
            </Select>
          </div>
          <div className={shared.field}>
            <label className={shared.label} htmlFor={`${id}-from`}>
              {FROM}
            </label>
            <Select id={`${id}-from`} className={shared.select} value={from === null ? "" : minuteLabel(from)} onChange={(event) => setFrom(event.target.value === "" ? null : minutesOf(event.target.value))}>
              {from === null ? <option value="" /> : null}
              {starts.map((each) => (
                <option key={each.value} value={each.value}>
                  {each.label}
                </option>
              ))}
            </Select>
          </div>
          <div className={shared.field}>
            <label className={shared.label} htmlFor={`${id}-to`}>
              {TO}
            </label>
            <Select id={`${id}-to`} className={shared.select} value={String(minutes)} disabled={from === null} onChange={(event) => setMinutes(Number(event.target.value))}>
              {from === null ? <option value={String(minutes)} /> : null}
              {ends.map((end) => (
                <option key={end.length} value={end.length}>
                  {end.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <ChoiceCards name={`${id}-campus`} legend={CAMPUS} options={CAMPUS_OPTIONS} value={campus} onChange={setCampus} columns={2} />
        {campus === null ? <p className={`${shared.hint} ${styles.warn}`}>{CHOOSE_A_CAMPUS}</p> : null}

        {slot ? (
          <section className={styles.who} aria-live="polite">
            <p className={styles.count}>
              {slot.count.strong ? <strong>{slot.count.strong}</strong> : null}
              {slot.count.rest}
            </p>
            {people.length < FEWEST_TO_START ? <p className={`${styles.line} ${styles.quiet}`}>{tooFewWords(people.length)}</p> : null}
            {people.length > 0 ? (
              <ul className={styles.people}>
                {people.map((person) => (
                  <li key={person.uid} className={styles.person}>
                    <InitialsChip name={person.name} uid={person.uid} size="sm" />
                    <span className={styles.personText}>
                      <span className={styles.personName}>{person.name}</span>
                      {person.line ? <span className={[styles.line, TONE_CLASS[person.line.tone]].join(" ")}>{person.line.text}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {slot.held.length > 0 ? (
              <ul className={styles.people}>
                {slot.held.map((person) => (
                  <li key={person.uid} className={`${styles.person} ${styles.held}`}>
                    <InitialsChip name={person.name} uid={person.uid} size="sm" />
                    <span className={styles.personText}>
                      <span className={styles.personName}>{person.name}</span>
                      {person.line ? <span className={[styles.line, TONE_CLASS[person.line.tone]].join(" ")}>{person.line.text}</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {slot.cannot.map((line) => (
              <p key={line} className={`${styles.line} ${styles.quiet}`}>
                {line}
              </p>
            ))}
          </section>
        ) : null}

        {bars.length > 0 ? (
          <Notice tone="warning" title={bars.map((bar) => bar.words.lead).join(" ")}>
            {NOBODY_IS_EMAILED}
          </Notice>
        ) : null}

        <div className={styles.named}>
          <div className={shared.field}>
            <label className={shared.label} htmlFor={`${id}-name`}>
              {NAME}
            </label>
            <input
              id={`${id}-name`}
              className={shared.input}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              autoComplete="off"
              aria-describedby={name.trim() === "" ? `${id}-name-hint` : undefined}
            />
            {name.trim() === "" ? (
              <p id={`${id}-name-hint`} className={`${shared.hint} ${styles.warn}`}>
                {REFUSAL.name}
              </p>
            ) : null}
          </div>
          <div className={`${shared.field} ${styles.places}`}>
            <label className={shared.label} htmlFor={`${id}-places`}>
              {PLACES}
            </label>
            <input
              id={`${id}-places`}
              className={shared.input}
              value={places}
              onChange={(event) => setPlaces(event.target.value)}
              inputMode="numeric"
              autoComplete="off"
              aria-describedby={over || placesNumber === undefined ? `${id}-over` : undefined}
            />
            {over || placesNumber === undefined ? (
              <p id={`${id}-over`} className={`${shared.hint} ${styles.warn}`}>
                {placesNumber === undefined ? REFUSAL.places : over}
              </p>
            ) : null}
          </div>
          <div className={`${shared.field} ${styles.room}`}>
            <label className={shared.label} htmlFor={`${id}-room`}>
              {ROOM}
            </label>
            <input id={`${id}-room`} className={shared.input} value={room} onChange={(event) => setRoom(event.target.value)} maxLength={200} placeholder={ROOM_LATER} autoComplete="off" />
          </div>
        </div>

        <div className={shared.field}>
          <label className={shared.label} htmlFor={`${id}-facilitator`}>
            {FACILITATOR}
          </label>
          <Select
            id={`${id}-facilitator`}
            className={shared.select}
            value={facilitatorUid}
            onChange={(event) => setFacilitatorUid(event.target.value)}
            aria-describedby={facilitatorLine ? `${id}-facilitator-line` : undefined}
          >
            <option value="">{NO_FACILITATOR_YET}</option>
            {start.facilitators.map((each) => (
              // Somebody whose availability is needed is shown, and cannot be chosen: the start would refuse them.
              <option key={each.uid} value={each.uid} disabled={each.availabilityNeeded === true}>
                {each.availabilityNeeded ? `${each.name} · ${NEEDS_AVAILABILITY_FIRST}` : each.name}
              </option>
            ))}
          </Select>
          {facilitatorLine ? (
            <p id={`${id}-facilitator-line`} className={shared.hint}>
              {facilitatorLine}
            </p>
          ) : null}
        </div>

        {people.length > 0 ? (
          <OptionRow checked={putIn} onChange={(event) => setPutIn(event.target.checked)}>
            {putInWords(people.map((person) => person.name))}
          </OptionRow>
        ) : null}

        <p className={shared.dialogText}>{NOBODY_IS_EMAILED}</p>
        {problem ? (
          <p className={`${styles.line} ${styles.danger}`} role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    </DialogFrame>
  );
}

/** "18:30" as minutes past midnight. */
function minutesOf(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}
