"use client";

import Link from "next/link";
import { useState } from "react";
import AnswerLink from "@/components/answers/AnswerLink";
import AnswerText from "@/components/answers/AnswerText";
import QuestionText from "@/components/answers/QuestionText";
import { CHANGED_AFTER_SENDING } from "@/lib/applications/intakes/apply/answerFit";
import { own } from "@/lib/applications/keys";
import { DECISION_SENT_REVIEW, FLAG_LABEL, LEANS, LEAN_LABEL, REVIEW_LIMITS, stillOpenReviewLine, type FlagKind, type Lean } from "@/lib/applications/intakes/review/model";
import { ordinal } from "@/lib/applications/intakes/review/ordinal";
import type { DeciderApplicationView, QuestionView, ReviewerApplicationView, SectionView } from "@/lib/applications/intakes/review/project";
import ApplicationsRoot from "@/features/applications/kit/ApplicationsRoot";
import AccessRequirementsBlock from "@/features/applications/review/AccessRequirementsBlock";
import Chip from "@/components/ui/Chip";
import Notice from "@/components/ui/Notice";
import { AN_ADMIN_DECIDES, TALK_TO_AN_ADMIN_FIRST, adminFirstLine } from "@/lib/applications/intakes/decide/adminFirstWords";
import DecidePanelSlot from "./DecidePanelSlot";
import { useAccessMarkers } from "./useAccessMarkers";
import { useAdminFirst } from "./useAdminFirst";
import { saveReview, ReviewError } from "./reviewClient";
import styles from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * One application, for somebody who may read it: the head, each section with
 * its worked-out score and each question with the person's answer (drawn as
 * plain text, a link as an address with a separate Open button, never as
 * HTML or maths), the reviewer's own scores and notes, "Your lean", "Your
 * overall impression", "Flag for a decider" and "Submit my review". For a
 * decider, below that, "All reviews · deciders only".
 *
 * What is on the page was chosen on the server for the caller's role: a
 * reviewer's props hold no address and nothing of anybody else's review.
 */

type Props = {
  application: ReviewerApplicationView | DeciderApplicationView;
  /** The API under the intake's review routes. */
  api: string;
  /** The Review tab's address. */
  back: string;
  /** The caller is an admin: the one role that is shown where there is an access-requirements answer, and may open it. */
  admin?: boolean;
};

const isDecider = (a: ReviewerApplicationView | DeciderApplicationView): a is DeciderApplicationView => "others" in a;

function Answer({ question }: { question: QuestionView }) {
  const answer = question.answer;
  // A question that changed after the answer was sent: the marker, and what was written as plain text, never as a choice or a link.
  if (question.changed) {
    return (
      <>
        <span className={styles.muted}>{CHANGED_AFTER_SENDING}</span>
        {answer === null || Array.isArray(answer) ? <span className={styles.muted}>No answer.</span> : <AnswerText text={answer} />}
      </>
    );
  }
  if (answer === null) return <span className={styles.muted}>No answer.</span>;
  if (Array.isArray(answer)) return <AnswerText text={answer.map((line) => `- ${line}`).join("\n")} />;
  return question.type === "link" ? <AnswerLink text={answer} httpsOnly /> : <AnswerText text={answer} />;
}

/** A question's words with no maths drawn, for the name a screen reader gives its controls. */
function plainQuestion(question: QuestionView): string {
  return question.segments.map((segment) => (segment.kind === "text" ? segment.text : "a formula")).join("").trim();
}

function mean(values: number[]): string | null {
  if (values.length === 0) return null;
  return (Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10).toFixed(1);
}

