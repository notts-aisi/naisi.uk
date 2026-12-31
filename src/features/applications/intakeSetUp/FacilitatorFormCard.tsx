"use client";

import { useCallback, useEffect, useId, useState } from "react";
import Card from "@/components/ui/Card";
import { HydratedUiButton } from "@/components/ui/Hydrated";
import { Field, Input, Textarea } from "@/components/ui/Input";
import SavedFlash, { type SaveState } from "@/components/ui/SavedFlash";
import Select from "@/components/ui/Select";
import Switch from "@/components/ui/Switch";
import { CHOICE_TYPES, FORM_LIMITS, FORM_QUESTION_LABEL, WRITTEN_TYPES, type FormQuestion, type FormQuestionType } from "@/lib/applications/intakes/formModel";
import { dayLabel } from "@/lib/applications/intakes/setUp/model";
import * as W from "@/lib/courses/facilitating/applyWords";
import { FACILITATOR_FORM_LIMITS, FACILITATOR_QUESTION_TYPES } from "@/lib/courses/facilitating/form";
import setUp from "./setUp.module.css";
import styles from "./facilitatorFormCard.module.css";

/**
 * "APPLYING TO FACILITATE" on an intake's Settings tab, for an admin and the
 * intake's lead: the questions people answer to facilitate the course, the
 * day applications to facilitate close, and the address people apply at.
 *
 * It reads and saves only through `…/programmes/<intake>/facilitators/form`
 * (and `…/form/start-from`), which decide who may on the server. The editor is
 * the smallest that holds a list of questions: the form builder's own editor
 * edits a section of the term's questions through its own routes, and takes
 * no list and no save of its own. Once somebody has sent an application to
 * facilitate the questions are read only, and the closing day still changes.
 * While the course is taken off its term, or the term is archived, the whole
 * card is read only and says why, as the rest of Settings is drawn then.
 *
 * A question's help text and word bounds (a copied question keeps both, and
 * an applicant is held to the bounds) are drawn read only under it
 * (`carriedLines`): the card shows them and does not change them.
 *
 * The address is built from the intake's ids on the server and drawn as text
 * beside "Copy link", after this page's own origin: nothing typed by anybody
 * is drawn as an address.
 */

type View = {
  questions: FormQuestion[];
  closesOn: string | null;
  open: boolean;
  locked: boolean;
  /** Why nothing here may change (the server's own refusal), or null. */
  fixed: string | null;
  path: string;
  earlier: { termId: string; label: string }[];
};

type Local = FormQuestion & { key: string; optionsText: string };

let counter = 0;
const nextKey = () => `fq${(counter += 1)}`;
const localOf = (q: FormQuestion): Local => ({ ...q, key: nextKey(), optionsText: q.options.join("\n") });
const blank = (): Local => ({ id: "", key: nextKey(), text: "", help: "", type: "long", options: [], optionsText: "", minWords: null, maxWords: null, required: true, scored: false });

/** The question as its type changes: options for a choice, word bounds for writing, nothing else carried over. */
function withType(q: Local, type: FormQuestionType): Local {
  const written = WRITTEN_TYPES.includes(type);
  return { ...q, type, minWords: written ? q.minWords : null, maxWords: written ? q.maxWords : null, googleOnly: undefined };
}

/** What the route is sent for one question. */
function inputOf(q: Local) {
  const options = CHOICE_TYPES.includes(q.type)
    ? q.optionsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
    : [];
  return {
    id: q.id || null,
    text: q.text,
    help: q.help,
    type: q.type,
    options,
    minWords: q.minWords,
    maxWords: q.maxWords,
    required: q.required,
    scored: false,
    ...(q.googleOnly === true && q.type === "link" ? { googleOnly: true } : {}),
  };
}

async function call(url: string, method: "GET" | "PUT" | "POST", body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { error: "We could not reach the site. Check your connection." } };
  }
}

