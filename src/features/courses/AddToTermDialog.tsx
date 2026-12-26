"use client";

import { useState } from "react";
import { UNSAVED_REASON_KEY } from "./IntakeTab";
import { useRouter } from "next/navigation";
import { Field } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import type { LeadChoice, TermChoice } from "@/lib/applications/intakes/adminLoad";
import { EMPTY_INTAKE_FORM, bodyOfForm, type IntakeFormState } from "@/lib/applications/intakes/formState";
import { intakeTabId } from "@/lib/courses/coursePage/adminTabs";
import { programmePath } from "@/lib/courses/weeksTab/paths";
import IntakeFields from "./IntakeFields";
import { addCourseToTermRequest, saveIntakeRequest } from "./intakeMutations";
import styles from "./courseAdmin.module.css";
import { HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * ADD TO A TERM, from the head of a course's page. One press makes the
 * intake (the add-a-course route) and then saves what was filled in (the
 * intake's own route). Applications stay closed until somebody opens them on
 * the intake. Admins only: the page that draws it hands it to nobody else,
 * and both routes refuse everybody else.
 *
 * If the intake is made and its details do not save, the admin is taken to
 * the intake with the sentence, rather than left to press Add again and be
 * told the course is on the term already.
 */
export const ADD_BUTTON = "Add to a term";
export const NO_KIND = "Say whether this course is a fellowship or an incubator, under Settings, before adding it to a term.";
export const NO_FREE_TERM = "No term can take this course: every term has it already.";
export const NO_TERMS = "There is no term to add this course to. Make one on the Programmes page first.";

export default function AddToTermDialog({
  courseId,
  courseTitle,
  hasKind,
  terms,
  leads,
  lastTerm,
}: {
  courseId: string;
  courseTitle: string;
  hasKind: boolean;
  terms: TermChoice[];
  leads: LeadChoice[];
  lastTerm: { termId: string; label: string } | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const firstFree = terms.find((term) => term.unavailable === null)?.id ?? "";
  const [termId, setTermId] = useState(firstFree);
  const [state, setState] = useState<IntakeFormState>(EMPTY_INTAKE_FORM);
  const [fromLast, setFromLast] = useState<"last" | "blank">(lastTerm ? "last" : "blank");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the copy left out, said once the intake is made: the dialog stays to say it, then opens the intake. */
  const [leftOut, setLeftOut] = useState<{ sentences: string[]; target: string } | null>(null);

  /** Open with nothing left over from the last time. */
  function openDialog() {
    setTermId(firstFree);
    setState(EMPTY_INTAKE_FORM);
    setFromLast(lastTerm ? "last" : "blank");
    setError(null);
    setLeftOut(null);
    setOpen(true);
  }

  const term = terms.find((each) => each.id === termId) ?? null;
  const termOptions: ResponsiveSelectOption[] = terms.map((each) => ({
    value: each.id,
    label: each.unavailable ? `${each.label} (${each.unavailable})` : each.label,
    disabled: each.unavailable !== null,
  }));
  const formOptions: ResponsiveSelectOption<"last" | "blank">[] = [
    ...(lastTerm ? [{ value: "last" as const, label: `Start from ${lastTerm.label}'s questions` }] : []),
    { value: "blank", label: "Start blank" },
  ];

  async function submit() {
    if (!term) return;
    const built = bodyOfForm(state, null);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setSaving(true);
    setError(null);
    let intakeId: string;
    let notCopied: string[] = [];
    try {
      const added = await addCourseToTermRequest(term.id, { courseId, startFromLastIntake: fromLast === "last" });
      intakeId = added.intakeId;
      notCopied = Array.isArray(added.notCopied) ? added.notCopied : [];
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not save. Try again.");
      setSaving(false);
      return;
    }
    const target = `/admin/courses/${encodeURIComponent(courseId)}?tab=${encodeURIComponent(intakeTabId(term.id, intakeId))}`;
    // Where an admin lands once the intake is made: the guided page that sets it up.
    const setUp = `${programmePath(term.id, intakeId)}/set-up`;
    if (Object.keys(built.body).length > 0) {
      try {
        await saveIntakeRequest(term.id, intakeId, built.body);
      } catch (err) {
        // The intake exists now: leave the dialog and say on the intake that its details did not save, in the server's words.
        try {
          window.sessionStorage.setItem(UNSAVED_REASON_KEY, err instanceof Error ? err.message : "");
        } catch {
          // Storage may be blocked: the intake's general note stands alone.
        }
        if (notCopied.length > 0) {
          // Say what the copy left out first; opening the intake then carries the unsaved marker.
          setLeftOut({ sentences: notCopied, target: `${target}&unsaved=1` });
          setSaving(false);
          return;
        }
        router.push(`${target}&unsaved=1`);
        router.refresh();
        setOpen(false);
        setSaving(false);
        return;
      }
    }
    if (notCopied.length > 0) {
      // The intake is made. Say what was left out of its questions before leaving the dialog.
      setLeftOut({ sentences: notCopied, target: setUp });
      setSaving(false);
      return;
    }
    router.push(setUp);
    router.refresh();
    setTermId(firstFree);
    setState(EMPTY_INTAKE_FORM);
    setFromLast(lastTerm ? "last" : "blank");
    setOpen(false);
    setSaving(false);
  }

  return (
    <>
      <HydratedUiButton onClick={openDialog}>{ADD_BUTTON}</HydratedUiButton>
      <Modal open={open} onClose={() => (saving ? undefined : setOpen(false))} ariaLabel={`Add ${courseTitle} to a term`}>
        <div className={styles.dialog}>
          <h2 className={styles.dialogTitle}>Add {courseTitle} to a term</h2>
          {leftOut ? (
            <>
              {leftOut.sentences.map((sentence) => (
                <p key={sentence} role="status" className={styles.sentence}>
                  {sentence}
                </p>
              ))}
              <div className={styles.dialogActions}>
                <HydratedUiButton
                  onClick={() => {
                    router.push(leftOut.target);
                    router.refresh();
                    setLeftOut(null);
                    setTermId(firstFree);
                    setState(EMPTY_INTAKE_FORM);
                    setFromLast(lastTerm ? "last" : "blank");
                    setOpen(false);
                  }}
                >
                  Open the intake
                </HydratedUiButton>
              </div>
            </>
          ) : !hasKind ? (
            <p className={styles.sentence}>{NO_KIND}</p>
          ) : terms.length === 0 ? (
            <p className={styles.sentence}>{NO_TERMS}</p>
          ) : (
            <>
              <div className={styles.fieldGrid}>
                <Field id="add-term" label="Term">
                  <ResponsiveSelect
                    id="add-term"
                    value={termId}
                    onChange={setTermId}
                    options={termOptions}
                    ariaLabel="Term"
                    disabled={saving}
                  />
                </Field>
                <Field id="add-form" label="Application form">
                  <ResponsiveSelect<"last" | "blank">
                    id="add-form"
                    value={fromLast}
                    onChange={setFromLast}
                    options={formOptions}
                    ariaLabel="Application form"
                    disabled={saving}
                  />
                </Field>
              </div>
              <IntakeFields
                idPrefix="add"
                state={state}
                onChange={(patch) => setState((now) => ({ ...now, ...patch }))}
                leads={leads}
                disabled={saving}
              />
              <p className={styles.quietNote}>
                The term&apos;s shared sections are added for you. Applications stay closed until you open them on the intake.
              </p>
            </>
          )}
          {!leftOut && hasKind && terms.length > 0 && !firstFree && (
            <p className={styles.sentence}>{NO_FREE_TERM}</p>
          )}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {!leftOut ? (
            <div className={styles.dialogActions}>
              <HydratedUiButton variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
                Cancel
              </HydratedUiButton>
              <HydratedUiButton onClick={submit} disabled={saving || !hasKind || !term || term.unavailable !== null}>
                {saving ? "Adding…" : term ? `Add to ${term.label}` : ADD_BUTTON}
              </HydratedUiButton>
            </div>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
