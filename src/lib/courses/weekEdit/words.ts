import type { BlockType, SourceKind, TaskCloses, When, WordRange } from "../weekBlocks/model";
import { rangePhrase } from "../weekBlocks/wordRule";

/**
 * EVERY SENTENCE THE IN-PLACE EDITOR'S SERVER SAYS: refusals, the history's
 * one-line summaries, the lock's words, the comparison's words and the
 * optional notice's email. One module, so a route and a page can never word
 * one thing two ways. British English, sentence case, no dashes.
 *
 * No imports but types and the one pure phrase for a word range
 * (`rangePhrase`): a page can read these as the server does.
 */

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Refusals of a change to one block
// ---------------------------------------------------------------------------

export const EDIT_REFUSAL = {
  /** To a group's facilitator (an old tab) making or changing the group's own copy of a week. */
  groupCopyLeadOnly: "A group’s own copy of a week is made and changed by the programme’s lead or an admin, on the programme’s Weeks page.",
  body: "Send the change as JSON.",
  base: "Load the week again: the save doesn’t say which version of the block it changes.",
  fields: "Say what changes: the save has no fields.",
  nothing: "Nothing to save: no field changes.",
  unknownField: (key: string) => `This kind of block has no “${key}” that can be changed here.`,
  notText: (key: string) => `“${key}” has to be text.`,
  tooLongToRead: (key: string, max: number) => `“${key}” is more than ${max} characters.`,
  sourceKind: "A source is one of Read, Watch, Listen, Watch or listen, Watch or read, Explore or Notebook.",
  readingChoice: "Say whether it’s the same reading at a new address.",
  prompts: "Send the reflection’s prompts as a list of one or two, each with its id and its words.",
  wordsShape: "A word range is whole numbers: at least, at most, or both, or none.",
  /** On a course no intake names, which holds no range with one end alone: the words it always had before one could be. */
  wordsBothEnds: "A word range is two whole numbers, at least and at most, or none.",
  due: "When it’s due is one of: before the session, by the end of the day before, or at the session.",
  kind: "Only a source, a text, a reflection or a written answer can be changed here. Paste the week to change anything else.",
  blockGone:
    "That block isn’t in the week any more: somebody has changed the week since you opened it. Load the week again.",
  blockChanged:
    "That block has changed since you opened it: somebody saved the week meanwhile. Load the week again to see what it says now.",
  sourceTitle: (where: string) => `${where} needs a title.`,
  sourceLink: (where: string) => `${where} needs an https link.`,
  sayWhichReading: "The link has changed. Say whether it’s the same reading at a new address, which keeps every tick.",
  differentReading:
    "Replacing a reading with a different one isn’t something this page can do yet. To put a different reading here, paste the week.",
  textNoHeading: "This text has no heading of its own.",
  textNoTime: "Only Before the session has a time.",
  textHeading: (where: string) => `${where} needs a heading.`,
  textEmpty: (where: string) => `${where} would be empty. To take it out, paste the week.`,
  samePrompts:
    "A reflection keeps its prompts here: change their words, not how many there are. To add or take out a prompt, paste the week.",
  emptyPrompt: (where: string) => `${where} has an empty prompt.`,
  /**
   * A line of the outcomes typed with no words, which the reader of weeks
   * drops (`emptyOutcomeProblem`): what "See it as" and the Save say where
   * that leaves the outcomes not as sent, with the line's number as the
   * panel names it ("Line 2").
   */
  emptyOutcome: (line: number) => `Line ${line} of the outcomes is empty. Write it, or take it out.`,
  noQuestion: (where: string) => `${where} needs a question.`,
  wordRange: (where: string, max: number) =>
    `${where}: the word range has to run from a smaller number to a larger one, at most ${max}.`,
  rangeInBoxes: (where: string) => `${where} is written in boxes, so it has no word range.`,
  answerNoPart: "This written answer isn’t in a part, so it has no heading to change.",
  answerHeading: (where: string) => `${where} needs a heading.`,
  wouldNotRead: (where: string) => `${where} can’t be stored as it’s written. Check its words and try again.`,
  linkNotHttps: (where: string, link: string) =>
    `${where}: “${link}” isn’t an https link, so it would be left as words. Use an address that starts https://.`,
  picture: (where: string) => `${where}: a picture can’t go in a week.`,
  html: (where: string) => `${where}: HTML can’t go in a week. Write it as Markdown.`,
  oneLine: (where: string) => `${where} is one line: no new paragraphs or lists.`,
  dueAfterSent: (sent: number) =>
    `${plural(sent, "person has", "people have")} sent this answer already, so when it’s due stays as it is: it’s what ${sent === 1 ? "their answer was" : "their answers were"} sent against.`,
  /** A written answer inside a section with a Due of its own takes the section's. */
  dueOnSection: "When this answer is due is set on its section, so it can’t be changed on the answer.",
  notBlocks: "This week isn’t written as blocks, so there’s nothing to change in place. Paste the week instead.",
  noPage: "This week has no page yet. Paste the week to make it.",
  /** The week as stored holds items its reader leaves out (over a cap, unreadable): an edit or restore would drop them. */
  unreadable:
    "Nothing was saved: this week as stored holds items the editor can’t read back, and saving here would drop them with their ticks and answers. Paste the week instead.",
  runGone: "This run isn’t on the site any more.",
} as const;

