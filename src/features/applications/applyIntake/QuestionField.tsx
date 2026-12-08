"use client";

import { useId, useState } from "react";
import AnswerFormatHint from "@/components/answers/AnswerFormatHint";
import QuestionText from "@/components/answers/QuestionText";
import WordMeter from "@/components/answers/WordMeter";
import LinkedText from "@/features/applications/kit/LinkedText";
import { Chips, ChoicePair, ChoiceRows, Group } from "@/features/applications/apply/fields";
import { countAnswerWords, rangeWords } from "@/lib/answers/wordRange";
import { APPLY_LIMITS, type AnswerValue } from "@/lib/applications/intakes/apply/model";
import type { QuestionProps } from "@/lib/applications/intakes/apply/props";
import form from "@/features/applications/apply/form.module.css";
import styles from "./intakeApply.module.css";

/**
 * One question, drawn as the control its type calls for: a short or long
 * answer, one choice, several, or a link. The text arrives as segments made
 * on the server, so maths is never drawn in a browser, and what a person
 * types is only ever a text node or the value of a box.
 *
 * Text boxes are UNCONTROLLED (a `defaultValue` and a report of each change),
 * as the combined form's are, so typing is never reset when the page comes
 * alive. The word range, when there is one, is shown under the box by
 * `WordMeter`, which counts as the server does.
 */

const PAIR_MAX = 12;

function Words({ id, text, question }: { id: string; text: string; question: QuestionProps }) {
  const { minWords, maxWords } = question;
  if (minWords === null && maxWords === null) return null;
  if (countAnswerWords(text) === 0) {
    return (
      <span id={id} className={styles.meterIntro}>
        {minWords !== null && maxWords !== null
          ? `${minWords.toLocaleString("en-GB")} to ${maxWords.toLocaleString("en-GB")} words`
          : rangeWords({ minWords, maxWords }).replace(/^./, (c) => c.toUpperCase()) + " words"}
        {" · 0 so far"}
      </span>
    );
  }
  return <WordMeter id={id} text={text} minWords={minWords} maxWords={maxWords} />;
}

export default function QuestionField({
  question,
  value,
  problem,
  onChange,
  number,
}: {
  question: QuestionProps;
  value: AnswerValue | undefined;
  problem: string | null;
  onChange: (value: AnswerValue | null) => void;
  /** "2." beside the text, when the section numbers its questions. */
  number?: number;
}) {
  const id = useId();
  const optional = !question.required;
  const text = typeof value === "string" ? value : "";
  const [typed, setTyped] = useState(text);
  const words = <QuestionText segments={question.segments} />;
  const label = number ? <>{number}. {words}</> : words;
  const help = question.help ? (
    <p id={`${id}-h`} className={form.help}>
      <LinkedText text={question.help} linkClassName={form.inlineLink} />
    </p>
  ) : null;
  const error = problem ? (
    <p id={`${id}-e`} className={form.error}>
      {problem}
    </p>
  ) : null;
  const metered = (question.type === "short" || question.type === "long") && (question.minWords !== null || question.maxWords !== null);
  const describedBy =
    [question.help && `${id}-h`, question.type === "long" && `${id}-f`, metered && `${id}-w`, problem && `${id}-e`].filter(Boolean).join(" ") || undefined;

  switch (question.type) {
    case "short":
    case "long":
    case "link": {
      const long = question.type === "long";
      const max = long ? APPLY_LIMITS.longChars : question.type === "link" ? APPLY_LIMITS.linkChars : APPLY_LIMITS.shortChars;
      return (
        <div className={form.field}>
          <label htmlFor={id} className={form.label}>
            {label}
            {optional ? <span className={form.optional}> (optional)</span> : null}
          </label>
          {help}
          {long ? <AnswerFormatHint id={`${id}-f`} /> : null}
          {long ? (
            <textarea
              id={id}
              className={form.textarea}
              rows={question.maxWords && question.maxWords <= 100 ? 4 : 9}
              defaultValue={text}
              maxLength={max}
              onChange={(event) => {
                setTyped(event.currentTarget.value);
                onChange(event.currentTarget.value);
              }}
              aria-invalid={problem ? true : undefined}
              aria-describedby={describedBy}
            />
          ) : (
            <input
              id={id}
              type="text"
              inputMode={question.type === "link" ? "url" : undefined}
              placeholder={question.type === "link" ? "https://" : undefined}
              className={form.input}
              defaultValue={text}
              maxLength={max}
              onChange={(event) => {
                setTyped(event.currentTarget.value);
                onChange(event.currentTarget.value);
              }}
              aria-invalid={problem ? true : undefined}
              aria-describedby={describedBy}
            />
          )}
          {question.type === "link" ? null : <Words id={`${id}-w`} text={typed} question={question} />}
          {error}
        </div>
      );
    }
    case "choice": {
      const chosen = typeof value === "string" && question.options.includes(value) ? value : null;
      const Choice = question.options.length === 2 && question.options.every((option) => option.length <= PAIR_MAX) ? ChoicePair : ChoiceRows;
      return (
        <Choice
          legend={label}
          optional={optional}
          help={question.help || undefined}
          options={question.options}
          value={chosen}
          onChange={onChange}
          error={problem}
        />
      );
    }
    case "multi": {
      const chosen = Array.isArray(value) ? value : [];
      return (
        <Group legend={label} optional={optional} help={question.help || "Pick as many as you like."} error={problem}>
          <Chips
            options={question.options}
            isOn={(option) => chosen.includes(option)}
            onToggle={(option) => {
              const next = question.options.filter((each) => (each === option ? !chosen.includes(option) : chosen.includes(each)));
              onChange(next.length > 0 ? next : null);
            }}
          />
        </Group>
      );
    }
    case "grid":
      return null;
  }
}
