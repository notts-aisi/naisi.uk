"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { doc, getDoc } from "firebase/firestore";
import ActionToast, { useActionToast } from "@/components/ui/ActionToast";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import DateTimePopover from "@/components/ui/DateTimePopover";
import { Field, Input } from "@/components/ui/Input";
import Modal from "@/components/ui/Modal";
import ResponsiveSelect from "@/components/ui/ResponsiveSelect";
import Switch from "@/components/ui/Switch";
import { useAuth } from "@/auth/AuthProvider";
import { getClientDb } from "@/lib/firebase/client";
import { AdminLoadingBar } from "@/features/admin/adminList";
import { useMembers } from "@/features/admin/useMembers";
import FormBuilder from "@/features/events/FormBuilder";
import {
  sanitizeSignupForm,
  validateQuestionLimits,
  type FormQuestion,
} from "@/lib/firestore/events";
import { ACADEMIC_YEAR_PATTERN, type UserDoc } from "@/lib/firestore/users";
import { isValidDateKey } from "@/lib/courses/weekPlan";
import { START_DATE_READ_ONLY, goneOutSinceOpened, groupPagePath } from "@/lib/courses/groupPage/words";
import { programmePath } from "@/lib/courses/weeksTab/paths";
import {
  COHORT_LIMITS,
  COHORT_TERMS,
  COHORT_TERM_LABELS,
  cohortLabel,
  normalizeCohort,
  type CohortTerm,
} from "@/lib/courses/cohortLabel";
import { ALLOWED_TRANSITIONS } from "@/lib/courses/runStatus";
import {
  ADD_GROUPS_ON_TIMES,
  COPY_CANT_REPLACE,
  NOBODY_IS_EMAILED,
  NOT_SET,
  OPEN_TIMES,
  OPEN_WEEKS,
  START_DATE_ON_INTAKE,
  WEEK_ONE_FIRST_TO_SAVE,
  WEEK_PLAN_ON_WEEKS,
  keepStatusWords,
  moveStatusWords,
  statusQuestionBody,
  statusQuestionTitle,
  weekOneFirstToSave,
} from "@/lib/courses/olderEditor/words";
import {
  COURSE_FIELD_LIMITS,
  COURSE_RUN_STATUSES,
  COURSE_RUN_STATUS_LABEL,
  normalizeCourseRun,
  type CourseRunDoc,
  type CourseRunStatus,
} from "@/lib/firestore/courses";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { CourseTemplateRow } from "@/lib/firestore/courseTemplates";
import { formatCivilDate, taughtWeekCount } from "./AdminCourseList";
import { setRunStatus, updateRun } from "./courseMutations";
import { useCourseGroups, useCourseRuns, useCourseWeeks } from "./useAdminCourses";
import {
  applyCurriculumSource,
  formatWireStamp,
  useCourseTemplates,
  type ApplyOutcome,
  type CurriculumSource,
} from "./useTemplates";
import GroupEditor, { NewGroupForm } from "./GroupEditor";
import PitchSettingsEditor from "./pitching/PitchSettingsEditor";
import RolePickers from "./RolePickers";
import GuideLoader from "./GuideLoader";
import RunDangerZone from "./RunDangerZone";
import SealedPredictionsPanel from "./SealedPredictionsPanel";
import SaveTemplateDialog from "./SaveTemplateDialog";
import TemplatePicker, { type TemplatePickerGroup } from "./TemplatePicker";
import WeekPlanBuilder from "./WeekPlanBuilder";
import styles from "./RunEditor.module.css";
// The template section's own classes. RunEditor.module.css is not this
// feature's to extend, and the picker, the dialogs and the outcome block are
// one visual family anyway — see the header of TemplatePicker.module.css.
import pickerStyles from "./TemplatePicker.module.css";

/**
 * The run editor — everything about one delivery of a course that isn't
 * curriculum: when it runs, when applications are open, who reviews them, and
 * which groups the cohort splits into.
 *
 * Saves are per section, not one giant form. The sections write through
 * different paths (client-direct `updateRun` where the rules express the
 * invariant; routes for status and role arrays), they fail independently, and
 * an admin editing the week plan shouldn't have their half-typed group name
 * validated at them. Each section reports through the one `ActionToast` this
 * page owns.
 */

type Props = {
  courseId: string;
  runId: string;
  /**
   * Publish has sent the run's groups out (`allocationPublishedAt`, read by
   * the page on the server). From then on the start date and the week plan
   * are read only (every group's weeks are dated from them, and
   * firestore.rules refuses a browser write to either) and each group card's
   * day, time and length are words with the way to the group's own page,
   * where a time changes from a week onwards with its people told.
   */
  groupsGoneOut?: boolean;
  /** The programme naming the run, whose Groups tab holds each group's page; null when none does. */
  groupPagesAt?: { roundId: string; programmeId: string } | null;
  /** That programme's short name ("AGI Strategy"), for the question before a status move; null when none. */
  programmeName?: string | null;
  /**
   * An intake of a per-course term names the run (read by the page on the
   * server). The run's first day is then the intake's week 1, set on the
   * intake's Dates and shown here read only; and while the run has none, the
   * database refuses every browser write of the run by anybody but an admin,
   * which the page says before a save is tried.
   */
  namedByIntake?: boolean;
  /**
   * On a run an intake names, that intake's people in a group, read by the
   * page on the server, so each group card's "N/M placed" reads a group's
   * size as the placing board does (`groupPlacesOf`); null on every other run.
   */
  groupSizing?: { peoplePerGroup: number | null } | null;
  /**
   * Somebody has ticked or written anything on this run (a `courseProgress`
   * or `courseExerciseResponses` row with its id), counted by the page on the
   * server: copying weeks in with Replace is then refused, and the page says
   * so before the press. The two copy routes count again in their
   * transactions and are the lock.
   */
  peopleStarted?: boolean;
};

/**
 * The page's one toast runner, as the sections take it. Derived from the hook
 * rather than restated so a change to its options cannot leave this file
 * typechecking against a shape the runner no longer has.
 */
type ToastRun = ReturnType<typeof useActionToast>["run"];

function statusTone(
  status: CourseRunStatus,
): "neutral" | "accent" | "success" | "danger" | "warning" {
  switch (status) {
    case "draft":
      return "neutral";
    case "applications-open":
      return "success";
    case "applications-closed":
      return "warning";
    case "running":
      return "accent";
    case "completed":
      return "neutral";
    case "cancelled":
      return "danger";
  }
}

/**
 * Cap on a run's application form. Mirrors the number firestore.rules enforces
 * on `courseRuns` (`applicationForm.size() <= 30`) and the identical constant
 * `courseMutations.ts` slices with — this copy exists so the editor can show
 * the budget and refuse a save before the write is rejected. Keep all three in
 * sync.
 */
const MAX_APPLICATION_FORM_QUESTIONS = 30;

/**
 * Tidy one authored question for storage.
 *
 * Two jobs, both load-bearing on THIS path specifically. Trimming keeps a
 * stray space out of a label the public apply page renders verbatim, and
 * dropping blank options stops the renderer drawing an unlabelled radio.
 *
 * More important: FormBuilder writes `undefined` into optional keys as you
 * clear them (`noneOption: e.target.value || undefined`). Events gets away
 * with that because its form crosses a `JSON.stringify` on the way to a route,
 * which silently drops undefined keys. A run's form is a CLIENT-DIRECT write,
 * so an `undefined` nested in the array would be refused by Firestore outright.
 */
function cleanQuestion(q: FormQuestion): FormQuestion {
  const label = q.label.trim();
  const cleaned =
    q.type === "singleSelect" || q.type === "multiSelect"
      ? { ...q, label, options: q.options.map((o) => o.trim()).filter(Boolean) }
      : { ...q, label };
  return Object.fromEntries(
    Object.entries(cleaned).filter(([, v]) => v !== undefined),
  ) as FormQuestion;
}

/**
 * Editor-side validation of the application form. Not a security boundary —
 * `sanitizeSignupForm` is the shape check and the rules cap the size. This
 * catches the half-finished states the builder can leave behind, which would
 * otherwise ship to a public page as a blank question or an unanswerable
 * choice, plus a per-question limit typed outside its range.
 *
 * Expects the questions UNCLAMPED, i.e. `sanitizeSignupForm(raw, {
 * clampLimits: false })`. A run's form is written client-direct, so there is no
 * route to refuse an out-of-range limit: clamping before the check would turn
 * a typed 5000 into a passing 4000 and store it without a word, while the
 * builder's own hint says saving is refused until it is fixed.
 */
