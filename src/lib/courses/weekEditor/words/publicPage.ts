/**
 * THE WORDS OF A COURSE'S PUBLIC PAGE IN THE EDITOR: its page, its form and
 * its Save's own refusals. Staff only (admins and the lead of an intake of the
 * course): what a visitor or an applicant reads of these is what staff type.
 *
 * The form's labels, hints and placeholders are the older public page
 * editor's, kept as they are, but where they named a syntax (a date is chosen
 * now, never typed) or said something this page does not do.
 *
 * Pure: words and nothing else.
 */

export const PUBLIC_PAGE_WORDS = {
  /** The page's name, as the card for the course's own pages names its row. */
  pageName: "Public page",
  /** Under Save: the course's public page keeps its read of the page for at most a minute. */
  saveNote: "Saved changes can take a minute to show on the course’s public page.",
  lede: "What a visitor reads before they apply. This is separate from the course’s own introduction, and it is only live once the course itself is published.",
  /** Where the pitch and the cover picture are changed: the older page, a link for an admin. */
  older: { before: "The pitch and the cover picture are changed in the ", link: "older course page", after: " for now." },
  /** The same, for anybody but an admin, who cannot open the older page: the card's own manner for the same case. */
  olderForLead: "An admin changes the pitch and the cover picture for now.",

  /**
   * Under each part the page of a course in a term of its own never draws
   * (Sample week and How the term goes), after the part's own hint: in the
   * form's own phrase for that page, true whatever the course is.
   */
  notShownThere: "Not shown on the page of a course in a term of its own.",

  pitch: "The pitch",
  headline: "Headline",
  headlineHint: "One line under the course title. Replaces the course’s tagline on the public page.",
  headlinePlaceholder: "Seven weeks on how to tell whether a model is doing what you asked",

  essentials: "The essentials",
  // Reused from the older form: true of the older drawing of the course's page, which has the facts rail; the page of a course in a term of its own has none.
  essentialsHint: "The facts rail. Dates are not typed here: they come from the admission round, or from the run.",
  format: "Format",
  formatHint: "e.g. In person, in small groups. Also the short third fact under the title of a course in a term of its own, so keep it brief.",
  sessions: "Sessions",
  sessionsHint: "e.g. 7 weekly sessions, 90 minutes",
  weeklyHours: "Weekly hours",
  weeklyHoursHint: "e.g. 4 to 5 hours a week",
  who: "Who it is for",
  whoPlaceholder: "No prerequisites beyond curiosity and the time. First years welcome.",
  selection: "How we select",
  selectionPlaceholder: "Two reviewers read every application without names attached.",
  howItWorks: "How it works",
  cardHint: "A short paragraph for the card on a course in a term of its own. Left empty, the card is not drawn.",
  howItWorksPlaceholder: "Readings each week, then a group discussion.",
  leaveWith: "What you leave with",
  leaveWithPlaceholder: "A piece of your own work, and a clear idea of what to do next.",
  membership: "Membership",
  /** The owner's rule (2 Jan 2027): membership is expected and never bars anybody; the sentence is the approved one, whole. */
  membershipPlaceholder: "We expect everyone who takes a place to join the society through the Students’ Union. Nobody is kept off a course for not being a member.",

  themes: "Week by week",
  addWeek: "Add a week",
  themesHint: "One line per week, written for someone deciding whether to apply.",
  /** Set after the hint: an intake's own timeline, once it has weeks, is the one list of weeks its page draws. */
  themesShownWhen: "On the page of a course in a term of its own, shown only while the intake has no weeks of its own.",
  noThemes: "No weekly themes yet.",
  week: "Week",
  title: "Title",
  blurb: "Blurb",
  sample: "Sample week",
  sampleHint: "Which week the public page shows in full. Falls back to the first published week when this one is not published yet.",
  noSample: "No sample week",
  sampleWeek: (n: number) => `Week ${n}`,
  sampleOrphan: (n: number) => `Week ${n} (no theme row)`,

  drawn: "How the weeks are drawn",
  drawnHint: "For a course in a term of its own. The weeks themselves, with their phases, are set on the intake; this is only how they look.",
  drawing: "Drawing",
  drawingHint:
    "A line of numbered circles, coloured by phase, with a dot that travels along it; or two columns of rows, one for each week. Either way a week picked shows its title and summary underneath.",
  circles: "A line of numbered circles",
  list: "A plain list, grouped by phase",
  intro: "Line under the heading",
  introHint: "Optional. One or two sentences above the weeks.",
  introPlaceholder: "Six weeks of readings and group discussion, then two weeks on your own piece of work.",

  invitation: "Invitation",
  invitesFrom: "Invites from",
  invitesFromHint:
    "For a course people join by invitation only. Its page then says it invites people from the course you choose, and leads there. Left on None, the page says nothing about it.",
  invitesFromName: "The course this one invites from",
  none: "None",
  untitled: "Untitled course",
  label: "Label",
  labelHint: (usual: string) => `Stands where an Apply button would, on this page and on the course’s card. Left empty, it says: ${usual}.`,
  says: "What the page says",
  saysHint: (usual: string) => `The sentence under the label. Left empty, it says: ${usual}`,
  button: "Button",
  buttonHint: (usual: string) => `Always goes to the course chosen above. Left empty, it says: ${usual}.`,

  journey: "How the term goes",
  addStep: "Add a step",
  journeyHint:
    "Applications open, applications close, decisions, first session, last session. A step with a date is marked as the current one when that day arrives, in Nottingham time.",
  step: "Step",
  stepPlaceholder: "Applications close",
  date: "Date",
  detail: "Detail",
  detailPlaceholder: "23:59, and we mean it",

  faq: "Questions people ask",
  addQuestion: "Add a question",
  question: "Question",
  answer: "Answer",

  earlier: "Move earlier",
  later: "Move later",
  remove: "Remove",
  moveThemeEarlier: (n: number) => `Move theme ${n} earlier`,
  moveThemeLater: (n: number) => `Move theme ${n} later`,
  removeTheme: (n: number) => `Remove theme ${n}`,
  moveStepEarlier: (n: number) => `Move step ${n} earlier`,
  moveStepLater: (n: number) => `Move step ${n} later`,
  removeStep: (n: number) => `Remove step ${n}`,
  moveQuestionEarlier: (n: number) => `Move question ${n} earlier`,
  moveQuestionLater: (n: number) => `Move question ${n} later`,
  removeQuestion: (n: number) => `Remove question ${n}`,

  /** The page's own checks before a request, each the older form's but the date's. */
  themeWeek: (max: number) => `Every theme needs a week number between 1 and ${max}.`,
  sameWeek: (n: number) => `Two themes are both week ${n}. Give each week one row.`,
  answerNoQuestion: "An FAQ answer has no question. Add one, or remove the row.",
  stepNoLabel: "Every journey step needs a label, or remove the row.",
  /** A date field left with only part of a day in it. */
  partDate: (n: number) => `Step ${n}’s date isn’t a whole day. Choose a day, or clear it.`,

  /** The Save's own refusals. */
  body: "Send the public page as JSON: every one of its fields, and the mark of the page as you opened it.",
  tooBig: (max: number) => `That’s more than a course’s public page can hold: a save can be at most ${max} characters.`,
} as const;
