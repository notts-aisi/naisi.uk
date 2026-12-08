"use client";

import { useCallback, useEffect, useState } from "react";
import Select from "@/components/ui/Select";
import type { SetupView } from "@/lib/applications/intakes/review/read";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { changeSetup, loadSetup, saveReviewers } from "./reviewClient";
import styles from "./intakeReview.module.css";

/**
 * Who reviews what, for an intake's deciders: every reviewer reads every
 * application, or batches; reviews needed per application; "Split evenly";
 * "Make a batch from the filter"; the coverage; each reviewer with their
 * batch, how many they have done and Reassign; and a picker of the people
 * who can be added (never a typed id). The server checks every person again
 * when they are named and when they are moved.
 */

export default function ReviewersAndBatches({ paths }: { paths: ReviewPaths }) {
  const [setup, setSetup] = useState<SetupView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needed, setNeeded] = useState("1");
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [label, setLabel] = useState("");
  const [batchReviewer, setBatchReviewer] = useState("");
  const [stage, setStage] = useState("");

  const refresh = useCallback(async () => {
    try {
      const next = (await loadSetup(paths.api)).setup;
      setSetup(next);
      setNeeded(String(next.reviewsNeeded));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not load.");
    }
  }, [paths.api]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  async function run(work: () => Promise<string | null | void>) {
    setBusy(true);
    setSaid(null);
    try {
      const sentence = await work();
      await refresh();
      if (typeof sentence === "string") setSaid(sentence);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not save.");
    } finally {
      setBusy(false);
    }
  }

  if (!setup) return <p className={styles.note}>{error ?? "Loading."}</p>;
  const reviewerUids = setup.reviewers.map((person) => person.uid);
  const share = setup.coverage.total > 0 ? Math.round((setup.coverage.have / setup.coverage.total) * 100) : 0;
  const addable = setup.candidates.filter((person) => !reviewerUids.includes(person.uid));

  return (
    <div className={styles.columns}>
      <section className={`${styles.card} ${styles.colNarrow}`}>
        <h2 className={styles.cardTitle}>Who reviews what</h2>
        {setup.modeUnreadable ? (
          <p className={styles.error}>This course’s review mode could not be read, so reviewers see nothing until you choose one below.</p>
        ) : null}
        <label className={styles.radio}>
          <input type="radio" name="mode" checked={setup.reviewMode === "everyone" && !setup.modeUnreadable} disabled={busy} onChange={() => run(async () => void (await changeSetup(paths.api, { kind: "mode", reviewMode: "everyone" })))} />
          Every reviewer reviews every application
        </label>
        <label className={styles.radio}>
          <input type="radio" name="mode" checked={setup.reviewMode === "batches" && !setup.modeUnreadable} disabled={busy} onChange={() => run(async () => void (await changeSetup(paths.api, { kind: "mode", reviewMode: "batches" })))} />
          Batches
        </label>
        {setup.reviewMode === "batches" && setup.batches.length === 0 ? (
          <p className={styles.note}>No batches are made yet, so reviewers see nothing. Split evenly, or make a batch below.</p>
        ) : null}
        <label className={styles.field}>
          Reviews needed per application
          <input className={styles.input} style={{ width: "6rem" }} inputMode="numeric" value={needed} onChange={(event) => setNeeded(event.target.value)} />
        </label>
        <div className={styles.buttons}>
          <button type="button" className={`${styles.view} ${styles.viewOn}`} disabled={busy} onClick={() => run(async () => void (await changeSetup(paths.api, { kind: "needed", reviewsNeeded: Number(needed) })))}>
            Save
          </button>
          <button type="button" className={`${styles.view} ${styles.viewOn}`} disabled={busy || reviewerUids.length === 0} onClick={() => run(async () => (await changeSetup(paths.api, { kind: "split" })).sentence)}>
            Split evenly
          </button>
        </div>
        <div className={styles.field}>
          Make a batch from the filter
          <input className={styles.input} placeholder="Name the batch" value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} />
          <Select aria-label="Which applications" value={stage} onChange={(event) => setStage(event.target.value)}>
            <option value="">Every sent application</option>
            <option value="sent">Sent, no review yet</option>
            <option value="in-review">In review</option>
          </Select>
          <Select aria-label="Who reads it" value={batchReviewer} onChange={(event) => setBatchReviewer(event.target.value)}>
            <option value="">Who reads it</option>
            {setup.reviewers.map((person) => (
              <option key={person.uid} value={person.uid}>
                {person.name}
              </option>
            ))}
          </Select>
          <button
            type="button"
            className={styles.view}
            disabled={busy || !label.trim() || !batchReviewer}
            onClick={() => run(async () => (await changeSetup(paths.api, { kind: "from-filter", label, reviewerUids: [batchReviewer], filters: stage ? { stage } : {} })).sentence)}
          >
            Make a batch from the filter
          </button>
        </div>
        <div>
          <span>
            Coverage: {setup.coverage.have} of {setup.coverage.total} applications have {setup.coverage.needed} {setup.coverage.needed === 1 ? "review" : "reviews"}
          </span>
          <div className={styles.bar} role="img" aria-label={`${share} per cent covered`}>
            <div className={`${styles.barFill} ${styles.barOk}`} style={{ width: `${share}%` }} />
          </div>
        </div>
        {said ? <p className={styles.said} role="status">{said}</p> : null}
        {error ? <p className={styles.error} role="alert">{error}</p> : null}
      </section>

      <section className={`${styles.card} ${styles.colWide}`}>
        <h2 className={styles.cardTitle}>Reviewers</h2>
        {setup.reviewers.length === 0 ? <p className={styles.note}>Nobody reviews this course yet.</p> : null}
        {setup.reviewers.map((person) => (
          <div key={person.uid} className={styles.person}>
            <span className={styles.personName}>{person.name}</span>
            <span className={styles.note}>{person.batchLabel ? `${person.batchLabel} · ${person.batchSize}` : "No batch"}</span>
            <span className={styles.note}>{person.done} done</span>
            {setup.batches.length > 0 ? (
              <Select
                aria-label={`Reassign ${person.name}`}
                value={person.batchId ?? ""}
                disabled={busy}
                onChange={(event) => run(async () => void (await changeSetup(paths.api, { kind: "reassign", reviewerUid: person.uid, batchId: event.target.value || null })))}
              >
                <option value="">Reassign</option>
                {setup.batches.map((batch) => (
                  <option key={batch.id} value={batch.id}>
                    {batch.label}
                  </option>
                ))}
              </Select>
            ) : null}
            <button type="button" className={styles.view} disabled={busy} onClick={() => run(async () => void (await saveReviewers(paths.api, reviewerUids.filter((uid) => uid !== person.uid))))}>
              Remove
            </button>
          </div>
        ))}
        {adding ? (
          <div className={styles.buttons}>
            <Select aria-label="Add a reviewer" value={pick} onChange={(event) => setPick(event.target.value)}>
              <option value="">Choose a person</option>
              {addable.map((person) => (
                <option key={person.uid} value={person.uid}>
                  {person.fullName}
                </option>
              ))}
            </Select>
            <button
              type="button"
              className={`${styles.view} ${styles.viewOn}`}
              disabled={busy || !pick}
              onClick={() =>
                run(async () => {
                  await saveReviewers(paths.api, [...reviewerUids, pick]);
                  setPick("");
                  setAdding(false);
                })
              }
            >
              Add
            </button>
          </div>
        ) : (
          <button type="button" className={styles.view} style={{ alignSelf: "flex-start", borderStyle: "dashed" }} onClick={() => setAdding(true)}>
            + Add a reviewer to this intake
          </button>
        )}
      </section>
    </div>
  );
}
