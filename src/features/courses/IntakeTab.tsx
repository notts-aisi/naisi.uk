"use client";

import TestToChoice from "@/features/applications/kit/TestToChoice";
import type { TestTo } from "@/lib/applications/intakes/testDestination";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Card from "@/components/ui/Card";
import type { LeadChoice } from "@/lib/applications/intakes/adminLoad";
import { bodyOfForm, fieldOfError, formStateOf, inTheseFieldsWords, type IntakeFormState } from "@/lib/applications/intakes/formState";
import type { IntakePanel } from "@/lib/applications/intakes/panel";
import { applicationsCardOf } from "@/lib/applications/intakes/setUp/model";
import IntakeFields from "./IntakeFields";
import TimelineEditor from "./TimelineEditor";
import { saveIntakeRequest, sendConfirmationTestRequest, type IntakeBody } from "./intakeMutations";
import styles from "./courseAdmin.module.css";
import { HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * ONE INTAKE'S TAB on a course's page, for an admin: where it stands, then
 * its links into the course hub, then (for a per-course term) its
 * configuration, its timeline and the switch that opens and closes its
 * applications.
 *
 * An Autumn programme gets the first two and nothing editable: it is read
 * from its combined form without anything of the form being copied, and its
 * links lead to the hub and the Applications tab as they always have.
 *
 * Every save goes through the intake's own admin route and shows the
 * server's sentence when it refuses.
 *
 * The Applications card and stat say what the Settings tab says, in its own
 * words and with its own press (`applicationsCardOf`), read at `now`, the
 * moment the page was read; after a press, the note is where the intake
 * stands as the route's answer says.
 */

export const OPEN_BLOCKED_NO_TEST =
  "Send yourself a test of the confirmation email before opening applications. Nothing is sent to anybody else.";
export const COMBINED_NOTE = "This term has one combined application form. It is changed on the form's own page, and nothing about it is changed here.";
export const UNSAVED_NOTE = "The intake was made, but its details did not save. Set them below and save.";
export const UNSAVED_REASON_KEY = "naisi.addToTerm.unsaved";
export const SAVE_FIRST = "Save your changes first.";
export const SAVED_NOT_REFRESHED = "Saved, but the page could not be refreshed. Reload it to see what was saved.";

const subscribeNothing = () => () => {};

/** The sentence the add flow left for this intake (the route's, in this tab's labels), if storage is there to hold one. */
function readReason(): string | null {
  try {
    const reason = window.sessionStorage.getItem(UNSAVED_REASON_KEY);
    return reason === null ? null : inTheseFieldsWords(reason);
  } catch {
    return null;
  }
}

type Area = "details" | "timeline" | "switch";

function Stat({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className={styles.stat}>
      <dt className={styles.statLabel}>{label}</dt>
      <dd className={`${styles.statValue} ${mono ? styles.mono : ""}`}>{children}</dd>
    </div>
  );
}

export default function IntakeTab({
  panel,
  leads,
  unsaved,
  sharedInbox = null,
  now,
}: {
  panel: IntakePanel;
  leads: LeadChoice[];
  unsaved?: boolean;
  /** The moment the page was read, as an ISO string: the clock the Applications card is read at, as Settings is. */
  now: string;
  /** The society's shared inbox, which the test can go to beside the caller's own address; null when none is set. */
  sharedInbox?: string | null;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(panel);
  // Where the test goes: "me" until the person chooses the shared inbox.
  const [testTo, setTestTo] = useState<TestTo>("me");
  const [base, setBase] = useState<IntakeFormState>(() => formStateOf(panel));
  const [state, setState] = useState<IntakeFormState>(base);
  const [busy, setBusy] = useState<"details" | "timeline" | "switch" | null>(null);
  const [error, setError] = useState<{ area: Area; text: string } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  // The server's own sentence about why the details did not save when the intake was made.
  const reason = useSyncExternalStore(subscribeNothing, () => (unsaved ? readReason() : null), () => null);

  /** `done` is the note once it lands: a sentence, or one read from the intake as the route answers with it. */
  async function save(kind: Area, body: IntakeBody, done: string | ((intake: IntakePanel) => string)) {
    setBusy(kind);
    setError(null);
    setSaved(null);
    try {
      const { intake } = await saveIntakeRequest<IntakePanel>(current.termId, current.intakeId, body);
      router.refresh();
      if (!intake) {
        // Saved, but the answer carried no intake: say so rather than show old values as new.
        setError({ area: kind, text: SAVED_NOT_REFRESHED });
        return;
      }
      setCurrent(intake);
      const next = formStateOf(intake);
      setBase(next);
      setState(next);
      setSaved(typeof done === "string" ? done : done(intake));
    } catch (err) {
      // The route's sentence, in this tab's own labels.
      setError({ area: kind, text: err instanceof Error ? inTheseFieldsWords(err.message) : "That did not save. Try again." });
    } finally {
      setBusy(null);
    }
  }

  /** Sends the confirmation email to the caller's own address and says, honestly, what happened. */
  async function sendTest() {
    setTesting(true);
    setTestNote(null);
    try {
      const { sentTo } = await sendConfirmationTestRequest(current.termId, current.intakeId, testTo);
      setCurrent((now) => ({ ...now, confirmation: "fresh" }));
      setTestNote({ ok: true, text: `Test sent to ${sentTo}. Nobody else was emailed.` });
      router.refresh();
    } catch (err) {
      setTestNote({ ok: false, text: err instanceof Error ? err.message : "The test did not send. Try again." });
    } finally {
      setTesting(false);
    }
  }

  function saveDetails() {
    const built = bodyOfForm(state, base);
    if (!built.ok) {
      setSaved(null);
      setError({ area: "details", text: built.error });
      return;
    }
    if (Object.keys(built.body).length === 0) {
      setError(null);
      setSaved("Nothing to save.");
      return;
    }
    void save("details", built.body, "Saved");
  }

  const dirty = (() => {
    const built = bodyOfForm(state, base);
    return !built.ok || Object.keys(built.body).length > 0;
  })();
  const detailsError = error?.area === "details" ? error.text : null;
  const named = detailsError ? fieldOfError(detailsError) : null;
  const perCourse = current.termKind === "per-course";
  const links = current.links;
  const switchState = current.applications;
  // What the Settings tab says and offers about this intake's applications, at the moment the page was read.
  const card = perCourse ? applicationsCardOf(current, new Date(now)) : null;
  const press = card?.button ?? null;
  // A press that opens them waits for the details to be saved, and, from a switch not on, for a current test.
  const opens = press !== null && press.body.applications === "open";
  const blockedSentence = opens && switchState !== "open" && current.confirmation !== "fresh" ? OPEN_BLOCKED_NO_TEST : null;

  return (
    <div className={styles.panel}>
      {unsaved && (
        <p role="status" className={styles.sentence}>
          {UNSAVED_NOTE}
          {reason ? ` ${reason}` : ""}
        </p>
      )}
      <dl className={styles.stats}>
        <Stat label="Where it stands">{current.statusWords}</Stat>
        <Stat label="Apply by" mono>{current.applyByWords ?? "Not set"}</Stat>
        <Stat label="Places">{current.placesWords}</Stat>
        <Stat label="Lead">{current.leadName ?? "Nobody yet"}</Stat>
        <Stat label="How people join">{current.joinWords}</Stat>
        <Stat label="Results by" mono>{current.resultsByWords ?? "Not set"}</Stat>
        <Stat label="Week 1 starts" mono>{current.week1Words ?? "Not set"}</Stat>
        {card && <Stat label="Applications">{card.stat}</Stat>}
      </dl>

      <nav className={styles.links} aria-label={`${current.tabName} in the course hub`}>
        {!perCourse && (
          <Link href={links.hub} className={styles.linkButton}>
            Open the programme
          </Link>
        )}
        {links.applications && (
          <Link href={links.applications} className={styles.linkButton}>
            Applications
          </Link>
        )}
        <Link href={links.groups} className={styles.linkButton}>
          Groups
        </Link>
        <Link href={links.weeks} className={styles.linkButton}>
          Weeks
        </Link>
      </nav>
      <p className={styles.quietNote}>
        Everything a run used to hold sits in the intake&apos;s tabs. There&apos;s no separate run to set up.
      </p>

      {!perCourse && <p className={styles.quietNote}>{COMBINED_NOTE}</p>}

      {perCourse && (
        <>
          {card && (
            <Card padding="lg">
              <div className={styles.panel}>
                <h2 className={styles.dialogTitle}>Applications</h2>
                <p className={styles.quietNote}>{card.sentence}</p>
                {blockedSentence && <p className={styles.sentence}>{blockedSentence}</p>}
                <div className={styles.actions}>
                  <TestToChoice id="confirmation-test-to" value={testTo} onChange={setTestTo} sharedInbox={sharedInbox} disabled={testing || busy !== null} />
                  <HydratedUiButton variant="secondary" onClick={() => void sendTest()} disabled={testing || busy !== null}>
                    {testing ? "Sending…" : "Send me a test"}
                  </HydratedUiButton>
                  {current.confirmation === "fresh" && !testNote && (
                    <span role="status" className={styles.quietNote}>
                      The confirmation email has been tested as it is worded now.
                    </span>
                  )}
                  {testNote && (
                    <span role={testNote.ok ? "status" : "alert"} className={testNote.ok ? styles.quietNote : styles.error}>
                      {testNote.text}
                    </span>
                  )}
                </div>
                {opens && dirty && <p className={styles.sentence}>{SAVE_FIRST}</p>}
                {press && (
                  <div className={styles.actions}>
                    <HydratedUiButton
                      variant={opens ? "primary" : "secondary"}
                      // The note says where the intake stands once the press lands, as the route's answer says it.
                      onClick={() => save("switch", press.body, (saved) => saved.statusWords)}
                      disabled={busy !== null || (opens && dirty)}
                    >
                      {press.label}
                    </HydratedUiButton>
                  </div>
                )}
                {error?.area === "switch" && (
                  <p role="alert" className={styles.error}>
                    {error.text}
                  </p>
                )}
              </div>
            </Card>
          )}

          <Card padding="lg">
            <div className={styles.panel}>
              <h2 className={styles.dialogTitle}>Details</h2>
              <IntakeFields
                idPrefix={`intake-${current.intakeId}`}
                state={state}
                onChange={(patch) => setState((now) => ({ ...now, ...patch }))}
                leads={leads}
                disabled={busy !== null}
                fieldError={detailsError && named ? { key: named, text: detailsError } : null}
              />
              <div className={styles.actions}>
                <HydratedUiButton onClick={saveDetails} disabled={busy !== null}>
                  {busy === "details" ? "Saving…" : "Save the details"}
                </HydratedUiButton>
                {saved && !error && <span role="status" className={styles.quietNote}>{saved}</span>}
              </div>
              {detailsError && !named && (
                <p role="alert" className={styles.error}>
                  {detailsError}
                </p>
              )}
            </div>
          </Card>

          {current.timeline && (
            <Card padding="lg">
              <TimelineEditor
                // A fresh editor when the saved timeline comes back, so it reads what was stored.
                key={JSON.stringify(current.timeline)}
                initial={current.timeline}
                saving={busy === "timeline"}
                onSave={(timeline) => void save("timeline", { timeline }, "Timeline saved")}
                error={error?.area === "timeline" ? error.text : null}
              />
            </Card>
          )}

          {saved && !error && saved !== "Nothing to save." && <p role="status" className={styles.quietNote}>{saved}</p>}
        </>
      )}
    </div>
  );
}
