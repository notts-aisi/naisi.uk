"use client";

import { useState } from "react";
import { CREST_KEYS, crestName } from "@/components/ProgrammeCrest";
import Card from "@/components/ui/Card";
import { Field } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import { COURSE_KINDS, isProgrammeColour, type CourseKind, type ProgrammeColour } from "@/lib/firestore/courses";
import { saveKindAndColour } from "./intakeMutations";
import adminStyles from "./adminCourses.module.css";
import styles from "./courseAdmin.module.css";
import { HydratedUiButton } from "@/components/ui/Hydrated";

/**
 * WHAT KIND OF COURSE THIS IS AND ITS COLOUR, on a course's Settings, for an
 * admin. A Save sends only the one its reader changed, or both when both
 * changed (`PUT /api/courses/[courseId]/kind-and-colour`), each one of its
 * list or none, so it never puts back a colour somebody else saved since the
 * page was read (an intake's lead saves one from Course details). A course
 * says its kind before it can be added to a term, and nothing guesses one.
 */
export const KIND_WORDS: Record<CourseKind, string> = { fellowship: "Fellowship", incubator: "Incubator" };

const KIND_OPTIONS: ResponsiveSelectOption[] = [
  { value: "", label: "Not said yet" },
  ...COURSE_KINDS.map((kind) => ({ value: kind, label: KIND_WORDS[kind] })),
];
const COLOUR_OPTIONS: ResponsiveSelectOption[] = [
  { value: "", label: "No colour" },
  ...CREST_KEYS.map((key) => ({ value: key, label: crestName(key) })),
];

export default function KindAndColourCard({
  courseId,
  kind,
  colour,
  onSaved,
}: {
  courseId: string;
  kind: CourseKind | null;
  colour: ProgrammeColour | null;
  onSaved: () => void;
}) {
  const [pickedKind, setPickedKind] = useState<string>(kind ?? "");
  const [pickedColour, setPickedColour] = useState<string>(colour ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const dirty = pickedKind !== (kind ?? "") || pickedColour !== (colour ?? "");

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      await saveKindAndColour(courseId, {
        ...(pickedKind !== (kind ?? "") ? { kind: COURSE_KINDS.find((each) => each === pickedKind) ?? null } : {}),
        ...(pickedColour !== (colour ?? "") ? { colour: isProgrammeColour(pickedColour) ? pickedColour : null } : {}),
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card padding="lg">
      <div className={adminStyles.section}>
        <div className={adminStyles.sectionHead}>
          <h2 className={adminStyles.sectionTitle}>Kind and colour</h2>
          <p className={adminStyles.sectionHint}>
            A course says whether it is a fellowship or an incubator before it can be added to a term. The colour is the
            one its page and its intakes are drawn in.
          </p>
        </div>
        <div className={styles.fieldGrid}>
          <Field id="course-kind" label="Kind">
            <ResponsiveSelect
              id="course-kind"
              value={pickedKind}
              onChange={setPickedKind}
              options={KIND_OPTIONS}
              ariaLabel="Kind"
              disabled={saving}
            />
          </Field>
          <Field id="course-colour" label="Colour">
            <ResponsiveSelect
              id="course-colour"
              value={pickedColour}
              onChange={setPickedColour}
              options={COLOUR_OPTIONS}
              ariaLabel="Colour"
              disabled={saving}
            />
          </Field>
        </div>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <HydratedUiButton onClick={save} disabled={saving || !dirty}>
            {saving ? "Saving…" : "Save kind and colour"}
          </HydratedUiButton>
          {saved && !dirty && <span className={styles.quietNote}>Saved</span>}
        </div>
      </div>
    </Card>
  );
}
