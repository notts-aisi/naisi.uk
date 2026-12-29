"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Badge from "@/components/ui/Badge";
import ConfirmDialog, { EMAILS_LABEL } from "@/components/ui/ConfirmDialog";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import InitialsChip from "@/components/ui/InitialsChip";
import { testFirst } from "@/lib/applications/intakes/decide/model";
import { FREE_ASK_SUBJECT } from "@/lib/applications/intakes/whenFree/askEmail";
import type { CampusChoice } from "@/lib/applications/intakes/whenFree/counts";
import type { WhenFreeFilter, WhenFreeView } from "@/lib/applications/intakes/whenFree/view";
import {
  CHOOSE_A_CAMPUS,
  COLUMN_WORDS,
  EMAILS_THEM_A_LINK,
  FIND_A_PERSON,
  HOW_MANY_EACH_HOUR,
  NOBODY_CAN_BE_ASKED,
  NOT_EMAILED,
  NOT_YET,
  SEND_A_TEST,
  SENDING,
  SENDING_THE_TEST,
  SHOW_EVERYBODY,
  WHO_HAS_CONFIRMED,
  askAfterTestWords,
  askLabel,
  askTestSentWords,
  askTitle,
  askedWords,
  showingLine,
} from "@/lib/applications/intakes/whenFree/words";
import { emailsFact } from "@/lib/words/emails";
import CampusSwitch from "./CampusSwitch";
import WeekHours from "./WeekHours";
import styles from "./WhenPeopleFree.module.css";

/**
 * "WHEN PEOPLE ARE FREE" ON AN INTAKE'S GROUPS TAB: when the people coming
 * are free, by hour and by campus, and who has confirmed their week and where
 * they can get to, with "Ask N people" for everybody who has not.
 *
 * Everything drawn here was worked out on the server for an admin or the
 * intake's lead (`loadWhenFreeView`) and arrives as counts and words: the
 * campus switch only chooses which of the four precomputed grids to show,
 * and the filters and the search only choose rows. No week reaches the
 * browser.
 *
 * "Ask N people" emails each person a link to the page that asks them, after
 * the kit's confirm dialog names who is emailed and why the others are not;
 * it is offered only once the email has been tested as it is worded now
 * ("Send a test to me", with the sentence that says the test comes first and
 * how many could then be asked), and its route works out who again and
 * refuses a count that has moved. After a press the page says how it went,
 * from the route's own answer (`AskedLine`): only what went is said to be
 * sent. With people "Not yet" and none of them able to be asked now, the
 * place of the button says so, with the reasons.
 */

/** The route's answer to a press, counted: what the page says back. */
const tallyOf = (body: Record<string, unknown>) => {
  const n = (key: string) => (typeof body[key] === "number" && Number.isFinite(body[key]) ? Math.max(0, Math.floor(body[key] as number)) : 0);
  return { sent: n("sent"), failed: n("failed"), held: n("held"), suppressed: n("suppressed") };
};

/**
 * What the page says after a press, from what the route answered (its body):
 * "Emailed 3 people.", and after it the sends that did not go. Staff only.
 */
export function AskedLine({ answer, className }: { answer: Record<string, unknown>; className?: string }) {
  return (
    <p className={className} role="status">
      {askedWords(tallyOf(answer))}
    </p>
  );
}

/** The reasons the people "Not yet" are left out, a line each. */
function Reasons({ lines, className }: { lines: readonly string[]; className?: string }) {
  if (lines.length === 0) return null;
  return (
    <span className={className}>
      {lines.map((line) => (
        <span key={line} className={styles.reason}>
          {line}
        </span>
      ))}
    </span>
  );
}

/** How many rows the table shows until "Show everybody". */
const FIRST_SHOWN = 20;

const filterMatches = (filter: WhenFreeFilter, row: WhenFreeView["rows"][number]) =>
  filter === "everybody" || (filter === "not-yet" ? row.confirmed === null : filter === "confirmed" ? row.confirmed !== null : row.few);

async function post(path: string, body: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: response.ok, body: answer };
  } catch {
    return { ok: false, body: {} };
  }
}

