"use client";

import { useCallback, useState } from "react";
import ProgrammeMark from "@/components/ProgrammeMark";
import { CREST_KEYS, crestName } from "@/components/ProgrammeCrest";
import CountedTextarea from "@/components/ui/CountedTextarea";
import { CalmNotice } from "@/components/ui/EditorParts";
import { Field, Input } from "@/components/ui/Input";
import ResponsiveSelect, { type ResponsiveSelectOption } from "@/components/ui/ResponsiveSelect";
import { HOURS_A_WEEK, hoursTyped, readSentDetails, type CourseDetails } from "@/lib/courses/courseOwnPages/details";
import type { CourseDetailsEditorData } from "@/lib/courses/courseOwnPages/editorData";
import { londonClockLabel } from "@/lib/courses/londonLabels";
import { COURSE_DETAILS_WORDS as W, COURSE_OWN_PAGES_WORDS } from "@/lib/courses/weekEditor/words/courseDetails";
import { useHydrated } from "@/hooks/useHydrated";
import { crestForCourse } from "@/lib/crests/resolve";
import { COURSE_FIELD_LIMITS } from "@/lib/firestore/courses";
import PageFrame from "../pageFrame/PageFrame";
import { pageSaveOutcomeOf, type PageSaveOutcome } from "../pageFrame/sendPageSave";
import styles from "./courseDetailsEditor.module.css";

/**
 * A COURSE'S DETAILS IN THE EDITOR: the frame every editor page that is not a
 * week has (`PageFrame`: Weeks, the course and term, "The course’s own pages ·
 * Course details", Save, and its own line under Save, since what is saved here
 * is read in every term and on the public pages), and under it the six fields
 * the course already has: Name, Tagline, Hours a week, Crest, Colour and The
 * line on certificates.
 *
 * THE NAME IS AN ADMIN'S: an admin is given its field; anybody else is shown
 * the name, with nothing to focus that looks editable, and one line that says
 * only an admin changes it. Their Save sends no name, and the Save's route
 * refuses one that differs whoever sends it.
 *
 * THE OWNER'S RULE: an edit goes live on Save, never as it is typed. What is
 * typed is held in this page alone and sent only when Save is pressed, whole,
 * to the details' Save (`PUT /api/courses/[courseId]/details`) with the mark
 * the page opened on; checked here first by the same check the route makes
 * (`readSentDetails`), so details the Save would refuse say so without a
 * request.
 *
 * Every field is shut until the page's script has taken it over
 * (`useHydrated`): a field is the page's own state, so anything typed into
 * the server's markup before then would be written over.
 */

/** A stored key as its picker holds it: "" for none. */
const pickedOf = (key: string | null): string => (key === null ? "" : key);
/** A picker's choice as the Save sends it: null for none. */
const sentOf = (picked: string): string | null => (picked === "" ? null : picked);

/** What is typed into the six, as the fields hold it. */
type Typed = { title: string; tagline: string; hours: string; crest: string; colour: string; credit: string };

function typedOf(details: CourseDetails): Typed {
  return {
    title: details.title,
    tagline: details.tagline,
    hours: details.estimatedWeeklyHours === null ? "" : String(details.estimatedWeeklyHours),
    crest: pickedOf(details.crest),
    colour: pickedOf(details.colour),
    credit: details.credit,
  };
}

const sameTyped = (a: Typed, b: Typed) =>
  a.title === b.title && a.tagline === b.tagline && a.hours === b.hours && a.crest === b.crest && a.colour === b.colour && a.credit === b.credit;

const CREST_OPTIONS: ResponsiveSelectOption[] = [{ value: "", label: W.noCrest }, ...CREST_KEYS.map((key) => ({ value: key, label: crestName(key) }))];
const COLOUR_OPTIONS: ResponsiveSelectOption[] = [{ value: "", label: W.noColour }, ...CREST_KEYS.map((key) => ({ value: key, label: crestName(key) }))];

/** The one write the page makes: the six, to the details' Save, only when Save is pressed. */
function useSendDetailsSave(courseId: string): (body: Record<string, unknown>) => Promise<PageSaveOutcome> {
  return useCallback(
    async (body: Record<string, unknown>) => {
      try {
        const res = await fetch(`/api/courses/${encodeURIComponent(courseId)}/details`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          cache: "no-store",
        });
        return pageSaveOutcomeOf(res.status, await res.json().catch(() => ({})), W.pageName);
      } catch {
        return pageSaveOutcomeOf(null, null, W.pageName, typeof navigator === "undefined" ? true : navigator.onLine);
      }
    },
    [courseId],
  );
}

