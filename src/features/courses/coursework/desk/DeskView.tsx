import Link from "next/link";
import type { ReactNode } from "react";
import ProgressBar from "@/components/ui/ProgressBar";
import { DESK_WORDS, feedbackToWords, nothingToReadWords, openLinkWords, otherWeeksWords, ratedWords, reflectionOfWords, savedWords } from "@/lib/courses/coursework/deskWords";
import type { DeskView as DeskModel } from "@/lib/courses/coursework/deskLoad";
import { afterOf, beforeOf, changeCounts, wordChanges, type WordChange } from "@/lib/courses/coursework/reading";
import {
  ADDED,
  CHANGE_LEGEND,
  NOT_TICKED,
  NOW,
  PRIVATE_NOTE,
  TAKEN_OUT,
  TICKED,
  asReadWords,
  changeCountWords,
  tickedWhenWords,
  wordsWords,
} from "@/lib/courses/coursework/words";
import { workKey } from "@/lib/courses/coursework/model";
import { lastRemindedLine } from "@/lib/courses/groupWeekWork/words";
import { PANEL_HINT, PANEL_TITLE } from "@/lib/courses/predictions/words";
import { THE_QUESTION_WHEN_WRITTEN, earlierQuestionWords } from "@/lib/courses/weekEdit/wordsThen";
import { AFTER_ITS_DEADLINE } from "@/lib/courses/weekWork/words";
import { pangramChipWords } from "@/lib/courses/workRatings/words";
import { weekDocId } from "@/lib/firestore/courses";
import { versionBoxes } from "../../feedback/EarlierVersion";
import StaffFeedbackCards from "../../feedback/StaffFeedbackCards";
import EarlierWording from "../../weekBlocks/EarlierWording";
import SessionReportLines from "../../written/SessionReportLines";
import RemindOne from "../RemindOne";
import SealedPredictionRow from "../SealedPredictionRow";
import DeskPanel from "./DeskPanel";
import DeskPeople, { DeskGroupMenu } from "./DeskPeople";
import styles from "./desk.module.css";

/**
 * THE READING VIEW OF ONE PERSON'S WEEK ON A COURSE OF A PER-COURSE TERM
 * (the desk), drawn on the server from what `loadDesk` handed it: who is
 * left on the left (`DeskPeople`), the person's week in large type in the
 * middle (the written answer first, then each task and link box, then the
 * reflections and boxes, then the readings ticked: the answer first on
 * purpose), and on the right the panel (`DeskPanel`) for a reader who acts
 * on the person's work. Nothing here decides who sees what: a reader is
 * handed nothing their gates refuse.
 *
 * A LINK SOMEBODY HANDED IN is drawn as its host and path, and its address
 * is built here, in this file, under the scheme this file writes
 * (`linkOf`), never the stored value as it is.
 *
 * Its own short head: no crest and no tab row; the crumb goes back to the
 * Coursework tab, or to the group.
 */

/**
 * ONE PERSON'S WEEK, as the key of everything here that keeps state (the
 * panel, the list and its sheet, Remind): the router keeps a page's
 * components mounted when only the address's query changes, so another week
 * of the same person (`?week=`) would otherwise draw the week before's boxes
 * and save over, or delete, its feedback.
 */
function recordOf(view: DeskModel["week"]): string {
  return `${view.person.uid} week ${view.weekNumber}`;
}

/** Words as written: one paragraph per line, blank lines dropped. */
function Words({ text }: { text: string }) {
  const lines = text
    .split(/\n+/)
    .map((each) => each.trim())
    .filter(Boolean);
  return (
    <div className={styles.words}>
      {lines.map((each, index) => (
        <p key={index}>{each}</p>
      ))}
    </div>
  );
}

/**
 * A link somebody handed in, as an address this page may draw: `https://`
 * written here, then the parsed host and the rest; null for anything that
 * is not a web address. What is shown is the host and the path.
 */
function linkOf(raw: string): { href: string; shown: string; host: string } | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname) return null;
  const rest = `${url.pathname}${url.search}${url.hash}`;
  return { href: "https://" + url.host + rest, shown: url.host + (url.pathname === "/" ? "" : url.pathname), host: url.hostname.toLowerCase() };
}

function HandedInLink({ label, raw }: { label: string; raw: string }) {
  const link = linkOf(raw);
  if (!link) return null;
  return (
    <div className={styles.linkCard}>
      <span className={styles.linkText}>
        {label && <span className={styles.label}>{label}</span>}
        <span className={styles.linkAddress}>{link.shown}</span>
      </span>
      <a className={styles.open} href={link.href} target="_blank" rel="noopener noreferrer">
        {openLinkWords(link.host)}
      </a>
    </div>
  );
}

