"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AdminsOnly from "@/components/ui/AdminsOnly";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import InitialsChip from "@/components/ui/InitialsChip";
import PageHead from "@/components/ui/PageHead";
import { AdminLoadingBar, AdminPage, AdminTable } from "../adminList";
import { readSuggested, settleSuggested, type SettleHow, type SuggestedRow } from "./committeeCalls";
import FlagForm from "./FlagForm";
import FlagsViews from "./FlagsViews";
import { recordFromFlags } from "./flagViews";
import styles from "./SuggestedList.module.css";

/** The words of the second view, as the page says them. */
export const SUGGESTED_WORDS = {
  title: "Suggested for the committee",
  intro: "Facilitators picked these people out after a session.",
  noNote: "No note written",
  setPrioritise: "Set Prioritise",
  notNow: "Not now",
  setPrioritiseKey: "Opens the flag with the facilitator’s note as its reason, for you to change or finish. Only admins see the flag.",
  notNowKey: "Takes them off this list and sets no flag. They come back if a facilitator suggests them in another session report.",
  foot: "Leads and facilitators don’t see this list or what you decide. Nobody is emailed, and the person isn’t told.",
  empty: "Nobody is waiting here.",
  notCaughtUp: "The flag is saved, but this list didn’t catch up. Press Not now to clear it.",
  notSaved: "That didn’t save. Try again.",
  notRead: "Could not read who was suggested for the committee.",
} as const;

/** "and 4 more": the other suggestions about the person, under the latest one's note. */
export function moreWords(more: number): string {
  return more > 0 ? `and ${more} more` : "";
}

/** The note as the list quotes it, or that none was written. */
export function noteWords(note: string): string {
  return note.trim() ? `“${note.trim()}”` : SUGGESTED_WORDS.noNote;
}

