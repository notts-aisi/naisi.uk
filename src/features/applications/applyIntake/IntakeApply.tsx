"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_AVAILABILITY_GRID } from "@/lib/admissions/availability";
import { columnsToMask, maskToColumns, type DayColumns } from "@/features/admissions/availabilityModel";
import AccessRequirementsBox from "@/features/applications/apply/AccessRequirementsBox";
import AvailabilityStep from "@/features/applications/apply/AvailabilityStep";
import RankList from "@/features/applications/apply/RankList";
import { ACCESS_NOT_SAVED_SO_NOT_SENT, useAccessRequirements } from "@/features/applications/apply/useAccessRequirements";
import { BackIcon, CloseIcon, SendIcon, TickIcon } from "@/features/applications/apply/icons";
import { CampusQuestions } from "@/features/courses/CampusChoice";
import LinkedText from "@/features/applications/kit/LinkedText";
import kit from "@/features/applications/kit/kit.module.css";
import { useHydrated } from "@/hooks/useHydrated";
import { own } from "@/lib/applications/keys";
import type { AnswerValue } from "@/lib/applications/intakes/apply/model";
import { MAIN_CAMPUS_ID, computeProgress, type Problem } from "@/lib/applications/intakes/apply/progress";
import { campusAutosaveOfForm, campusFormOf, campusSaveOnSend, formSaid, type CampusForm } from "@/lib/courses/campusForm";
import { WEEK_FOR_TICKED_CAMPUSES } from "@/lib/courses/campusWords";
import { linkProblem, problemToShow } from "@/lib/applications/intakes/apply/answers";
import { CERTIFICATE_RULE_COMES_WITH_OFFER } from "@/lib/applications/intakes/certificateRuleWords";
import { formatSiteDate } from "@/lib/datetime/siteTime";
import type { ApplyProps, QuestionProps, SectionProps } from "@/lib/applications/intakes/apply/props";
import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { base, rankRequest, sendRequest } from "./client";
import ConfirmEmailButton from "./ConfirmEmailButton";
import QuestionField from "./QuestionField";
import { whatStopsASend } from "./sendGate";
import { useApplySaver, type SaverState } from "./useApplySaver";
import * as W from "./words";
import form from "@/features/applications/apply/form.module.css";
import styles from "./intakeApply.module.css";

/**
 * Applying to one course of a term: the whole screen.
 *
 * It takes FIELDS (`ApplyProps`), never a document, and every one of them was
 * worked out on the server from the stored term, so a stale public page never
 * decides what is asked. The sections are the term's shared ones (answered
 * once and kept on the person), this course's own, the time step, the order
 * when there is a second application, and Check and send.
 *
 * ## One markup, two layouts
 *
 * The laptop draws every question of a section; a phone draws one at a time,
 * with Back and "Next question", a line saying where the person is, and a
 * Sections button that opens the list. The stylesheet decides which: the
 * questions are all in the page, and the one not being asked is hidden on a
 * phone only.
 *
 * ## Saving
 *
 * Automatic, a section at a time (`useApplySaver`). The screen says honestly
 * whether it was saved and keeps what was typed when it was not.
 */

type Values = Record<string, Record<string, AnswerValue | undefined>>;

const GRID = DEFAULT_AVAILABILITY_GRID;
const columnsOf = (days: string[]): DayColumns => maskToColumns({ ...GRID, days }, GRID);

function useNow(every: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(tick);
  }, [every]);
  return now;
}

function SaveLine({ state, now }: { state: SaverState; now: number }) {
  if (state.kind === "saving") return <span role="status" className={form.status}>{W.SAVE_WORDS.saving}</span>;
  if (state.kind === "failed") return <span role="status" className={form.status} data-tone="bad">{W.SAVE_WORDS.failed}</span>;
  if (state.kind === "saved") {
    return (
      <span role="status" className={form.status} data-tone="ok">
        <TickIcon />
        {W.savedAgo(Math.max(0, Math.round((now - state.at) / 1000)))}
      </span>
    );
  }
  return <span role="status" className={form.status} />;
}