function Changes({ changes }: { changes: WordChange[] }) {
  return (
    <p className={styles.meta}>
      {changes.map((change, index) =>
        change.kind === "same" ? (
          <span key={index}>{change.text}</span>
        ) : change.kind === "out" ? (
          <del key={index} className={styles.out}>
            <span className={styles.srOnly}>{`${TAKEN_OUT} `}</span>
            {change.text}
          </del>
        ) : (
          <ins key={index} className={styles.in}>
            <span className={styles.srOnly}>{`${ADDED} `}</span>
            {change.text}
          </ins>
        ),
      )}
    </p>
  );
}

/** What changed since the feedback on the answer, as today's reading view shows it: both versions, struck through and underlined. */
function WhatChanged({ desk }: { desk: DeskModel }) {
  const view = desk.week;
  const answer = view.week.answer;
  const changed = view.changed;
  if (!answer || !changed) return null;
  const earlier = versionBoxes(changed.about.boxes, view.answerBoxes);
  const pairs =
    answer.boxes.length > 0
      ? answer.boxes.map((box, index) => ({ label: box.label, changes: wordChanges(earlier[index]?.text ?? "", box.text) }))
      : [{ label: "", changes: wordChanges(changed.about.text, answer.text) }];
  const counts = pairs.reduce(
    (sum, pair) => {
      const each = changeCounts(pair.changes);
      return { out: sum.out + each.out, in: sum.in + each.in };
    },
    { out: 0, in: 0 },
  );
  return (
    <div>
      <p className={styles.meta}>{changeCountWords(counts)}</p>
      <div className={styles.changed}>
        <section className={styles.version} aria-label={asReadWords(changed.byName)}>
          <p className={styles.boxLabel}>{asReadWords(changed.byName)}</p>
          {pairs.map((pair, index) => (
            <div key={index}>
              {pair.label && <p className={styles.boxLabel}>{pair.label}</p>}
              <Changes changes={beforeOf(pair.changes)} />
            </div>
          ))}
        </section>
        <section className={styles.version} aria-label={NOW}>
          <p className={styles.boxLabel}>{NOW}</p>
          {pairs.map((pair, index) => (
            <div key={index}>
              {pair.label && <p className={styles.boxLabel}>{pair.label}</p>}
              <Changes changes={afterOf(pair.changes)} />
            </div>
          ))}
        </section>
      </div>
      <p className={styles.meta}>{CHANGE_LEGEND}</p>
    </div>
  );
}

function AskedLines({ lines }: { lines: string[] | undefined }) {
  if (!lines || lines.length === 0) return null;
  return (
    <ul className={styles.list2}>
      {lines.map((each, index) => (
        <li key={index} className={styles.meta}>
          {each}
        </li>
      ))}
    </ul>
  );
}