export default function FacilitatorFormCard({ termId, intakeId }: { termId: string; intakeId: string }) {
  const ids = useId();
  const base = `/api/admissions/forms/${encodeURIComponent(termId)}/programmes/${encodeURIComponent(intakeId)}/facilitators/form`;
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [questions, setQuestions] = useState<Local[]>([]);
  const [day, setDay] = useState("");
  const [from, setFrom] = useState("");
  const [qState, setQState] = useState<SaveState>("idle");
  const [qError, setQError] = useState<string | null>(null);
  const [dayState, setDayState] = useState<SaveState>("idle");
  const [dayError, setDayError] = useState<string | null>(null);
  const [cut, setCut] = useState(false);
  const [copied, setCopied] = useState<"no" | "yes" | "refused">("no");

  const take = useCallback((next: View) => {
    setView(next);
    setQuestions(next.questions.map(localOf));
    setDay(next.closesOn ?? "");
    setFrom(next.earlier[0]?.termId ?? "");
  }, []);

  useEffect(() => {
    let current = true;
    void call(base, "GET").then(({ ok, data }) => {
      if (!current) return;
      if (ok && data.form) take(data.form as View);
      else setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [base, take]);

  async function saveQuestions() {
    setQState("saving");
    setQError(null);
    const { ok, data } = await call(base, "PUT", { questions: questions.map(inputOf) });
    if (ok && data.form) {
      take(data.form as View);
      setQState("saved");
    } else {
      setQState("error");
      setQError(typeof data.error === "string" ? data.error : W.COULD_NOT_SAVE_FORM);
    }
  }

  async function saveDay(closesOn: string | null) {
    setDayState("saving");
    setDayError(null);
    const { ok, data } = await call(base, "PUT", { closesOn });
    if (ok && data.form) {
      const next = data.form as View;
      setView(next);
      setDay(next.closesOn ?? "");
      setDayState("saved");
    } else {
      setDayState("error");
      setDayError(typeof data.error === "string" ? data.error : W.COULD_NOT_SAVE_FORM);
    }
  }

  async function startFrom() {
    if (!from) return;
    setQState("saving");
    setQError(null);
    const { ok, data } = await call(`${base}/start-from`, "POST", { fromTermId: from });
    if (ok && data.form) {
      take(data.form as View);
      setCut(data.cut === true);
      setQState("saved");
    } else {
      setQState("error");
      setQError(typeof data.error === "string" ? data.error : W.COULD_NOT_SAVE_FORM);
    }
  }

  async function copyLink(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      setCopied("yes");
    } catch {
      // The browser refused (no permission, or no clipboard on this page): said, never silent.
      setCopied("refused");
    }
  }

  const patch = (key: string, change: Partial<Local>) => setQuestions((all) => all.map((q) => (q.key === key ? { ...q, ...change } : q)));
  const move = (at: number, by: -1 | 1) =>
    setQuestions((all) => {
      const next = [...all];
      const [taken] = next.splice(at, 1);
      next.splice(at + by, 0, taken);
      return next;
    });

  if (!view) {
    return (
      <Card padding="lg" as="section">
        <div className={setUp.cardHead}>
          <h2 className={setUp.cardTitle}>{W.CARD_TITLE}</h2>
        </div>
        <p className={setUp.quiet} role="status">
          {failed ? W.NOT_LOADED : W.LOADING}
        </p>
      </Card>
    );
  }

  const label = dayLabel(view.closesOn);
  const status = view.fixed
    ? view.fixed
    : view.open && label
      ? W.closesLine(label)
      : view.closesOn && label && !view.open && view.questions.length > 0
        ? W.closedOn(label)
        : W.NOT_OPEN_YET;
  // Drawn only once the form has loaded in the browser, so the origin is this page's own.
  const address = `${window.location.origin}${view.path}`;
  // Nothing changes while the course is taken off or the term archived; once locked, only the closing day does.
  const fixed = view.fixed !== null;
  const readOnly = view.locked || fixed;
  const empty = questions.length === 0;
  const chosen = view.earlier.find((term) => term.termId === from) ?? view.earlier[0] ?? null;

  return (
    <Card padding="lg" as="section" aria-labelledby={`${ids}-title`}>
      <div className={setUp.cardHead}>
        <h2 id={`${ids}-title`} className={setUp.cardTitle}>
          {W.CARD_TITLE}
        </h2>
      </div>
      <p className={styles.status} role="status">
        {status}
      </p>

      <div className={styles.address}>
        <span className={setUp.quiet}>{W.ADDRESS_LINE}</span>
        <code className={styles.link}>{address}</code>
        <div className={styles.buttons}>
          <HydratedUiButton type="button" variant="secondary" size="sm" onClick={() => void copyLink(address)}>
            {W.COPY_LINK}
          </HydratedUiButton>
        </div>
        <span className={setUp.quiet} role="status">
          {copied === "yes" ? W.LINK_COPIED : copied === "refused" ? W.LINK_NOT_COPIED : ""}
        </span>
      </div>

      <div className={styles.day}>
        <Field id={`${ids}-day`} label={W.CLOSES_LABEL}>
          <Input id={`${ids}-day`} type="date" value={day} disabled={fixed} onChange={(event) => setDay(event.target.value)} />
        </Field>
        {fixed ? null : (
          <div className={styles.buttons}>
            <HydratedUiButton type="button" variant="secondary" onClick={() => void saveDay(day || null)} disabled={dayState === "saving" || day === (view.closesOn ?? "")}>
              {W.SAVE_DAY}
            </HydratedUiButton>
            {view.closesOn ? (
              <HydratedUiButton type="button" variant="ghost" onClick={() => void saveDay(null)} disabled={dayState === "saving"}>
                {W.CLEAR_DAY}
              </HydratedUiButton>
            ) : null}
          </div>
        )}
        <SavedFlash state={dayState} errorWords={dayError ?? undefined} />
      </div>

      <h3 className={styles.subTitle}>{W.QUESTIONS_TITLE}</h3>
      {view.locked ? <p className={setUp.note}>{W.LOCKED}</p> : null}
      {cut ? <p className={setUp.note}>{W.CUT_TO_FIT}</p> : null}
      {empty && !readOnly ? (
        view.earlier.length > 0 && chosen ? (
          <div className={styles.startFrom}>
            {view.earlier.length > 1 ? (
              <Select aria-label="Term" value={from} onChange={(event) => setFrom(event.target.value)}>
                {view.earlier.map((term) => (
                  <option key={term.termId} value={term.termId}>
                    {term.label}
                  </option>
                ))}
              </Select>
            ) : null}
            <HydratedUiButton type="button" variant="secondary" onClick={() => void startFrom()} disabled={qState === "saving"}>
              {W.startFrom(chosen.label)}
            </HydratedUiButton>
          </div>
        ) : (
          <p className={setUp.quiet}>{W.NO_EARLIER}</p>
        )
      ) : null}
      {empty ? <p className={setUp.quiet}>{W.NO_QUESTIONS}</p> : null}

      <ol className={styles.questions}>
        {questions.map((q, at) => (
          <li key={q.key} className={styles.question}>
            <Field id={`${ids}-${q.key}-text`} label={W.questionNumber(at + 1)}>
              <Textarea
                id={`${ids}-${q.key}-text`}
                rows={3}
                value={q.text}
                maxLength={FACILITATOR_FORM_LIMITS.questionText}
                disabled={readOnly}
                onChange={(event) => patch(q.key, { text: event.target.value })}
              />
            </Field>
            <div className={styles.row}>
              <Field id={`${ids}-${q.key}-type`} label={W.TYPE_LABEL}>
                <Select id={`${ids}-${q.key}-type`} value={q.type} disabled={readOnly} onChange={(event) => patch(q.key, withType(q, event.target.value as FormQuestionType))}>
                  {FACILITATOR_QUESTION_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {FORM_QUESTION_LABEL[type]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Switch label={W.REQUIRED_LABEL} checked={q.required} disabled={readOnly} onChange={(required) => patch(q.key, { required })} />
            </div>
            {W.carriedLines(q).map((line) => (
              <p key={line} className={setUp.quiet}>
                {line}
              </p>
            ))}
            {CHOICE_TYPES.includes(q.type) ? (
              <Field id={`${ids}-${q.key}-options`} label={W.OPTIONS_LABEL}>
                <Textarea
                  id={`${ids}-${q.key}-options`}
                  rows={4}
                  value={q.optionsText}
                  maxLength={(FORM_LIMITS.optionText + 1) * FORM_LIMITS.maxOptions}
                  disabled={readOnly}
                  onChange={(event) => patch(q.key, { optionsText: event.target.value })}
                />
              </Field>
            ) : null}
            {readOnly ? null : (
              <div className={styles.buttons}>
                <HydratedUiButton type="button" variant="ghost" size="sm" disabled={at === 0} onClick={() => move(at, -1)}>
                  {W.MOVE_UP}
                </HydratedUiButton>
                <HydratedUiButton type="button" variant="ghost" size="sm" disabled={at === questions.length - 1} onClick={() => move(at, 1)}>
                  {W.MOVE_DOWN}
                </HydratedUiButton>
                <HydratedUiButton type="button" variant="ghost" size="sm" onClick={() => setQuestions((all) => all.filter((each) => each.key !== q.key))}>
                  {W.REMOVE}
                </HydratedUiButton>
              </div>
            )}
          </li>
        ))}
      </ol>

      {readOnly ? null : (
        <div className={styles.buttons}>
          <HydratedUiButton
            type="button"
            variant="secondary"
            disabled={questions.length >= FACILITATOR_FORM_LIMITS.maxQuestions}
            onClick={() => setQuestions((all) => [...all, blank()])}
          >
            {W.ADD_A_QUESTION}
          </HydratedUiButton>
          <HydratedUiButton type="button" variant="primary" onClick={() => void saveQuestions()} disabled={qState === "saving"}>
            {W.SAVE_QUESTIONS}
          </HydratedUiButton>
        </div>
      )}
      <SavedFlash state={qState} errorWords={qError ?? undefined} />
    </Card>
  );
}
