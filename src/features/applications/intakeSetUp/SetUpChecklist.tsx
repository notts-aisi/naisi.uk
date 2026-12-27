import Link from "next/link";
import Card from "@/components/ui/Card";
import Chip, { type ChipTone } from "@/components/ui/Chip";
import ProgressBar from "@/components/ui/ProgressBar";
import shared from "@/features/applications/editor/editor.module.css";
import type { HomeSetUp } from "@/lib/applications/intakes/home/load";
import { STEP_WORDS, type StepState } from "@/lib/applications/intakes/setUp/steps";
import styles from "./setUp.module.css";

/**
 * AN INTAKE'S HOME WHILE IT IS SET UP: the checklist of the guided page's
 * steps (each Done, To do or Optional as what is stored says), what
 * applicants will see of its dates and places, where it was started from,
 * and at its foot what opening applications still waits for and who opens
 * them, or, once they are switched on to open later, when they open (the
 * loader decides which, `HomeSetUp.foot`). Each step opens the guided
 * page at that step. A server component: the drawing is all that leaves.
 */

const PILL_TONE: Record<StepState, ChipTone> = { done: "success", "to-do": "warning", optional: "outline" };

export default function SetUpChecklist({ setUp }: { setUp: HomeSetUp }) {
  const firstToDo = setUp.steps.find((step) => step.state === "to-do")?.key ?? null;
  return (
    <div className={styles.homeSetUp}>
      <div className={styles.columnsWide}>
        <Card as="section" padding="lg" aria-label="Set up this intake">
          <div className={styles.cardHead}>
            <h2 className={styles.cardTitle}>Set up this intake</h2>
            <div className={styles.progress}>
              <ProgressBar value={setUp.done.done} max={setUp.done.of} tone="success" size="sm" ariaLabel="Steps done" />
              <span className={styles.quiet}>
                {setUp.done.done} of {setUp.done.of} done
              </span>
            </div>
          </div>
          <ol className={styles.checklist}>
            {setUp.steps.map((step, index) => (
              <li key={step.key} className={styles.checkRow}>
                <span className={`${styles.stepMark} ${step.state === "done" ? styles.stepMarkDone : ""}`} aria-hidden="true">
                  {step.state === "done" ? (
                    <svg viewBox="0 0 16 16" width="12" height="12" focusable="false">
                      <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  ) : (
                    index + 1
                  )}
                </span>
                <span className={styles.stepText}>
                  <span className={styles.stepTitle}>{step.title}</span>
                  <span className={styles.quiet}>{step.detail}</span>
                </span>
                <Chip tone={PILL_TONE[step.state]} size="sm">
                  {STEP_WORDS[step.state]}
                </Chip>
                <Link
                  href={`${setUp.guided}?step=${step.key}`}
                  className={step.key === firstToDo ? shared.btn : styles.textLink}
                  aria-label={`Open: ${step.title}`}
                >
                  Open
                </Link>
              </li>
            ))}
          </ol>
        </Card>

        <div className={styles.column}>
          <Card as="section" padding="lg" aria-label="What applicants will see">
            <h2 className={styles.cardTitle}>What applicants will see</h2>
            <dl className={styles.rows}>
              {setUp.applicants.map((row) => (
                <div key={row.label} className={styles.row}>
                  <dt className={styles.rowLabel}>{row.label}</dt>
                  <dd className={styles.rowValue}>{row.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
          {setUp.startedFrom && (
            <Card as="section" padding="lg" aria-label={setUp.startedFrom.title}>
              <h2 className={styles.cardTitle}>{setUp.startedFrom.title}</h2>
              <p className={styles.quiet}>{setUp.startedFrom.words}</p>
            </Card>
          )}
        </div>
      </div>

      {setUp.foot && (
        <Card as="section" padding="lg" aria-label="Open applications">
          <div className={styles.adminRow}>
            <div className={styles.adminText}>
              {setUp.foot.title && <h2 className={styles.cardTitle}>{setUp.foot.title}</h2>}
              {setUp.foot.waiting.length > 0 && (
                <p>
                  {setUp.foot.waiting.map((item, at) => (
                    <span key={item.key}>
                      {at > 0 ? " " : ""}
                      <Link href={`${setUp.guided}?step=${item.key}`} className={styles.inlineLink}>
                        {item.title}
                      </Link>
                      {`: ${item.todo}`}
                    </span>
                  ))}
                </p>
              )}
              {setUp.foot.lines.map((line) => (
                <p key={line} className={styles.quiet}>
                  {line}
                </p>
              ))}
            </div>
            {setUp.foot.openLink && (
              <Link href={`${setUp.guided}?step=emails`} className={shared.btn}>
                Open applications
              </Link>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