function Middle({ desk }: { desk: DeskModel }) {
  const view = desk.week;
  const { week, person } = view;
  const answer = week.answer;
  const prompts = week.parts.flatMap((part) => part.prompts);
  // The question as it was when the words were written, where it has changed since, as today's reading view says it.
  const earlier = (id: string, words: string) => earlierQuestionWords(view.askedThen[workKey(view.weekNumber, id)], words);
  return (
    <article className={`${styles.card} ${styles.middle}`} aria-labelledby="desk-person">
      <div className={styles.who}>
        <div>
          <h2 id="desk-person" className={styles.name}>
            {person.name}
          </h2>
          {desk.head.groupWith && <p className={styles.meta}>{desk.head.groupWith}</p>}
        </div>
        {desk.head.chip && <span className={desk.head.late ? styles.lateChip : styles.chip}>{desk.head.chip}</span>}
      </div>
      {desk.head.sentLine && <p className={styles.meta}>{desk.head.sentLine}</p>}

      {view.empty ? (
        <div className={styles.piece}>
          <p className={styles.meta}>{nothingToReadWords(person.firstName)}</p>
          {(view.empty.remind !== null || view.empty.lastReminded !== null) && <p className={styles.meta}>{lastRemindedLine(view.empty.lastReminded)}</p>}
          {view.empty.remind && <RemindOne key={recordOf(view)} groupId={view.empty.remind.groupId} weekNumber={view.weekNumber} uid={person.uid} firstName={person.firstName} />}
        </div>
      ) : (
        <>
          {answer && answer.words > 0 && (
            <section className={styles.piece} aria-labelledby="desk-answer">
              <p className={styles.pieceHead}>
                <span id="desk-answer">{DESK_WORDS.writtenAnswer}</span>
                <span>
                  {wordsWords(answer.words)}
                  {answer.sentLateMs === null && view.afterDeadline && <span className={styles.lateChip}>{AFTER_ITS_DEADLINE}</span>}
                </span>
              </p>
              <p className={styles.question}>{answer.prompt}</p>
              <EarlierWording label={THE_QUESTION_WHEN_WRITTEN} words={earlier(answer.id, answer.prompt)} />
              {view.changed ? (
                <WhatChanged desk={desk} />
              ) : answer.boxes.length > 0 ? (
                answer.boxes.map((box, index) => (
                  <div key={index}>
                    <p className={styles.boxLabel}>{box.label}</p>
                    <Words text={box.text} />
                  </div>
                ))
              ) : (
                <Words text={answer.text} />
              )}
              <AskedLines lines={desk.asked[answer.id]} />
            </section>
          )}

          {desk.tasks.map((task) => (
            <section key={task.id} className={styles.piece} aria-label={task.heading}>
              <p className={styles.pieceHead}>
                <span>{task.heading}</span>
                <span>{task.done ?? task.state}</span>
              </p>
              {task.question && <p className={styles.question}>{task.question}</p>}
              {task.text && <Words text={task.text} />}
              {task.link && <HandedInLink label={task.link.label} raw={task.link.url} />}
              <AskedLines lines={desk.asked[task.id]} />
            </section>
          ))}

          {desk.linkBoxes.map((box) => (
            <section key={box.id} className={styles.piece} aria-label={box.label}>
              <p className={styles.pieceHead}>
                <span>{box.label}</span>
                <span>{box.state}</span>
              </p>
              {box.hint && <p className={styles.question}>{box.hint}</p>}
              {box.url && <HandedInLink label="" raw={box.url} />}
              <AskedLines lines={desk.asked[box.id]} />
            </section>
          ))}

          {prompts.map((prompt, index) =>
            prompt.answer ? (
              <section key={prompt.id} className={styles.piece} aria-label={reflectionOfWords(index + 1, prompts.length)}>
                <p className={styles.pieceHead}>
                  <span>{reflectionOfWords(index + 1, prompts.length)}</span>
                  {prompt.answer.at && <span>{savedWords(prompt.answer.at)}</span>}
                </p>
                <p className={styles.question}>{prompt.text}</p>
                <EarlierWording label={THE_QUESTION_WHEN_WRITTEN} words={earlier(prompt.id, prompt.text)} />
                <Words text={prompt.answer.text} />
              </section>
            ) : null,
          )}

          {(week.boxes ?? []).map((box) =>
            box.text ? (
              <section key={box.id} className={styles.piece} aria-label={box.heading}>
                <p className={styles.pieceHead}>
                  <span>{box.heading}</span>
                  {box.at && <span>{savedWords(box.at)}</span>}
                </p>
                {box.label && <p className={styles.question}>{box.label}</p>}
                <Words text={box.text} />
              </section>
            ) : null,
          )}

          {week.sources.length > 0 && (
            <section className={styles.piece} aria-labelledby="desk-readings">
              <p className={styles.pieceHead}>
                <span id="desk-readings">{DESK_WORDS.readings}</span>
              </p>
              <ul className={styles.list2}>
                {week.sources.map((source) => {
                  const tick = view.ticks[source.id];
                  return (
                    <li key={source.id}>
                      <span className={styles.label}>{source.title}</span>{" "}
                      <span className={styles.meta}>{source.ticked ? (tick?.at ? tickedWhenWords(tick.at) : TICKED) : NOT_TICKED}</span>
                      {view.notesShown && source.note && (
                        <p className={styles.meta}>
                          <span className={styles.label}>{PRIVATE_NOTE}</span> {source.note}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {desk.otherWeeks.length > 0 && (
        <nav className={styles.weeks} aria-label={otherWeeksWords(person.firstName)}>
          <span className={styles.meta}>{otherWeeksWords(person.firstName)}</span>
          <span className={styles.weekLinks}>
            {desk.otherWeeks.map((other) => (
              <Link key={other.href} href={other.href} className={styles.weekLink}>
                {other.label}
              </Link>
            ))}
          </span>
        </nav>
      )}
    </article>
  );
}

export default function DeskView({ desk, beside = null }: { desk: DeskModel; beside?: ReactNode }) {
  const view = desk.week;
  const { nav } = view;
  const panel = desk.panel;
  const record = recordOf(view);
  const others = view.team ? view.team.said.filter((row) => !row.mine) : [];
  const teamSaid =
    others.length > 0 ? (
      <div className={styles.field}>
        <p className={styles.label}>{DESK_WORDS.teamSaid}</p>
        <ul className={styles.list2}>
          {others.map((row) => (
            <li key={row.raterUid}>
              <span className={styles.label}>{`${row.name || "NAISI member"} · ${ratedWords(row.rating)}`}</span>
              {row.comment && <p className={styles.meta}>{row.comment}</p>}
            </li>
          ))}
        </ul>
      </div>
    ) : null;
  const report =
    panel && (view.reportLines || (panel.notes && panel.notes.length > 0)) ? (
      <details className={styles.fold}>
        <summary>{panel.reportTitle}</summary>
        {view.reportLines && <SessionReportLines view={view.reportLines} firstName={view.person.firstName} />}
        {panel.notes && panel.notes.length > 0 && (
          <div className={styles.field}>
            <p className={styles.label}>{DESK_WORDS.facilitatorsNotes}</p>
            <ul className={styles.list2}>
              {panel.notes.map((each, index) => (
                <li key={index}>
                  <span className={styles.meta}>{each.line}</span>
                  {each.note && <p className={styles.meta}>{each.note}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </details>
    ) : null;
  // The feedback already given on the piece the box is about (others', and the reader's own once emailed), as today's reading view draws it.
  const givenCards = !panel?.feedback ? [] : panel.feedback.on.kind === "writtenAnswer" ? (view.answerFeedback?.cards ?? []) : (view.week.feedback?.cards ?? []);
  const given =
    givenCards.length > 0 ? (
      <StaffFeedbackCards
        key={record}
        cards={givenCards}
        runId={view.runId}
        firstName={view.person.firstName}
        weekNumber={view.weekNumber}
        programme={view.programmeName}
        answerBoxes={panel?.feedback?.on.kind === "writtenAnswer" ? view.answerBoxes : []}
      />
    ) : null;
  // An admin's alone: the person's sealed prediction, as today's reading view draws it.
  const prediction = view.prediction ? (
    <section className={styles.field} aria-labelledby="desk-prediction">
      <p id="desk-prediction" className={styles.label}>
        {PANEL_TITLE}
      </p>
      <p className={styles.hint}>{PANEL_HINT}</p>
      <SealedPredictionRow runId={view.prediction.runId} uid={view.prediction.uid} name={view.prediction.name} />
    </section>
  ) : null;
  const checks =
    panel?.checks ? (
      <details className={styles.fold}>
        <summary>{DESK_WORDS.checks}</summary>
        {view.pangram && <p className={styles.meta}>{pangramChipWords(view.pangram)}</p>}
        {view.draftGrade && (
          <>
            <p className={styles.label}>{view.draftGrade.grade}</p>
            <p className={styles.meta}>{view.draftGrade.line}</p>
          </>
        )}
        {view.draftGradeWaits && <p className={styles.meta}>{view.draftGradeWaits}</p>}
      </details>
    ) : null;

  return (
    <div className={styles.desk}>
      <p className={styles.crumbs}>
        <Link href={nav.crumb.href} className={styles.crumb}>
          {nav.crumb.label}
        </Link>
        <span aria-hidden="true">›</span>
        <span>{`Week ${view.weekNumber}`}</span>
      </p>
      <h1 className={styles.title}>{view.week.title || `Week ${view.weekNumber}`}</h1>
      <div className={styles.bar}>
        <nav className={styles.switch} aria-label={`${DESK_WORDS.byPerson}, ${DESK_WORDS.byQuestion}`}>
          <span className={styles.switchLink} aria-current="page">
            {DESK_WORDS.byPerson}
          </span>
          {view.questionHref && (
            <Link href={view.questionHref} className={styles.switchLink}>
              {DESK_WORDS.byQuestion}
            </Link>
          )}
        </nav>
        {desk.menu && <DeskGroupMenu chosen={desk.menu.chosen} options={desk.menu.options} />}
        <div className={styles.progress}>
          <ProgressBar value={desk.progress.read} max={Math.max(desk.progress.of, 1)} ariaLabel={desk.progress.line} />
          <span>{desk.progress.line}</span>
        </div>
      </div>

      <div className={`${styles.columns} ${panel ? "" : styles.noPanel}`}>
        <DeskPeople
          key={`people ${record}`}
          sections={desk.list.sections}
          order={DESK_WORDS.order}
          notAnsweredYet={desk.list.notAnsweredYet}
          groupLabel={desk.list.groupLabel}
          left={desk.list.left}
          person={{ name: view.person.name, href: nav.crumb.href }}
          previous={desk.nav.previous}
          next={desk.nav.next}
        />
        <Middle desk={desk} />
        {panel && (
          <DeskPanel
            key={`panel ${record}`}
            runId={view.runId}
            uid={view.person.uid}
            weekId={weekDocId(view.weekNumber)}
            weekNumber={view.weekNumber}
            firstName={view.person.firstName}
            team={panel.team}
            feedback={panel.feedback}
            feedbackTitle={feedbackToWords(view.person.firstName)}
            pointOut={panel.pointOut}
            ask={panel.ask}
            read={panel.read}
            next={desk.nav.next}
            previous={desk.nav.previous}
            everybodyRead={desk.list.everybodyRead}
            byQuestionHref={view.questionHref}
            teamSaid={teamSaid}
            given={given}
            report={report}
            checks={checks}
            prediction={prediction}
          />
        )}
      </div>

      {beside && <aside className={styles.beside}>{beside}</aside>}
    </div>
  );
}
