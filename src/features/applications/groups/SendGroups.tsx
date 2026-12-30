"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { Field, Input } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import type { PublishSummary } from "@/features/courses/useAllocation";
import { sendStops, stopsSending, type SendFacts } from "@/lib/applications/intakes/placing/sendFacts";
import {
  ANSWER_BY,
  ANSWER_BY_HINT,
  CHECKED_JUST_NOW,
  CHOOSE_DAY_TO_SEE,
  NOBODY_TO_EMAIL,
  NOT_YET,
  NO_CAMPUS_FITS,
  NO_GROUP_FITS,
  NO_TIMES_GIVEN,
  ONLY_AN_ADMIN_SENDS_THESE,
  SENDING_GROUPS,
  LOAD_FAILED,
  STAY_IN_NOT_PLACED,
  TEST_HELD,
  TEST_SUPPRESSED,
  askedKindWords,
  eachPersonWords,
  everybodyPlacedWords,
  heldBackGetsNothingWords,
  othersKindWords,
  roomsLineWords,
  sendGroupsQuestion,
  sendGroupsWords,
  sendWarnings,
  unansweredWords,
} from "@/lib/applications/intakes/placing/sendWords";
import { CLOSE, WARNING_MARK } from "@/lib/applications/intakes/placing/words";
import { SEND_A_TEST, SENDING_THE_TEST } from "@/lib/applications/intakes/whenFree/words";
import type { PreviewEmail, PublishPreview } from "@/lib/courses/getReady/preview";
import { isValidDateKey, londonDateKey } from "@/lib/courses/weekPlan";
import { THE_EMAIL, facilitatingCountWords, joinedCountWords, leftCountWords, movedCountWords } from "@/lib/courses/getReady/words";
import {
  PUBLISH_ADMIN_ONLY,
  noAddressLine,
  notesNeededLine,
  presserOf,
  publishResultLines,
  refusalsFor,
  testLine,
  type PublishReport,
} from "@/lib/courses/publishWords";
import { Letter } from "./PublishLetter";
import styles from "./SendGroups.module.css";

/**
 * SEND GROUPS, on an intake's placing board: the button in the foot, and the
 * dialog that asks before the one press that tells people their group.
 *
 * Underneath it is Publish: the button's number, what stops it and the test
 * of the wording in force are Publish's own plan for this run, read through
 * the board's summary (`/api/courses/runs/[runId]/allocation`), held to the
 * intake's placing board on the server; the email shown is the first person's
 * as Publish's preview draws it (`.../allocation/publish/preview`), never a
 * sample; "Send a test to me" and the press are Publish's own routes. The
 * route checks the number again and refuses what this page could not know.
 *
 * THE NUMBER IT SAYS is people, each once: until Publish's summary has been
 * read, the people a press would tell their group (`view.send.holding`:
 * placed and not told it yet, and still to place); once it has, the
 * different people the press would email (`PublishSummary.headcount`),
 * whether or not anything stops it. A facilitator of two groups, or one who
 * holds a place in the group they facilitate, is one person. The press
 * carries both numbers, its emails and its people, and the route refuses it
 * when either has changed.
 *
 * WHILE ANYTHING STOPS IT (somebody not placed and not held back, a group
 * nobody is in, a group with no room that does not meet online: the board's
 * own facts, `view.send`) it cannot be pressed, and the foot's sentence says
 * why.
 *
 * THE DIALOG says what goes and what was checked, from the same facts as the
 * foot: everybody placed or held back, rooms and facilitators, a line for
 * each warning (none stops it), and each person held back. Until a test of
 * the wording in force has reached somebody, it offers Publish's own "Send a
 * test to me" and the press stays shut. After the press, Publish's own
 * report.
 *
 * WHEN A PRESS WOULD ASK ANYBODY TO ACCEPT THEIR GROUP (the summary's
 * `asks`), the dialog asks the day they answer by: one date field, opened
 * with the day the last such press kept on the intake while it is still to
 * come (`send.groupReplyBy`), sent with the test and the press, which refuse
 * without one or with one gone. With two kinds of email going it shows one of
 * each, each under who gets it; the example of the email that asks is drawn
 * with the day in the field.
 */

export type Summary = PublishSummary | "failed" | null;

/** The route's answer, read without ever throwing. */
async function call(path: string, method: "GET" | "POST", body?: unknown): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, {
      method,
      cache: "no-store",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    return { ok: response.ok, status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    return { ok: false, status: 0, body: {} };
  }
}

