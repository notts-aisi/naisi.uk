"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import ConfirmFree from "@/features/applications/applyIntake/ConfirmFree";
import QuestionField from "@/features/applications/applyIntake/QuestionField";
import { SaveQueue, type SaverState } from "@/features/applications/applyIntake/saveQueue";
import * as A from "@/features/applications/applyIntake/words";
import type { Done, SaveBody } from "@/features/applications/applyIntake/client";
import { problemToShow } from "@/lib/applications/intakes/apply/answers";
import { own } from "@/lib/applications/keys";
import type { AnswerValue } from "@/lib/applications/intakes/apply/model";
import type { QuestionProps } from "@/lib/applications/intakes/apply/props";
import type { CampusAnswer } from "@/lib/courses/campus";
import * as W from "@/lib/courses/facilitating/applyWords";
import { useHydrated } from "@/hooks/useHydrated";
import styles from "./facilitate.module.css";

/**
 * APPLYING TO FACILITATE ONE COURSE: the questions, then the person's own
 * week and campuses (the free page's own part, `ConfirmFree`, saved through
 * the person's own route), then Send.
 *
 * It takes FIELDS, never a document. Answers save as the person types, by the
 * apply page's own queue (`SaveQueue`), sent to this page's own route. The
 * record is started by the person's first CHANGE (an answer typed or picked),
 * never by a focus, a touch or a scroll; "Yes, this is right" waits for the
 * start before it posts (`beforeConfirm`), so a week confirmed on this page
 * always counts for it, whatever was pressed first. Send asks the server, which refuses with its own
 * sentence (a main campus and a confirmation since starting, each question as
 * it asks); after it the page reloads to read the answers back.
 */

type Props = {
  termId: string;
  intakeId: string;
  questions: QuestionProps[];
  answers: Record<string, AnswerValue>;
  started: boolean;
  usual: string[];
  campuses: CampusAnswer;
  confirmedOn: string | null;
};

const SET = "facilitate";

const base = (termId: string, intakeId: string) =>
  `/api/admissions/forms/${encodeURIComponent(termId)}/intakes/${encodeURIComponent(intakeId)}/facilitate`;

async function request<T>(url: string, method: "PUT" | "POST", body: unknown, keepalive = false): Promise<Done<T>> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
    const parsed = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    if (res.ok) return { ok: true, body: parsed as T };
    return {
      ok: false,
      status: res.status,
      error: typeof parsed.error === "string" && parsed.error ? parsed.error : W.COULD_NOT_SAVE,
      retry: res.status === 429 || res.status >= 500 || parsed.retry === true,
      questionId: typeof parsed.questionId === "string" ? parsed.questionId : undefined,
    };
  } catch {
    return { ok: false, status: 0, error: "We could not reach the site. Check your connection.", retry: true };
  }
}

function SaveLine({ state, now }: { state: SaverState; now: number }) {
  if (state.kind === "saving") return <span role="status" className={styles.saveLine}>{A.SAVE_WORDS.saving}</span>;
  if (state.kind === "failed") return <span role="status" className={styles.saveLine} data-tone="bad">{`${A.SAVE_WORDS.failed}. ${state.message}`}</span>;
  if (state.kind === "saved") return <span role="status" className={styles.saveLine}>{A.savedAgo(Math.max(0, Math.round((now - state.at) / 1000)))}</span>;
  return <span role="status" className={styles.saveLine} />;
}

