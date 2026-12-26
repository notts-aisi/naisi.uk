"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HydratedButton, HydratedUiButton } from "@/components/ui/Hydrated";
import Card from "@/components/ui/Card";
import Chip, { type ChipTone } from "@/components/ui/Chip";
import Notice from "@/components/ui/Notice";
import ResponsiveSelect from "@/components/ui/ResponsiveSelect";
import SavedFlash from "@/components/ui/SavedFlash";
import TestToChoice from "@/features/applications/kit/TestToChoice";
import { sendConfirmationTestRequest } from "@/features/courses/intakeMutations";
import type { JoinMode } from "@/lib/applications/intakes/model";
import { datesBody, datesFormOf, datesOnlyAnAdminChanges, type DatesForm } from "@/lib/applications/intakes/setUp/datesForm";
import {
  ONLY_AN_ADMIN_CHANGES,
  instantLabel,
  joinRows,
  startFromWords,
  startedFromTitle,
  startedFromWords,
  type SetUpView,
} from "@/lib/applications/intakes/setUp/model";
import {
  STEP_WORDS,
  afterOpeningWords,
  stepsFirstWords,
  stepsOf,
  waitingToOpen,
  type SetUpStep,
  type StepKey,
  type StepState,
} from "@/lib/applications/intakes/setUp/steps";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import DatesFields from "./DatesFields";
import PlacesFields, { placesBody, placesFormOf, type PlacesForm } from "./PlacesFields";
import WhoSection from "./WhoSection";
import { useIntakeSave } from "./setUpClient";
import styles from "./setUp.module.css";

/**
 * STARTING AN INTAKE, ON ONE GUIDED PAGE: its steps down the side, each Done,
 * To do or Optional as what is stored says (`stepsOf`), the step open beside
 * them, and Open applications at the foot naming whatever it still waits for.
 * For an admin and the intake's lead; an admin lands here once a course is
 * added to a term, and either can come back to it. Every change goes through
 * the intake's own routes, which ask who may.
 */

const PILL_TONE: Record<StepState, ChipTone> = { done: "success", "to-do": "warning", optional: "outline" };

const JOIN_OPTIONS: { value: JoinMode; label: string }[] = [
  { value: "form", label: "By application" },
  { value: "invitation", label: "By invitation" },
];

/** The step after `key`, for "Save and go to …". */
function nextOf(steps: readonly SetUpStep[], key: StepKey): SetUpStep | null {
  const at = steps.findIndex((step) => step.key === key);
  return at >= 0 && at + 1 < steps.length ? steps[at + 1] : null;
}

function previousOf(steps: readonly SetUpStep[], key: StepKey): SetUpStep | null {
  const at = steps.findIndex((step) => step.key === key);
  return at > 0 ? steps[at - 1] : null;
}