export default function IntakeApply(props: ApplyProps) {
  const router = useRouter();
  const hydrated = useHydrated();
  const now = useNow(5000);

  const allSets: SectionProps[] = useMemo(
    () => [...props.shared, ...props.own, ...(props.timeSection ? [props.timeSection] : [])],
    [props.shared, props.own, props.timeSection],
  );
  const [values, setValues] = useState<Values>(() => {
    const out: Values = {};
    for (const set of props.shared) {
      out[set.id] = {};
      for (const question of set.questions) {
        const kept = own(props.keptAnswers, question.id);
        if (kept !== undefined) out[set.id][question.id] = kept;
      }
    }
    for (const set of [...props.own, ...(props.timeSection ? [props.timeSection] : [])]) {
      out[set.id] = { ...(own(props.answers, set.id) ?? {}) };
    }
    return out;
  });
  const [days, setDays] = useState(props.usual);
  // The main campus and where else they can get to, saved whenever the person changes any of them. A list still
  // showing its default is not saved until it is touched or the application is sent (`campusAutosaveOfForm`), so
  // the weekend default follows the main campus on a first visit and after a reload alike.
  const [campuses, setCampuses] = useState<CampusForm>(() => campusFormOf(props));
  const mainCampus = campuses.mainCampus;
  const columns = useMemo(() => columnsOf(days), [days]);
  const [order, setOrder] = useState(props.ranking.items.map((item) => item.intakeId));
  const [ranked, setRanked] = useState(props.ranking.ranked);
  const [editedToday, setEditedToday] = useState<ReadonlySet<string>>(new Set());
  const [rankNote, setRankNote] = useState<{ ok: boolean; text: string } | null>(null);

  const saver = useApplySaver({
    termId: props.termId,
    intakeId: props.intakeId,
    started: props.started,
  });

  const access = useAccessRequirements({
    roundId: props.termId,
    endpoint: `${base(props.termId, props.intakeId)}/access-requirements`,
    enabled: true,
    saveDraftFirst: () => saver.flush(false, true),
  });

  const progress = useMemo(() => {
    const heldShared: Record<string, { value: AnswerValue }> = {};
    for (const set of props.shared) {
      for (const question of set.questions) {
        const value = values[set.id]?.[question.id];
        if (value !== undefined) heldShared[question.id] = { value };
      }
    }
    const answers: Record<string, Record<string, AnswerValue>> = {};
    for (const set of [...props.own, ...(props.timeSection ? [props.timeSection] : [])]) {
      answers[set.id] = Object.fromEntries(Object.entries(values[set.id] ?? {}).filter((pair): pair is [string, AnswerValue] => pair[1] !== undefined));
    }
    return computeProgress({
      sections: {
        shared: props.shared.map((set) => ({ id: set.id, termId: "", scope: { kind: "shared" as const }, label: set.label, intro: set.intro, timeQuestion: false, createdAt: null, updatedAt: null, questions: set.questions.map(asQuestion) })),
        own: props.own.map((set) => ({ id: set.id, termId: "", scope: { kind: "intake" as const, intakeId: props.intakeId }, label: set.label, intro: set.intro, timeQuestion: false, createdAt: null, updatedAt: null, questions: set.questions.map(asQuestion) })),
        timeSet: props.timeSection
          ? { id: props.timeSection.id, termId: "", scope: { kind: "intake" as const, intakeId: props.intakeId }, label: props.timeSection.label, intro: props.timeSection.intro, timeQuestion: true, createdAt: null, updatedAt: null, questions: props.timeSection.questions.map(asQuestion) }
          : null,
        grid: props.grid
          ? { setId: props.grid.setId, question: { id: props.grid.questionId, text: "", help: "", type: "grid", options: [], minWords: null, maxWords: null, required: props.grid.required, scored: false } }
          : null,
      },
      answers,
      sharedHeld: heldShared,
      week: days,
      mainCampus,
      needsRanking: props.ranking.needed,
      ranked,
    });
  }, [values, days, mainCampus, ranked, props]);

  const steps = progress.steps;
  const secondSummary = !props.started && props.ranking.needed && props.otherCourses.length > 0;
  const firstTodo = steps.find((step) => step.kind !== "about" && step.kind !== "check" && !step.done);
  const [at, setAt] = useState<string>(() => (secondSummary ? "summary" : (firstTodo?.id ?? "check")));
  // The screen the page opened on. The certificate's rule is said there, under its lede, and on Check and send: so it
  // is read at least once whatever the length of the form, and once when the page opens on Check and send.
  const [openedOn] = useState(at);
  // Whether the time step, and with it the campus ticks, has been on the screen in this visit: a tick never shown
  // is no answer, so a send stores the ticks only once they have been seen.
  const [timeSeen, setTimeSeen] = useState(() => steps.find((each) => each.id === at)?.kind === "time");
  const [question, setQuestion] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Problem[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const sectionsButton = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLElement>(null);

  const stepAt = steps.findIndex((step) => step.id === at);
  const step = stepAt >= 0 ? steps[stepAt] : null;
  const setOf = (id: string | null) => (id ? allSets.find((set) => set.id === id) ?? null : null);

  const nameOf = useCallback(
    (id: string) => {
      const each = steps.find((s) => s.id === id);
      if (!each) return "";
      if (each.kind === "about") return W.STEP_NAMES.about;
      if (each.kind === "time") return W.STEP_NAMES.time;
      if (each.kind === "rank") return W.STEP_NAMES.rank;
      if (each.kind === "check") return W.STEP_NAMES.check;
      return setOf(each.setId)?.label || "Questions";
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [steps, allSets],
  );
  const subOf = (id: string) => {
    const each = steps.find((s) => s.id === id);
    if (!each) return "";
    switch (each.kind) {
      case "about": return W.STEP_SUBS.about;
      case "shared": return props.filledShared.includes(each.setId ?? "") ? W.STEP_SUBS.sharedKept : W.STEP_SUBS.shared;
      case "own": return each.counts ? W.ownSub(each.counts.answered, each.counts.total) : W.STEP_SUBS.own;
      case "time": return days.some((d) => /[1-9a-f]/i.test(d)) ? W.STEP_SUBS.timeKept : W.STEP_SUBS.time;
      case "rank": return W.STEP_SUBS.rank;
      default: return W.STEP_SUBS.check;
    }
  };

  // Leaving "Your choices" saves the order as it is shown, its default included, so a person who is happy
  // with it never has to find a button. The order is also saved on every move.
  const leavingRank = at === "rank" && !ranked;
  const goTo = (id: string, last = false) => {
    void saver.flush(false, true);
    if (leavingRank && id !== "rank") void reorder(order);
    if (steps.find((each) => each.id === id)?.kind === "time") setTimeSeen(true);
    setAt(id);
    setQuestion(last ? 9999 : 0);
    closeSections(false);
    setTimeout(() => heading.current?.focus(), 0);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  };

  /** Closes the phone's list of sections; focus goes back to the button that opened it unless a move is taking it elsewhere. */
  function closeSections(refocus: boolean) {
    setSectionsOpen(false);
    if (refocus) setTimeout(() => sectionsButton.current?.focus(), 0);
  }

  useEffect(() => {
    if (!sectionsOpen) return;
    const first = sheet.current?.querySelector<HTMLElement>('[aria-current="step"]') ?? sheet.current?.querySelector<HTMLElement>("button");
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSectionsOpen(false);
        setTimeout(() => sectionsButton.current?.focus(), 0);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sectionsOpen]);

  const change = (set: SectionProps, questionId: string, value: AnswerValue | null) => {
    setValues((now2) => ({ ...now2, [set.id]: { ...now2[set.id], [questionId]: value === null ? undefined : value } }));
    // A link that is not a link yet (half typed) is not saved: the server keeps only what passes the site's
    // link rule, so saving it would only say "not saved". It is saved the moment it is one, or empty.
    const asked = set.questions.find((each) => each.id === questionId);
    const halfTyped = asked?.type === "link" && typeof value === "string" && value.trim() !== "" && linkProblem(asked, value.trim()) !== null;
    if (!halfTyped) saver.changed(set.id, questionId, value);
    setEditedToday((now2) => new Set(now2).add(questionId));
  };

  const paint = (next: DayColumns) => {
    const nextDays = columnsToMask(next, GRID).days;
    setDays(nextDays);
    saver.weekChanged(nextDays);
  };

  const changeCampuses = (next: CampusForm) => {
    setCampuses(next);
    // Nothing is saved without a main campus: ticks made before one is chosen go with it.
    const save = campusAutosaveOfForm(next);
    if (save) saver.campusChanged(save);
  };

  async function reorder(ids: string[]) {
    setOrder(ids);
    setRankNote(null);
    const started = await saver.flush(false, true);
    if (!started) {
      setRankNote({ ok: false, text: "Your application couldn’t be saved yet, so the order isn’t saved either." });
      return;
    }
    const result = await rankRequest(props.termId, props.intakeId, ids);
    if (result.ok) {
      setRanked(true);
      setRankNote({ ok: true, text: W.RANK_KEPT });
    } else setRankNote({ ok: false, text: result.error });
  }

  /** The step a problem belongs to, so each thing missing on Check and send is a link to it. */
  const stepOfProblem = (problem: Problem): string | null => {
    const owner = steps.find((each) => each.problems.includes(problem));
    return owner ? owner.id : null;
  };

  async function send() {
    setAttempted(true);
    setSendError(null);
    setSending(true);
    // A tick shown by default is an answer once the person sends: what is ticked now is what is stored, both lists
    // as said. Only once the time step has been on the screen: a tick never shown is no answer.
    const ticked = campusSaveOnSend(campuses, timeSeen);
    if (ticked) {
      saver.campusChanged(ticked);
      setCampuses(formSaid(campuses));
    }
    // The answers, then what is in the access-requirements box: nothing is sent unless both are held.
    const stopped = await whatStopsASend({
      flush: () => saver.flush(false, true),
      failure: () => saver.failure(),
      settleAccess: () => access.settle(),
      accessNotSaved: ACCESS_NOT_SAVED_SO_NOT_SENT,
    });
    if (stopped !== null) {
      setSending(false);
      setSendError(stopped);
      return;
    }
    const result = await sendRequest(props.termId, props.intakeId);
    if (result.ok) {
      router.push(result.body.href);
      router.refresh();
      return;
    }
    setSending(false);
    setSendError(result.error);
    setIssues(result.issues ?? []);
  }

  const problemFor = (setId: string, questionId: string, value: AnswerValue | undefined) => {
    const set = setOf(setId);
    const q = set?.questions.find((each) => each.id === questionId);
    if (!q) return null;
    return problemToShow(asQuestion(q), value, attempted);
  };

  const sectionView = (set: SectionProps, shared: boolean) => {
    const here = Math.min(question, set.questions.length - 1);
    return (
      <div className={form.body}>
        {shared && props.filledShared.includes(set.id) ? (
          <div className={styles.savedNotice}>
            <TickIcon />
            <p>
              <strong>{W.SAVED_NOTICE_TITLE}</strong> {W.SAVED_NOTICE_BODY}
            </p>
          </div>
        ) : null}
        {!shared ? <span className={`${kit.mono} ${styles.courseOnly}`}>{W.THIS_COURSE_ONLY}</span> : null}
        {set.questions.map((q, index) => (
          <div key={q.id} className={styles.question} data-here={index === here ? "true" : "false"}>
            <QuestionField
              question={q}
              value={values[set.id]?.[q.id]}
              problem={problemFor(set.id, q.id, values[set.id]?.[q.id])}
              onChange={(value) => change(set, q.id, value)}
              number={set.questions.length > 1 && !shared ? index + 1 : undefined}
            />
            {shared && values[set.id]?.[q.id] !== undefined && (editedToday.has(q.id) || own(props.savedOn, q.id) !== undefined) ? (
              <span className={`${kit.mono} ${styles.savedOn}`}>
                {W.savedAnswerLine(editedToday.has(q.id) ? formatSiteDate(new Date(), { day: "numeric", month: "short", year: "numeric" }) : (own(props.savedOn, q.id) ?? null))}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  const stateOf = (index: number): "current" | "done" | "fix" | "todo" | "optional" => {
    const each = steps[index];
    if (each.id === at) return "current";
    if (each.kind === "check") return "todo";
    if (issues.some((issue) => issue.setId === each.setId && each.setId !== null) && !each.done) return "fix";
    if (each.optional) return "optional";
    return each.done ? "done" : "todo";
  };

  // ------------------------------------------------------------------
  // The body of the current step
  // ------------------------------------------------------------------
  let body: ReactNode = null;
  let title = "";
  let lede: ReactNode = null;
  const current = step;

  if (at === "summary") {
    const filled = steps.filter((s) => s.kind === "shared" && s.done);
    title = W.secondTitle(filled.length);
    lede = W.secondLede(props.otherCourses);
    const firstNew = steps.find((s) => s.kind === "own" || s.kind === "time");
    body = (
      <div className={form.body}>
        <span className={`${kit.mono} ${form.eyebrow}`}>{W.SECOND_EYEBROW}</span>
        <ul className={styles.summary}>
          <li className={styles.summaryRow}>
            <span className={styles.summaryMark}><TickIcon /></span>
            <span>{W.STEP_NAMES.about}</span>
            <span className={styles.summaryNote}>{W.SECOND_FROM_ACCOUNT}</span>
          </li>
          {filled.map((s) => (
            <li key={s.id} className={styles.summaryRow}>
              <span className={styles.summaryMark}><TickIcon /></span>
              <span>{nameOf(s.id)}</span>
              <button type="button" className={form.textLink} onClick={() => goTo(s.id)}>{W.SECOND_REVIEW}</button>
            </li>
          ))}
          {firstNew ? (
            <li className={styles.summaryRow}>
              <span className={styles.summaryMark} data-new="true">{filled.length + 2}</span>
              <span>{nameOf(firstNew.id)}</span>
              <span className={styles.summaryNote}>{W.SECOND_NEW}</span>
            </li>
          ) : null}
        </ul>
        <p className={form.lede}>{W.SECOND_FOOT}</p>
      </div>
    );
  } else if (current?.kind === "about") {
    title = W.STEP_NAMES.about;
    lede = W.ABOUT_LEDE;
    const a = props.about;
    body = (
      <div className={form.body}>
        {props.pending ? <p className={form.lede}>{W.ABOUT_PENDING}</p> : null}
        <dl className={styles.about}>
          {([["Full name", a.fullName], ["Preferred name", a.preferredName], ["University email", a.universityEmail + (a.universityEmailVerified ? " (checked)" : "")], ["Course or area of work", a.subject]] as const)
            .filter(([, v]) => v.trim() !== "")
            .map(([k, v]) => (
              <div key={k} className={styles.aboutRow}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        <Link href="/profile" className={form.textLink} target="_blank" rel="noopener noreferrer">
          Change these on your profile
        </Link>
      </div>
    );
  } else if (current && (current.kind === "shared" || current.kind === "own")) {
    const set = setOf(current.setId);
    if (set) {
      title = set.label;
      lede = set.intro ? <LinkedText text={set.intro} linkClassName={form.inlineLink} /> : null;
      body = sectionView(set, current.kind === "shared");
    }
  } else if (current?.kind === "time") {
    title = W.STEP_NAMES.time;
    lede = W.TIME_LEDE;
    const timeSet = props.timeSection;
    const campusProblem = current.problems.find((problem) => problem.questionId === MAIN_CAMPUS_ID) ?? null;
    body = (
      <div className={form.body}>
        <CampusQuestions
          name="intake-main-campus"
          form={campuses}
          onChange={changeCampuses}
          error={attempted && campusProblem ? campusProblem.message : null}
          disabled={!hydrated}
        />
        <p className={form.help}>{WEEK_FOR_TICKED_CAMPUSES}</p>
        <AvailabilityStep grid={GRID} columns={columns} onChange={paint} />
        <p className={form.help}>{W.TIME_SAVED_ON_ACCOUNT}</p>
        {timeSet ? sectionView(timeSet, false) : null}
      </div>
    );
  } else if (current?.kind === "rank") {
    title = W.RANK_TITLE;
    lede = W.RANK_LEDE;
    body = (
      <div className={form.body}>
        <span className={`${kit.mono} ${form.eyebrow}`}>{W.RANK_EYEBROW}</span>
        <RankList
          label="Your order"
          dndId="intake-apply-rank"
          roomy
          items={order.map((id) => {
            const item = props.ranking.items.find((each) => each.intakeId === id)!;
            return { id, name: item.name, fact: W.rankState(item.state, item.sentLabel) };
          })}
          onReorder={(ids) => void reorder(ids)}
        />
        <p className={form.help}>{W.RANK_HELP}</p>
        {rankNote ? <p role={rankNote.ok ? "status" : "alert"} className={rankNote.ok ? form.help : form.error}>{rankNote.text}</p> : null}
      </div>
    );
  } else if (current?.kind === "check") {
    title = W.STEP_NAMES.check;
    lede = W.CHECK_LEDE;
    body = (
      <div className={form.body}>
        {props.keptBack ? (
          <div className={form.notice} data-tone="warn">
            <p>{props.keptBack.address ? W.KEPT_BACK_BEFORE_SENDING : W.KEPT_BACK_BEFORE_SENDING_NO_ADDRESS}</p>
            <div><ConfirmEmailButton target={props.keptBack} /></div>
          </div>
        ) : null}
        <ul className={styles.checkList}>
          {steps.filter((s) => s.kind !== "check").map((s) => {
            const state = s.problems.length > 0 ? "fix" : s.optional ? "optional" : s.done ? "done" : "todo";
            return (
              <li key={s.id} className={styles.checkRow} data-state={state}>
                <span className={styles.checkName}>{nameOf(s.id)}</span>
                <span className={styles.checkState}>
                  {state === "done" ? W.stateLabel.done : state === "fix" ? (s.problems[0]?.message ?? W.stateLabel.fix) : state === "optional" ? W.stateLabel.optional : W.stateLabel.todo}
                </span>
                <button type="button" className={form.textLink} onClick={() => goTo(s.id)}>{W.CHANGE}</button>
              </li>
            );
          })}
        </ul>
        <p className={form.help}>{CERTIFICATE_RULE_COMES_WITH_OFFER}</p>
        <AccessRequirementsBox access={access} />
        {progress.blockers.length > 0 ? (
          <div id="still-needed" className={form.notice} data-tone="warn">
            <p><strong>{W.STILL_NEEDED}</strong></p>
            <ul className={styles.missing}>
              {steps.flatMap((each) =>
                each.problems.map((problem) => (
                  <li key={`${each.id}:${problem.questionId ?? "x"}`}>
                    <button type="button" className={form.textLink} onClick={() => goTo(stepOfProblem(problem) ?? each.id)}>
                      {nameOf(each.id)}: {problem.message}
                    </button>
                  </li>
                )),
              )}
            </ul>
          </div>
        ) : null}
        {sendError ? (
          <div className={form.notice} data-tone="warn" role="alert">
            <p>{sendError}</p>
          </div>
        ) : null}
      </div>
    );
  }

  const isLast = current?.kind === "check";
  const nextStep = stepAt >= 0 ? steps[stepAt + 1] : steps.find((s) => s.kind !== "about");
  const backStep = stepAt > 0 ? steps[stepAt - 1] : null;
  const questions = (current?.kind === "shared" || current?.kind === "own") ? (setOf(current.setId)?.questions.length ?? 0) : current?.kind === "time" && props.timeSection ? props.timeSection.questions.length : 0;
  const here = questions > 0 ? Math.min(question, questions - 1) : 0;
  const more = questions > 0 && here < questions - 1;
  const name = at === "summary" ? W.SECOND_EYEBROW : nameOf(at);
  const done = progress.doneCount;
  const stateWord = saver.state.kind === "saved" ? "saved" : saver.state.kind === "failed" ? "not saved" : saver.state.kind === "saving" ? "saving" : "not saved yet";
  const nextLabel = (
    <>
      <span className={styles.phoneOnly}>{questions > 0 ? W.NEXT_QUESTION : "Continue"}</span>
      <span className={styles.laptopOnly}>{W.SAVE_AND_CONTINUE}</span>
    </>
  );

  const primary = (className: string) =>
    isLast ? (
      <button
        type="button"
        className={`${kit.primary} ${className}`}
        onClick={() => void send()}
        disabled={!hydrated || sending || progress.blockers.length > 0}
        aria-describedby={progress.blockers.length > 0 ? "still-needed" : undefined}
      >
        <span>{sending ? W.SENDING : W.SEND}</span>
        <SendIcon />
      </button>
    ) : (
      <button
        type="button"
        className={`${kit.primary} ${className}`}
        disabled={!hydrated}
        onClick={() => {
          if (at === "summary") return goTo(steps.find((s) => s.kind !== "about" && !s.done)?.id ?? "check");
          if (more && typeof window !== "undefined" && window.matchMedia("(max-width: 48rem)").matches) return setQuestion(here + 1);
          if (nextStep) goTo(nextStep.id);
        }}
      >
        {at === "summary" ? <span>{W.SECOND_GO}</span> : nextLabel}
      </button>
    );

  return (
    <div className={`${form.shell} ${form.takeover}`}>
      <div className={form.topBar}>
        <header className={form.appBar}>
          <div className={form.appBarSide}>
            {backStep ? (
              <button type="button" className={form.iconButton} aria-label={W.BACK} onClick={() => goTo(backStep.id)}>
                <BackIcon />
              </button>
            ) : (
              <Link href={`/courses`} className={form.iconButton} aria-label="Close">
                <CloseIcon />
              </Link>
            )}
          </div>
          <div className={form.appBarTitle}>{props.course}</div>
          <div className={form.appBarSide} data-end="true">
            <button
              ref={sectionsButton}
              type="button"
              className={styles.sectionsButton}
              onClick={() => (sectionsOpen ? closeSections(true) : setSectionsOpen(true))}
              aria-expanded={sectionsOpen}
              aria-controls="intake-sections"
            >
              {W.SECTIONS_BUTTON}
            </button>
          </div>
        </header>
        <div
          role="progressbar"
          aria-label={stepAt >= 0 ? `Step ${stepAt + 1} of ${steps.length}` : W.SECOND_EYEBROW}
          aria-valuenow={stepAt >= 0 ? stepAt + 1 : undefined}
          aria-valuemin={1}
          aria-valuemax={steps.length}
          className={styles.segments}
        >
          {steps.map((each, index) => (
            <span key={each.id} className={styles.segment} data-state={stepAt === index ? "current" : each.done ? "done" : "todo"} />
          ))}
        </div>
      </div>

      <div className={form.columns}>
        <aside id="intake-sections" ref={sheet} className={`${form.aside} ${styles.aside}`} data-open={sectionsOpen ? "true" : "false"}>
          <div className={form.asideHead}>
            <span className={`${kit.mono} ${form.eyebrow}`}>Applying for</span>
            <strong className={styles.applyingFor}>{W.applyingFor(props.course, props.term)}</strong>
            <span className={`${kit.mono} ${form.asideCount}`}>{done} of {progress.totalCount} done</span>
          </div>
          <nav aria-label="Your application">
            <ol className={form.sectionList}>
              {steps.map((each, index) => {
                const state = stateOf(index);
                return (
                  <li key={each.id}>
                    <button type="button" className={`${form.sectionLink} ${styles.sectionButton}`} aria-current={state === "current" ? "step" : undefined} data-state={state} onClick={() => goTo(each.id)}>
                      <span className={form.sectionMark}>{state === "done" || (state === "current" && each.done) ? <TickIcon size={14} strokeWidth={2.8} /> : index + 1}</span>
                      <span className={styles.sectionText}>
                        <span>{nameOf(each.id)}</span>
                        {subOf(each.id) ? <span className={styles.sectionSub}>{subOf(each.id)}</span> : null}
                      </span>
                      {state === "done" || (state === "current" && each.done) ? <span className="visually-hidden">, done</span> : null}
                      {state === "optional" ? <span className="visually-hidden">, optional</span> : null}
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          {props.applyBy ? <p className={`${kit.mono} ${styles.applyBy}`}>{W.applyByLine(props.applyBy)}</p> : null}
          {props.late ? (
            <div className={form.asideCard}>
              <p><strong>{W.LATE_LINE}</strong></p>
              <p>{W.lateNote(props.applyBy)}</p>
            </div>
          ) : null}
          <p className={form.asideHelp}>
            Questions? <a href="mailto:ai-safety@uonsu.com">ai-safety@uonsu.com</a>
          </p>
          <Link href="/dashboard" className={styles.finishLink}>
            {W.FINISH_LATER}
          </Link>
        </aside>

        <div className={form.main}>
          <div className={form.stepRow}>
            <span className={`${kit.mono} ${form.stepLine}`}>
              <span className={styles.laptopOnly}>{W.applyingFor(props.course, props.term)}</span>
              <span className={styles.phoneOnly}>{stepAt >= 0 ? W.PHONE_LINE(stepAt + 1, steps.length, name, stateWord) : name}</span>
            </span>
            <span className={form.desktopStatus}>
              <SaveLine state={saver.state} now={now} />
            </span>
          </div>
          <h1 ref={heading} tabIndex={-1} className={form.heading}>
            {title}
          </h1>
          {lede ? <p className={form.lede}>{lede}</p> : null}
          {at === openedOn && current?.kind !== "check" ? <p className={form.help}>{CERTIFICATE_RULE_COMES_WITH_OFFER}</p> : null}
          {saver.state.kind === "failed" ? (
            <div className={form.notice} data-tone="warn" role="alert">
              <p>
                {saver.state.message} {saver.state.final ? W.NOT_SAVED_FINAL : W.NOT_SAVED_KEEP}
              </p>
            </div>
          ) : null}
          {body}
          <div className={form.desktopNav}>
            {backStep ? (
              <button type="button" className={form.ghost} onClick={() => goTo(backStep.id)} disabled={!hydrated}>
                <BackIcon />
                <span>{W.BACK}</span>
              </button>
            ) : (
              <span className={form.navSpacer} />
            )}
            {primary(form.next)}
          </div>
        </div>
      </div>

      <div className={form.bottomBar}>
        <div className={form.bottomActions}>
          <button
            type="button"
            className={form.finishLater}
            disabled={!hydrated || (!(questions > 0 && here > 0) && !backStep)}
            onClick={() => (questions > 0 && here > 0 ? setQuestion(here - 1) : backStep ? goTo(backStep.id, true) : undefined)}
          >
            {W.BACK}
          </button>
          {primary(form.continue)}
        </div>
      </div>
    </div>
  );
}

function asQuestion(q: QuestionProps): FormQuestion {
  return { id: q.id, text: "", help: q.help, type: q.type, options: q.options, minWords: q.minWords, maxWords: q.maxWords, required: q.required, scored: false };
}
