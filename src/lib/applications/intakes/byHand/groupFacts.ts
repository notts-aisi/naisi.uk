import { CAMPUS_LABEL } from "@/lib/courses/campusWords";
import { weeklySlotWords } from "@/lib/courses/facilitatingEmail";
import type { CourseGroupDoc } from "@/lib/firestore/courseGroups";
import type { AddedFacts } from "./words";

/**
 * A group as a place given by hand names it, once the person has been told
 * it: its name, its weekly day and time, and its campus, each only when set
 * ("Your group is Group A, Wednesdays at 6pm, Jubilee."). The email and the
 * person's own page ask this one function. Pure.
 */
export function groupFactsOf(group: Pick<CourseGroupDoc, "name" | "session" | "campus">): NonNullable<AddedFacts["group"]> {
  return {
    name: group.name.trim() || "Untitled group",
    when: weeklySlotWords(group.session),
    campus: group.campus ? CAMPUS_LABEL[group.campus] : null,
  };
}