export default function NewIntake({
  view,
  now,
  initialStep,
  sharedInbox,
}: {
  view: SetUpView;
  now: string;
  initialStep: StepKey | null;
  /** The society's shared inbox, which a test can go to beside the caller's own address; null when none is set. */
  sharedInbox: string | null;
}) {
  const router = useRouter();
  const at = new Date(now);
  const steps = stepsOf(view);
  const firstToDo = steps.find((step) => step.state === "to-do")?.key ?? "course";
  const [current, setCurrent] = useState<StepKey>(initialStep ?? firstToDo);
  const step = steps.find((each) => each.key === current) ?? steps[0];
  const index = steps.indexOf(step);
  const admin = view.reader === "admin";

  const save = useIntakeSave(view.termId, view.intakeId);
  const [datesForm, setDatesForm] = useState<DatesForm>(() => datesFormOf(view));
  const [placesForm, setPlacesForm] = useState<PlacesForm>(() => placesFormOf(view));
  const [joinForm, setJoinForm] = useState<JoinMode>(view.joinMode);
  // When the stored intake changes under the page (a save, or Start from, drawn again from the server), the
  // forms start again from what is stored: a form left from before would send its old values back as changes.
  const storedKey = JSON.stringify([datesFormOf(view), placesFormOf(view), view.joinMode]);
  const [seenKey, setSeenKey] = useState(storedKey);
  if (seenKey !== storedKey) {
    setSeenKey(storedKey);
    setDatesForm(datesFormOf(view));
    setPlacesForm(placesFormOf(view));
    setJoinForm(view.joinMode);
  }
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [starting, setStarting] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const busy = save.line.state === "saving" || testing || starting.busy;

  const waiting = waitingToOpen(view);
  const next = nextOf(steps, step.key);
  const previous = previousOf(steps, step.key);
  const go = (key: StepKey) => {
    setCurrent(key);
    save.clear();
  };

  async function saveAndGo(body: Record<string, unknown> | null) {
    if (body && Object.keys(body).length > 0 && !(await save.save(body))) return;
    if (next) go(next.key);
  }

  async function sendTest() {
    setTesting(true);
    setTestNote(null);
    try {
      const { sentTo } = await sendConfirmationTestRequest(view.termId, view.intakeId, testTo);
      setTestNote({ ok: true, text: `Test sent to ${sentTo}. Nobody else was emailed.` });
      router.refresh();
    } catch (err) {
      setTestNote({ ok: false, text: err instanceof Error ? err.message : "The test did not send. Try again." });
    } finally {
      setTesting(false);
    }
  }

  async function startFrom() {
    setStarting({ busy: true, error: null });
    try {
      const res = await fetch(
        `/api/admissions/forms/${encodeURIComponent(view.termId)}/programmes/${encodeURIComponent(view.intakeId)}/intake/start-from`,
        { method: "POST" },
      );
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "That did not work. Try again.");
      setStarting({ busy: false, error: null });
      router.refresh();
    } catch (err) {
      setStarting({ busy: false, error: err instanceof Error ? err.message : "That did not work. Try again." });
    }
  }

  const backAndNext = (onSave: (() => void) | null, saveLabel?: string) => (
    <div className={styles.stepFoot}>
      {previous ? (
        <HydratedUiButton type="button" variant="ghost" onClick={() => go(previous.key)} disabled={busy}>
          Back to {previous.title}
        </HydratedUiButton>
      ) : (
        <span />
      )}
      {next && (
        <HydratedUiButton type="button" onClick={onSave ?? (() => go(next.key))} disabled={busy}>
          {saveLabel ?? `Save and go to ${next.title}`}
        </HydratedUiButton>
      )}
    </div>
  );

  return (
    <div className={styles.page}>
      {view.startedFrom && (
        <Notice tone="info" title={startedFromTitle(view.startedFrom.termLabel)}>
          {startedFromWords(view.termLabel, view.startedFrom)}
        </Notice>
      )}
      {view.lastTerm && admin && (
        <Notice
          tone="neutral"
          title={`Start from ${view.lastTerm.termLabel}`}
          actions={
            <HydratedUiButton type="button" variant="secondary" onClick={() => void startFrom()} disabled={busy}>
              {starting.busy ? "Starting…" : `Start from ${view.lastTerm.termLabel}`}
            </HydratedUiButton>
          }
        >
          {startFromWords(view.lastTerm.termLabel, view.termLabel, view.lastTerm)}
          {starting.error && (
            <span role="alert" className={styles.problem}>
              {" "}
              {starting.error}
            </span>
          )}
        </Notice>
      )}

      <div className={styles.guided}>
        <div className={styles.side}>
          <Card padding="md">
            <nav aria-label="Steps">
              <ol className={styles.steps}>
                {steps.map((each, at2) => (
                  <li key={each.key}>
                    <HydratedButton
                      type="button"
                      className={`${styles.stepButton} ${each.key === step.key ? styles.stepCurrent : ""}`}
                      aria-current={each.key === step.key ? "step" : undefined}
                      onClick={() => go(each.key)}
                    >
                      <span className={`${styles.stepMark} ${each.state === "done" ? styles.stepMarkDone : ""}`} aria-hidden="true">
                        {each.state === "done" ? (
                          <svg viewBox="0 0 16 16" width="12" height="12" focusable="false">
                            <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : (
                          at2 + 1
                        )}
                      </span>
                      <span className={styles.stepText}>
                        <span className={styles.stepTitle}>{each.title}</span>
                        <span className={styles.quiet}>{each.line}</span>
                      </span>
                      <Chip tone={PILL_TONE[each.state]} size="sm">
                        {STEP_WORDS[each.state]}
                      </Chip>
                    </HydratedButton>
                  </li>
                ))}
              </ol>
            </nav>
          </Card>

          <Card padding="md" as="section" aria-label="Open applications">
            <h2 className={styles.cardTitle}>Open applications</h2>
            {view.applications !== "draft" ? (
              <p className={styles.quiet}>Applications have been opened. They are opened and closed again on Settings.</p>
            ) : view.joinMode === "invitation" ? (
              <p className={styles.quiet}>People join this course by invitation, so it has no applications to open.</p>
            ) : (
              <>
                {waiting.length > 0 && (
                  <>
                    <p className={styles.quiet}>{stepsFirstWords(waiting.length)}</p>
                    <ul className={styles.waiting}>
                      {waiting.map((item) => (
                        <li key={item.key}>
                          <HydratedButton type="button" className={styles.linkButton} onClick={() => go(item.key)}>
                            {item.title}
                          </HydratedButton>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {admin ? (
                  <HydratedUiButton
                    type="button"
                    fullWidth
                    onClick={() => void save.save({ applications: "open" })}
                    disabled={busy || waiting.length > 0}
                  >
                    Open applications
                  </HydratedUiButton>
                ) : (
                  <p className={styles.quiet}>Only an admin opens applications.</p>
                )}
                <p className={styles.quiet}>{afterOpeningWords(view.opensAt, at, instantLabel)}</p>
              </>
            )}
          </Card>
        </div>

        <Card padding="lg" as="section" aria-label={step.title}>
          <div className={styles.cardHead}>
            <div>
              <p className={styles.kicker}>
                Step {index + 1} of {steps.length}
              </p>
              <h2 className={styles.cardTitle}>{step.title}</h2>
            </div>
            <Chip tone={PILL_TONE[step.state]} size="sm">
              {STEP_WORDS[step.state]}
            </Chip>
          </div>

          {step.key === "course" && (
            <>
              <dl className={styles.rows}>
                <div className={styles.row}>
                  <dt className={styles.rowLabel}>Course</dt>
                  <dd className={styles.rowValue}>{view.name}</dd>
                </div>
                <div className={styles.row}>
                  <dt className={styles.rowLabel}>Term</dt>
                  <dd className={styles.rowValue}>{view.termLabel}</dd>
                </div>
              </dl>
              {backAndNext(null, `Go to ${next?.title ?? ""}`)}
            </>
          )}

          {step.key === "dates" && (
            <>
              <DatesFields
                idPrefix="new-intake-dates"
                form={datesForm}
                onChange={setDatesForm}
                plan={view.plan}
                week1Fixed={view.week1Fixed}
                withClosing={false}
                adminOnly={admin ? null : datesOnlyAnAdminChanges(view, at)}
                disabled={busy}
              />
              {backAndNext(() => {
                const built = datesBody(datesForm, datesFormOf(view), view.timeline, view.week1Fixed, view.groupsOut ? null : view.plan);
                if (!built.ok) return save.fail(built.error);
                void saveAndGo(built.body);
              })}
            </>
          )}

          {step.key === "places" && (
            <>
              <PlacesFields idPrefix="new-intake-places" form={placesForm} onChange={setPlacesForm} disabled={busy} />
              {backAndNext(() => {
                const built = placesBody(placesForm, placesFormOf(view));
                if (!built.ok) return save.fail(built.error);
                void saveAndGo(built.body);
              })}
            </>
          )}

          {step.key === "joining" && (
            <>
              {admin ? (
                <ResponsiveSelect<JoinMode>
                  id="new-intake-join"
                  value={joinForm}
                  onChange={setJoinForm}
                  options={JOIN_OPTIONS}
                  ariaLabel="How people join"
                  disabled={busy}
                />
              ) : (
                <>
                  <dl className={styles.rows}>
                    {joinRows(view, at).map((row) => (
                      <div key={row.label} className={styles.row}>
                        <dt className={styles.rowLabel}>{row.label}</dt>
                        <dd className={styles.rowValue}>{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className={styles.note}>{ONLY_AN_ADMIN_CHANGES}</p>
                </>
              )}
              {backAndNext(admin ? () => void saveAndGo(joinForm !== view.joinMode ? { joinMode: joinForm } : null) : null)}
            </>
          )}

          {step.key === "who" && (
            <>
              <WhoSection view={view} idPrefix="new-intake-who" />
              {backAndNext(null, `Go to ${next?.title ?? ""}`)}
            </>
          )}

          {step.key === "questions" && (
            <>
              <p className={styles.quiet}>
                {view.questions.questions === 1 ? "1 question" : `${view.questions.questions} questions`} in{" "}
                {view.questions.sections === 1 ? "1 section" : `${view.questions.sections} sections`}, beside the term’s shared ones.
              </p>
              <div className={styles.actions}>
                <Link href={`${view.hub}/form`} className={styles.textLink}>
                  Open the questions
                </Link>
                {view.checked.questions ? (
                  <HydratedUiButton type="button" variant="ghost" onClick={() => void save.save({ checked: { questions: false } })} disabled={busy}>
                    Not ready after all
                  </HydratedUiButton>
                ) : (
                  <HydratedUiButton type="button" onClick={() => void save.save({ checked: { questions: true } })} disabled={busy}>
                    They’re ready
                  </HydratedUiButton>
                )}
              </div>
              {backAndNext(null, `Go to ${next?.title ?? ""}`)}
            </>
          )}

          {step.key === "emails" && (
            <>
              <p className={styles.quiet}>{step.detail}</p>
              <div className={styles.actions}>
                <TestToChoice id="new-intake-test-to" value={testTo} onChange={setTestTo} sharedInbox={sharedInbox} disabled={busy} />
                <HydratedUiButton type="button" variant="secondary" onClick={() => void sendTest()} disabled={busy}>
                  {testing ? "Sending…" : "Send me a test"}
                </HydratedUiButton>
                <Link href={`${view.hub}/ready`} className={styles.textLink}>
                  Test the other emails
                </Link>
              </div>
              {testNote && (
                <p role={testNote.ok ? "status" : "alert"} className={testNote.ok ? styles.quiet : styles.problem}>
                  {testNote.text}
                </p>
              )}
              {backAndNext(null, `Go to ${next?.title ?? ""}`)}
            </>
          )}

          {step.key === "page" && (
            <>
              <p className={styles.quiet}>{step.detail}.</p>
              <div className={styles.actions}>
                {view.courseId && (
                  <Link href={`/courses/${encodeURIComponent(view.courseId)}`} className={styles.textLink}>
                    See the course’s page
                  </Link>
                )}
                {admin && view.courseId && (
                  <Link href={`/admin/courses/${encodeURIComponent(view.courseId)}/page`} className={styles.textLink}>
                    Edit the public page
                  </Link>
                )}
              </div>
              {backAndNext(null)}
            </>
          )}

          <SavedFlash state={save.line.state} at={save.line.at} errorWords={save.line.error ?? undefined} />
        </Card>
      </div>
    </div>
  );
}