function applicationFormError(questions: FormQuestion[]): string | null {
  if (questions.length > MAX_APPLICATION_FORM_QUESTIONS) {
    const over = questions.length - MAX_APPLICATION_FORM_QUESTIONS;
    return `That's ${over} question${over === 1 ? "" : "s"} over the limit of ${MAX_APPLICATION_FORM_QUESTIONS} — remove some before saving.`;
  }
  for (let i = 0; i < questions.length; i += 1) {
    const q = questions[i];
    if (!q.label.trim()) {
      return `Question ${i + 1} has no wording yet.`;
    }
    if (q.type === "singleSelect" || q.type === "multiSelect") {
      const filled = q.options.filter((o) => o.trim());
      if (filled.length < 2) {
        return `Question ${i + 1} needs at least two options to choose between.`;
      }
    }
  }
  const limitProblem = validateQuestionLimits(questions);
  if (limitProblem) return limitProblem.error;
  return null;
}

/**
 * One-shot read of the run doc. Local to the editor rather than in the shared
 * hooks module: this is a single document, not a list, so it has no business
 * in `useOneShotList` territory.
 *
 * `loading` is deliberately only ever true for the FIRST fetch. `reload()`
 * refetches in place so the section drafts (which reseed on the run object's
 * identity) settle onto saved values without the whole editor unmounting.
 */
function useCourseRun(runId: string) {
  const [run, setRun] = useState<CourseRunDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getDoc(doc(getClientDb(), "courseRuns", runId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setNotFound(true);
          setRun(null);
          return;
        }
        setNotFound(false);
        setRun(normalizeCourseRun(snap.id, snap.data()));
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e : new Error(String(e)));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // `nonce` is the refetch trigger — a dependency by design even though the
    // body never reads it. Same shape as `useOneShotList`'s queryKey.
  }, [runId, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { run, loading, notFound, error, reload };
}

