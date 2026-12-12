"use client";

import { useCallback, useEffect, useState } from "react";
import Select from "@/components/ui/Select";
import type { SetupView } from "@/lib/applications/intakes/review/read";
import { describeFilter, filterBody, type FilterState } from "./filterState";
import type { ReviewPaths } from "./IntakeReviewScreen";
import { changeSetup, loadSetup, changeReviewer, type BatchPreview } from "./reviewClient";
import styles from "./intakeReview.module.css";
import { HydratedButton } from "@/components/ui/Hydrated";

/**
 * Who reviews what, for an intake's deciders: every reviewer reads every
 * application, or batches; reviews needed per application; "Split evenly";
 * "Make a batch from the filter"; the coverage; each reviewer with their
 * batch, how many they have done and Reassign; and a picker of the people
 * who can be added (never a typed id). The server checks every person again
 * when they are named and when they are moved.
 *
 * "Make a batch from the filter" takes the filter as the All applications
 * list holds it right now, sent as it stands. It first asks the server what
 * it would do, and says how many applications would move out of other
 * batches, and only a second press does it.
 */

export default function ReviewersAndBatches({
  paths,
  initial,
  filters,
}: {
  paths: ReviewPaths;
  initial: SetupView | null;
  filters: FilterState;
}) {
  const [setup, setSetup] = useState<SetupView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [needed, setNeeded] = useState(String(initial?.reviewsNeeded ?? 1));
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState("");
  const [label, setLabel] = useState("");
  const [batchReaders, setBatchReaders] = useState<string[]>([]);
  const [preview, setPreview] = useState<BatchPreview | null>(null);
  const [reassigning, setReassigning] = useState<string | null>(null);
  const [target, setTarget] = useState("");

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
    if (initial) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh, initial]);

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
  const filterLines = describeFilter(filters, setup.batches);
  const batchBody = { kind: "from-filter", label, reviewerUids: batchReaders, filters: filterBody(filters) };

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
          <HydratedButton type="button" className={`${styles.view} ${styles.viewOn}`} disabled={busy} onClick={() => run(async () => void (await changeSetup(paths.api, { kind: "needed", reviewsNeeded: Number(needed) })))}>
            Save
          </HydratedButton>
          <HydratedButton type="button" className={`${styles.view} ${styles.viewOn}`} disabled={busy || reviewerUids.length === 0} onClick={() => run(async () => (await changeSetup(paths.api, { kind: "split" })).sentence)}>
            {setup.batches.length > 0 ? "Split the rest evenly" : "Split evenly"}
          </HydratedButton>
        </div>

        <fieldset className={styles.field} style={{ border: 0, margin: 0, padding: 0 }}>
          <legend style={{ fontWeight: 600 }}>Make a batch from the filter</legend>
          <span className={styles.note}>
            {filterLines.length > 0
              ? `The filter on All applications: ${filterLines.join(" · ")}.`
              : "No filter is set on All applications, so this is every sent application."}
          </span>
          <input className={styles.input} aria-label="Name the batch" placeholder="Name the batch" value={label} maxLength={60} onChange={(event) => { setLabel(event.target.value); setPreview(null); }} />
          {setup.reviewers.map((person) => (
            <label key={person.uid} className={styles.radio}>
              <input
                type="checkbox"
                checked={batchReaders.includes(person.uid)}
                onChange={(event) => {
                  setBatchReaders((current) => (event.target.checked ? [...current, person.uid] : current.filter((uid) => uid !== person.uid)));
                  setPreview(null);
                }}
              />
              {person.name} reads it
            </label>
          ))}
          <HydratedButton
            type="button"
            className={styles.view}
            disabled={busy || !label.trim() || batchReaders.length === 0}
            onClick={async () => {
              setBusy(true);
              setSaid(null);
              try {
                setPreview((await changeSetup(paths.api, { ...batchBody, dryRun: true })).preview);
                setError(null);
              } catch (err) {
                setError(err instanceof Error ? err.message : "That did not work.");
              } finally {
                setBusy(false);
              }
            }}
          >
            Make a batch from the filter
          </HydratedButton>
          {preview ? (
            <div role="status">
              <p>
                {preview.picked} {preview.picked === 1 ? "application matches" : "applications match"} and will be in {label}.
              </p>
              {preview.moving.map((each) => (
                <p key={each.label} className={styles.note}>
                  {each.count} of these {each.count === 1 ? "is" : "are"} in {each.label} and will move here.
                </p>
              ))}
              {preview.leaving.map((each) => (
                <p key={`${each.reviewerUid}:${each.batchLabel}`} className={styles.note}>
                  {setup.reviewers.find((person) => person.uid === each.reviewerUid)?.name ?? "A reviewer"} leaves {each.batchLabel}, which will then have no reviewer.
                </p>
              ))}
              {preview.leftOut > 0 ? (
                <p className={styles.note}>
                  {preview.leftOut} {preview.leftOut === 1 ? "application will be" : "applications will be"} left out because {preview.leftOut === 1 ? "it is" : "they are"} a reviewer’s own.
                </p>
              ) : null}
              <div className={styles.buttons}>
                <HydratedButton
                  type="button"
                  className={`${styles.view} ${styles.viewOn}`}
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const done = await changeSetup(paths.api, batchBody);
                      setPreview(null);
                      setLabel("");
                      setBatchReaders([]);
                      return done.sentence;
                    })
                  }
                >
                  Make the batch
                </HydratedButton>
                <HydratedButton type="button" className={styles.view} onClick={() => setPreview(null)}>
                  Cancel
                </HydratedButton>
              </div>
            </div>
          ) : null}
        </fieldset>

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
              reassigning === person.uid ? (
                <>
                  <Select aria-label={`Move ${person.name} to`} value={target} onChange={(event) => setTarget(event.target.value)}>
                    <option value="">No batch</option>
                    {setup.batches.map((batch) => (
                      <option key={batch.id} value={batch.id}>
                        {batch.label}
                      </option>
                    ))}
                  </Select>
                  <HydratedButton
                    type="button"
                    className={`${styles.view} ${styles.viewOn}`}
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        await changeSetup(paths.api, { kind: "reassign", reviewerUid: person.uid, batchId: target || null });
                        setReassigning(null);
                      })
                    }
                  >
                    Move
                  </HydratedButton>
                  <HydratedButton type="button" className={styles.view} onClick={() => setReassigning(null)}>
                    Cancel
                  </HydratedButton>
                </>
              ) : (
                <HydratedButton
                  type="button"
                  className={styles.view}
                  disabled={busy}
                  aria-label={`Reassign ${person.name}`}
                  onClick={() => {
                    setReassigning(person.uid);
                    setTarget(person.batchId ?? "");
                  }}
                >
                  Reassign
                </HydratedButton>
              )
            ) : null}
            <HydratedButton type="button" className={styles.view} disabled={busy} onClick={() => run(async () => void (await changeReviewer(paths.api, { remove: person.uid })))}>
              Remove
            </HydratedButton>
          </div>
        ))}
        {adding ? (
          <div className={styles.buttons}>
            <Select aria-label="Add a reviewer" value={pick} onChange={(event) => setPick(event.target.value)}>
              <option value="">Choose a person</option>
              {addable.map((person) => (
                <option key={person.uid} value={person.uid}>
                  {person.name}
                </option>
              ))}
            </Select>
            <HydratedButton
              type="button"
              className={`${styles.view} ${styles.viewOn}`}
              disabled={busy || !pick}
              onClick={() =>
                run(async () => {
                  await changeReviewer(paths.api, { add: pick });
                  setPick("");
                  setAdding(false);
                })
              }
            >
              Add
            </HydratedButton>
          </div>
        ) : (
          <HydratedButton type="button" className={styles.view} style={{ alignSelf: "flex-start", borderStyle: "dashed" }} onClick={() => setAdding(true)}>
            + Add a reviewer to this intake
          </HydratedButton>
        )}
      </section>
    </div>
  );
}
