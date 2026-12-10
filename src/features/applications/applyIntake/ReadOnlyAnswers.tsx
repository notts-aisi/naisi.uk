import AnswerLink from "@/components/answers/AnswerLink";
import AnswerText from "@/components/answers/AnswerText";
import QuestionText from "@/components/answers/QuestionText";
import type { AboutLine, ReadOnlySection } from "@/lib/applications/intakes/apply/mine";
import { CHANGED_AFTER_SENDING } from "@/lib/applications/intakes/apply/answerFit";
import * as W from "./words";
import styles from "./readOnly.module.css";

/**
 * A person's own answers, read back to them. Every answer is drawn as plain
 * text (`AnswerText`), a link as its text with a separate Open button
 * (`AnswerLink`), and a choice as the options it names: nothing a person typed
 * is ever set as HTML or drawn as maths. Question text arrives as segments
 * made on the server. A Server Component with no state.
 */
export default function ReadOnlyAnswers({ about, sections, strays }: { about?: AboutLine[]; sections: ReadOnlySection[]; strays?: string[] }) {
  return (
    <div className={styles.answers}>
      {about && about.length > 0 ? (
        <section className={styles.section}>
          <h2 className={styles.heading}>{W.STEP_NAMES.about}</h2>
          <dl className={styles.about}>
            {about.map((line) => (
              <div key={line.label} className={styles.aboutRow}>
                <dt>{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {sections.map((section) => (
        <section key={section.id} className={styles.section}>
          <h2 className={styles.heading}>{section.label}</h2>
          {section.questions.map((question) => (
            <div key={question.id} className={styles.question}>
              <p className={styles.prompt}>
                <QuestionText segments={question.segments} />
              </p>
              {question.changed ? <p className={styles.changed}>{CHANGED_AFTER_SENDING}</p> : null}
              {question.changed ? (
                // The question is not what it was: what was written is shown as plain text, never as a choice or a link.
                question.value === null || Array.isArray(question.value) ? (
                  <p className={styles.none}>{W.NO_ANSWER}</p>
                ) : (
                  <AnswerText text={question.value} />
                )
              ) : question.value === null ? (
                <p className={styles.none}>{W.NO_ANSWER}</p>
              ) : Array.isArray(question.value) ? (
                <ul className={styles.chosen}>
                  {question.value.map((option) => (
                    <li key={option}>{option}</li>
                  ))}
                </ul>
              ) : question.type === "link" ? (
                <AnswerLink text={question.value} httpsOnly />
              ) : question.type === "choice" ? (
                <p className={styles.chosenOne}>{question.value}</p>
              ) : (
                <AnswerText text={question.value} />
              )}
            </div>
          ))}
          {section.unmatched?.map((text, at) => (
            <div key={`unmatched-${at}`} className={styles.question}>
              <p className={styles.changed}>{CHANGED_AFTER_SENDING}</p>
              <AnswerText text={text} />
            </div>
          ))}
        </section>
      ))}
      {strays && strays.length > 0 ? (
        <section className={styles.section}>
          {strays.map((text, at) => (
            <div key={`stray-${at}`} className={styles.question}>
              <p className={styles.changed}>{CHANGED_AFTER_SENDING}</p>
              <AnswerText text={text} />
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
