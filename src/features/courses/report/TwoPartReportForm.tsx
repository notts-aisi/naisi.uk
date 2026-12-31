"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Button from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import MayReadLine from "@/components/ui/MayReadLine";
import OptionRow from "@/components/ui/OptionRow";
import { useHydrated } from "@/hooks/useHydrated";
import { NOTE_KINDS, NOTE_WORDS, type NoteKind } from "@/lib/courses/facilitatorNotes/model";
import type { TwoPartFormProps } from "@/lib/courses/sessionReports/formProps";
import {
  HOW_WORD_LABELS,
  REPORT_WORDS,
  TWO_PART_WORDS,
  allDoneLine,
  clearAskWords,
  fromGroupWords,
  mentionReadersLine,
  onlyCameLine,
  questionsReadersLine,
  sendItLine,
  shouldKnowLabel,
} from "@/lib/courses/sessionReports/words";
import { HOW_WORDS, SESSION_REPORT_LIMITS } from "@/lib/firestore/courseSessionReports";
import report from "./sessionReport.module.css";
import styles from "./twoPartReport.module.css";

/**
 * A FACILITATOR'S SESSION REPORT IN TWO PARTS, on a course an intake names:
 * ONE component taking the session and the writer, for the report page and
 * for anywhere else the session's steps are drawn.
 *
 *  - PART 1, "Anybody to mention?": each person the register has down as
 *    having come, with the register's word beside them (online, or the group
 *    a visitor is from), and three choices that are on or off, any number at
 *    once. A person with a choice can have a note, with the quiet line under
 *    it. "Save and go to the questions" keeps the notes; "Nobody this week"
 *    goes straight on, and asks first when something is already chosen.
 *  - PART 2, three questions: how it went, anything the lead should know,
 *    and whether the writer wants a hand. "Send my report" sends it; until
 *    then nobody reads the notes.
 *
 * Every box is the browser's own (`defaultChecked`, `defaultValue`), read
 * from the form when a button is pressed, and both parts stay in the page
 * (one hidden), so nothing typed is lost going back and forth; a note box
 * stays in the page (hidden) when its person's last choice is unticked, so
 * ticking again brings back what was typed, and no note is sent for a person
 * with no choice. On each switch, focus goes to the new part's heading. The
 * buttons wait for the page's script. The route asks again on every press.
 */

type Part = "people" | "questions";

const choiceName = (kind: NoteKind, uid: string) => `${kind}-${uid}`;

/** The uids with at least one choice on, read off part one's form. */
function chosenIn(form: HTMLFormElement, uids: readonly string[]): Set<string> {
  const data = new FormData(form);
  return new Set(uids.filter((uid) => NOTE_KINDS.some((kind) => data.get(choiceName(kind, uid)) === "on")));
}

