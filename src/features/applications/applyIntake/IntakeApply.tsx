"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_AVAILABILITY_GRID } from "@/lib/admissions/availability";
import { columnsToMask, maskToColumns, type DayColumns } from "@/features/admissions/availabilityModel";
import AccessRequirementsBox from "@/features/applications/apply/AccessRequirementsBox";
import AvailabilityStep from "@/features/applications/apply/AvailabilityStep";
import RankList from "@/features/applications/apply/RankList";
import { useAccessRequirements } from "@/features/applications/apply/useAccessRequirements";
import { BackIcon, CloseIcon, SendIcon, TickIcon } from "@/features/applications/apply/icons";
import LinkedText from "@/features/applications/kit/LinkedText";
import kit from "@/features/applications/kit/kit.module.css";
import { useHydrated } from "@/hooks/useHydrated";
import { own } from "@/lib/applications/keys";
import type { AnswerValue } from "@/lib/applications/intakes/apply/model";
import { computeProgress, type Problem } from "@/lib/applications/intakes/apply/progress";
import { questionProblem } from "@/lib/applications/intakes/apply/answers";
import type { ApplyProps, QuestionProps, SectionProps } from "@/lib/applications/intakes/apply/props";
import type { FormQuestion } from "@/lib/applications/intakes/formModel";
import { base, rankRequest, sendRequest } from "./client";
import QuestionField from "./QuestionField";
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
        const kept = own(props.saved, question.id);
        if (kept !== undefined) out[set.id][question.id] = kept;
      }
    }
    for (const set of [...props.own, ...(props.timeSection ? [props.timeSection] : [])]) {
      out[set.id] = { ...(own(props.answers, set.id) ?? {}) };
    }
    return out;
  });
  const [days, setDays] = useState(props.usual);
  const columns = useMemo(() => columnsOf(days), [days]);
  const [order, setOrder] = useState(props.ranking.items.map((item) => item.intakeId));
  const [ranked, setRanked] = useState(props.ranking.ranked);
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
    const saved: Record<string, { value: AnswerValue }> = {};
    for (const set of props.shared) {
      for (const question of set.questions) {
        const value = values[set.id]?.[question.id];
        if (value !== undefined) saved[question.id] = { value };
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
      saved,
      week: days,
      needsRanking: props.ranking.needed,
      ranked,
    });
  }, [values, days, ranked, props]);

  const steps = progress.steps;
  const secondSummary = !props.started && props.ranking.needed && props.otherCourses.length > 0;
  const firstTodo = steps.find((step) => step.kind !== "about" && step.kind !== "check" && !step.done);
  const [at, setAt] = useState<string>(() => (secondSummary ? "summary" : (firstTodo?.id ?? "check")));
  const [question, setQuestion] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Problem[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);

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

  const goTo = useCallback(
    (id: string, last = false) => {
      void saver.flush(false, true);
      setAt(id);
      setQuestion(last ? 9999 : 0);
      setSectionsOpen(false);
      setTimeout(() => heading.current?.focus(), 0);
      if (typeof window !== "undefined") window.scrollTo({ top: 0 });
    },
    [saver],
  );

  const change = (set: SectionProps, questionId: string, value: AnswerValue | null) => {
    setValues((now2) => ({ ...now2, [set.id]: { ...now2[set.id], [questionId]: value === null ? undefined : value } }));
    saver.changed(set.id, questionId, value);
  };

  const paint = (next: DayColumns) => {
    const nextDays = columnsToMask(next, GRID).days;
    setDays(nextDays);
    saver.weekChanged(nextDays);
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

  async function send() {
    setAttempted(true);
    setSendError(null);
    setSending(true);
    const saved = await saver.flush(false, true);
    if (!saved) {
      setSending(false);
      setSendError("We could not save your latest changes, so nothing was sent. Try again in a moment.");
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
    const message = questionProblem(
      { id: q.id, text: "", help: "", type: q.type, options: q.options, minWords: q.minWords, maxWords: q.maxWords, required: q.required, scored: false },
      value,
    );
    // A blank required answer is shown only once somebody has tried to send.
    return message && (attempted || (value !== undefined && message !== "This question needs an answer.")) ? message : null;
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
            {shared && own(props.savedOn, q.id) !== undefined && values[set.id]?.[q.id] !== undefined ? (
              <span className={`${kit.mono} ${styles.savedOn}`}>{W.savedAnswerLine(own(props.savedOn, q.id) ?? null)}</span>
            ) : null}
          </div>
        ))}
      </div>
    );
  };

  const stateOf = (index: number): "current" | "done" | "fix" | "todo" => {
    const each = steps[index];
    if (each.id === at) return "current";
    if (each.kind === "check") return "todo";
    if (issues.some((issue) => issue.setId === each.setId && each.setId !== null) && !each.done) return "fix";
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
    body = (
      <div className={form.body}>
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
        {!ranked ? (
          <button type="button" className={form.ghost} onClick={() => void reorder(order)} disabled={!hydrated}>
            {W.RANK_KEEP}
          </button>
        ) : null}
        {rankNote ? <p role={rankNote.ok ? "status" : "alert"} className={rankNote.ok ? form.help : form.error}>{rankNote.text}</p> : null}
      </div>
    );
  } else if (current?.kind === "check") {
    title = W.STEP_NAMES.check;
    lede = W.CHECK_LEDE;
    body = (
      <div className={form.body}>
        {props.hold ? (
          <div className={form.notice} data-tone="warn">
            <p><strong>{W.HOLD_TITLE}</strong></p>
            <p>{W.holdBody(props.hold)}</p>
          </div>
        ) : null}
        <ul className={styles.checkList}>
          {steps.filter((s) => s.kind !== "check").map((s) => {
            const state = s.problems.length > 0 ? "fix" : s.done ? "done" : "todo";
            return (
              <li key={s.id} className={styles.checkRow} data-state={state}>
                <span className={styles.checkName}>{nameOf(s.id)}</span>
                <span className={styles.checkState}>
                  {state === "done" ? W.stateLabel.done : state === "fix" ? s.problems[0]?.message ?? W.stateLabel.fix : s.kind === "time" ? W.NO_TIMES : W.stateLabel.optional}
                </span>
                <button type="button" className={form.textLink} onClick={() => goTo(s.id)}>{W.CHANGE}</button>
              </li>
            );
          })}
        </ul>
        <AccessRequirementsBox access={access} />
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
  const percent = Math.round(((Math.max(stepAt, 0) + 1) / steps.length) * 100);
  const done = progress.doneCount;
  const stateWord = saver.state.kind === "saved" ? "saved" : saver.state.kind === "failed" ? "not saved" : saver.state.kind === "saving" ? "saving" : "not saved yet";
  const nextLabel = (
    <>
      <span className={styles.phoneOnly}>{more ? W.NEXT_QUESTION : "Continue"}</span>
      <span className={styles.laptopOnly}>{W.SAVE_AND_CONTINUE}</span>
    </>
  );

  const primary = (className: string) =>
    isLast ? (
      <button type="button" className={`${kit.primary} ${className}`} onClick={() => void send()} disabled={!hydrated || sending}>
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
            <button type="button" className={styles.sectionsButton} onClick={() => setSectionsOpen((open) => !open)} aria-expanded={sectionsOpen}>
              {W.SECTIONS_BUTTON}
            </button>
          </div>
        </header>
        <div role="progressbar" aria-label={`Step ${stepAt + 1} of ${steps.length}`} aria-valuenow={Math.max(stepAt, 0) + 1} aria-valuemin={1} aria-valuemax={steps.length} className={form.progress}>
          <div className={form.progressFill} style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className={form.columns}>
        <aside className={`${form.aside} ${styles.aside}`} data-open={sectionsOpen ? "true" : "false"}>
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
                      <span className={form.sectionMark}>{state === "done" ? <TickIcon size={14} strokeWidth={2.8} /> : index + 1}</span>
                      <span className={styles.sectionText}>
                        <span>{nameOf(each.id)}</span>
                        {subOf(each.id) ? <span className={styles.sectionSub}>{subOf(each.id)}</span> : null}
                      </span>
                      {state === "done" ? <span className="visually-hidden">, done</span> : null}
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
        </aside>

        <div className={form.main}>
          <div className={form.stepRow}>
            <span className={`${kit.mono} ${form.stepLine}`}>
              <span className={styles.laptopOnly}>{W.applyingFor(props.course, props.term)}</span>
              <span className={styles.phoneOnly}>{W.PHONE_LINE(Math.max(stepAt, 0) + 1, steps.length, name, stateWord)}</span>
            </span>
            <span className={form.desktopStatus}>
              <SaveLine state={saver.state} now={now} />
            </span>
          </div>
          <h1 ref={heading} tabIndex={-1} className={form.heading}>
            {title}
          </h1>
          {lede ? <p className={form.lede}>{lede}</p> : null}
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
          {questions > 0 && here > 0 ? (
            <button type="button" className={form.finishLater} onClick={() => setQuestion(here - 1)}>{W.BACK}</button>
          ) : (
            <Link href="/dashboard" className={form.finishLater}>{W.FINISH_LATER}</Link>
          )}
          {primary(form.continue)}
        </div>
      </div>
    </div>
  );
}

function asQuestion(q: QuestionProps): FormQuestion {
  return { id: q.id, text: "", help: q.help, type: q.type, options: q.options, minWords: q.minWords, maxWords: q.maxWords, required: q.required, scored: false };
}
