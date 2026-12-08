"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import type { LeadChoice } from "@/lib/applications/intakes/adminLoad";
import { bodyOfForm, formStateOf, type IntakeFormState } from "@/lib/applications/intakes/formState";
import type { IntakePanel } from "@/lib/applications/intakes/panel";
import { SWITCH_WORDS } from "@/lib/applications/intakes/words";
import IntakeFields from "./IntakeFields";
import TimelineEditor from "./TimelineEditor";
import { saveIntakeRequest, type IntakeBody } from "./intakeMutations";
import styles from "./courseAdmin.module.css";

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
 */

export const OPEN_BLOCKED_NO_TEST =
  "Send yourself a test of the confirmation email before opening applications. Nothing is sent to anybody else.";
export const COMBINED_NOTE = "This is Autumn's combined form. It is changed on the form's own page, and nothing about it is changed here.";
export const UNSAVED_NOTE = "The intake was made, but its details did not save. Set them below and save.";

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
}: {
  panel: IntakePanel;
  leads: LeadChoice[];
  unsaved?: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(panel);
  const [base, setBase] = useState<IntakeFormState>(() => formStateOf(panel));
  const [state, setState] = useState<IntakeFormState>(base);
  const [busy, setBusy] = useState<"details" | "timeline" | "switch" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const perCourse = current.termKind === "per-course";

  async function save(kind: "details" | "timeline" | "switch", body: IntakeBody, done: string) {
    setBusy(kind);
    setError(null);
    setSaved(null);
    try {
      const { intake } = await saveIntakeRequest<IntakePanel>(current.termId, current.intakeId, body);
      if (intake) {
        setCurrent(intake);
        const next = formStateOf(intake);
        setBase(next);
        setState(next);
      }
      setSaved(done);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not save. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function saveDetails() {
    const built = bodyOfForm(state, base);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    if (Object.keys(built.body).length === 0) {
      setSaved("Nothing to save.");
      return;
    }
    void save("details", built.body, "Saved");
  }

  const links = current.links;
  const switchState = current.applications;
  const blockedSentence =
    current.confirmation !== "fresh" && switchState !== "open" ? OPEN_BLOCKED_NO_TEST : null;

  return (
    <div className={styles.panel}>
      {unsaved && <p role="status" className={styles.sentence}>{UNSAVED_NOTE}</p>}
      <dl className={styles.stats}>
        <Stat label="Where it stands">{current.statusWords}</Stat>
        <Stat label="Apply by" mono>{current.applyByWords ?? "Not set"}</Stat>
        <Stat label="Places">{current.placesWords}</Stat>
        <Stat label="Lead">{current.leadName ?? "Nobody yet"}</Stat>
        <Stat label="How people join">{current.joinWords}</Stat>
        <Stat label="Results by" mono>{current.resultsByWords ?? "Not set"}</Stat>
        <Stat label="Week 1 starts" mono>{current.week1Words ?? "Not set"}</Stat>
        {perCourse && <Stat label="Applications">{SWITCH_WORDS[switchState ?? "draft"]}</Stat>}
      </dl>

      <nav className={styles.links} aria-label={`${current.tabName} in the course hub`}>
        <Link href={links.hub} className={styles.linkButton}>
          Open the programme
        </Link>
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
          <Card padding="lg">
            <div className={styles.panel}>
              <h2 className={styles.dialogTitle}>Applications</h2>
              <p className={styles.quietNote}>
                {switchState === "open"
                  ? "Applications are open. Closing them stops new ones; people who have sent one keep it."
                  : switchState === "closed"
                    ? "Applications are closed. You can open them again."
                    : "Applications are not open yet. They open when you press the button, if the intake has an apply-by date and its confirmation email has been tested."}
              </p>
              {blockedSentence && <p className={styles.sentence}>{blockedSentence}</p>}
              <div className={styles.actions}>
                {switchState === "open" ? (
                  <Button variant="secondary" onClick={() => save("switch", { applications: "closed" }, "Applications closed")} disabled={busy !== null}>
                    Close applications
                  </Button>
                ) : (
                  <Button onClick={() => save("switch", { applications: "open" }, "Applications open")} disabled={busy !== null}>
                    {switchState === "closed" ? "Open applications again" : "Open applications"}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          <Card padding="lg">
            <div className={styles.panel}>
              <h2 className={styles.dialogTitle}>Details</h2>
              <IntakeFields
                idPrefix={`intake-${current.intakeId}`}
                state={state}
                onChange={(patch) => setState((now) => ({ ...now, ...patch }))}
                leads={leads}
                disabled={busy !== null}
              />
              <div className={styles.actions}>
                <Button onClick={saveDetails} disabled={busy !== null}>
                  {busy === "details" ? "Saving…" : "Save the details"}
                </Button>
              </div>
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
              />
            </Card>
          )}

          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {saved && !error && <p role="status" className={styles.quietNote}>{saved}</p>}
        </>
      )}
    </div>
  );
}