/** The route's own sentence, or the site's plain one when it gave none. */
const problemOf = (body: Record<string, unknown>) => (typeof body.error === "string" && body.error ? body.error : "That didn’t go. Try again in a minute.");

export default function WhenPeopleFree({ view }: { view: WhenFreeView }) {
  const router = useRouter();
  const [choice, setChoice] = useState<CampusChoice>("all");
  const [filter, setFilter] = useState<WhenFreeFilter>("everybody");
  const [search, setSearch] = useState("");
  const [everybody, setEverybody] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"test" | "ask" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [asked, setAsked] = useState<Record<string, unknown> | null>(null);

  const shown = view.choices.find((each) => each.choice === choice) ?? view.choices[0];
  const api = `/api/admissions/forms/${encodeURIComponent(view.roundId)}/programmes/${encodeURIComponent(view.programmeId)}/when-free/ask`;

  const matching = useMemo(() => {
    const words = search.trim().toLowerCase();
    return view.rows.filter((row) => filterMatches(filter, row) && (!words || row.name.toLowerCase().includes(words)));
  }, [view.rows, filter, search]);
  const rows = everybody ? matching : matching.slice(0, FIRST_SHOWN);

  const sendTest = async () => {
    setBusy("test");
    setProblem(null);
    setTestNote(null);
    setAsked(null);
    const answer = await post(`${api}/test`, {});
    setBusy(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    // Both versions of the email went, under one subject: say which is which.
    setTestNote(askTestSentWords(String(answer.body.sentTo ?? "")));
    router.refresh();
  };

  const ask = view.ask;
  const sendAsks = async (close: () => void) => {
    if (ask.state !== "ready") return;
    setBusy("ask");
    setProblem(null);
    setAsked(null);
    const answer = await post(api, { emails: ask.count });
    setBusy(null);
    if (!answer.ok) return setProblem(problemOf(answer.body));
    close();
    setAsked(answer.body);
    router.refresh();
  };

  let askPart: ReactNode = null;
  if (ask.state === "refused") askPart = <p className={styles.refusal}>{ask.refusal}</p>;
  else if (ask.state === "nobody") {
    askPart = (
      <p className={styles.refusal}>
        <span className={styles.reason}>{NOBODY_CAN_BE_ASKED}</span>
        <Reasons lines={ask.reasons} />
      </p>
    );
  } else if (ask.state === "test-first") {
    askPart = (
      <>
        <span className={styles.askLine}>{EMAILS_THEM_A_LINK}</span>
        <HydratedUiButton variant="secondary" disabled={busy !== null} onClick={() => void sendTest()}>
          {busy === "test" ? SENDING_THE_TEST : SEND_A_TEST}
        </HydratedUiButton>
        <p className={styles.refusal}>{askAfterTestWords(testFirst(`“${FREE_ASK_SUBJECT}”`), ask.count)}</p>
      </>
    );
  } else if (ask.state === "ready") {
    askPart = (
      <>
        <span className={styles.askLine}>{EMAILS_THEM_A_LINK}</span>
        <HydratedUiButton
          disabled={busy !== null}
          onClick={() => {
            setProblem(null);
            setAsking(true);
          }}
        >
          {askLabel(ask.count)}
        </HydratedUiButton>
      </>
    );
  }

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="free-title">
        <div className={styles.head}>
          <h2 id="free-title" className={styles.title}>
            {view.title}
          </h2>
          <p className={styles.note}>
            {HOW_MANY_EACH_HOUR}
            {shown.outlines ? ` ${shown.outlines}` : ""}
          </p>
        </div>
        <div className={styles.switchRow}>
          <CampusSwitch value={choice} onChange={setChoice} options={view.choices.map((each) => ({ value: each.choice, label: each.label, count: each.count }))} />
          <p className={styles.note}>{CHOOSE_A_CAMPUS}</p>
        </div>
        <WeekHours
          caption={view.title}
          hours={view.hours}
          days={view.days}
          cells={shown.cells}
          groups={shown.groups}
          of={choice === "all" ? view.people : null}
          split={choice !== "all"}
        />
        {shown.best ? (
          <p className={styles.best}>
            {shown.best.before}
            <strong>{shown.best.slot}</strong>
            {shown.best.after}
          </p>
        ) : null}
      </section>

      <section className={styles.card} aria-labelledby="confirmed-title">
        <div className={styles.head}>
          <div>
            <h2 id="confirmed-title" className={styles.title}>
              {WHO_HAS_CONFIRMED}
            </h2>
            <p className={styles.lede}>{view.confirmedLine}</p>
          </div>
          {askPart ? <div className={styles.ask}>{askPart}</div> : null}
        </div>
        {testNote ? (
          <p className={styles.lede} role="status">
            {testNote}
          </p>
        ) : null}
        {asked ? <AskedLine answer={asked} className={styles.lede} /> : null}
        {problem && !asking ? (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        ) : null}

        <div className={styles.tools}>
          <div role="group" aria-label={WHO_HAS_CONFIRMED} className={styles.filters}>
            {view.filters.map((each) => {
              const pressed = filter === each.key;
              return (
                <HydratedButton
                  key={each.key}
                  type="button"
                  aria-pressed={pressed}
                  className={`${styles.filter} ${pressed ? styles.filterOn : ""}`}
                  onClick={() => setFilter(each.key)}
                >
                  {each.label}
                  <span className={styles.filterCount}>{each.count}</span>
                </HydratedButton>
              );
            })}
          </div>
          <label className={styles.search}>
            <span className={styles.srOnly}>{FIND_A_PERSON}</span>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={styles.searchIcon}>
              <circle cx="11" cy="11" r="6.5" />
              <path d="M16 16l4 4" />
            </svg>
            <input type="search" className={styles.searchInput} placeholder={FIND_A_PERSON} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
          </label>
        </div>

        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.name}
                </th>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.campus}
                </th>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.confirmed}
                </th>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.canMake}
                </th>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.group}
                </th>
                <th scope="col" className={styles.th}>
                  {COLUMN_WORDS.worth}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.uid} className={styles.row}>
                  <th scope="row" className={styles.name}>
                    <span className={styles.who}>
                      <InitialsChip name={row.name} uid={row.uid} size="sm" />
                      <span>{row.name}</span>
                    </span>
                  </th>
                  <td className={styles.td}>
                    <span className={styles.campus}>{row.mainCampus}</span>
                    <span className={row.campusNotSaid ? `${styles.campusLine} ${styles.notSaid}` : styles.campusLine}>{row.campusLine}</span>
                  </td>
                  <td className={styles.td}>{row.confirmed ?? <Badge tone="warning">{NOT_YET}</Badge>}</td>
                  <td className={styles.td}>{row.canMake}</td>
                  <td className={row.placed ? styles.td : `${styles.td} ${styles.muted}`}>{row.group}</td>
                  <td className={[styles.td, row.worthTone ? styles[`worth_${row.worthTone}`] : ""].filter(Boolean).join(" ")}>{row.worth}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.foot}>
          <p className={styles.showing}>{showingLine(rows.length, view.rows.length, view.length)}</p>
          {rows.length < view.rows.length ? (
            <HydratedButton
              type="button"
              className={styles.showAll}
              onClick={() => {
                setFilter("everybody");
                setSearch("");
                setEverybody(true);
              }}
            >
              {SHOW_EVERYBODY}
            </HydratedButton>
          ) : null}
        </div>
      </section>

      {ask.state === "ready" ? (
        <ConfirmDialog
          open={asking}
          onClose={() => {
            if (busy === null) setAsking(false);
          }}
          title={askTitle(ask.count)}
          facts={[
            { label: EMAILS_LABEL, value: emailsFact(ask.count, ask.names) },
            ...(ask.notEmailed > 0
              ? [
                  {
                    label: NOT_EMAILED,
                    value: (
                      <>
                        <span className={styles.reason}>{emailsFact(ask.notEmailed)}</span>
                        <Reasons lines={ask.reasons} />
                      </>
                    ),
                  },
                ]
              : []),
          ]}
          confirmLabel={askLabel(ask.count)}
          closeOnConfirm={false}
          busy={busy === "ask"}
          busyLabel={SENDING}
          problem={problem}
          onConfirm={(_reason, close) => void sendAsks(close)}
        />
      ) : null}
    </div>
  );
}