export default function CourseDetailsEditor({ data }: { data: CourseDetailsEditorData }) {
  const [stored, setStored] = useState(data.stored);
  const [typed, setTyped] = useState<Typed>(() => typedOf(data.stored));
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const send = useSendDetailsSave(data.courseId);
  const hydrated = useHydrated();
  const shut = saving || !hydrated;
  const unsaved = !sameTyped(typed, typedOf(stored));
  const set = (patch: Partial<Typed>) => setTyped((now) => ({ ...now, ...patch }));
  // The crest as it would show, beside its picker: the resolver's answer for the course with the crest picked.
  const shownCrest = crestForCourse({ crest: CREST_KEYS.find((key) => key === typed.crest) ?? null });

  const save = async () => {
    if (saving || !unsaved) return;
    const body: Record<string, unknown> = {
      mark: stored.mark,
      ...(data.admin ? { title: typed.title } : {}),
      tagline: typed.tagline,
      estimatedWeeklyHours: hoursTyped(typed.hours),
      crest: sentOf(typed.crest),
      colour: sentOf(typed.colour),
      credit: typed.credit,
    };
    // The route's own check, first: details it would refuse say so without a request.
    const checked = readSentDetails(body, data.admin);
    if ("error" in checked) {
      setSaid(checked.error);
      return;
    }
    setSaving(true);
    const outcome = await send(body);
    setSaving(false);
    if (outcome.kind === "refused") {
      setSaid(outcome.problem);
      return;
    }
    setSaid(null);
    const next: CourseDetails = { ...checked.details, title: data.admin && checked.details.title !== null ? checked.details.title : stored.title };
    setStored({ ...next, mark: outcome.mark });
    setTyped(typedOf(next));
    if (outcome.kind === "saved") setSavedAt(londonClockLabel(new Date()));
  };

  return (
    <PageFrame
      // The top bar names and draws the course as stored now: after a Save, its new name and crest.
      data={{ ...data, courseName: stored.title || data.courseName, shownCrest: crestForCourse(stored) }}
      pageName={W.pageName}
      crumb={COURSE_OWN_PAGES_WORDS.title}
      unsaved={unsaved}
      saving={saving}
      savedAt={savedAt}
      onSave={() => void save()}
      saveNote={W.saveNote}
      seeItAsHref={null}
      menu={[]}
      notices={said ? <CalmNotice tone="warn" words={said} /> : null}
    >
      <h1 className={styles.title}>{W.pageName}</h1>
      <div className={styles.fields}>
        {data.admin ? (
          <Field id="course-details-name" label={W.name} hint={W.nameHint}>
            <Input
              id="course-details-name"
              value={typed.title}
              onChange={(event) => set({ title: event.target.value })}
              maxLength={COURSE_FIELD_LIMITS.title}
              disabled={shut}
            />
          </Field>
        ) : (
          <div className={styles.shown}>
            <p className={styles.label}>{W.name}</p>
            <p className={styles.name}>{stored.title}</p>
            <p className={styles.hint}>{W.nameByAdmin}</p>
          </div>
        )}

        <Field id="course-details-tagline" label={W.tagline}>
          <CountedTextarea
            id="course-details-tagline"
            value={typed.tagline}
            onChange={(event) => set({ tagline: event.target.value })}
            max={COURSE_FIELD_LIMITS.tagline}
            rows={2}
            disabled={shut}
          />
        </Field>

        <div className={styles.hours}>
          <Field id="course-details-hours" label={W.hours}>
            <Input
              id="course-details-hours"
              type="number"
              inputMode="numeric"
              min={HOURS_A_WEEK.min}
              max={HOURS_A_WEEK.max}
              step={1}
              value={typed.hours}
              onChange={(event) => set({ hours: event.target.value })}
              disabled={shut}
            />
          </Field>
        </div>

        <div className={styles.crestRow}>
          <ProgrammeMark shown={shownCrest} size={48} />
          <div className={styles.choice}>
            <Field id="course-details-crest" label={W.crest}>
              <ResponsiveSelect
                id="course-details-crest"
                value={typed.crest}
                onChange={(crest) => set({ crest })}
                options={CREST_OPTIONS}
                ariaLabel={W.crest}
                disabled={shut}
              />
            </Field>
          </div>
        </div>

        <div className={styles.choice}>
          <Field id="course-details-colour" label={W.colour}>
            <ResponsiveSelect
              id="course-details-colour"
              value={typed.colour}
              onChange={(colour) => set({ colour })}
              options={COLOUR_OPTIONS}
              ariaLabel={W.colour}
              disabled={shut}
            />
          </Field>
        </div>

        <Field id="course-details-credit" label={W.credit} hint={W.creditHint}>
          <Input
            id="course-details-credit"
            value={typed.credit}
            onChange={(event) => set({ credit: event.target.value })}
            maxLength={COURSE_FIELD_LIMITS.credit}
            disabled={shut}
          />
        </Field>
      </div>
    </PageFrame>
  );
}
