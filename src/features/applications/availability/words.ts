/**
 * EVERY SENTENCE ON "WHEN YOU'RE FREE" (`/profile/availability`), in one
 * place. No server import: the page and its client component both read it.
 */
export const FREE_WORDS = {
  title: "When you’re free",
  intro:
    "Your usual week comes from your application. Change any week on its own, and tell us when a week is right " +
    "so we can plan sessions and meetings around you.",
  usualTab: "Usual week",
  nextWeeks: "Later weeks",
  earlierWeeks: "Earlier weeks",
  legendUsual: "Free (from your usual week)",
  legendChanged: "Free, changed for this week",
  legendNone: "Not free",
  hint: "Drag to paint 15-minute slots, 9am to 9pm. A typed list is there for anyone who can’t drag.",
  weekNotRight: "This week is showing your usual week until you say otherwise.",
  weekRightButton: "This week is right",
  markedRight: (date: string) => `Marked right on ${date}.`,
  saveUsual: "Save usual week",
  saveWeek: "Save this week",
  saving: "Saving…",
  saved: "Saved.",
  notSaved: "That didn’t save. Try again.",
  unsaved: "You have changes that are not saved yet.",
  loadFailed: "We couldn’t load your week. Reload the page to try again.",
  usualNote: "This is the week we start from. Every other week shows it until you change that week.",
} as const;
