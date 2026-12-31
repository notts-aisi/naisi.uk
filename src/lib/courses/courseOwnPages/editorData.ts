import type { CoursePageFrameData } from "@/lib/courses/weekEditor/coursePageData";
import type { CourseDetails } from "./details";

/**
 * WHAT COURSE DETAILS IN THE EDITOR IS DRAWN FROM, handed by its server page
 * to the page in the browser: the frame's course, term and way back, the
 * course's id (its Save's address), whether the reader is an admin (who alone
 * is offered the name), and the six as stored with their mark. Nothing about
 * any person but the reader's own right to open it.
 */
export type CourseDetailsEditorData = CoursePageFrameData & {
  courseId: string;
  /** An admin changes the name; anybody else is shown it, with the line that says so. */
  admin: boolean;
  stored: CourseDetails & { mark: string };
};