/** A tick beside each check that holds, as Publish's own area draws one. */
function Tick() {
  return (
    <svg className={styles.icon} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const problemOf = (body: Record<string, unknown>) => (typeof body.error === "string" && body.error ? body.error : "That didn’t go. Try again in a minute.");

/**
 * WHAT WAS CHECKED, drawn from the board's own facts: pure, so a suite can
 * draw it as the dialog does.
 */
export function SendGroupsChecks({ send }: { send: SendFacts }) {
  const warnings = sendWarnings(send);
  return (
    <section className={styles.checks} aria-label={CHECKED_JUST_NOW}>
      <h3 className={styles.eyebrow}>{CHECKED_JUST_NOW}</h3>
      <ul className={styles.list}>
        <li className={styles.ok}>
          <Tick />
          <span>{everybodyPlacedWords(send.placed, send.heldBack.length)}</span>
        </li>
        <li className={styles.ok}>
          <Tick />
          <span>{roomsLineWords(send)}</span>
        </li>
        {warnings.map((warning) => (
          <li key={warning} className={styles.warn}>
            <span className={styles.mark} aria-hidden="true">
              {WARNING_MARK}
            </span>
            <span>{warning}</span>
          </li>
        ))}
      </ul>
      {send.heldBack.map((person) => (
        <p key={person.uid} className={styles.held}>
          <strong>{heldBackGetsNothingWords(person.name)}</strong>{" "}
          {person.noTimes ? `${NO_TIMES_GIVEN} ` : person.noGroupFits ? `${NO_GROUP_FITS} ` : person.noneTheyCanGetTo ? `${NO_CAMPUS_FITS} ` : ""}
          {STAY_IN_NOT_PLACED}
        </p>
      ))}
      {send.unanswered.map((person) => (
        <p key={person.uid} className={styles.held}>
          {unansweredWords(person.name)}
        </p>
      ))}
    </section>
  );
}

/**
 * What else the press sends, in Publish's own words, each only when it sends
 * any, and each counting people once (the preview's `names`, one per person):
 * a facilitator of two groups is one facilitator.
 */
export function alsoSentLines(preview: Pick<PublishPreview, "facilitators" | "joined" | "moved" | "left">): string[] {
  return [
    ...(preview.facilitators.emails > 0 ? [facilitatingCountWords(preview.facilitators.names.length)] : []),
    ...(preview.joined.emails > 0 ? [joinedCountWords(preview.joined.names.length)] : []),
    ...(preview.moved.emails > 0 ? [movedCountWords(preview.moved.names.length)] : []),
    ...(preview.left.emails > 0 ? [leftCountWords(preview.left.names.length)] : []),
  ];
}

/**
 * One example of each kind of email a press would tell people their group
 * with, each under who gets it, while it sends two kinds; null while it sends
 * one (the line over the one email is then `eachPersonWords`). The example of
 * the email that asks is left out until a day to answer by draws it.
 */
export function exampleLines(preview: Pick<PublishPreview, "kinds">): { kind: string; line: string; email: PreviewEmail }[] | null {
  const kinds = preview.kinds ?? [];
  if (kinds.length < 2) return null;
  return kinds.flatMap((each) => {
    const name = each.email?.to ?? each.names[0]?.name ?? "";
    if (!each.email) return [];
    return [{ kind: each.kind, line: each.kind === "group-to-answer" ? askedKindWords(name) : othersKindWords(name), email: each.email }];
  });
}

/**
 * What the dialog draws as the people's email, each under its line: while the
 * press would ask somebody to accept their group and no day to answer by is
 * chosen, one line asking for the day and no email at all (that email is
 * drawn only with a day, and no other, "You’ve moved" least of all, stands in
 * for it); else one example of each kind while it sends two; else the one
 * email under `eachPersonWords`; else nothing.
 */
export function peopleEmailShown(
  preview: Pick<PublishPreview, "kinds" | "people" | "moved" | "incubator">,
  asks: boolean,
  replyBy: string | null,
): { key: string; line: string; email: PreviewEmail | null }[] {
  if (asks && replyBy === null) return [{ key: "choose-day", line: CHOOSE_DAY_TO_SEE, email: null }];
  const examples = exampleLines(preview);
  if (examples) return examples.map((example) => ({ key: example.kind, line: example.line, email: example.email }));
  const first = preview.people.email ?? preview.moved.email;
  return first ? [{ key: "one", line: eachPersonWords(first.to, preview.incubator), email: first }] : [];
}

/** How many different people a press emails: on a run an intake names the summary always says it (`headcount`). */
export function headcountOf(summary: Pick<PublishSummary, "headcount" | "emails">): number {
  return summary.headcount ?? summary.emails;
}

function Dialog({
  runId,
  send,
  summary,
  onClose,
  onChanged,
}: {
  runId: string;
  send: SendFacts;
  summary: PublishSummary;
  onClose: () => void;
  /** The summary and the board are read again. */
  onChanged: () => void;
}) {
  const ids = useId();
  const base = `/api/courses/runs/${encodeURIComponent(runId)}/allocation`;
  const [preview, setPreview] = useState<PublishPreview | "failed" | null>(null);
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [report, setReport] = useState<string[] | null>(null);
  // The number of people the press was asked about: the question keeps it once pressed, while the summary is read again under it.
  const [pressedWith, setPressedWith] = useState<number | null>(null);
  const people = headcountOf(summary);
  // The day people asked to accept their group answer by: asked only while the press would ask anybody.
  const asks = (summary.asks ?? 0) > 0;
  const [day, setDay] = useState(send.groupReplyBy ?? "");
  const replyBy = asks && isValidDateKey(day) ? day : null;

  useEffect(() => {
    let live = true;
    // The example of the email that asks is drawn with the day in the field.
    const query = replyBy ? `?replyBy=${encodeURIComponent(replyBy)}` : "";
    void call(`${base}/publish/preview${query}`, "GET").then((answer) => {
      if (!live) return;
      setPreview(answer.ok && answer.body.people ? (answer.body as unknown as PublishPreview) : "failed");
    });
    return () => {
      live = false;
    };
  }, [base, replyBy]);

  const fresh = summary.test.state === "fresh";
  const shown = preview && preview !== "failed" ? peopleEmailShown(preview, asks, replyBy) : [];
  const withDay = asks ? { replyBy: day } : {};

  const sendTest = async () => {
    setTesting(true);
    setTestNote(null);
    setProblem(null);
    const answer = await call(`${base}/publish/test`, "POST", withDay);
    setTesting(false);
    if (!answer.ok) setProblem(problemOf(answer.body));
    else if (answer.body.delivery === "held") setTestNote(TEST_HELD);
    else if (answer.body.delivery === "suppressed") setTestNote(TEST_SUPPRESSED);
    onChanged();
  };

  const press = async () => {
    setBusy(true);
    setProblem(null);
    setPressedWith(people);
    // The press is held to the number of emails, as Publish's is, and to the people this dialog named.
    const answer = await call(`${base}/publish`, "POST", { emails: summary.emails, headcount: people, ...withDay });
    setBusy(false);
    if (answer.ok && answer.body.report) setReport(publishResultLines(answer.body.report as PublishReport));
    else {
      // Refused: nothing went, so the question follows the summary again.
      setPressedWith(null);
      setProblem(problemOf(answer.body));
    }
    onChanged();
  };

  const titleId = `${ids}-title`;
  return (
    <div className={styles.dialog} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.title}>
        {sendGroupsQuestion(pressedWith ?? people)}
      </h2>
      {asks ? (
        <Field id={`${ids}-day`} label={ANSWER_BY} hint={ANSWER_BY_HINT}>
          <Input id={`${ids}-day`} type="date" value={day} min={londonDateKey(new Date())} disabled={busy} onChange={(event) => setDay(event.target.value)} />
        </Field>
      ) : null}
      {shown.map((each) => (
        <div key={each.key}>
          <p className={styles.line}>{each.line}</p>
          {each.email ? <Letter email={each.email} label={THE_EMAIL} /> : null}
        </div>
      ))}
      {preview && preview !== "failed"
        ? alsoSentLines(preview).map((line) => (
            <p key={line} className={styles.line}>
              {line}
            </p>
          ))
        : null}
      <SendGroupsChecks send={send} />
      {!fresh ? <p className={styles.line}>{testLine(summary.test, "admin")}</p> : null}
      {testNote ? (
        <p className={styles.warnLine} role="status">
          {testNote}
        </p>
      ) : null}
      {report ? (
        <div className={styles.result} role="status">
          {report.map((line) => (
            <p key={line} className={styles.line}>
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
      <div className={styles.actions}>
        {report ? (
          <HydratedUiButton type="button" onClick={onClose}>
            {CLOSE}
          </HydratedUiButton>
        ) : (
          <>
            <HydratedUiButton type="button" variant="secondary" onClick={onClose} disabled={busy}>
              {NOT_YET}
            </HydratedUiButton>
            {!fresh ? (
              <HydratedUiButton type="button" variant="secondary" onClick={() => void sendTest()} disabled={busy || testing}>
                {testing ? SENDING_THE_TEST : SEND_A_TEST}
              </HydratedUiButton>
            ) : null}
            <HydratedUiButton type="button" onClick={() => void press()} disabled={busy || testing || !fresh}>
              {busy ? SENDING_GROUPS : sendGroupsWords(people)}
            </HydratedUiButton>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * THE BUTTON, worked out from the board's facts and Publish's summary: the
 * number it names (everybody holding a place and not held back until the
 * summary is read; once it is, the different people the press would email,
 * each once), whether it can be pressed (nothing stops it, and the press
 * would send an email), and what the foot says under it besides its own
 * sentence: why it cannot be pressed, or that pressing now emails nobody.
 * Pure.
 */
export function sendButtonOf(
  send: SendFacts,
  summary: Summary,
  admin: boolean,
): { n: number; pressable: boolean; lines: string[]; warn: boolean } {
  const stopped = stopsSending(sendStops(send));
  const read = summary !== null && summary !== "failed" && !summary.adminOnly ? summary : null;
  // The plan's own refusals, in the words of whoever presses here (an admin, or the intake's lead), each ending "then
  // send groups again."; a note is never waited for on an intake, said all the same if it were.
  const refusals = read
    ? [...refusalsFor(read.refusals, presserOf(admin, true)), ...(read.notesNeeded?.length ? [notesNeededLine(read.notesNeeded)] : [])]
    : [];
  const pressable = !stopped && read !== null && refusals.length === 0 && read.emails > 0;
  const n = read === null ? send.holding : headcountOf(read);
  if (stopped) return { n, pressable, lines: [], warn: false };
  if (summary === "failed") return { n, pressable, lines: [LOAD_FAILED], warn: true };
  // The press would refuse this caller without a word about who is on the run: said here, to the intake's lead in
  // Send groups' own words (Publish's names a programme's lead, which on this board is this reader).
  if (summary !== null && summary.adminOnly) return { n, pressable, lines: [admin ? PUBLISH_ADMIN_ONLY : ONLY_AN_ADMIN_SENDS_THESE], warn: true };
  if (read === null) return { n, pressable, lines: [], warn: false };
  if (refusals.length > 0) return { n, pressable, lines: refusals, warn: true };
  if (read.emails > 0) return { n, pressable, lines: [], warn: false };
  // Nobody to email: that everybody has had theirs only when nobody owed one is missing an address.
  return { n, pressable, lines: [read.noAddress.length > 0 ? noAddressLine(read.noAddress) : NOBODY_TO_EMAIL], warn: false };
}

/**
 * The foot's part: the button, what stops it when the foot's sentence does
 * not say it, and the dialog. `send` is the board's facts; the summary is
 * read again whenever the board is.
 */
export default function SendGroups({
  runId,
  send,
  admin,
}: {
  runId: string;
  send: SendFacts;
  /** An admin is looking, as the server page decided from the session; otherwise the intake's lead. */
  admin: boolean;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState<Summary>(null);
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false);

  // Read with the board: a new `send` is a board read again.
  useEffect(() => {
    let live = true;
    void call(`/api/courses/runs/${encodeURIComponent(runId)}/allocation`, "GET").then((answer) => {
      if (!live) return;
      const publish = answer.ok ? (answer.body.publish as PublishSummary | undefined) : undefined;
      setSummary(publish && typeof publish.emails === "number" ? publish : "failed");
    });
    return () => {
      live = false;
    };
  }, [runId, send, version]);

  const read = summary !== null && summary !== "failed" && !summary.adminOnly ? summary : null;
  const button = sendButtonOf(send, summary, admin);

  const changed = () => {
    setVersion((v) => v + 1);
    router.refresh();
  };

  return (
    <div className={styles.send}>
      <HydratedUiButton type="button" onClick={() => setOpen(true)} disabled={!button.pressable}>
        {sendGroupsWords(button.n)}
      </HydratedUiButton>
      {button.lines.map((line) => (
        <p key={line} className={button.warn ? styles.warnLine : styles.line}>
          {line}
        </p>
      ))}
      {open && read ? (
        <Modal open onClose={() => setOpen(false)} ariaLabel={sendGroupsQuestion(headcountOf(read))} width="md">
          {(dismiss) => <Dialog runId={runId} send={send} summary={read} onClose={dismiss} onChanged={changed} />}
        </Modal>
      ) : null}
    </div>
  );
}