// ---------------------------------------------------------------------------
// The lock on one week
// ---------------------------------------------------------------------------

export const LOCK_WORDS = {
  /** "Claudia is editing week 3, since 2:31pm. You can read it; you can save once Claudia saves or leaves." */
  heldBy: (name: string, weekNumber: number, since: string) =>
    `${name} is editing week ${weekNumber}, since ${since}. You can read it; you can save once ${name} saves or leaves.`,
  /** The banner's own line when the reader holds it. */
  yours: (weekNumber: number) => `Only you are editing week ${weekNumber}.`,
  lost: "You aren’t editing this week any more: your hold on it ended while the page was away, or somebody else has it now. Open it again to carry on.",
  body: "Send the lock’s request as JSON.",
} as const;

// ---------------------------------------------------------------------------
// The history's one line per save
// ---------------------------------------------------------------------------

const KIND_NOUN: Record<SourceKind, string> = {
  read: "reading",
  watch: "video",
  listen: "recording",
  watchOrListen: "video",
  watchOrRead: "reading",
  explore: "source",
  notebook: "notebook",
};

/** "reading", "video": what a source is called in a sentence. */
export function sourceNoun(kind: SourceKind): string {
  return KIND_NOUN[kind];
}

/** "Ada Example’s reading", or "“A field guide …”" with nobody named. */
export function sourceOwnerWords(by: string, title: string, kind: SourceKind): string {
  const who = by.split(",")[0]?.trim() ?? "";
  return who ? `${who}’s ${sourceNoun(kind)}` : `“${title}”`;
}

const FIELD_WORDS: Record<string, string> = {
  kind: "kind",
  title: "title",
  url: "link",
  by: "author",
  date: "date",
  time: "time",
  note: "note",
  heading: "heading",
  body: "words",
  question: "question",
  guidance: "guidance",
  words: "word range",
  due: "due rule",
  givenBy: "who chooses",
  closes: "what finishes it",
  linkLabel: "link’s label",
  answerFewest: "fewest words",
  answerWords: "most words",
  driveOnly: "sites it takes",
  minutes: "minutes",
  label: "label",
  hint: "line under the label",
  what: "what to do",
};

