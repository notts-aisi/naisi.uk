"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Field, Input } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import { makeTerm } from "./intakeMutations";
import styles from "./courseAdmin.module.css";
import { HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * MAKE A TERM, on the Programmes page, for an admin: a name ("Spring 2027")
 * and its first and last day. It makes an empty term whose courses each take
 * their own applications, and opens its page. Courses are added to it from
 * each course's page. The route refuses everybody who is not an admin.
 */
export default function MakeTermButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [startsOn, setStartsOn] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Which field a refusal is about, so it sits beside that field. */
  const field = error ? (/name/i.test(error) ? "name" : /day|date/i.test(error) ? "days" : null) : null;

  function openDialog() {
    setLabel("");
    setStartsOn("");
    setEndsOn("");
    setError(null);
    setOpen(true);
  }

  async function submit() {
    setSaving(true);
    setError(null);
    try {
      const made = await makeTerm({ label, startsOn, endsOn });
      router.push(`/admin/admissions/forms/${encodeURIComponent(made.id)}`);
      router.refresh();
      setOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <HydratedUiButton onClick={openDialog}>Make a term</HydratedUiButton>
      <Modal open={open} onClose={() => (saving ? undefined : setOpen(false))} ariaLabel="Make a term" width="sm">
        <div className={styles.dialog}>
          <h2 className={styles.dialogTitle}>Make a term</h2>
          <Field
            id="term-name"
            label="Name"
            hint="A season and a year."
            error={field === "name" ? <span id="term-name-error" role="alert">{error}</span> : undefined}
          >
            <Input
              id="term-name"
              value={label}
              maxLength={80}
              onChange={(e) => setLabel(e.target.value)}
              disabled={saving}
              aria-invalid={field === "name" ? true : undefined}
              aria-describedby={field === "name" ? "term-name-error" : undefined}
            />
          </Field>
          <div className={styles.fieldGrid}>
            <Field
              id="term-first"
              label="First day"
              error={field === "days" ? <span id="term-days-error" role="alert">{error}</span> : undefined}
            >
              <Input
                id="term-first"
                type="date"
                value={startsOn}
                onChange={(e) => setStartsOn(e.target.value)}
                disabled={saving}
                aria-invalid={field === "days" ? true : undefined}
                aria-describedby={field === "days" ? "term-days-error" : undefined}
              />
            </Field>
            <Field id="term-last" label="Last day">
              <Input
                id="term-last"
                type="date"
                value={endsOn}
                onChange={(e) => setEndsOn(e.target.value)}
                disabled={saving}
                aria-invalid={field === "days" ? true : undefined}
                aria-describedby={field === "days" ? "term-days-error" : undefined}
              />
            </Field>
          </div>
          <p className={styles.quietNote}>The term starts empty. Add each course to it from the course&apos;s own page.</p>
          {error && !field && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.dialogActions}>
            <HydratedUiButton variant="ghost" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </HydratedUiButton>
            <HydratedUiButton onClick={submit} disabled={saving}>
              {saving ? "Making…" : "Make the term"}
            </HydratedUiButton>
          </div>
        </div>
      </Modal>
    </>
  );
}