export default function RunEditor({
  courseId,
  runId,
  groupsGoneOut = false,
  groupPagesAt = null,
  programmeName = null,
  groupSizing = null,
  peopleStarted = false,
  namedByIntake = false,
}: Props) {
  const { toast, run: runAction, dismiss } = useActionToast();
  // Who is looking. The admissions and allocation ROUTES answer to a narrower
  // set than this page's gate does (see the two links below), so the editor
  // needs the caller's identity to avoid offering a door that answers 403.
  const { user: authUser, role, suRecognised } = useAuth();
  const { run, loading, notFound, error, reload } = useCourseRun(runId);
  const {
    items: groups,
    loading: groupsLoading,
    refreshing: groupsRefreshing,
    error: groupsError,
    reload: reloadGroups,
  } = useCourseGroups(runId);
  const {
    items: weeks,
    loading: weeksLoading,
    refreshing: weeksRefreshing,
    error: weeksError,
    reload: reloadWeeks,
  } = useCourseWeeks(runId);
  // The course's other runs, for copy-forward. Keyed on the RUN's courseId
  // rather than the URL's: if the two disagree (the warning below), the only
  // runs worth offering are the ones the clone route would actually accept.
  const { items: courseRuns, loading: courseRunsLoading } = useCourseRuns(
    run?.courseId ?? courseId,
  );
  // Saved snapshots of this course, the other half of the source picker. Same
  // courseId reasoning as the runs above.
  const templates = useCourseTemplates(run?.courseId ?? courseId);

  // ---- Run details ----
  const [label, setLabel] = useState("");
  const [academicYear, setAcademicYear] = useState("");
  const [startDate, setStartDate] = useState("");
  // V3 W1 PR7. The STRUCTURED cohort that replaces `label` in front of
  // learners and visitors. Held as strings because they come out of text
  // inputs; parsed once in `saveMeta`.
  const [cohortTerm, setCohortTerm] = useState<CohortTerm | "">("");
  const [cohortYear, setCohortYear] = useState("");
  const [cohortNumber, setCohortNumber] = useState("");
  const [metaError, setMetaError] = useState<string | null>(null);

  // The cohort preview is derived from the THREE FORM FIELDS, never from the
  // saved run. A preview of the stored cohort answers "what did this say last
  // time", and the question in front of an author typing into these boxes is
  // "what will this say when I press Save", including the answer "nothing
  // yet, you have filled in one of three". `normalizeCohort` is the same
  // reader the stored value goes through, so a preview that appears is a
  // preview of a cohort that will save.
  const cohortFieldsFilled = [
    cohortTerm,
    cohortYear.trim(),
    cohortNumber.trim(),
  ].filter(Boolean).length;
  const cohortPreview = cohortLabel({
    cohort: normalizeCohort({
      term: cohortTerm,
      year: Number(cohortYear.trim()),
      number: Number(cohortNumber.trim()),
    }),
  });

  // ---- Applications ----
  const [openAt, setOpenAt] = useState<Date | null>(null);
  const [closeAt, setCloseAt] = useState<Date | null>(null);
  const [cap, setCap] = useState("");
  const [applicationsError, setApplicationsError] = useState<string | null>(null);

  // ---- Application form ----
  const [applicationForm, setApplicationForm] = useState<FormQuestion[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  // ---- Weeks / curriculum source ----
  // One selection across both families in the picker, so the id carries which
  // kind it is: `t:<templateId>` or `r:<runId>`. Template ids and run ids are
  // both `slugId` output and could otherwise collide.
  const [sourceId, setSourceId] = useState("");
  const [replaceWeeks, setReplaceWeeks] = useState(false);
  const [applyOutcome, setApplyOutcome] = useState<ApplyOutcome | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CourseTemplateRow | null>(null);

  // ---- Groups ----
  // Archived groups are shown by default, greyed rather than hidden: that is
  // what `useCourseGroups` fetches for, and it keeps "restore" discoverable
  // instead of parked behind a toggle nobody flips.
  //
  // Both flags live HERE rather than inside the section that uses them,
  // because that section is mounted through one of two component types (with
  // the roster, or without it) and the choice turns on `role`, which is null
  // until the user-doc snapshot lands. Two element types in one position means
  // React unmounts the first and mounts the second, so state held down there
  // would be discarded the instant the viewer's role resolved: a half-filled
  // New group form would vanish under the author's hands. The group cards
  // below still hold their own draft state and are remounted by the same
  // swap, which is harmless because the swap happens while the page is still
  // resolving who is looking, before anybody can have typed into one.
  const [showArchived, setShowArchived] = useState(true);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // ---- Status ----
  // The move picked in the select, waiting on the question's answer. Nothing
  // is sent until "Move it to …" is pressed.
  const [askingStatus, setAskingStatus] = useState<CourseRunStatus | null>(null);

  // Reseed every section draft whenever the run doc is (re)read. Adjusted
  // during render rather than in an effect, per the React docs and TimeField's
  // precedent — an effect would render the stale values for a frame first.
  const [syncedRun, setSyncedRun] = useState<CourseRunDoc | null>(null);
  if (run !== syncedRun) {
    setSyncedRun(run);
    if (run) {
      setLabel(run.label);
      setAcademicYear(run.academicYear);
      setStartDate(run.startDate);
      setCohortTerm(run.cohort ? run.cohort.term : "");
      setCohortYear(run.cohort ? String(run.cohort.year) : "");
      setCohortNumber(run.cohort ? String(run.cohort.number) : "");
      setMetaError(null);
      setOpenAt(run.applicationsOpenAt);
      setCloseAt(run.applicationsCloseAt);
      setCap(run.applicationCap === null ? "" : String(run.applicationCap));
      setApplicationsError(null);
      setApplicationForm(run.applicationForm);
      setFormError(null);
    }
  }

  // Staff surfaces this caller may actually open. The applications route is
  // admins, the run's admissionsReviewerUids and its trackLeadUids; allocation
  // is admins and trackLeadUids only, because reviewers decide WHO gets in and
  // track leads decide WHERE they sit. This page is gated one level wider
  // (admin, draftCourse or approveCourse), so a drafter with no role on this
  // run would otherwise be handed two buttons that 403.
  const isAdmin = role === "admin";
  // Whether this caller may read the member roster at all. `users` is open to
  // admins and SU-recognised committee only, and this page is gated wider, so
  // the two sections built out of the roster are mounted through a child only
  // these viewers render. See GroupsAndRolesWithRoster at the foot of the file.
  const canReadRoster = isAdmin || (role === "committee" && suRecognised);
  const myUid = authUser?.uid ?? null;
  const onRun = (uids: string[]) => myUid !== null && uids.includes(myUid);
  const canReview =
    isAdmin
    || (run !== null
      && (onRun(run.admissionsReviewerUids) || onRun(run.trackLeadUids)));
  const canAllocate = isAdmin || (run !== null && onRun(run.trackLeadUids));
  // Whether this caller may archive or restore a group from its card: the
  // archive route's bar on a run no programme names, an admin. This page
  // also opens to a course drafter and a course approver, whom the route
  // refuses (it admits the programme's lead too, from the group's page).
  const canArchiveGroups = role === "admin";

  if (loading) return <AdminLoadingBar label="Loading run…" />;

  if (notFound) {
    return (
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Run not found</h3>
        <p className={styles.hint}>
          No run with the id <code>{runId}</code> exists.{" "}
          <Link href={`/admin/courses/${encodeURIComponent(courseId)}`}>
            Back to the course
          </Link>
          .
        </p>
      </Card>
    );
  }

  if (error || !run) {
    return (
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Couldn&apos;t load this run</h3>
        <p className={styles.error}>{error?.message ?? "Unknown error."}</p>
        <div className={styles.actions}>
          <Button type="button" onClick={reload}>
            Try again
          </Button>
        </div>
      </Card>
    );
  }

  // Captured before the handlers below: they are hoisted function
  // declarations, so TypeScript can't carry the "run is loaded" narrowing into
  // them (a hoisted function could, in principle, be called before the guard).
  const currentStatus = run.status;
  // The SERVER's table, imported rather than restated, so the dropdown can
  // never offer a move the status route refuses. Cancelling is subtracted
  // from it: that move is irreversible and lives in the danger zone behind a
  // typed confirmation, not one keystroke away in a select.
  const allowedStatuses: CourseRunStatus[] = ALLOWED_TRANSITIONS[currentStatus].filter(
    (s) => s !== "cancelled",
  );
  // A cancelled run still has to be able to show its own status in the select.
  const statusOptions = COURSE_RUN_STATUSES.filter(
    (s) => s !== "cancelled" || currentStatus === "cancelled",
  );
  const saving = toast?.phase === "saving";
  // A RUN AN INTAKE NAMES, WAITING FOR ITS WEEK 1: no first day yet, and the database refuses every browser write of
  // the run by anybody but an admin until the intake's week 1 is set. For a reader known not to be an admin it is said
  // before a save is tried (on the page and as the save's answer); a refusal met anyway is said the same way.
  const waitsForWeekOne = namedByIntake && !isValidDateKey(run.startDate);
  const weekOneFirst = waitsForWeekOne && role !== null && role !== "admin";
  const runWrite: ToastRun = (action, opts) =>
    runAction(async () => {
      if (weekOneFirst) throw new Error(WEEK_ONE_FIRST_TO_SAVE);
      try {
        await action();
      } catch (err) {
        throw weekOneFirstToSave(err, waitsForWeekOne);
      }
    }, opts);
  // Everything the groups-and-roles section needs except the roster itself,
  // built once so the two mount forms below cannot drift apart.
  const groupsAndRoles: GroupsAndRolesProps = {
    run,
    runId,
    groupsGoneOut,
    groupPagesAt,
    groupSizing,
    runAction,
    groups,
    groupsLoading,
    groupsRefreshing,
    groupsError,
    reloadGroups,
    onRolesSaved: reload,
    showArchived,
    setShowArchived,
    creatingGroup,
    setCreatingGroup,
    canArchiveGroups,
    isAdmin,
  };
  const counts = run.applicationCounts;
  // Everyone who has actually filled the form in, whatever admissions has
  // since decided about them. Withdrawn rows count too: the row (and its
  // answers) is kept, so a question removed now still has their answer behind
  // it. Only this figure justifies the "form is live" warning.
  const submittedApplications =
    counts.pending +
    counts.accepted +
    counts.rejected +
    counts.waitlisted +
    counts.withdrawn;

  // The taught slots of the SAVED plan — the week rows below are the plan's
  // rows, not the subcollection's, because the plan is what the cohort is paced
  // by. A week doc with no slot is surfaced separately rather than listed.
  const plannedWeeks = run.weekPlan.flatMap((e) => (e.kind === "week" ? [e] : []));
  const weekById = new Map(weeks.map((w) => [w.id, w] as const));
  const plannedIds = new Set(plannedWeeks.map((e) => e.weekId));
  const orphanWeeks = weeks.filter((w) => !plannedIds.has(w.id));
  const otherRuns = courseRuns.filter((r) => r.id !== runId);

  // ---- Curriculum source picker ----
  // Two families in one control: the frozen snapshots of this course, and its
  // other deliveries. Built plainly rather than memoised — these are tens of
  // rows, and the hooks above already sit behind the loaded-run guard, so a
  // `useMemo` down here would be a hook after an early return.
  const templateRows = templates.templates.map((t) => ({
    id: `t:${t.id}`,
    kind: "template" as const,
    label: t.label || t.id,
    meta: [
      `saved ${formatWireStamp(t.savedAt)}`,
      t.savedByName ? `by ${t.savedByName}` : null,
      `${t.weekCount} week${t.weekCount === 1 ? "" : "s"}`,
    ],
    hasRetrospective: t.retrospective !== null,
  }));
  const runRows = otherRuns.map((r) => {
    // The PLAN's taught slots, the same figure the course list shows. A run has
    // no `weekCount` field to read, and counting the authored subcollection
    // would mean a read per run just to label a picker row.
    const taught = taughtWeekCount(r);
    return {
      id: `r:${r.id}`,
      kind: "run" as const,
      label: r.label || r.id,
      meta: [
        r.academicYear || null,
        `starts ${formatCivilDate(r.startDate)}`,
        `${taught} week${taught === 1 ? "" : "s"}`,
        r.archived ? "archived" : null,
      ],
    };
  });
  const sourceGroups: TemplatePickerGroup[] = [
    {
      id: "templates",
      title: `Saved templates · ${run.courseTitle || "this course"}`,
      count:
        templateRows.length === 0
          ? undefined
          : `${templateRows.length} iteration${templateRows.length === 1 ? "" : "s"}`,
      rows: templateRows,
      emptyHint:
        "No snapshot of this course has been saved yet. Save one from a finished run and it becomes the master to start from.",
    },
    {
      id: "runs",
      title: "Other runs of this course",
      count:
        runRows.length === 0
          ? undefined
          : `${runRows.length} run${runRows.length === 1 ? "" : "s"}`,
      rows: runRows,
      emptyHint: "This is the only run of this course, so there is nothing to copy from.",
    },
  ];

  /** Turn the picker's prefixed id back into the source it names. */
  function selectedSource(): CurriculumSource | null {
    if (sourceId.startsWith("t:")) return { kind: "template", id: sourceId.slice(2) };
    if (sourceId.startsWith("r:")) return { kind: "run", id: sourceId.slice(2) };
    return null;
  }

  const selectedTemplate =
    templates.templates.find((t) => `t:${t.id}` === sourceId) ?? null;

  // Weeks this run holds that the chosen snapshot cannot possibly account for.
  //
  // A replace does not only OVERWRITE: apply-template deletes every existing
  // week the snapshot has no counterpart for, so "replace" can mean "and lose
  // two weeks". The receipt says so afterwards; this says so BEFORE the press,
  // which is the only moment the information can change a decision. Both
  // numbers are already on the client — the run's authored week docs and the
  // snapshot's `weekCount` — so nothing has to be fetched to ask the question.
  //
  // A LOWER BOUND, deliberately: the route removes existing week IDS the
  // snapshot lacks, and the two id sets need not overlap at all, so the real
  // figure can be higher than the difference in counts. Never lower — which
  // is the direction a warning has to err in.
  const templateWeekCount = selectedTemplate?.weekCount ?? 0;
  // Replace over weeks that exist, on a run somebody has started: refused by
  // both copy routes, so the press is not offered and the sentence says why.
  // For a saved template this is the route's own test. For another run the
  // route refuses only when the copy would replace one of this run's weeks,
  // and this page does not read the other run's week documents to know, so
  // for a run whose weeks are all new here it errs closed.
  const replaceBlocked = replaceWeeks && weeks.length > 0 && peopleStarted;
  const minWeeksRemoved = selectedTemplate
    ? Math.max(0, weeks.length - templateWeekCount)
    : 0;

  async function saveMeta() {
    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setMetaError("Give the run a label, e.g. Autumn 2026.");
      return;
    }
    const trimmedYear = academicYear.trim();
    if (!ACADEMIC_YEAR_PATTERN.test(trimmedYear)) {
      setMetaError("Academic year must look like 2026/27.");
      return;
    }
    // The start date is sent only when it was changed here, and never on a run
    // an intake names (its first day is the intake's week 1, set on the
    // intake's Dates), so a run's label, year and cohort save without a day.
    // A day sent is a hard requirement: a garbled one poisons every derived
    // week number for the whole cohort. `updateRun` re-checks it and the rules
    // check it again.
    const startDateChanged = !groupsGoneOut && !namedByIntake && startDate !== run?.startDate;
    if (startDateChanged && !isValidDateKey(startDate)) {
      setMetaError("Start date must be a real date — every run needs one.");
      return;
    }

    // V3 W1 PR7. The cohort is ALL THREE FIELDS OR NONE. A half-filled cohort
    // cannot be rendered ("Autumn , cohort " is not a cohort) and would have to
    // be defaulted somewhere, which is how a run ends up publicly claiming a
    // year nobody typed.
    const cohortFilled = [cohortTerm, cohortYear.trim(), cohortNumber.trim()].filter(Boolean);
    if (cohortFilled.length > 0 && cohortFilled.length < 3) {
      setMetaError("Give the cohort a term, a year and a number, or leave all three blank.");
      return;
    }
    let cohort: { term: CohortTerm; year: number; number: number } | null = null;
    if (cohortFilled.length === 3) {
      const year = Number(cohortYear.trim());
      const number = Number(cohortNumber.trim());
      if (
        !Number.isInteger(year)
        || year < COHORT_LIMITS.minYear
        || year > COHORT_LIMITS.maxYear
      ) {
        setMetaError(
          `Cohort year must be between ${COHORT_LIMITS.minYear} and ${COHORT_LIMITS.maxYear}.`,
        );
        return;
      }
      if (
        !Number.isInteger(number)
        || number < COHORT_LIMITS.minNumber
        || number > COHORT_LIMITS.maxNumber
      ) {
        setMetaError(
          `Cohort number must be between ${COHORT_LIMITS.minNumber} and ${COHORT_LIMITS.maxNumber}.`,
        );
        return;
      }
      cohort = { term: cohortTerm as CohortTerm, year, number };
    }
    setMetaError(null);

    let ok = false;
    await runWrite(
      async () => {
        try {
          await updateRun(runId, {
            label: trimmedLabel,
            academicYear: trimmedYear,
            // Only a start date changed here is written. Once the groups have gone
            // out the field is read only, and a stale copy must not move weeks: a
            // page opened before they went out still offers it, the rules refuse
            // a new one once they have, and the toast says why.
            ...(startDateChanged ? { startDate } : {}),
            cohort,
          });
        } catch (err) {
          throw goneOutSinceOpened(err, startDateChanged);
        }
        ok = true;
      },
      { savingMessage: "Saving run details…", successMessage: "Run details saved" },
    );
    if (ok) reload();
  }

  async function saveApplications() {
    if (openAt && closeAt && closeAt.getTime() <= openAt.getTime()) {
      setApplicationsError("Applications must close after they open.");
      return;
    }
    const trimmedCap = cap.trim();
    const capValue = trimmedCap ? Number(trimmedCap) : null;
    if (capValue !== null && (!Number.isFinite(capValue) || capValue <= 0)) {
      setApplicationsError("Cap must be a positive number, or blank for none.");
      return;
    }
    setApplicationsError(null);

    let ok = false;
    await runWrite(
      async () => {
        await updateRun(runId, {
          applicationsOpenAt: openAt,
          applicationsCloseAt: closeAt,
          applicationCap: capValue === null ? null : Math.floor(capValue),
        });
        ok = true;
      },
      {
        savingMessage: "Saving application window…",
        successMessage: "Application window saved",
      },
    );
    if (ok) reload();
  }

  async function saveApplicationForm() {
    // Clean first, then validate: trimming is what turns a label of spaces
    // into the blank the check below is looking for.
    const tidied = applicationForm.map(cleanQuestion);
    // Validate the limits as TYPED, store them clamped. The unclamped pass is
    // what lets the refusal quote the author's own 5000 back at them; the
    // clamped write stays as the backstop for anything that never reached this
    // check, and can only ever be a no-op once the check has passed.
    const problem = applicationFormError(
      sanitizeSignupForm(tidied, { clampLimits: false }),
    );
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    const cleaned = sanitizeSignupForm(tidied);

    let ok = false;
    await runWrite(
      async () => {
        await updateRun(runId, { applicationForm: cleaned });
        ok = true;
      },
      {
        savingMessage: "Saving application form…",
        successMessage: "Application form saved",
      },
    );
    if (ok) reload();
  }

  async function applySource() {
    const source = selectedSource();
    if (!source) return;
    // Held on an object, not a `let`: TypeScript keeps a plain local narrowed to
    // its initialiser across the await (it can't see that the closure ran),
    // whereas a property read after a call re-widens to its declared type.
    const outcome: { result: ApplyOutcome | null } = { result: null };
    await runAction(
      async () => {
        const result = await applyCurriculumSource(runId, source, replaceWeeks);
        outcome.result = result;
        // `applyCurriculumSource` returns refusals rather than throwing, so the
        // rethrow here is what paints the toast red with the ROUTE's sentence.
        // The same sentence also lands inline below, where it survives the
        // toast being dismissed — a refusal is a work item, not a notification.
        if (!result.ok) throw new Error(result.error);
      },
      { savingMessage: "Copying curriculum…", successMessage: "Curriculum copied" },
    );
    if (!outcome.result) return;
    setApplyOutcome(outcome.result);
    if (outcome.result.ok) {
      reloadWeeks();
      // The run doc too: apply-template stamps `templateId` / `templateLabel`,
      // and the provenance badge reads them.
      reload();
    }
  }

  async function saveAsTemplate(label: string) {
    let ok = false;
    await runAction(
      async () => {
        await templates.saveTemplate({
          label,
          sourceRunId: runId,
          // Always the run canonical weeks today. The field is reserved for
          // V2-3, where an admin picks which diverged group copy to freeze.
          sourceGroupId: null,
        });
        ok = true;
      },
      { savingMessage: "Saving template…", successMessage: "Template saved" },
    );
    if (ok) setSavingTemplate(false);
  }

  async function confirmDeleteTemplate() {
    const target = deleteTarget;
    if (!target) return;
    setDeleteTarget(null);
    await runAction(
      async () => {
        await templates.deleteTemplate(target.id);
        // Clear a selection that no longer points at anything.
        setSourceId((current) => (current === `t:${target.id}` ? "" : current));
      },
      { savingMessage: "Deleting template…", successMessage: "Template deleted" },
    );
  }

  /** The select asks first: a pick opens the question, and only its answer moves the run. */
  function pickStatus(next: CourseRunStatus) {
    if (next === currentStatus) return;
    setAskingStatus(next);
  }

  async function changeStatus(next: CourseRunStatus) {
    setAskingStatus(null);
    if (next === currentStatus) return;
    let ok = false;
    await runAction(
      async () => {
        await setRunStatus(runId, next);
        ok = true;
      },
      {
        savingMessage: "Changing status…",
        successMessage: `Status set to ${COURSE_RUN_STATUS_LABEL[next]}`,
      },
    );
    if (ok) reload();
  }

  return (
    <div className={styles.editor}>
      <div className={styles.breadcrumb}>
        <Link
          href={`/admin/courses/${encodeURIComponent(courseId)}`}
          className={styles.backLink}
        >
          ← {run.courseTitle || "Course"}
        </Link>
      </div>

      <div className={styles.statusBar}>
        <div className={styles.statusMeta}>
          <h2 className={styles.runTitle}>{run.label || "Untitled run"}</h2>
          <Badge tone={statusTone(run.status)}>
            {COURSE_RUN_STATUS_LABEL[run.status]}
          </Badge>
          {run.academicYear && <Badge tone="neutral">{run.academicYear}</Badge>}
          {/* Provenance (v2 decision 3). A point-in-time copy of the label, so
              it keeps reading true after the snapshot is relabelled or deleted
              — which is exactly when "what was this cohort given" gets asked. */}
          {run.templateLabel && (
            <Badge tone="accent" keepWhole>
              Spawned from {run.templateLabel}
            </Badge>
          )}
        </div>
        {/* Counts and the way into review, grouped so the flex row reads as
            two ends rather than three scattered items. `.statusMeta` is a
            plain wrapping flex row — no second class needed for the same job. */}
        <div className={styles.statusMeta}>
          {/* Application figures come from the run's server-owned counters. The
              group figure deliberately does NOT: `groupCount` only moves on the
              server (recount / allocation), so it lags a group created here,
              and the fetched list is the honest number. */}
          <span className={styles.muted}>
            {counts.pending} pending · {counts.accepted} accepted ·{" "}
            {counts.waitlisted} waitlisted · {groups.length} group
            {groups.length === 1 ? "" : "s"}
          </span>
          {/* Admissions is its own surface, not a panel on this page: reviewing
              never edits the run, and reviewers who aren't admins reach the
              queue from /learn instead. The pending figure comes from the run
              doc already loaded above, no second read for a link label. Shown
              only to callers the applications route admits. */}
          {canReview && (
            <Link
              href={`/admin/courses/${encodeURIComponent(courseId)}/runs/${encodeURIComponent(runId)}/applications`}
            >
              <Button type="button" variant="secondary">
                {counts.pending > 0
                  ? `Review applications (${counts.pending} pending) →`
                  : "Review applications →"}
              </Button>
            </Link>
          )}
          {/* Allocation is the step after review: it only ever places ACCEPTED
              applicants, so the accepted figure, not the pending one, is what
              tells you whether there is anything to do there. Same server-owned
              counters, so still no extra read. Track leads and admins only. */}
          {canAllocate && (
            <Link
              href={`/admin/courses/${encodeURIComponent(courseId)}/runs/${encodeURIComponent(runId)}/allocation`}
            >
              <Button type="button" variant="secondary">
                {counts.accepted > 0
                  ? `Allocate places (${counts.accepted} accepted) →`
                  : "Allocate places →"}
              </Button>
            </Link>
          )}
          {/* Say why the buttons are missing rather than leaving a gap: the
              reader holds a course permission, so "no link" reads as a bug
              unless the run's staffing is named as the reason. */}
          {!canReview && !canAllocate && (
            <span className={styles.muted}>
              Admissions and allocation are open to this run&apos;s reviewers and
              track leads. Only an admin can set those roles.
            </span>
          )}
          {/* The look-back surface. It sits with the other "where to go next"
              links rather than beside the curriculum controls: it is read while
              drafting the NEXT run's weeks, and the ratings behind it belong to
              the cohort, not to the editor's week list. */}
          <Link
            href={`/admin/courses/${encodeURIComponent(courseId)}/runs/${encodeURIComponent(runId)}/retrospective`}
          >
            <Button type="button" variant="secondary">
              Retrospective →
            </Button>
          </Link>
        </div>
      </div>

      {run.courseId !== courseId && (
        <p className={styles.warn}>
          This run belongs to course <code>{run.courseId}</code>, not{" "}
          <code>{courseId}</code>. Check the link you followed.
        </p>
      )}

      {weekOneFirst && <p className={styles.warn}>{WEEK_ONE_FIRST_TO_SAVE}</p>}

      {/* ---- Run details ---- */}
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Run details</h3>
        <div className={styles.fields}>
          <div className={styles.twoCol}>
            <Field
              id="run-label"
              label="Run label"
              hint="How the cohort is named, e.g. Autumn 2026."
            >
              <Input
                id="run-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={COURSE_FIELD_LIMITS.runLabel}
                placeholder="e.g. Autumn 2026"
              />
            </Field>
            <Field
              id="run-year"
              label="Academic year"
              hint="Matches the paid-membership tag, e.g. 2026/27."
            >
              <Input
                id="run-year"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                maxLength={COURSE_FIELD_LIMITS.academicYear}
                placeholder="2026/27"
              />
            </Field>
          </div>

          {/* V3 W1 PR7. The cohort a learner and a visitor see, beside the run
              label an admin sees. `cohortLabel()` is the ONE formatter, so the
              preview below is byte-identical to what the public page renders.
              It is built from the FORM STATE rather than the saved run, so the
              all-three-or-none rule and the finished sentence are both visible
              before Save rather than only after it. */}
          <div className={styles.threeCol}>
            <Field
              id="run-cohort-term"
              label="Cohort term"
              hint="Shown to learners and on the public page."
            >
              <ResponsiveSelect
                value={cohortTerm}
                onChange={(next) => setCohortTerm(next as CohortTerm | "")}
                options={[
                  { value: "", label: "Not set" },
                  ...COHORT_TERMS.map((term) => ({
                    value: term,
                    label: COHORT_TERM_LABELS[term],
                  })),
                ]}
                ariaLabel="Cohort term"
              />
            </Field>
            <Field
              id="run-cohort-year"
              label="Cohort year"
              hint="The calendar year the term starts in."
            >
              <Input
                id="run-cohort-year"
                inputMode="numeric"
                value={cohortYear}
                onChange={(e) => setCohortYear(e.target.value)}
                placeholder="2026"
              />
            </Field>
            <Field
              id="run-cohort-number"
              label="Cohort number"
              hint="1 unless this course runs several cohorts this term."
            >
              <Input
                id="run-cohort-number"
                inputMode="numeric"
                value={cohortNumber}
                onChange={(e) => setCohortNumber(e.target.value)}
                placeholder="1"
              />
            </Field>
          </div>

          {cohortFieldsFilled > 0 && (
            <p className={styles.hint}>
              {cohortPreview ? (
                <>
                  Learners and visitors will see <strong>{cohortPreview}</strong> once
                  you save. The run label above stays on admin lists only.
                </>
              ) : cohortFieldsFilled < 3 ? (
                "A cohort is all three fields or none: give it a term, a year and a number, or clear the ones you have filled in."
              ) : (
                `Those three do not make a cohort yet. The year must be between ${COHORT_LIMITS.minYear} and ${COHORT_LIMITS.maxYear}, and the number between ${COHORT_LIMITS.minNumber} and ${COHORT_LIMITS.maxNumber}.`
              )}
            </p>
          )}

          <Field
            id="run-start"
            label="Start date"
            hint="The day week 1 begins. Every week window is counted forward from here in London civil dates."
          >
            {/* A native date input, on purpose: `startDate` IS the civil date
                string "YYYY-MM-DD". Wrapping it in DateTimePopover would mean
                inventing an instant and a timezone that the data model
                deliberately doesn't have. */}
            {groupsGoneOut ? (
              <>
                <p id="run-start" className={styles.readOnlyValue}>
                  {formatCivilDate(run.startDate)}
                </p>
                <p className={styles.hint}>{START_DATE_READ_ONLY}</p>
              </>
            ) : namedByIntake ? (
              <>
                <p id="run-start" className={styles.readOnlyValue}>
                  {isValidDateKey(run.startDate) ? formatCivilDate(run.startDate) : NOT_SET}
                </p>
                <p className={styles.hint}>{START_DATE_ON_INTAKE}</p>
              </>
            ) : (
              <Input
                id="run-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            )}
          </Field>
        </div>

        {metaError && <p className={styles.error}>{metaError}</p>}

        <div className={styles.actions}>
          <Button type="button" onClick={saveMeta}>
            Save run details
          </Button>
        </div>
      </Card>

      {/* ---- Status ---- */}
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Status</h3>
        <p className={styles.hint}>
          Status drives who can see and apply to this run. It only moves
          forwards. Transitions that aren&apos;t available from{" "}
          <strong>{COURSE_RUN_STATUS_LABEL[run.status]}</strong> are listed but
          disabled. Cancelling a cohort lives in the danger zone below.
        </p>
        <div className={styles.statusRow}>
          <ResponsiveSelect
            value={run.status}
            onChange={(next) => pickStatus(next as CourseRunStatus)}
            options={statusOptions.map((s) => ({
              value: s,
              label: COURSE_RUN_STATUS_LABEL[s],
              disabled: s !== run.status && !allowedStatuses.includes(s),
            }))}
            ariaLabel="Run status"
          />
          {/* Both terminal states have an empty transition row, and they are
              not the same news: a cancelled cohort was called off, not
              delivered. Saying "finished" over it read as a run that had run. */}
          {allowedStatuses.length === 0 && (
            <span className={styles.muted}>
              {run.status === "cancelled"
                ? "This cohort was cancelled. Start a new run to deliver the course again."
                : "This run is finished. Start a new run to deliver the course again."}
            </span>
          )}
        </div>
      </Card>

      {/* ---- Applications ---- */}
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Applications</h3>
        <p className={styles.hint}>
          Leave a date blank for no automatic bound on that side; the status
          above still gates whether the form is reachable at all.
        </p>
        <div className={styles.fields}>
          <div className={styles.twoCol}>
            <Field id="run-open-at" label="Applications open">
              <DateTimePopover
                value={openAt}
                onChange={setOpenAt}
                placeholder="No opening date"
              />
            </Field>
            <Field id="run-close-at" label="Applications close">
              <DateTimePopover
                value={closeAt}
                onChange={setCloseAt}
                placeholder="No closing date"
                invalid={
                  !!openAt && !!closeAt && closeAt.getTime() <= openAt.getTime()
                }
              />
            </Field>
          </div>

          <Field
            id="run-cap"
            label="Application cap"
            hint="Soft cap on accepted applicants. Blank for uncapped."
          >
            <Input
              id="run-cap"
              type="number"
              min={1}
              inputMode="numeric"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              placeholder="e.g. 40"
            />
          </Field>
        </div>

        {applicationsError && <p className={styles.error}>{applicationsError}</p>}

        <div className={styles.actions}>
          <Button type="button" onClick={saveApplications}>
            Save application window
          </Button>
        </div>
      </Card>

      {/* ---- Application form ---- */}
      <Card padding="lg">
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Application form</h3>
          {/* Preview only makes sense once the public page will actually
              render the form — before that the apply route has no open run to
              show. A plain anchor with target=_blank so the editor (and its
              unsaved drafts in the other sections) stays put. */}
          {run.status === "applications-open" && (
            <a
              href={`/courses/${encodeURIComponent(run.courseId)}/apply`}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.previewLink}
            >
              Open the public apply page ↗
            </a>
          )}
        </div>
        <p className={styles.hint}>
          These are the questions applicants answer on the public apply page.
          Their name and email come from their account, so only ask for what
          admissions will actually read. Applicants don&apos;t pick a
          facilitator here — group and facilitator preferences are recorded at
          review, not by the applicant.
        </p>

        {submittedApplications > 0 && (
          <p className={`${styles.warn} ${styles.blockWarn}`}>
            {submittedApplications} application
            {submittedApplications === 1 ? " has" : "s have"} already been
            submitted. Editing the questions changes the form for everyone who
            hasn&apos;t submitted yet; answers already given are kept exactly as
            they were, so removing a question hides the answers it collected
            rather than deleting them.
          </p>
        )}

        <FormBuilder
          questions={applicationForm}
          onChange={setApplicationForm}
          showPresets={false}
          hiddenTypes={["dietaryAllergies"]}
          emptyStateHint="No questions yet. Applicants' name and email come from their account — add only what admissions will actually read."
        />

        <p className={`${styles.muted} ${styles.formCount}`}>
          {applicationForm.length} of {MAX_APPLICATION_FORM_QUESTIONS} questions.
        </p>

        {formError && <p className={styles.error}>{formError}</p>}

        <div className={styles.actions}>
          <Button type="button" onClick={saveApplicationForm}>
            Save application form
          </Button>
        </div>
      </Card>

      {/* ---- Week plan ---- */}
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Week plan</h3>
        {/* On a run a programme names, the plan changes on the programme's
            Weeks tab, through one checked route that keeps every week at its
            own number's address: the line below stands where the builder
            was, and nothing on this page writes the plan. A run no programme
            names keeps the builder as it is.

            `status` is threaded through rather than left to the builder's own
            getDoc fallback: without it every open of a DRAFT run rendered the
            locked state until a round trip came back and said otherwise. */}
        {groupPagesAt ? (
          <p className={styles.hint}>
            {WEEK_PLAN_ON_WEEKS}{" "}
            <Link href={`${programmePath(groupPagesAt.roundId, groupPagesAt.programmeId)}/weeks`}>{OPEN_WEEKS}</Link>
          </p>
        ) : (
          <WeekPlanBuilder
            runId={runId}
            startDate={run.startDate}
            weekPlan={run.weekPlan}
            status={run.status}
            groupsGoneOut={groupsGoneOut}
            runAction={runAction}
            onSaved={reload}
          />
        )}
      </Card>

      {/* ---- Weeks ---- */}
      <Card padding="lg">
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Weeks</h3>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={reloadWeeks}
            disabled={weeksRefreshing}
          >
            {weeksRefreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
        <p className={styles.hint}>
          One row per taught slot in the saved week plan. Content belongs to the
          week, not the plan — reordering slots above moves the calendar without
          moving anyone&apos;s curriculum or progress.
        </p>

        {weeksError && (
          <p className={styles.error}>
            Couldn&apos;t load this run&apos;s weeks: {weeksError.message}
          </p>
        )}
        {weeksLoading && <AdminLoadingBar label="Loading weeks…" />}

        {!weeksLoading && plannedWeeks.length === 0 && (
          <p className={styles.hint}>
            No taught weeks in the plan yet — add week slots above, then author
            them here.
          </p>
        )}

        {plannedWeeks.length > 0 && (
          <ul className={styles.weekRows}>
            {plannedWeeks.map((entry) => {
              const week = weekById.get(entry.weekId);
              return (
                <li key={entry.weekId} className={styles.weekRow}>
                  <span className={styles.weekName}>
                    Week {entry.weekNumber}
                    <span className={styles.weekId}>{entry.weekId}</span>
                  </span>
                  <span
                    className={
                      week?.title ? styles.weekTitle : styles.weekTitleEmpty
                    }
                  >
                    {week?.title || "No content yet"}
                  </span>
                  <Badge
                    tone={week?.published ? "success" : "neutral"}
                    className={styles.weekBadge}
                  >
                    {week?.published ? "Published" : "Unpublished"}
                  </Badge>
                  <Link
                    href={`/admin/courses/${encodeURIComponent(courseId)}/runs/${encodeURIComponent(runId)}/weeks/${encodeURIComponent(entry.weekId)}`}
                    className={styles.weekLink}
                  >
                    Edit content →
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {orphanWeeks.length > 0 && (
          <p className={styles.hint}>
            {orphanWeeks.length} authored week
            {orphanWeeks.length === 1 ? " has" : "s have"} no slot in the plan
            ({orphanWeeks.map((w) => w.id).join(", ")}). Their content is safe —
            add a week slot above to bring{" "}
            {orphanWeeks.length === 1 ? "it" : "them"} back into the calendar.
          </p>
        )}

        {/* ---- Start from a template or another run ---- */}
        <div className={styles.copyForward}>
          <h4 className={styles.subTitle}>Start from a template or another run</h4>
          <p className={styles.hint}>
            A template is a frozen snapshot of what a finished cohort was taught;
            a run is another delivery&apos;s live weeks. Either way the copy keeps
            week ids and every material, exercise and checklist id, so progress on
            a re-run still lines up with the item it belongs to.
          </p>

          {templates.error && (
            <p className={styles.error}>
              Couldn&apos;t load saved templates: {templates.error.message}
            </p>
          )}

          <TemplatePicker
            ariaLabel="Curriculum source"
            groups={sourceGroups}
            value={sourceId}
            onChange={setSourceId}
            loading={templates.loading || courseRunsLoading}
            emptyState={
              <p className={styles.hint}>
                Nothing to copy from yet — this is the only run of this course and
                no template has been saved.
              </p>
            }
            renderRowAction={(row) =>
              row.kind === "template" ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    const target = templates.templates.find(
                      (t) => `t:${t.id}` === row.id,
                    );
                    if (target) setDeleteTarget(target);
                  }}
                >
                  Delete
                </Button>
              ) : null
            }
          />

          <div className={styles.copyRow}>
            <Switch
              checked={replaceWeeks}
              onChange={setReplaceWeeks}
              label="Replace"
              description="overwrite weeks that already exist here"
            />
            <Button
              type="button"
              onClick={applySource}
              disabled={!sourceId || saving || replaceBlocked}
            >
              Copy curriculum in
            </Button>
          </div>

          {replaceBlocked && (
            <p className={`${pickerStyles.outcome} ${pickerStyles.outcomeRefused}`}>{COPY_CANT_REPLACE}</p>
          )}

          {selectedTemplate && (
            <p className={styles.muted}>
              Copying a template also records it as this run&apos;s provenance.
            </p>
          )}

          {/* Both sources refuse a replace once anybody on this run has
              ticked or written anything (each counts in its transaction), so
              the warning says the same for both; the page's own count above
              says so before the press when it already knows. Only
              apply-template DELETES, hence the second sentence, which names
              the removal before the press rather than in the receipt. */}
          {replaceWeeks && weeks.length > 0 && !replaceBlocked && (
            <p className={`${styles.warn} ${styles.blockWarn}`}>
              This run already has {weeks.length} authored week
              {weeks.length === 1 ? "" : "s"}. Replacing rewrites{" "}
              {weeks.length === 1 ? "it" : "them"} from the source.{" "}
              If anyone on this run has already ticked an item or answered an exercise, the whole copy is refused and nothing changes.
              {minWeeksRemoved > 0 && (
                <>
                  {" "}
                  Replacing also <strong>deletes</strong> weeks the version
                  doesn&apos;t have: it holds {templateWeekCount} week
                  {templateWeekCount === 1 ? "" : "s"} against this run&apos;s{" "}
                  {weeks.length}, so at least {minWeeksRemoved} of this
                  run&apos;s weeks will be removed rather than overwritten.
                </>
              )}
            </p>
          )}

          {applyOutcome && (
            <p
              className={
                applyOutcome.ok
                  ? pickerStyles.outcome
                  : `${pickerStyles.outcome} ${pickerStyles.outcomeRefused}`
              }
            >
              {applyOutcome.ok
                ? applyOutcome.message
                : applyOutcome.refused
                  ? `${applyOutcome.error} Nothing was copied.`
                  : applyOutcome.error}
            </p>
          )}
        </div>

        {/* ---- Save this run as a template ---- */}
        <div className={styles.copyForward}>
          <h4 className={styles.subTitle}>Save this run as a template</h4>
          <p className={styles.hint}>
            Freezes this run&apos;s canonical curriculum as a named iteration
            under {run.courseTitle || "this course"}, so a future year starts from
            what was actually taught rather than from whatever the last run has
            since been edited into. Append-only: saving never overwrites an
            earlier snapshot.
          </p>
          <div className={styles.actions}>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSavingTemplate(true)}
              disabled={saving || weeks.length === 0}
            >
              Save as template
            </Button>
            {weeks.length === 0 && (
              <span className={styles.muted}>
                Author a week first — there is nothing to snapshot yet.
              </span>
            )}
            {templates.templates.length > 0 && (
              <span className={styles.muted}>
                {templates.templates.length} saved iteration
                {templates.templates.length === 1 ? "" : "s"} of this course.
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* ---- Start here and the Glossary ----
          The programme's two pages of the guide that are not weeks, beside
          its weeks: each loaded by pasting the guide's Markdown, admins only
          as a week is (the route refuses everybody else). */}
      {isAdmin && (
        <>
          <GuideLoader runId={runId} doc="start-here" />
          <GuideLoader runId={runId} doc="glossary" />
        </>
      )}

      {/* ---- Pitching week ----
          The run's half of an incubator's pitching week: how many pitches a
          person may pick, team sizes and the day teams are made. Which week
          it is stays a tick on that week's own details. */}
      <PitchSettingsEditor
        runId={runId}
        settings={run.pitchSettings}
        teamsFrom={run.teamsFrom}
        weekPlan={run.weekPlan}
        weeks={weeks}
        runAction={runWrite}
        onSaved={reload}
      />

      {/* ---- Groups and roles ----
          One child, two mount forms: the roster read that both sections need
          is only issued by the viewers the `users` rule admits. The note on
          GroupsAndRolesWithRoster says what goes wrong without the split. */}
      {canReadRoster ? (
        <GroupsAndRolesWithRoster {...groupsAndRoles} />
      ) : (
        <GroupsAndRoles
          {...groupsAndRoles}
          members={null}
          // `role` stays null until the user-doc snapshot lands, so for that
          // moment we do not yet know whether this viewer is closed out or an
          // admin. Reported as still loading, because flashing "you may not do
          // this" at somebody who may do all of it is a lie a reader remembers
          // longer than the correction.
          membersLoading={role === null}
        />
      )}

      {/* ---- Sealed predictions ----
          Admins only: who has a card on this run, and opening one, each
          opening recorded before the card is read (the routes refuse
          everybody else, a programme's lead included). */}
      {isAdmin && <SealedPredictionsPanel runId={runId} />}

      {/* ---- Archive + destroy ----
          Last on the page by design: the end-of-life controls sit after
          everything you might edit instead, and the destroy half is behind its
          own disclosure inside. `onArchived` re-reads the run; a DESTROY is
          deliberately not wired to `reload` — the run is gone, and refetching
          would replace the receipt with "Run not found". */}
      <RunDangerZone
        courseId={courseId}
        run={run}
        runAction={runAction}
        onRunChanged={reload}
      />

      <SaveTemplateDialog
        open={savingTemplate}
        onClose={() => setSavingTemplate(false)}
        run={{ label: run.label, courseTitle: run.courseTitle }}
        weekCount={weeks.length}
        saving={saving}
        onSave={saveAsTemplate}
      />

      {/* A status move asks first, saying what the move changes: every move is
          forward only, and some stop the weekly emails. Cancelling is not
          offered here; it lives in the danger zone. */}
      <Modal
        open={askingStatus !== null}
        onClose={() => setAskingStatus(null)}
        ariaLabel={askingStatus ? statusQuestionTitle(programmeName ?? run.courseTitle, run.label, askingStatus) : "Change the status"}
        width="sm"
      >
        {askingStatus && (
          <div className={pickerStyles.dialog}>
            <h2 className={pickerStyles.dialogTitle}>
              {statusQuestionTitle(programmeName ?? run.courseTitle, run.label, askingStatus)}
            </h2>
            <p className={pickerStyles.dialogBody}>
              {statusQuestionBody(run.status, askingStatus, run.enrolMode, groupPagesAt !== null)}
            </p>
            <p className={styles.muted}>{NOBODY_IS_EMAILED}</p>
            <div className={pickerStyles.dialogActions}>
              <Button type="button" variant="secondary" onClick={() => setAskingStatus(null)} disabled={saving}>
                {keepStatusWords(run.status)}
              </Button>
              <Button type="button" onClick={() => void changeStatus(askingStatus)} disabled={saving}>
                {moveStatusWords(askingStatus)}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Deleting a snapshot is admin-only and irreversible, so it asks. It is
          NOT in the Danger zone below: that section is about ending this RUN,
          and a template belongs to the course rather than to any one delivery. */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        ariaLabel="Delete this template"
        width="sm"
      >
        <div className={pickerStyles.dialog}>
          <h2 className={pickerStyles.dialogTitle}>Delete this template?</h2>
          <p className={pickerStyles.dialogBody}>
            {deleteTarget
              ? `“${deleteTarget.label}” and its ${deleteTarget.weekCount} frozen week${
                  deleteTarget.weekCount === 1 ? "" : "s"
                } go for good.`
              : ""}{" "}
            Runs already started from it keep their weeks — a template is a copy
            source, not a live link — but their provenance will name a snapshot
            nobody can open again.
          </p>
          <div className={pickerStyles.dialogActions}>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setDeleteTarget(null)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={confirmDeleteTemplate}
              disabled={saving}
            >
              Delete template
            </Button>
          </div>
        </div>
      </Modal>

      <ActionToast toast={toast} onDismiss={dismiss} />
    </div>
  );
}

/**
 * What a viewer who cannot read the member roster is told, in place of the
 * pickers. Each names who CAN do the thing: an empty picker with no
 * explanation is the silent-empty-panel failure this repo has shipped before.
 *
 * TWO sentences, not one printed twice. The Roles card can replace its
 * pickers outright, so it says who appoints. The Groups card cannot: each
 * group card is `GroupEditor`, which draws its own facilitator picker from
 * whatever roster it is handed, and closing that out would take the rest of
 * the card (name, capacity, session, archive) with it, which is exactly what
 * a course-key holder is meant to edit. So that picker is drawn with an empty
 * roster: it still counts the facilitators the group has, it just cannot name
 * them, and this note says so rather than leaving the reader to guess. Saving
 * a group cannot silently drop them either, because `GroupEditor` only writes
 * the facilitator list when it actually changed.
 */
const ROSTER_NOTE_ROLES =
  "Only an admin or an SU-recognised committee member can appoint reviewers, " +
  "track leads and run facilitators: choosing one means reading the member " +
  "list, which this account cannot.";

const ROSTER_NOTE_GROUPS =
  "Facilitator names are hidden on these group cards, because reading them " +
  "means reading the member list, which this account cannot. Each card still " +
  "counts the facilitators the group has, and everything else about a group " +
  "can be edited here.";

/** The run-editor state both roster sections need, minus the roster itself. */
type GroupsAndRolesProps = {
  run: CourseRunDoc;
  runId: string;
  groupsGoneOut: boolean;
  groupPagesAt: { roundId: string; programmeId: string } | null;
  /** On a run an intake names, the intake's people in a group; null on every other run. */
  groupSizing: { peoplePerGroup: number | null } | null;
  runAction: ToastRun;
  groups: CourseGroupDoc[];
  groupsLoading: boolean;
  groupsRefreshing: boolean;
  groupsError: Error | null;
  reloadGroups: () => void;
  onRolesSaved: () => void;
  showArchived: boolean;
  setShowArchived: (next: boolean) => void;
  creatingGroup: boolean;
  setCreatingGroup: (next: boolean) => void;
  /** An admin or a course approver: the archive route's bar on this page. */
  canArchiveGroups: boolean;
  /** An admin: on a run no programme names, the one writer of a group's room, campus and link from here. */
  isAdmin: boolean;
};

/**
 * Groups and roles: the two sections built out of the member roster, in one
 * component because they share one read of it.
 *
 * `members` is `null`, not `[]`, for a viewer the roster is closed to. An
 * empty array would draw the same pickers with nobody in them, which reads as
 * "there is nobody to pick" rather than "you may not see who there is", and
 * the group cards would still be editable in every other respect (name,
 * capacity, session, archived), which is exactly what a course-key holder is
 * allowed to change.
 */
function GroupsAndRoles({
  run,
  runId,
  groupsGoneOut,
  groupPagesAt,
  groupSizing,
  runAction,
  groups,
  groupsLoading,
  groupsRefreshing,
  groupsError,
  reloadGroups,
  onRolesSaved,
  showArchived,
  setShowArchived,
  creatingGroup,
  setCreatingGroup,
  canArchiveGroups,
  isAdmin,
  members,
  membersLoading,
}: GroupsAndRolesProps & {
  members: UserDoc[] | null;
  membersLoading: boolean;
}) {
  const visibleGroups = groups.filter((g) => (showArchived ? true : !g.archived));
  // Closed OUT, as opposed to not answered yet: `membersLoading` covers the
  // roster fetch and the moment before the viewer's own role is known, and the
  // note may only appear once the answer is actually no.
  const rosterClosed = members === null && !membersLoading;

  return (
    <>
      {/* ---- Groups ---- */}
      <Card padding="lg">
        <div className={styles.sectionHeader}>
          <h3 className={styles.sectionTitle}>Groups</h3>
          <div className={styles.sectionHeaderActions}>
            <Switch
              checked={showArchived}
              onChange={setShowArchived}
              label="Show archived groups"
            />
            {/* On a run a programme names, groups are added on its Times
                view, which checks the name and the length: the line below
                stands where this button was. */}
            {!groupPagesAt && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setCreatingGroup(!creatingGroup)}
              >
                {creatingGroup ? "Close" : "New group"}
              </Button>
            )}
          </div>
        </div>

        {groupPagesAt && (
          <p className={styles.hint}>
            {ADD_GROUPS_ON_TIMES}{" "}
            <Link href={`${programmePath(groupPagesAt.roundId, groupPagesAt.programmeId)}/groups/times`}>{OPEN_TIMES}</Link>
          </p>
        )}

        {rosterClosed && <p className={styles.hint}>{ROSTER_NOTE_GROUPS}</p>}

        {groupsError && <p className={styles.error}>{groupsError.message}</p>}
        {groupsLoading && <AdminLoadingBar label="Loading groups…" />}

        <div className={styles.groups}>
          {creatingGroup && !groupPagesAt && (
            <NewGroupForm
              run={{
                id: run.id,
                courseId: run.courseId,
                label: run.label,
                enrolMode: run.enrolMode,
              }}
              runAction={runAction}
              onCreated={() => {
                setCreatingGroup(false);
                reloadGroups();
              }}
              onCancel={() => setCreatingGroup(false)}
            />
          )}

          {!groupsLoading && visibleGroups.length === 0 && !creatingGroup && (
            <p className={styles.hint}>
              No groups yet. Add one per weekly session: allocation places
              accepted applicants into these.
            </p>
          )}

          {visibleGroups.map((group) => (
            <GroupEditor
              key={group.id}
              group={group}
              goneOut={groupsGoneOut}
              groupPageHref={groupPagesAt ? groupPagePath(groupPagesAt.roundId, groupPagesAt.programmeId, group.id) : null}
              groupSizing={groupSizing}
              members={members ?? []}
              enrolMode={run.enrolMode}
              runAction={runAction}
              onSaved={reloadGroups}
              canArchive={canArchiveGroups}
              isAdmin={isAdmin}
            />
          ))}
        </div>

        {groupsRefreshing && <span className={styles.muted}>Refreshing…</span>}
      </Card>

      {/* ---- Roles ---- */}
      <Card padding="lg">
        <h3 className={styles.sectionTitle}>Roles</h3>
        {members === null ? (
          rosterClosed ? (
            <p className={styles.hint}>{ROSTER_NOTE_ROLES}</p>
          ) : (
            <AdminLoadingBar label="Loading roles…" />
          )
        ) : (
          <RolePickers
            runId={runId}
            admissionsReviewerUids={run.admissionsReviewerUids}
            trackLeadUids={run.trackLeadUids}
            runFacilitatorUids={run.runFacilitatorUids}
            members={members}
            membersLoading={membersLoading}
            runAction={runAction}
            onSaved={onRolesSaved}
          />
        )}
      </Card>
    </>
  );
}

/**
 * The roster-reading mount of the section above, and the whole point of the
 * split.
 *
 * `useMembers` LISTS `users`, which firestore.rules opens to admins and
 * SU-recognised committee only. /admin/courses is gated wider than that: a
 * `draftCourse` or `approveCourse` holder who is a plain member reaches this
 * editor, and while the hook was called from RunEditor itself their browser
 * fired that denied list on every load of the page. The cost was not just the
 * console error: the facilitator and role pickers came back empty, with
 * nothing on screen to tell them apart from a run that genuinely has nobody
 * on it. Mounting the hook in a child only the admitted viewers render is how
 * RoundEditor's RolesSection solves the same problem, and it is the shape to
 * copy the next time a course surface needs the roster.
 *
 * Hoisting this call back into RunEditor turns `tests/roster-read-gates.test.mjs`
 * red rather than turning the pickers quietly empty, which is the whole reason
 * that guard exists: this is the second time the mistake has been made by hand.
 */
function GroupsAndRolesWithRoster(props: GroupsAndRolesProps) {
  const { users, loading } = useMembers();
  return <GroupsAndRoles {...props} members={users} membersLoading={loading} />;
}