export default function FacilitateApply(props: Props) {
  const hydrated = useHydrated();
  const [values, setValues] = useState<Record<string, AnswerValue | undefined>>(props.answers);
  const [state, setState] = useState<SaverState>({ kind: "idle" });
  const [attempted, setAttempted] = useState(false);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [line, setLine] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const queue = useRef<SaveQueue | null>(null);
  const url = base(props.termId, props.intakeId);

  if (queue.current === null) {
    queue.current = new SaveQueue({
      termId: props.termId,
      intakeId: props.intakeId,
      started: props.started,
      onState: setState,
      // Only answers and the start go to this page's route: the week and the campuses are saved by the free page's part.
      send: (body: SaveBody, leaving: boolean) =>
        request<{ created: boolean }>(url, "PUT", body.kind === "answers" ? { kind: "answers", answers: body.answers } : { kind: "start" }, leaving),
    });
  }

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 5000);
    const current = queue.current;
    const hide = () => {
      if (document.visibilityState === "hidden") void current?.flush(true);
    };
    const gone = () => void current?.flush(true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", gone);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", gone);
      void current?.dispose();
    };
  }, []);

  /**
   * Before "Yes, this is right" posts: what is waiting is saved and the record
   * started (the queue's own start when nothing is waiting), and only then is
   * the week confirmed, so the confirmation is after the record's start. A
   * start the server refused stops the press with its sentence. Once the
   * record has started, an answer the server refused (still on the screen,
   * with its own sentence) does not stop the week being confirmed: the start
   * is all the confirmation waits for.
   */
  const startBeforeConfirm = useCallback(async (): Promise<string | null> => {
    const saved = (await queue.current?.flush(false, true)) ?? false;
    if (saved || queue.current?.started) return null;
    const refused = queue.current?.failure();
    return refused?.final ? refused.message : A.NOT_SAVED_KEEP;
  }, []);

  function change(questionId: string, value: AnswerValue | null) {
    setValues((all) => ({ ...all, [questionId]: value ?? undefined }));
    setIssues((all) => {
      const next = { ...all };
      delete next[questionId];
      return next;
    });
    queue.current?.changed(SET, questionId, value);
  }

  async function send() {
    if (sending) return;
    setSending(true);
    setAttempted(true);
    setLine(null);
    try {
      const saved = (await queue.current?.flush(false, true)) ?? false;
      if (!saved) {
        const refused = queue.current?.failure();
        setLine(refused?.final ? `${refused.message} ${A.KEPT_ON_SCREEN}` : A.NOT_SAVED_KEEP);
        return;
      }
      const res = await fetch(`${url}/send`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = ((await res.json().catch(() => ({}))) ?? {}) as { error?: string; issues?: { questionId: string; message: string }[] };
      if (res.ok) {
        window.location.reload();
        return;
      }
      if (Array.isArray(data.issues)) setIssues(Object.fromEntries(data.issues.map((issue) => [issue.questionId, issue.message])));
      setLine(data.error ?? W.COULD_NOT_SEND);
    } catch {
      setLine(W.COULD_NOT_SEND);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.box} aria-label={A.YOUR_ANSWERS}>
        {props.questions.map((question, index) => (
          <div key={question.id} className={styles.question}>
            <QuestionField
              question={question}
              value={own(values, question.id)}
              problem={own(issues, question.id) ?? problemToShow({ ...question, text: "", scored: false }, own(values, question.id), attempted)}
              onChange={(value) => change(question.id, value)}
              number={props.questions.length > 1 ? index + 1 : undefined}
            />
          </div>
        ))}
        <SaveLine state={state} now={now} />
      </section>

      <h2 className={styles.weekTitle}>{W.WEEK_TITLE}</h2>
      <ConfirmFree
        usual={props.usual}
        campuses={props.campuses}
        applicationWeek={null}
        placeBy={null}
        confirmedOn={props.confirmedOn}
        beforeConfirm={startBeforeConfirm}
      />

      <div className={styles.foot}>
        {line ? (
          <p className={styles.problem} role="alert">
            {line}
          </p>
        ) : null}
        <HydratedUiButton type="button" variant="primary" size="lg" fullWidth onClick={() => void send()} disabled={!hydrated || sending}>
          {sending ? W.SENDING : W.SEND}
        </HydratedUiButton>
      </div>
    </div>
  );
}
