import { termDay } from "@/features/term/termWords";
import { weeklyHoursWords } from "@/features/programmes/words";
import type { PublicIntake } from "@/lib/applications/intakes/public";
import type { ChipTone } from "@/components/ui/Chip";

/**
 * WHAT A COURSE'S CARD AND ITS PAGE SAY ABOUT AN INTAKE, from the public
 * reader's fields alone. Pure, and nothing in it is a course's own: every
 * word is a fact the intake or its course carries, or a sentence that holds
 * for every course.
 *
 * Applicants never see "waitlist", "rejected", "pool", "on hold", "score" or
 * "lean", and none of those is spoken here.
 */

/** What a course of each kind is called above its title. */
export function kindWord(kind: PublicIntake["kind"]): string {
  return kind === "incubator" ? "Research incubator" : "Fellowship";
}

/** The plain facts under a title: the weeks on the timeline, the weekly hours. */
export function factsOf(
  intake: Pick<PublicIntake, "timeline" | "weeklyHours" | "facts">,
  format = "",
): string[] {
  const weeks = intake.timeline.weeks.length;
  const out = [
    weeks > 0 ? `${weeks} ${weeks === 1 ? "week" : "weeks"}` : "",
    intake.weeklyHours ? weeklyHoursWords(intake.weeklyHours) : "",
    format.trim(),
  ].filter(Boolean);
  // A course with neither a timeline nor hours still says what its lead wrote.
  if (out.length === 0 && intake.facts.trim()) return [intake.facts.trim()];
  return out;
}

export type StateLine = { tone: ChipTone; label: string; dot: boolean };

/** The one line on a card about where applications are. */
export function stateLineOf(
  intake: Pick<PublicIntake, "stage" | "opensAt" | "applyBy">,
): StateLine {
  switch (intake.stage) {
    case "open":
      return {
        tone: "success",
        dot: true,
        label: intake.applyBy ? `Open · apply by ${termDay(intake.applyBy)}` : "Open",
      };
    case "past-apply-by":
      return { tone: "success", dot: true, label: "Still open" };
    case "not-open":
      return {
        tone: "accent",
        dot: false,
        label: intake.opensAt ? `Opens ${termDay(intake.opensAt)}` : "Opens soon",
      };
    case "invitation":
      return { tone: "neutral", dot: false, label: "By invitation only" };
    case "closed":
      return { tone: "neutral", dot: false, label: "Applications closed" };
  }
}

/** Whether a person can apply to the intake today. */
export function canApply(stage: PublicIntake["stage"]): boolean {
  return stage === "open" || stage === "past-apply-by";
}

/** The card's visible cue, after its arrow's words. */
export function cueOf(stage: PublicIntake["stage"]): string {
  return canApply(stage) ? "Read more and apply" : "Read more";
}

/** Invitation-only courses come after the others, each group in the term's own order. */
export function inCardOrder<T extends { joinMode: PublicIntake["joinMode"] }>(intakes: readonly T[]): T[] {
  return [
    ...intakes.filter((intake) => intake.joinMode !== "invitation"),
    ...intakes.filter((intake) => intake.joinMode === "invitation"),
  ];
}

/** The address of a course's own page. */
export function coursePath(courseId: string): string {
  return `/courses/${encodeURIComponent(courseId)}`;
}

/**
 * The box on a course nobody applies to, when its course page names the
 * course it invites from: the explanation and the button, from the two names
 * and the kind of the course invited from. The kind is the site's own word for
 * it ("fellowship", "incubator"), set in lower case after the title, and left
 * off when the course says none or its title already ends with it.
 */
export function invitationWords(
  courseName: string,
  from: string,
  fromKind: PublicIntake["kind"] | null = null,
): { body: string; button: string } {
  const title = from.trim();
  const named = fromKind && !new RegExp(`(^|\\s)${fromKind}$`, "i").test(title) ? `${title} ${fromKind}` : title;
  return {
    body: `There’s no application for the ${courseName}. The workload is much heavier than a fellowship, so we invite people from the ${named}, based on their application and how they get on in sessions.`,
    button: `Start with the ${named}`,
  };
}