export default function OneApplication({ application, api, back, admin = false }: Props) {
  const markers = useAccessMarkers(api, admin);
  const { adminFirst, retry, marked } = useAdminFirst(api, application.uid, admin);
  const marker = own(markers, application.uid) ?? null;
  const [scores, setScores] = useState<Record<string, number>>(() =>
    Object.fromEntries(application.sections.flatMap((s) => s.questions.filter((q) => q.myScore !== null).map((q) => [q.key, q.myScore as number]))),
  );
  const [notes, setNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(application.sections.flatMap((s) => s.questions.filter((q) => q.myNote).map((q) => [q.key, q.myNote]))),
  );
  const [sectionNotes, setSectionNotes] = useState<Record<string, string>>(() =>
    Object.fromEntries(application.sections.filter((s) => s.myNote).map((s) => [s.id, s.myNote])),
  );
  const [lean, setLean] = useState<Lean | null>(application.mine.lean);
  const [candidateNote, setCandidateNote] = useState(application.mine.candidateNote);
  const [flag, setFlag] = useState<{ kind: FlagKind | null; reason: string }>({ kind: application.mine.flag?.kind ?? null, reason: application.mine.flag?.reason ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decider = isDecider(application);
  // The loader's answer (`reviewsLocked`): open until a final decision is sent, and locked after an offer withdrawn.
  const locked = !application.canChange;
  const started = !application.sent;
  // A decider's line above a review that stays open after the waiting list or an interview. A reviewer's page has no outcome to say.
  const stillOpen = isDecider(application) && !locked ? stillOpenReviewLine(application.openOutcome, application.name.trim().split(/\s+/)[0] ?? "") : null;

  function sectionScore(section: SectionView): string | null {
    return mean(section.questions.filter((q) => q.scored).map((q) => own(scores, q.key)).filter((n): n is number => typeof n === "number"));
  }

  async function save(submit: boolean) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      await saveReview(api, application.uid, {
        scores,
        notes,
        sectionNotes,
        candidateNote,
        lean,
        flag: flag.kind ? { kind: flag.kind, reason: flag.reason.trim() } : null,
        submit,
      });
      setSaid(submit ? "Your review is submitted." : "Saved.");
    } catch (err) {
      setError(err instanceof ReviewError ? err.message : "We could not save your review. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ApplicationsRoot className={styles.page}>
      <Link href={back} className={styles.back}>
        ← Review
      </Link>
      <div className={styles.head}>
        <h1 className={styles.headName}>{application.name || "No name"}</h1>
        {adminFirst.state === "marked" ? <Chip tone="warning">{TALK_TO_AN_ADMIN_FIRST}</Chip> : null}
        <span className={styles.muted}>
          {application.sentLine} · {application.courseName}
          {application.place !== null ? ` ranked ${ordinal(application.place)}` : ""}
          {decider ? ` · ${application.email}` : ""}
        </span>
      </div>
      {adminFirst.state === "marked" ? (
        <Notice tone="warning" title={AN_ADMIN_DECIDES}>
          {adminFirstLine(adminFirst.admins)}
        </Notice>
      ) : null}

      <div className={styles.split}>
        <main className={styles.main}>
          {admin && application.sent ? (
            <>
              {marker ? <p className={styles.note}>{marker}</p> : null}
              <AccessRequirementsBlock apiBase={api} applicantUid={application.uid} firstName={application.name.split(/\s+/)[0] || "They"} />
            </>
          ) : null}
          {started ? <p className={styles.note}>This application has not been sent yet, so its answers are not shown for review.</p> : null}
          {application.about ? (
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>About them</h2>
              <p className={styles.note}>
                {[application.about.status, application.about.subject, application.about.expectedGraduation].filter(Boolean).join(" · ") || "Nothing said."}
              </p>
              {application.about.motivation ? <AnswerText text={application.about.motivation} /> : null}
            </section>
          ) : null}
          {application.sections.map((section) => (
            <section key={section.id} className={styles.section}>
              <div className={styles.sectionHead}>
                <h2 className={styles.sectionTitle}>{section.label}</h2>
                <span className={styles.note}>
                  Section score <strong className={styles.score}>{sectionScore(section) ?? "Not scored"}</strong> · worked out from the questions
                </span>
              </div>
              {section.questions.map((question) => (
                <div key={question.key} className={styles.question}>
                  <strong>
                    <QuestionText segments={question.segments} />
                  </strong>
                  <div className={styles.answer}>
                    <Answer question={question} />
                  </div>
                  <div className={styles.scoreRow} role="group" aria-label={`Your score for: ${plainQuestion(question)}`}>
                    {question.scored ? (
                      <>
                        <span className={styles.note}>Your score</span>
                        {Array.from({ length: REVIEW_LIMITS.maxScore }, (_, at) => at + 1).map((value) => (
                          <HydratedButton
                            key={value}
                            type="button"
                            className={`${styles.scoreButton} ${own(scores, question.key) === value ? styles.scoreOn : ""}`}
                            aria-pressed={own(scores, question.key) === value}
                            disabled={locked}
                            onClick={() =>
                              setScores((current) => {
                                const next = { ...current };
                                if (own(next, question.key) === value) delete next[question.key];
                                else next[question.key] = value;
                                return next;
                              })
                            }
                          >
                            {value}
                          </HydratedButton>
                        ))}
                      </>
                    ) : null}
                    <input
                      className={styles.noteInput}
                      placeholder="Note on this answer (optional)"
                      aria-label={`Note on the answer to: ${plainQuestion(question)}`}
                      maxLength={REVIEW_LIMITS.note}
                      value={own(notes, question.key) ?? ""}
                      disabled={locked}
                      onChange={(event) => setNotes((current) => ({ ...current, [question.key]: event.target.value }))}
                    />
                  </div>
                </div>
              ))}
              {section.unmatched?.map((text, at) => (
                <div key={`unmatched-${at}`} className={styles.question}>
                  <span className={styles.muted}>{CHANGED_AFTER_SENDING}</span>
                  <div className={styles.answer}>
                    <AnswerText text={text} />
                  </div>
                </div>
              ))}
              <input
                className={styles.noteInput}
                placeholder="Note on this section (optional)"
                aria-label={`Note on ${section.label}`}
                maxLength={REVIEW_LIMITS.sectionNote}
                value={own(sectionNotes, section.id) ?? ""}
                disabled={locked}
                onChange={(event) => setSectionNotes((current) => ({ ...current, [section.id]: event.target.value }))}
              />
            </section>
          ))}
          {application.strayAnswers && application.strayAnswers.length > 0 ? (
            <section className={styles.section}>
              {application.strayAnswers.map((text, at) => (
                <div key={`stray-${at}`} className={styles.question}>
                  <span className={styles.muted}>{CHANGED_AFTER_SENDING}</span>
                  <div className={styles.answer}>
                    <AnswerText text={text} />
                  </div>
                </div>
              ))}
            </section>
          ) : null}
        </main>

        <aside className={styles.aside}>
          {!started ? (
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Your review</h2>
            {stillOpen ? <p className={styles.note}>{stillOpen}</p> : null}
            <fieldset style={{ border: 0, margin: 0, padding: 0 }}>
              <legend style={{ fontWeight: 600, marginBottom: 6 }}>Your lean</legend>
              {LEANS.map((each) => (
                <label key={each} className={styles.radio}>
                  <input type="radio" name="lean" checked={lean === each} disabled={locked} onChange={() => setLean(each)} />
                  {LEAN_LABEL[each]}
                </label>
              ))}
            </fieldset>
            <label className={styles.field}>
              Your overall impression
              <textarea className={styles.textarea} rows={4} maxLength={REVIEW_LIMITS.candidateNote} value={candidateNote} disabled={locked} onChange={(event) => setCandidateNote(event.target.value)} />
            </label>
            <div className={styles.field}>
              Flag for a decider
              <div className={styles.flagRow}>
                {(["standout", "worrying"] as const).map((kind) => (
                  <HydratedButton
                    key={kind}
                    type="button"
                    className={`${styles.view} ${flag.kind === kind ? styles.flagOn : ""}`}
                    aria-pressed={flag.kind === kind}
                    disabled={locked}
                    onClick={() => setFlag((current) => (current.kind === kind ? { kind: null, reason: "" } : { ...current, kind }))}
                  >
                    {FLAG_LABEL[kind]}
                  </HydratedButton>
                ))}
              </div>
              {flag.kind ? (
                <input className={styles.noteInput} placeholder="A one-line reason" aria-label="Reason for the flag" maxLength={REVIEW_LIMITS.flagReason} value={flag.reason} disabled={locked} onChange={(event) => setFlag((current) => ({ ...current, reason: event.target.value }))} />
              ) : null}
              <span className={styles.note}>A flag needs a one-line reason, and puts it at the top of the deciders’ list.</span>
            </div>
            <div className={styles.buttons}>
              <HydratedButton type="button" className={`${styles.view} ${styles.viewOn}`} style={{ minHeight: 48 }} disabled={busy || locked} onClick={() => void save(true)}>
                Submit my review
              </HydratedButton>
              <HydratedButton type="button" className={styles.view} style={{ minHeight: 48 }} disabled={busy || locked} onClick={() => void save(false)}>
                Save for later
              </HydratedButton>
            </div>
            {application.decisionSent && locked ? <p className={styles.note}>{DECISION_SENT_REVIEW}</p> : null}
            <span className={styles.note}>You can change it until a final decision is sent. Other reviewers never see your scores, lean or flag.</span>
            {application.mine.submitted && !said ? <span className={styles.note}>You have submitted this review.</span> : null}
            {said ? <p className={styles.said} role="status">{said}</p> : null}
            {error ? <p className={styles.error} role="alert">{error}</p> : null}
          </section>
          ) : null}

          {decider ? (
            <>
              <section className={styles.card}>
                <h2 className={styles.cardTitle}>All reviews · deciders only</h2>
                {application.others.length === 0 ? <span className={styles.note}>No review is submitted yet.</span> : null}
                {application.others.map((review) => (
                  <details key={review.reviewerUid} className={styles.otherReview}>
                    <summary>
                      {review.name} · {review.score ?? "no score"} · {review.leanLabel ?? "no lean"}
                      {review.flag ? ` · ${review.flag.label}` : ""}
                    </summary>
                    {review.flag ? <p>{review.flag.label}: {review.flag.reason}</p> : null}
                    {review.candidateNote ? <AnswerText text={review.candidateNote} /> : null}
                    {application.sections.flatMap((section) =>
                      section.questions
                        .filter((q) => own(review.notes, q.key) || own(review.scores, q.key) !== undefined)
                        .map((q) => (
                          <p key={q.key} className={styles.note}>
                            {section.label}: {own(review.scores, q.key) !== undefined ? `${own(review.scores, q.key)} of 5` : ""} {own(review.notes, q.key) ?? ""}
                          </p>
                        )),
                    )}
                    {application.sections.filter((s) => own(review.sectionNotes, s.id)).map((s) => (
                      <p key={s.id} className={styles.note}>
                        {s.label}: {own(review.sectionNotes, s.id)}
                      </p>
                    ))}
                  </details>
                ))}
              </section>
              <DecidePanelSlot application={application} api={api} admin={admin} adminFirst={adminFirst} retryAdminFirst={retry} onAdminFirst={marked} />
            </>
          ) : null}
        </aside>
      </div>
    </ApplicationsRoot>
  );
}
