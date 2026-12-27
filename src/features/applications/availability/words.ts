/**
 * EVERY SENTENCE ON "WHEN YOU'RE FREE" (`/profile/availability`), in one
 * place. No server import: the page and its client component both read it.
 */
import { FREE_STATE_WORDS } from "@/features/applications/apply/availabilityText";

export const FREE_WORDS = {
  title: "When you’re free",
  /** For somebody with a record: the usual week came from an application. */
  intro:
    "Your usual week comes from your application. Change any week on its own, and tell us when a week is right " +
    "so we can plan sessions and meetings around you.",
  /** For somebody with no record yet, who has never applied or whose application is not yet kept here. */
  introNoRecord:
    "Tell us when you’re usually free. Change any week on its own, and tell us when a week is right " +
    "so we can plan sessions and meetings around you.",
  usualTab: "Usual week",
  nextWeeks: "Later weeks",
  earlierWeeks: "Earlier weeks",
  legendUsual: FREE_STATE_WORDS.usual,
  legendChanged: FREE_STATE_WORDS.changed,
  legendNone: "Not free",
  hint: "Drag to paint 15-minute slots, 9am to 9pm. A typed list is there for anyone who can’t drag.",
  weekNotRight: "This week is showing your usual week until you say otherwise.",
  weekChangedNotRight: "You’ve changed this week. Tell us when it’s right.",
  weekRightButton: "This week is right",
  markedRight: (date: string) => `Marked right on ${date}.`,
  saveUsual: "Save usual week",
  saveWeek: "Save this week",
  saving: "Saving…",
  saved: "Saved.",
  notSaved: "That didn’t save. Try again.",
  unsaved: "You have changes that are not saved yet.",
  loadFailed: "We couldn’t load your week. Reload the page to try again.",
  lostMarks: (n: number) =>
    n === 1
      ? "Your usual week changed, so 1 week you had marked right needs another look."
      : `Your usual week changed, so ${n} weeks you had marked right need another look.`,
  tabNotSaved: (label: string) => `${label}, not saved`,
  leaveTitle: "Leave without saving?",
  leaveBody: "You have painting that isn’t saved yet. If you leave now, it is lost.",
  leaveStay: "Stay on this page",
  leaveGo: "Leave anyway",
  usualNote: "This is the week we start from. Every other week shows it until you change that week.",
} as const;

/**
 * What a week tab's own line says, from the week alone: marked right (and not
 * repainted here), changed (stored differences, or painting here), or showing
 * the usual week. `painted` is painting on this tab only: a change of campus
 * is no change to a week, so it never turns "Marked right" into "You’ve
 * changed this week".
 */
export function weekLineOf(week: { confirmedAt: string | null; changed: boolean } | null, painted: boolean): "marked" | "changed" | "usual" {
  if (week?.confirmedAt && !painted) return "marked";
  return week?.changed || painted ? "changed" : "usual";
}

/** The leave dialog's body: painting not saved is said so; anything else (a campus ticked) is a change not saved. */
export function leaveBodyOf(painting: boolean): string {
  return painting ? FREE_WORDS.leaveBody : FREE_WORDS.unsaved;
}

