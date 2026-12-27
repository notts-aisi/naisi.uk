"use client";

import { useEffect, useId, useState } from "react";
import ChoiceCards from "@/components/ui/ChoiceCards";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import OptionRow from "@/components/ui/OptionRow";
import Select from "@/components/ui/Select";
import { useStackedButtons } from "@/components/ui/useStackedButtons";
import { DialogFrame } from "@/features/applications/editor/controls";
import shared from "@/features/applications/editor/editor.module.css";
import { minuteLabel } from "@/lib/admissions/availability";
import { WEEK_FROM_MONDAY } from "@/lib/applications/handover/times";
import { own } from "@/lib/applications/keys";
import type { Line, PlacingBoardView } from "@/lib/applications/intakes/placing/model";
import type { SlotView } from "@/lib/applications/intakes/placing/slot";
import {
  FROM,
  NOBODY_PUT_IN,
  NOT_NOW,
  ROOM_LATER,
  STARTING,
  START_THE_GROUP,
  TO,
  facilitatorNotSetWords,
  putInWords,
  someInWords,
  startTitle,
} from "@/lib/applications/intakes/placing/startWords";
import { FACILITATOR, NOBODY_IS_EMAILED, NO_FACILITATOR_YET, placesLeftWords, weeklyDayWords } from "@/lib/applications/intakes/placing/words";
import { hourWords } from "@/lib/applications/intakes/whenFree/words";
import { GROUP_CAMPUSES, type GroupCampus } from "@/lib/courses/campus";
import { CAMPUS, CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { CLOSE, DAY, NAME, PLACES, REFUSAL } from "@/lib/courses/groupTimes/words";
import { ROOM } from "@/lib/courses/roomWords";
import { notMovedWords } from "./peopleInGroupsWords";
import styles from "./StartGroupDialog.module.css";

/**
 * "START A GROUP AT {CAMPUS}", over an intake's placing board: a day, a from
 * and a to (only ends that make a length a new group may last), the campus
 * (the four cards, the board's campus chosen to start), who could come and
 * who can't get there, the name, places, room and facilitator, and "Put these
 * {n} people in it now", ticked to start.
 *
 * Who could come is read from the server (`GET .../placing/slot`, the placing
 * reader's gate) each time the day, the times or the campus change: the count
 * is the board's grid's own for the slot, and no week reaches the browser.
 *
 * "Start the group" is one press (`POST .../placing/start`): the group, its
 * campus and room, its facilitator, then the people, each through the code
 * that owns it. Nobody is emailed. When it all went, the dialog closes and the
 * board is read again; when the group was made and a later part was not, the
 * dialog says what was and what was not, and Close reads the board again.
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
  facilitator: { uid: string; set: boolean; error: string | null } | null;
  placing: { placed: string[]; refused: { uid: string; reason: string; words?: string }[]; error: string | null } | null;
};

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
  if (answer.facilitator && !answer.facilitator.set) lines.push(facilitatorNotSetWords(nameOf(answer.facilitator.uid), answer.facilitator.error));
  const placing = answer.placing;
  if (placing) {
    const asked = placing.placed.length + placing.refused.length;
    if (placing.error !== null || (placing.placed.length === 0 && placing.refused.length === 0)) lines.push(NOBODY_PUT_IN);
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
  const placing = answer.placing === null || (answer.placing.error === null && answer.placing.refused.length === 0 && answer.placing.placed.length > 0);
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
  /** Everything went: the sentence to say, and who was put in. */
  onStarted: (message: string, placed: string[]) => void;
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

  // The question for who could come, while a day and a start are chosen.
  const query =
    weekday === null || from === null
      ? null
      : new URLSearchParams({ day: String(weekday), from: minuteLabel(from), minutes: String(minutes), campus: campus ?? "", with: at.withUid ?? "" }).toString();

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
  const people = slot ? slot.people : pinned ? [{ uid: pinned.uid, name: pinned.name, line: null }] : [];
  const placesNumber = placesOf(places);
  const over = putIn && typeof placesNumber === "number" && people.length > placesNumber ? placesLeftWords(people.length, placesNumber) : null;
  const facilitatorLine = facilitatorUid && slot ? (slot.facilitators.find((each) => each.uid === facilitatorUid)?.line ?? null) : null;
  const nameOf = (uid: string) =>
    people.find((person) => person.uid === uid)?.name ?? own(view.people, uid)?.name ?? start.facilitators.find((each) => each.uid === uid)?.name ?? "That person";

  async function confirm() {
    if (weekday === null || from === null || placesNumber === undefined) return;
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
          place: putIn ? people.map((person) => person.uid) : [],
        }),
      });
      const body = (await response.json().catch(() => ({}))) as Partial<StartAnswer> & { error?: string };
      if (!response.ok || body.ok !== true) {
        setProblem(body.error ?? "That didn’t save. Try again in a minute.");
        return;
      }
      const made = body as StartAnswer;
      if (allWent(made)) onStarted(made.message, made.placing?.placed ?? []);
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
  // Who could come is read before the press, so the people put in are the ones on screen.
  const ready = weekday !== null && from !== null && slot !== null && name.trim() !== "" && placesNumber !== undefined;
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

        {slot ? (
          <section className={styles.who} aria-live="polite">
            <p className={styles.count}>
              {slot.count.strong ? <strong>{slot.count.strong}</strong> : null}
              {slot.count.rest}
            </p>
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
            {slot.cannot.map((line) => (
              <p key={line} className={`${styles.line} ${styles.quiet}`}>
                {line}
              </p>
            ))}
          </section>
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
              <option key={each.uid} value={each.uid}>
                {each.name}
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