/** "link and title", "time, note and kind". */
export function fieldsWords(fields: readonly string[]): string {
  const named = fields.map((field) => FIELD_WORDS[field] ?? field);
  if (named.length <= 1) return named[0] ?? "";
  return `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
}

/** The part a line is about: "Part 2: ", or "" at the top of a week. */
function partLead(partNumber: number | null): string {
  return partNumber ? `Part ${partNumber}: ` : "";
}

export const HISTORY_WORDS = {
  /** "Part 2: new link for Ada Example’s reading". */
  source: (partNumber: number | null, changed: readonly string[], owner: string) =>
    `${partLead(partNumber)}new ${fieldsWords(changed)} for ${owner}`,
  /** "Part 1: text reworded", "“Why this week”: heading changed". */
  text: (partNumber: number | null, heading: string, changed: readonly string[]) =>
    `${heading ? `“${heading}”: ` : partLead(partNumber)}${changed.length === 1 && changed[0] === "body" ? "text reworded" : `new ${fieldsWords(changed)}`}`,
  /** "Part 1: reflection reworded". */
  reflection: (partNumber: number | null) => `${partLead(partNumber)}reflection reworded`,
  /**
   * "Part 4: written answer’s word range now 250 to 400" ("now at least 250",
   * "now up to 400" for one end), "Part 4: new question for the written answer".
   */
  writtenAnswer: (partNumber: number | null, changed: readonly string[], after: WordRange | null) =>
    changed.length === 1 && changed[0] === "words"
      ? `${partLead(partNumber)}written answer’s word range ${rangePhrase(after) ? `now ${rangePhrase(after).replace(/ words?$/, "")}` : "taken off"}`
      : `${partLead(partNumber)}new ${fieldsWords(changed)} for the written answer`,
  /** "Pasted the week: 16 blocks". */
  pasted: (blockCount: number) => `Pasted the week: ${plural(blockCount, "block", "blocks")}`,
  /** "Restored the version from Mon 9 Nov, 6:40pm". */
  restored: (when: string) => `Restored the version from ${when}`,
  /** A week's first row: what it held before its first change here. */
  firstFound: "The week before its first change here",
  /** A week changed somewhere that keeps no history, found before the next save. */
  drifted: "The week as it stood, changed where no history is kept",
  /** The week as it stood before a save that changes its title or summary, when no record holds the ones it replaces. */
  settingsFound: "The week as it stood, with the title and summary this save replaced",
  /** "Every group", "Every group except Group K", "No group: every group has its own copy". */
  reaches: (groups: number, except: readonly string[]) =>
    except.length === 0
      ? groups === 0
        ? "Every group"
        : `Every group (${groups})`
      : groups === 0
        ? "No group: each has its own copy"
        : `Every group except ${except.join(", ")}`,
  /** "7 ticks kept", "2 answers kept". */
  kept: (ticks: number, answers: number) =>
    [ticks > 0 ? `${plural(ticks, "tick", "ticks")} kept` : "", answers > 0 ? `${plural(answers, "answer", "answers")} kept` : ""]
      .filter(Boolean)
      .join(" · "),
  /** "told 9 people". */
  told: (count: number) => `told ${plural(count, "person", "people")}`,
  /**
   * A Save of the whole week from the week editor: the comparison's line for
   * its blocks ("Changed: 2 · Added: 1"), then its title and summary when
   * they changed ("New title and summary").
   */
  editor: (blocksLine: string, settings: ReadonlyArray<"title" | "summary">) =>
    [blocksLine, settings.length > 0 ? `New ${settings.join(" and ")}` : ""].filter(Boolean).join(" · "),
} as const;

// ---------------------------------------------------------------------------
// Comparing two versions
// ---------------------------------------------------------------------------

export const COMPARE_WORDS = {
  changed: (n: number) => `Changed: ${n}`,
  added: (n: number) => `Added: ${n}`,
  removed: (n: number, answers: number) =>
    answers > 0 ? `Removed: ${n}, ${plural(answers, "answer", "answers")} kept with the people who wrote them` : `Removed: ${n}`,
  moved: (n: number) => `Moved: ${n}`,
  same: "No block differs.",
  /** "Read: “Title”, Ada Example, 2024. 15 minutes. example.com link". */
  linkHost: (host: string) => `${host} link`,
  noLink: "no link of its own",
  wordsRange: (range: WordRange | null) => rangePhrase(range) || "no word range",
  /** The title a week had and has. */
  title: "The week’s title",
  /**
   * What finishes a task, as a comparison line: "Finished by a link and a
   * short answer of up to 80 words" ("of 50 to 80 words", "of at least 50
   * words" with a fewest).
   */
  taskCloses: (closes: TaskCloses, range: WordRange | null) =>
    `Finished by ${TASK_CLOSES_WORDS[closes]}${range && closes !== "tick" && closes !== "link" ? ` of ${rangePhrase(range)}` : ""}`,
  driveOnly: "Google Drive or Docs only",
  minutes: (minutes: number) => `${minutes} min`,
} as const;

/** What finishes a task, in a sentence: the editor's words for its four. */
export const TASK_CLOSES_WORDS: Record<TaskCloses, string> = {
  tick: "a tick",
  link: "a link",
  answer: "a short answer",
  "link-and-answer": "a link and a short answer",
};

export const WHEN_LINE: Record<When, string> = {
  before: "Due before the session",
  dayBefore: "Due by the end of the day before the session",
  atSession: "Due at the session",
};

// ---------------------------------------------------------------------------
// Telling people about a change: the notice
// ---------------------------------------------------------------------------

export const TELL_WORDS = {
  choice: {
    nobody: "Nobody",
    started: (weekNumber: number) => `The people who’ve started week ${weekNumber}`,
    open: (weekNumber: number) => `Everyone week ${weekNumber} is open for`,
    programme: (programme: string) => `Everyone on ${programme}`,
  },
  hint: {
    nobody: "Most fixes don’t need an email.",
    started: "Anybody who has ticked, written or picked something in it.",
    open: "Everybody whose group reads this week.",
    programme: "Everybody holding a place on the programme.",
  },
  /** "To 9 people · a notice · no meeting link". */
  sendLine: (count: number) => `To ${plural(count, "person", "people")} · a notice · no meeting link`,
  /** "Send to 9 people". */
  sendButton: (count: number) => `Send to ${plural(count, "person", "people")}`,
  testButton: "Send me a test first",
  nobodyButton: "Don’t tell anyone",
  /** The saved line above the choices: "Part 2: a new link for Ada Example’s reading. Nobody has been emailed." */
  savedLine: (summary: string) => `${summary}. Nobody has been emailed.`,
  testSubject: (subject: string) => `[TEST] ${subject}`,
  weekLine: (weekNumber: number, url: string) => `Week ${weekNumber} is here: ${url}`,
  context: (weekNumber: number, programme: string) => `Week ${weekNumber} · ${programme}`,
} as const;

export const TELL_REFUSAL = {
  body: "Send the choice as JSON.",
  save: "Say which save to tell people about.",
  saveGone: "That save isn’t in this week’s history.",
  notLatest: "The week has changed since that save, so a notice about it would describe a week people no longer see. Tell them about the newest change instead.",
  notLive: "This week isn’t published, so nobody reads it yet and there’s nobody to tell.",
  /**
   * On a course of a per-course term, a published week not marked ready is
   * shut to everybody with a place (`weekOpensTo`): said in the dialog, which
   * offers nobody, and by the route to a press for a notice or a test.
   */
  notReady: "This week isn’t marked ready, so nobody with a place can open it yet and there’s nobody to tell.",
  audience: "Choose who to tell: the people who’ve started the week, everyone it’s open for, or everyone on the programme.",
  count: "Send the number of people the button showed.",
  countChanged: (count: number) =>
    `The number of people has changed since you looked: it’s ${count} now. Check it, then send again.`,
  nobody: "There’s nobody to tell: nobody in that choice can be emailed.",
  overCap: "That’s more people than one notice can reach. Choose a smaller group.",
  alreadyTold: "People have already been told about this save.",
  noTestAddress: "Your account has no address to send a test to.",
  tooManyTests: (limit: number) => `That’s ${limit} tests in an hour. Try again later.`,
  throttle: "Could not check the send limit. Try again in a moment.",
  /**
   * A save that left a written answer's word range with one end alone: a
   * notice has no words for that, so nobody is told (`letterFor` gives none).
   * Said in the dialog, and by the route to a press for a notice or a test.
   */
  oneEnd: "The written answer’s word range now has only a fewest or only a most, and a notice has no words for that yet, so nobody is told about this change.",
} as const;

/**
 * What the notice says about one save: its subject and its first lines, in
 * the voice of the design's "A new link for a week 3 reading".
 */
export type NoticeLetter = { subject: string; lines: string[] };

/** Week 3's part 2, or week 3. */
function weekPart(weekNumber: number, partNumber: number | null): string {
  return partNumber ? `week ${weekNumber}’s part ${partNumber}` : `week ${weekNumber}`;
}

export const NOTICE_LETTERS = {
  /** A source at a new address: the design's own words, less the reason (the site cannot know the old link stopped working). */
  link: (weekNumber: number, partNumber: number | null, by: string, title: string, kind: SourceKind): NoticeLetter => {
    const who = by.split(",")[0]?.trim() ?? "";
    return {
      subject: `A new link for a week ${weekNumber} ${sourceNoun(kind)}`,
      lines: [
        `The link to ${who ? `${who}’s ` : ""}“${title}”, in ${weekPart(weekNumber, partNumber)}, has changed. Your ticks are as they were.`,
      ],
    };
  },
  /** A source retitled. */
  title: (weekNumber: number, partNumber: number | null, title: string, by: string, kind: SourceKind): NoticeLetter => ({
    subject: `A new title for a week ${weekNumber} ${sourceNoun(kind)}`,
    lines: [
      `The ${sourceNoun(kind)} in ${weekPart(weekNumber, partNumber)} is now called “${title}”${by ? `, by ${by}` : ""}. It’s the same ${sourceNoun(kind)}, and your ticks are as they were.`,
    ],
  }),
  /** Any other change to a source: its time, its note, its author. */
  source: (weekNumber: number, partNumber: number | null, owner: string, kind: SourceKind): NoticeLetter => ({
    subject: `A change to a week ${weekNumber} ${sourceNoun(kind)}`,
    lines: [`The details of ${owner} in ${weekPart(weekNumber, partNumber)} have changed. Your ticks are as they were.`],
  }),
  /** A reflection's prompt reworded. */
  reflection: (weekNumber: number, partNumber: number | null, prompt: string): NoticeLetter => ({
    subject: `A reworded reflection in week ${weekNumber}`,
    lines: [
      `The reflection in ${weekPart(weekNumber, partNumber)} now asks: “${prompt}”`,
      "Anything you’ve already written there is kept as you wrote it.",
    ],
  }),
  /**
   * A written answer's word range changed, to a range with both ends or to
   * none: the only two a notice has words for (`letterFor` offers no letter
   * for a range left with one end alone).
   */
  range: (weekNumber: number, partNumber: number | null, after: { min: number; max: number } | null): NoticeLetter => ({
    subject: `A new word range for week ${weekNumber}’s written answer`,
    lines: [
      after
        ? `The written answer in ${weekPart(weekNumber, partNumber)} now asks for ${after.min} to ${after.max} words.`
        : `The written answer in ${weekPart(weekNumber, partNumber)} no longer has a word range.`,
      "If you’ve already sent yours, it stays as it is.",
    ],
  }),
  /** A written answer's question, guidance or heading reworded. */
  question: (weekNumber: number, partNumber: number | null): NoticeLetter => ({
    subject: `A reworded question in week ${weekNumber}`,
    lines: [
      `The written answer in ${weekPart(weekNumber, partNumber)} has been reworded.`,
      "If you’ve already sent yours, it stays as it is, with the question you answered.",
    ],
  }),
  /** A text reworded. */
  week: (weekNumber: number, partNumber: number | null): NoticeLetter => ({
    subject: `A change to week ${weekNumber}`,
    lines: [`Something in ${weekPart(weekNumber, partNumber)} has been reworded. Anything you’ve ticked or written is kept.`],
  }),
  /**
   * A paste of the whole week, or a restore of an earlier version. "Kept" is
   * said whole only when the save's own record shows it took out nothing
   * anybody had ticked or answered (`takenOut`); otherwise what is true: the
   * work is kept, and what was on anything taken out no longer shows.
   */
  whole: (weekNumber: number, takenOut: number): NoticeLetter => ({
    subject: `A change to week ${weekNumber}`,
    lines: [
      takenOut > 0
        ? `Week ${weekNumber} has been updated, and some of it has been taken out. Everything you’ve ticked or written is kept, but anything you did on what was taken out no longer shows on the week.`
        : `Week ${weekNumber} has been updated. What you’ve already ticked or written is kept.`,
    ],
  }),
} as const;

// ---------------------------------------------------------------------------
// Restoring a version
// ---------------------------------------------------------------------------

export const RESTORE_WORDS = {
  body: "Send the restore as JSON, with the week as you looked at it.",
  base: "Look at the week’s history again: the restore doesn’t say which version of the week it replaces.",
  confirm: "The number of answers to confirm has to be a whole number.",
  weekChanged: "The week has changed since you looked at its history. Look again, then restore.",
  /** "Restoring takes out an item with 2 answers. They stay with the people who wrote them. Confirm to restore it anyway." */
  takesOut: (answers: number, items: number) =>
    `Restoring takes out ${items === 1 ? "an item" : "items"} with ${plural(answers, "answer", "answers")}. They stay with the people who wrote them. Confirm to restore it anyway.`,
  same: "The week already says what that version says.",
} as const;

// ---------------------------------------------------------------------------
// Saving the whole week from the week editor
// ---------------------------------------------------------------------------

/** "a reflection", "a task": a kind of block with its article, for "now a task". */
const A_BLOCK: Record<BlockType, string> = {
  thisWeek: "This week",
  text: "a text",
  outcomes: "a list of outcomes",
  contentNote: "a content note",
  part: "a section",
  source: "a source",
  reflection: "a reflection",
  chooseOne: "a choice of packs",
  table: "a table",
  writtenAnswer: "a written answer",
  cases: "a talk",
  fillIn: "fill-in boxes",
  checklist: "a checklist",
  inTheSession: "In the session",
  goFurther: "Go further",
  handsOn: "a hands-on route",
  task: "a task",
  linkBox: "a link box",
};

/** "the reflection", "the reading": a block the Save takes out, as its line names it. */
function theBlock(type: BlockType, sourceKind: SourceKind | null): string {
  if (type === "source" && sourceKind) return `the ${sourceNoun(sourceKind)}`;
  const named = A_BLOCK[type];
  if (named.startsWith("a ")) return `the ${named.slice(2)}`;
  // "This week", "In the session" and "Go further" are names, and take no "the".
  return /^[a-z]/.test(named) ? `the ${named}` : named;
}

/** "a reading", "a task": what a block became. */
function aBlock(type: BlockType, sourceKind: SourceKind | null): string {
  return type === "source" && sourceKind ? `a ${sourceNoun(sourceKind)}` : A_BLOCK[type];
}

/** "a prompt", "2 packs": the parts of a block a Save takes out while the block stays. */
const ITEM_NOUN: Partial<Record<BlockType, [string, string, string]>> = {
  reflection: ["a", "prompt", "prompts"],
  chooseOne: ["a", "pack", "packs"],
  writtenAnswer: ["a", "box", "boxes"],
  fillIn: ["a", "box", "boxes"],
  checklist: ["an", "item", "items"],
  cases: ["a", "case", "cases"],
};

function itemsWords(type: BlockType, items: number): string {
  const [article, one, many] = ITEM_NOUN[type] ?? ["a", "part", "parts"];
  return items === 1 ? `${article} ${one}` : `${items} ${many}`;
}

/** A block's words in a line: its title or its first words, cut short at a word. */
export function firstWords(label: string, max = 50): string {
  const line = label.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

/**
 * How a Save changes a block somebody has answered: takes it out, turns it
 * into another kind of block, puts a different reading in its place, takes
 * out some of what is inside it (a prompt, a pack, a box), moves some of it
 * to a block where it is not found, changes how it is answered so what is
 * stored no longer fits, or more than one of the last three.
 */
export type TakeOutChange = "removed" | "kind" | "reading" | "items" | "moved" | "shape" | "changed";

/** For "shape": what about how a block is answered changes (`ShapeChange` in `stillShown.ts`). */
export type TakeOutShape = "link" | "answer" | "linkAndAnswer" | "boxes" | "oneBox" | "pairs" | "laptops";

export type TakeOutLine = {
  type: BlockType;
  sourceKind: SourceKind | null;
  label: string;
  people: number;
  change: TakeOutChange;
  /** For a change of kind: what the block is now. */
  now: { type: BlockType; sourceKind: SourceKind | null } | null;
  /** For "items": how many of the things inside it that people answered go. For "moved": how many move away. */
  items: number;
  /** For "shape": what about how it is answered changes. */
  shape: TakeOutShape | null;
  /** A pick or a case given stops showing in a block that stays, where a new one would replace it: the line says so. */
  repick: boolean;
};

/** ", which no longer asks for a link": how a block's way of being answered changed, as a line says it. */
const SHAPE_WORDS: Record<TakeOutShape, string> = {
  link: "which no longer asks for a link",
  answer: "which no longer asks for a short answer",
  linkAndAnswer: "which no longer asks for a link or a short answer",
  boxes: "now in labelled boxes",
  oneBox: "now in one box",
  pairs: "which no longer pairs people",
  laptops: "which no longer asks who is bringing a laptop",
};

export const SAVE_WORDS = {
  body: "Send the week as JSON: its blocks, its title, its summary and the mark of the week as you opened it.",
  mark: "Load the week again: the save doesn’t say which version of the week it changes.",
  blocks: "Send the week’s blocks as a list.",
  confirm: "To save anyway, send back the mark the question came with.",
  /** A body longer than a week could ever be, refused before it is read. */
  tooBig: (max: number) => `That’s more than one week can hold: a save can be at most ${max} characters.`,
  /** "Nothing was saved: Sam changed this week at 4:05pm on Mon 2 Mar, after you opened it." */
  changedBy: (name: string, clock: string, day: string) =>
    `Nothing was saved: ${name === "Somebody" ? "somebody" : name} changed this week at ${clock} on ${day}, after you opened it.`,
  /** The same, when the newest version in the history is not what the week holds now (it was changed where no history is kept). */
  changed: "Nothing was saved: this week has changed since you opened it.",
  /**
   * One line of the question: "the reflection “Name one risk.” (3 people)",
   * "the reflection “Name one risk.”, now a task (3 people)", "the reading
   * “An overview”, now a different reading (2 people)", "a prompt of the
   * reflection “Name one risk.” (1 person)", "a pack of the choice of packs
   * “Pathways”, now in another block (2 people; a new pick in this block
   * replaces theirs)", "the task “Share your notes”, which no longer asks
   * for a link (4 people)". A block named by its kind alone ("In the
   * session") is said without its words again. Where a pick or a case given
   * stops showing in a block that stays, the count says a new one there
   * replaces it, so nobody is promised it comes back if they choose again.
   */
  takeOutLine: (line: TakeOutLine) => {
    const named = theBlock(line.type, line.sourceKind);
    const label = firstWords(line.label);
    const what = label && label !== named ? `${named} “${label}”` : named;
    const replaced = !line.repick ? "" : line.type === "cases" ? "; a case given again in this talk replaces theirs" : "; a new pick in this block replaces theirs";
    const people = `(${plural(line.people, "person", "people")}${replaced})`;
    switch (line.change) {
      case "kind":
        return `${what}, now ${line.now ? aBlock(line.now.type, line.now.sourceKind) : "another kind of block"} ${people}`;
      case "reading":
        return `${what}, now a different ${line.sourceKind ? sourceNoun(line.sourceKind) : "source"} ${people}`;
      case "items":
        return `${itemsWords(line.type, line.items)} of ${what} ${people}`;
      case "moved":
        return `${itemsWords(line.type, line.items)} of ${what}, now in another block ${people}`;
      case "shape":
        return `${what}, ${line.shape ? SHAPE_WORDS[line.shape] : "now answered another way"} ${people}`;
      case "changed":
        return `part of ${what} ${people}`;
      default:
        return `${what} ${people}`;
    }
  },
  /**
   * THE ONE QUESTION, asked before a Save stops showing anything somebody
   * has done in the week where it was: "Saving takes out 2 blocks people
   * have answered: the reflection “Name one risk.” (3 people) and the task
   * “Share your notes” (2 people). Their answers are kept and come back if
   * you restore the version before this save from History." When a block
   * stays and only something in it stops showing (a prompt taken out, a
   * pack moved, a pairing that ends), nothing was necessarily answered: it
   * says what stops being shown instead.
   */
  question: (lines: readonly TakeOutLine[]) => {
    const people = lines.reduce((sum, line) => sum + line.people, 0);
    const who = people === 1 ? "somebody has" : "people have";
    const listed = lines.map((line) => SAVE_WORDS.takeOutLine(line));
    const list = listed.length <= 1 ? (listed[0] ?? "") : `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}`;
    const whole = lines.every((line) => line.change === "removed" || line.change === "kind" || line.change === "reading");
    const opening = whole
      ? `Saving takes out ${lines.length === 1 ? "a block" : `${lines.length} blocks`} ${who} answered`
      : `Saving stops showing what ${who} done or been given in ${lines.length === 1 ? "one block" : `${lines.length} blocks`}`;
    const kept = !whole
      ? "It is all kept, and comes back if you restore the version before this save from History."
      : people === 1
        ? "Their answer is kept and comes back if you restore the version before this save from History."
        : "Their answers are kept and come back if you restore the version before this save from History.";
    return `${opening}: ${list}. ${kept}`;
  },
  /** The answers on what a Save takes out changed between the question and the yes: asked again, with the list as it is now. */
  countChanged: "Nothing was saved: the answers on what this save takes out have changed since you were asked. Here is the list as it stands now.",
  /**
   * A reading whose link changed, sent without saying which reading it is,
   * that people have ticked, rated or written a note on by the time of the
   * Save: "Nothing was saved: the link of the reading “A field guide …” (1
   * person) has changed, and somebody has ticked, rated or written a note on
   * it. Say in its panel whether it’s the same reading at a new address,
   * which keeps every tick, or a different one." People counted, never named.
   */
  sayWhich: (lines: readonly { sourceKind: SourceKind; label: string; people: number }[]) => {
    const listed = lines.map((line) => {
      const named = theBlock("source", line.sourceKind);
      const label = firstWords(line.label);
      return `${label ? `${named} “${label}”` : named} (${plural(line.people, "person", "people")})`;
    });
    const people = lines.reduce((sum, line) => sum + line.people, 0);
    if (listed.length === 1) {
      return `Nothing was saved: the link of ${listed[0]} has changed, and ${people === 1 ? "somebody has" : "people have"} ticked, rated or written a note on it. Say in its panel whether it’s the same reading at a new address, which keeps every tick, or a different one.`;
    }
    const list = `${listed.slice(0, -1).join(", ")} and ${listed[listed.length - 1]}`;
    return `Nothing was saved: the links of ${list} have changed, and people have ticked, rated or written notes on them. Say in each one’s panel whether it’s the same reading at a new address, which keeps every tick, or a different one.`;
  },
  /** The question's presses. */
  takeOut: (blocks: number) => (blocks === 1 ? "Save and take it out" : "Save and take them out"),
  keep: (blocks: number) => (blocks === 1 ? "Keep it" : "Keep them"),
  /** After a Save that gave some items new ids because the ids they came with were wrong, which the page follows. */
  reminted: (n: number) =>
    n === 1
      ? "One item got a new id: the id it came with was unusable, used twice in the week, or already used in this week for another kind of thing."
      : `${n} items got new ids: the ids they came with were unusable, used twice in the week, or already used in this week for another kind of thing.`,
  /**
   * A written answer somebody has written in, turned from one box into
   * labelled boxes or back: refused, because their words fit the way it was
   * asked. (Their words would be kept: the answer's own route keeps the old
   * shape's words as an earlier version at their next save.)
   */
  answerReshaped: (people: number) =>
    `A written answer can’t change between one box and labelled boxes once somebody has written in it, and ${plural(people, "person has", "people have")}: ` +
    "their words fit the way it was asked. Add a new written answer instead, and take this one out.",
  /** A Save that changes nothing writes nothing. */
  nothing: "Nothing changed, so nothing was saved.",
  /** A This week block sent for a week with sections that was stored with none: its This week is worked out from its sections. */
  thisWeekWorkedOut: "This week is worked out from the week’s sections, so a save can’t add one of its own.",
} as const;

// ---------------------------------------------------------------------------
// Paste the week, then check it: what it contains by kind
// ---------------------------------------------------------------------------

/** Each kind of block as the paste's check names it, in the order a week reads. */
export const KIND_LABEL: Record<
  | "thisWeek"
  | "text"
  | "outcomes"
  | "contentNote"
  | "part"
  | "source"
  | "reflection"
  | "chooseOne"
  | "table"
  | "writtenAnswer"
  | "cases"
  | "fillIn"
  | "checklist"
  | "inTheSession"
  | "goFurther"
  | "handsOn"
  | "task"
  | "linkBox",
  string
> = {
  thisWeek: "This week",
  text: "Text",
  outcomes: "Outcomes",
  contentNote: "Content note",
  part: "Part",
  source: "Source",
  reflection: "Reflection",
  chooseOne: "Choose one",
  table: "Table",
  writtenAnswer: "Written answer",
  cases: "Cases",
  fillIn: "Fill-in boxes",
  checklist: "Checklist",
  inTheSession: "In the session",
  goFurther: "Go further",
  handsOn: "Hands-on route",
  task: "Task",
  linkBox: "Link box",
};