/** The first word of a name, for the flag form's hint ("as you would say it to …"). */
export function firstWordOf(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

type PanelProps = {
  rows: readonly SuggestedRow[];
  /** Whose press is on its way. */
  busy: ReadonlySet<string>;
  /** What a row says after a press that did not land, by uid. */
  problems: ReadonlyMap<string, string>;
  onSetPrioritise: (row: SuggestedRow) => void;
  onNotNow: (row: SuggestedRow) => void;
};

/**
 * THE LIST ITSELF, drawn from the rows it is handed: its heading, the table
 * (or that nobody is waiting), what the two buttons do, and who sees none of
 * it. Reads and writes nothing.
 */
export function SuggestedPanel({ rows, busy, problems, onSetPrioritise, onNotNow }: PanelProps) {
  return (
    <section className={styles.panel} aria-labelledby="suggested-title">
      <div className={styles.head}>
        <h2 id="suggested-title" className={styles.title}>
          {SUGGESTED_WORDS.title}
        </h2>
        <p className={styles.quiet}>{SUGGESTED_WORDS.intro}</p>
      </div>

      {rows.length === 0 ? (
        <EmptyState size="card" title={SUGGESTED_WORDS.empty} />
      ) : (
        <AdminTable caption={SUGGESTED_WORDS.title} minWidth="58rem" stackOnPhone>
          <thead>
            <tr>
              <th scope="col" style={{ width: "26%" }}>
                Person
              </th>
              <th scope="col">Suggested by</th>
              <th scope="col" style={{ width: "26%" }}>
                Their note
              </th>
              <th scope="col">Record so far</th>
              <th scope="col">Decide</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const pressing = busy.has(row.uid);
              const said = problems.get(row.uid) ?? null;
              return (
                <tr key={row.uid}>
                  <td className={styles.personCell}>
                    <div className={styles.person}>
                      <InitialsChip name={row.name} uid={row.uid} size="lg" />
                      <div className={styles.lines}>
                        <Link href={recordFromFlags(row.uid)} className={styles.name}>
                          {row.name}
                        </Link>
                        <span className={styles.quiet}>{row.where}</span>
                      </div>
                    </div>
                  </td>
                  <td data-label="Suggested by">
                    <div className={styles.lines}>
                      <span>{row.by}</span>
                      <span className={styles.quiet}>{row.when}</span>
                    </div>
                  </td>
                  <td data-label="Their note">
                    <div className={styles.lines}>
                      <span className={row.note.trim() ? styles.note : styles.quiet}>{noteWords(row.note)}</span>
                      {row.more > 0 && <span className={styles.quiet}>{moreWords(row.more)}</span>}
                    </div>
                  </td>
                  <td data-label="Record so far">{row.sessions}</td>
                  <td data-label="Decide">
                    <div className={styles.decide}>
                      <div className={styles.buttons}>
                        <Button variant="secondary" disabled={pressing} onClick={() => onSetPrioritise(row)}>
                          {SUGGESTED_WORDS.setPrioritise}
                        </Button>
                        <Button variant="ghost" disabled={pressing} onClick={() => onNotNow(row)}>
                          {SUGGESTED_WORDS.notNow}
                        </Button>
                      </div>
                      {said && (
                        <p className={styles.problem} role="alert">
                          {said}
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </AdminTable>
      )}

      <div className={styles.key}>
        <Card padding="md">
          <h3 className={styles.keyTitle}>{SUGGESTED_WORDS.setPrioritise}</h3>
          <p className={styles.keyText}>{SUGGESTED_WORDS.setPrioritiseKey}</p>
        </Card>
        <Card padding="md">
          <h3 className={styles.keyTitle}>{SUGGESTED_WORDS.notNow}</h3>
          <p className={styles.keyText}>{SUGGESTED_WORDS.notNowKey}</p>
        </Card>
      </div>

      <p className={styles.quiet}>{SUGGESTED_WORDS.foot}</p>
    </section>
  );
}

/**
 * THE FLAGS PAGE'S SECOND VIEW, for admins: the people facilitators picked
 * out as "One for the committee" after a session, one row a person, with who
 * suggested them and when, the facilitator's note, how many more there are,
 * and the sessions they came to. Its rows come from an admin's route that
 * reads no flag, so drawing it opens nobody's record.
 *
 * "Set Prioritise" opens the flag form, started as a Prioritise flag about
 * the suggestion's course with the note as its reason, for the admin to
 * change or finish; only once the flag is saved through the flag routes is
 * the line settled. "Not now" settles it at once and sets nothing else.
 * Either way the row goes. Nobody is emailed, and the person is never told.
 */
export default function SuggestedList() {
  const [rows, setRows] = useState<SuggestedRow[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [flagging, setFlagging] = useState<SuggestedRow | null>(null);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(new Map());
  // One read per visit: a development build runs an effect twice.
  const drawn = useRef(false);

  async function draw() {
    try {
      setRows(await readSuggested());
      setProblem(null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : SUGGESTED_WORDS.notRead);
    }
  }

  useEffect(() => {
    if (drawn.current) return;
    drawn.current = true;
    void draw();
  }, []);

  const mark = (uid: string, on: boolean) =>
    setBusy((now) => {
      const next = new Set(now);
      if (on) next.add(uid);
      else next.delete(uid);
      return next;
    });

  const sayOn = (uid: string, words: string | null) =>
    setProblems((now) => {
      const next = new Map(now);
      if (words) next.set(uid, words);
      else next.delete(uid);
      return next;
    });

  /** Settle one line, and take its row off the list once it is. */
  async function settle(row: SuggestedRow, how: SettleHow) {
    mark(row.uid, true);
    sayOn(row.uid, null);
    try {
      await settleSuggested(row.uid, how);
      setRows((now) => (now ?? []).filter((each) => each.uid !== row.uid));
    } catch (err) {
      sayOn(row.uid, how === "flag" ? SUGGESTED_WORDS.notCaughtUp : err instanceof Error ? err.message : SUGGESTED_WORDS.notSaved);
    } finally {
      mark(row.uid, false);
    }
  }

  return (
    <AdminPage wide>
      <PageHead
        crumb="People"
        title="Flags"
        badges={<AdminsOnly />}
        description="Who to consider first next time, who to consider after others, and facts worth keeping."
      />
      <FlagsViews current="suggested" count={rows === null ? null : rows.length} />

      {problem && (
        <Card padding="md">
          <div className={styles.problemRow}>
            <p className={styles.problem} role="alert">
              {problem}
            </p>
            <Button variant="secondary" onClick={() => void draw()}>
              Try again
            </Button>
          </div>
        </Card>
      )}

      {rows === null && !problem && (
        <Card padding="md">
          <AdminLoadingBar />
        </Card>
      )}

      {rows !== null && (
        <SuggestedPanel
          rows={rows}
          busy={busy}
          problems={problems}
          onSetPrioritise={(row) => {
            sayOn(row.uid, null);
            setFlagging(row);
          }}
          onNotNow={(row) => void settle(row, "not-now")}
        />
      )}

      {flagging && (
        <FlagForm
          key={flagging.uid}
          open
          onClose={() => setFlagging(null)}
          uid={flagging.uid}
          name={flagging.name}
          firstName={firstWordOf(flagging.name)}
          entry={null}
          start={{ kind: "prioritise", runId: flagging.runId, reason: flagging.note }}
          onSaved={() => void settle(flagging, "flag")}
        />
      )}
    </AdminPage>
  );
}
