import type { Block } from "@/lib/firestore/newsletterBlocks";
import type { CourseDoc, CourseTrack } from "@/lib/firestore/courses";
import type { CoursePatch } from "./courseMutations";

/**
 * THE OLDER COURSE PAGE'S COURSE DETAILS FORM (`CourseEditor.tsx`): what it
 * holds, read from the course, and what its Save sends.
 *
 * ITS SAVE SENDS ONLY WHAT ITS READER CHANGED from what the page loaded (the
 * course as read, or as this page last saved it). The page reads the course
 * once, and an intake's lead now saves the tagline, the hours and the
 * certificate line from Course details (`PUT /api/courses/[courseId]/details`)
 * while the older page may stand open, so a Save that sent every field would
 * put such a change back with no word to either. The page still checks every
 * field as before, in the same order and with the same words; then a field
 * the reader did not change is not sent, and nothing changed sends nothing.
 */
export type MetaDraft = {
  title: string;
  tagline: string;
  track: CourseTrack;
  level: string;
  weeklyHours: string;
  /** "" for by the end of the day before; "HH:MM" for a time on it. */
  dayBeforeDueTime: string;
  /** The line every certificate of this course carries after its weeks. */
  credit: string;
  summaryBlocks: Block[];
};

export function metaFromCourse(course: CourseDoc | null): MetaDraft {
  return {
    title: course?.title ?? "",
    tagline: course?.tagline ?? "",
    track: course?.track ?? "general",
    level: course?.level ?? "",
    weeklyHours: course?.estimatedWeeklyHours != null ? String(course.estimatedWeeklyHours) : "",
    dayBeforeDueTime: course?.dayBeforeDueTime ?? "",
    credit: course?.credit ?? "",
    summaryBlocks: course?.summaryBlocks ?? [],
  };
}

export function sameMeta(a: MetaDraft, b: MetaDraft): boolean {
  return (
    a.title === b.title &&
    a.tagline === b.tagline &&
    a.track === b.track &&
    a.level === b.level &&
    a.weeklyHours === b.weeklyHours &&
    a.dayBeforeDueTime === b.dayBeforeDueTime &&
    a.credit === b.credit &&
    JSON.stringify(a.summaryBlocks) === JSON.stringify(b.summaryBlocks)
  );
}

/** Everything the Save writes, each field as it writes it, after the page's own checks have passed. */
export type MetaWritten = {
  title: string;
  tagline: string;
  track: CourseTrack;
  level: string;
  estimatedWeeklyHours: number | null;
  dayBeforeDueTime: string | null;
  credit: string;
  summaryBlocks: Block[];
};

/**
 * What the Save hands `updateCourse`: of `written`, only the fields whose
 * form value `meta` differs from what the page loaded, `base`. Nothing
 * changed: nothing (and `updateCourse` writes nothing).
 */
export function changedOnly(meta: MetaDraft, base: MetaDraft, written: MetaWritten): CoursePatch {
  const patch: CoursePatch = {};
  if (meta.title !== base.title) patch.title = written.title;
  if (meta.tagline !== base.tagline) patch.tagline = written.tagline;
  if (meta.track !== base.track) patch.track = written.track;
  if (meta.level !== base.level) patch.level = written.level;
  if (meta.weeklyHours !== base.weeklyHours) patch.estimatedWeeklyHours = written.estimatedWeeklyHours;
  if (meta.dayBeforeDueTime !== base.dayBeforeDueTime) patch.dayBeforeDueTime = written.dayBeforeDueTime;
  if (meta.credit !== base.credit) patch.credit = written.credit;
  if (JSON.stringify(meta.summaryBlocks) !== JSON.stringify(base.summaryBlocks)) patch.summaryBlocks = written.summaryBlocks;
  return patch;
}