export default function TwoPartReportForm({ session, writer }: TwoPartFormProps) {
  const hydrated = useHydrated();
  const peopleRef = useRef<HTMLFormElement>(null);
  const questionsRef = useRef<HTMLFormElement>(null);
  const peopleHeadRef = useRef<HTMLHeadingElement>(null);
  const questionsHeadRef = useRef<HTMLHeadingElement>(null);
  const switched = useRef(false);
  const uids = session.people.map((person) => person.uid);
  const savedBy = new Map(writer.mentions.map((mention) => [mention.uid, mention]));

  const [part, setPart] = useState<Part>(!writer.mayNote || writer.mentionsSaved ? "questions" : "people");
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(writer.mentions.map((mention) => mention.uid)));
  const [noteOpen, setNoteOpen] = useState<Set<string>>(() => new Set(writer.mentions.filter((mention) => mention.note).map((mention) => mention.uid)));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(writer.sent);
  const [handYes, setHandYes] = useState(writer.wantsHand === true);

  // A box ticked before the script arrived: read the form once, now it is live.
  useEffect(() => {
    if (peopleRef.current) setChosen(chosenIn(peopleRef.current, session.people.map((person) => person.uid)));
  }, [session.people]);

  // The pressed button sits in the part that is now hidden: take focus to the
  // new part's heading, so a keyboard or a screen reader starts there.
  useEffect(() => {
    if (!switched.current) return;
    (part === "people" ? peopleHeadRef : questionsHeadRef).current?.focus();
  }, [part]);

  function switchTo(next: Part) {
    switched.current = true;
    setPart(next);
  }

  async function put(body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/courses/groups/${encodeURIComponent(session.groupId)}/session-report`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionKey: session.sessionKey, ...body }),
      });
      const result = (await response.json().catch(() => ({}))) as Record<string, unknown>;
      if (!response.ok) {
        setError(typeof result.error === "string" ? result.error : TWO_PART_WORDS.saveFailed);
        return null;
      }
      return result;
    } catch {
      setError(TWO_PART_WORDS.saveFailed);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function savePeople(nobody: boolean) {
    const form = peopleRef.current;
    if (!form || busy) return;
    const data = new FormData(form);
    const mentions = nobody
      ? []
      : uids
          .map((uid) => ({
            uid,
            notRead: data.get(choiceName("notRead", uid)) === "on",
            stoodOut: data.get(choiceName("stoodOut", uid)) === "on",
            committee: data.get(choiceName("committee", uid)) === "on",
            note: typeof data.get(`note-${uid}`) === "string" ? String(data.get(`note-${uid}`)) : "",
          }))
          .filter((mention) => mention.notRead || mention.stoodOut || mention.committee);
    if (await put({ part: "people", mentions })) {
      if (nobody) {
        for (const input of form.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) input.checked = false;
        setChosen(new Set());
      }
      setAsking(false);
      switchTo("questions");
    }
  }

  function onNobody() {
    const form = peopleRef.current;
    if (form && chosenIn(form, uids).size > 0) setAsking(true);
    else void savePeople(true);
  }

  async function onSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = questionsRef.current;
    if (!form || busy) return;
    const data = new FormData(form);
    const hand = data.get("wantsHand");
    const result = await put({
      part: "questions",
      answers: {
        howWord: data.get("howWord"),
        forLead: data.get("forLead") ?? "",
        wantsHand: hand === "yes" ? true : hand === "no" ? false : null,
        handNote: data.get("handNote") ?? "",
      },
    });
    if (result) setSent(true);
  }

  const chosenNames = session.people.filter((person) => chosen.has(person.uid)).map((person) => person.firstName || person.name);

  return (
    <div className={styles.report}>
      <form
        ref={peopleRef}
        className={report.form}
        hidden={part !== "people"}
        onSubmit={(event) => {
          event.preventDefault();
          void savePeople(false);
        }}
        noValidate
        aria-labelledby="report-people-title"
      >
        <div className={styles.head}>
          <span className={styles.step}>{TWO_PART_WORDS.step}</span>
          <span className={styles.part}>{TWO_PART_WORDS.partOne}</span>
        </div>
        <h2 id="report-people-title" ref={peopleHeadRef} tabIndex={-1} className={styles.title}>
          {TWO_PART_WORDS.mentionTitle}
        </h2>
        <p className={report.note}>{mentionReadersLine(session.leadFirstNames)}</p>
        <Button type="button" variant="secondary" fullWidth disabled={!hydrated || busy} onClick={onNobody}>
          {TWO_PART_WORDS.nobody}
        </Button>
        {asking && (
          <div className={styles.ask} role="group" aria-labelledby="report-clear-ask">
            <p id="report-clear-ask" className={styles.askLine}>
              {clearAskWords(chosenNames)}
            </p>
            <div className={styles.askActions}>
              <Button type="button" variant="danger" disabled={busy} onClick={() => void savePeople(true)}>
                {TWO_PART_WORDS.clearIt}
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setAsking(false)}>
                {TWO_PART_WORDS.keepIt}
              </Button>
            </div>
          </div>
        )}
        {!session.registerFinished && session.people.length > 0 && <p className={report.note}>{REPORT_WORDS.hereSoFar}</p>}
        {session.people.length === 0 ? (
          <p className={report.empty}>{REPORT_WORDS.nobodyHere}</p>
        ) : (
          <ul className={styles.people} role="list">
            {session.people.map((person) => {
              const saved = savedBy.get(person.uid);
              const beside = person.from ? fromGroupWords(person.from) : person.online ? TWO_PART_WORDS.online : "";
              const noteId = `report-note-${person.uid}`;
              return (
                <li key={person.uid} className={styles.person}>
                  <fieldset className={styles.choices}>
                    <legend className={styles.who}>
                      <span className={styles.name}>{person.name}</span>
                      {beside && <span className={styles.beside}>{beside}</span>}
                    </legend>
                    <div className={styles.options}>
                      {NOTE_KINDS.map((kind) => (
                        <label key={kind} className={`${report.chip} ${styles.option}`}>
                          <input
                            type="checkbox"
                            name={choiceName(kind, person.uid)}
                            defaultChecked={saved?.[kind] === true}
                            className={report.chipInput}
                            onChange={(event) => {
                              const form = event.currentTarget.form;
                              if (form) setChosen(chosenIn(form, uids));
                            }}
                          />
                          <span className={report.chipBox} aria-hidden="true">
                            <svg className={report.chipTick} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" focusable="false">
                              <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                          </span>
                          <span className={report.chipName}>{NOTE_WORDS[kind]}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {noteOpen.has(person.uid) ? (
                    // Kept in the page when unticked, so what was typed comes back with a tick.
                    <div className={report.aboutOne} hidden={!chosen.has(person.uid)}>
                      <label htmlFor={noteId} className={report.label}>
                        {TWO_PART_WORDS.noteLabel}
                      </label>
                      <Textarea
                        id={noteId}
                        name={`note-${person.uid}`}
                        rows={2}
                        maxLength={SESSION_REPORT_LIMITS.aboutOne}
                        defaultValue={saved?.note ?? ""}
                        aria-describedby={`${noteId}-may-read`}
                      />
                      <MayReadLine id={`${noteId}-may-read`} />
                    </div>
                  ) : (
                    chosen.has(person.uid) && (
                      <button type="button" className={styles.addNote} onClick={() => setNoteOpen(new Set([...noteOpen, person.uid]))}>
                        <span aria-hidden="true">+</span> {TWO_PART_WORDS.addNote}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {session.registerFinished && <p className={report.note}>{onlyCameLine(session.notHere)}</p>}
        <p className={report.note}>{TWO_PART_WORDS.writeWhatYouSaw}</p>
        <div className={report.foot}>
          <button type="submit" className={report.send} disabled={!hydrated || busy}>
            {busy ? TWO_PART_WORDS.saving : TWO_PART_WORDS.saveAndGo}
          </button>
          {error && part === "people" && (
            <p className={report.error} role="alert">
              {error}
            </p>
          )}
        </div>
      </form>

      <form ref={questionsRef} className={report.form} hidden={part !== "questions"} onSubmit={onSend} noValidate aria-labelledby="report-questions-part">
        <div className={styles.head}>
          <span className={styles.step}>{TWO_PART_WORDS.step}</span>
          <h2 id="report-questions-part" ref={questionsHeadRef} tabIndex={-1} className={styles.part}>
            {TWO_PART_WORDS.partTwo} · {TWO_PART_WORDS.aboutTwoMinutes}
          </h2>
        </div>
        <fieldset className={report.question}>
          <legend className={report.legend}>{TWO_PART_WORDS.howTitle}</legend>
          <div className={styles.pairs}>
            {HOW_WORDS.map((word) => (
              <OptionRow key={word} type="radio" name="howWord" value={word} defaultChecked={writer.howWord === word}>
                {HOW_WORD_LABELS[word]}
              </OptionRow>
            ))}
          </div>
        </fieldset>
        <div className={report.question}>
          <label htmlFor="report-should-know" className={report.label}>
            {shouldKnowLabel(session.leadFirstNames)}
          </label>
          <Textarea
            id="report-should-know"
            name="forLead"
            rows={3}
            maxLength={SESSION_REPORT_LIMITS.text}
            defaultValue={writer.forLead}
            className={report.short}
          />
        </div>
        <fieldset className={report.question}>
          <legend className={report.legend}>{TWO_PART_WORDS.handTitle}</legend>
          <div className={styles.pairs}>
            <OptionRow type="radio" name="wantsHand" value="no" defaultChecked={writer.wantsHand === false} onChange={() => setHandYes(false)}>
              {TWO_PART_WORDS.handNo}
            </OptionRow>
            <OptionRow type="radio" name="wantsHand" value="yes" defaultChecked={writer.wantsHand === true} onChange={() => setHandYes(true)}>
              {TWO_PART_WORDS.handYes}
            </OptionRow>
          </div>
          {handYes && (
            <Textarea
              name="handNote"
              rows={2}
              maxLength={SESSION_REPORT_LIMITS.handNote}
              defaultValue={writer.handNote}
              aria-label={TWO_PART_WORDS.handNoteLabel}
              className={report.short}
            />
          )}
        </fieldset>
        <p className={report.note}>{questionsReadersLine(session.leadFirstNames)}</p>
        <div className={report.foot}>
          <p className={styles.sendLine} role="status">
            {sent ? allDoneLine(session.weekNumber) : sendItLine(session.weekNumber)}
          </p>
          <p className={report.note}>{session.changeUntil}</p>
          <button type="submit" className={report.send} disabled={!hydrated || busy}>
            {busy ? TWO_PART_WORDS.sending : TWO_PART_WORDS.send}
          </button>
          {error && part === "questions" && (
            <p className={report.error} role="alert">
              {error}
            </p>
          )}
          {writer.mayNote && (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => switchTo("people")}>
              {TWO_PART_WORDS.backToPeople}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
