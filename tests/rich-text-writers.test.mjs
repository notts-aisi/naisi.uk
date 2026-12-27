/**
 * Every place that writes a stored rich text block asks first whether the
 * site can draw it, and refuses the save with a line when it cannot.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * `cleanRichText` draws nothing for a block over its bounds. So a part longer
 * than the site draws is refused at the save, with a line saying which part
 * and by how much (`src/lib/html/richTextSave.ts`), and this suite holds that
 * every writer asks.
 *
 *  1. WHAT HOLDS RICH TEXT IS THE STORE'S OWN SHAPE. Every field typed
 *     `Block[]` in the store's modules (`src/lib/firestore`, the authoritative
 *     shape of each collection) is in `RICH_TEXT_FIELDS`, both ways, with the
 *     collections that hold it and the name a write gives it.
 *  2. THE WRITERS ARE THE TREE. Every `.ts` and `.tsx` file under `src` is
 *     read, comments set aside, for two things together: a store write, and
 *     something that carries rich text blocks or names where they are held.
 *     A write is the browser SDK's `setDoc`, `updateDoc`, `addDoc` or
 *     `writeBatch`, or `set`, `update`, `create` or `add` on a reference, a
 *     batch or a transaction, where a transaction is also whatever the file
 *     calls a `runTransaction` callback's parameter, or a parameter typed as
 *     one. What carries rich text is the blocks module, a `richText` block,
 *     the name of a rich text field or of a helper that copies one, or the
 *     name of a collection that holds one (so a copy of a stored document,
 *     spread or field by field, is found by where it is written). Each such
 *     file is in `WRITERS`, both ways: it writes no rich text, and says what
 *     it writes instead (naming a rich text field only to write it empty); or
 *     it only moves stored pages to new addresses, deleting the old, and says
 *     so; or every function at the top of it that writes is named, as one
 *     that asks or as one that writes no rich text.
 *  3. A WRITER THAT ASKS, ASKS OF EVERY RICH TEXT FIELD IT WRITES, FIRST. A
 *     function named as asking lists the rich text fields it writes; every
 *     rich text field its code names (by the field's own name or through a
 *     helper that carries it) is on that list; and for each, a question
 *     (`richTextSaveRefusal`, `firstRichTextProblem` or `richTextProblem`
 *     handed the field, or `weekGuidesRefusal` for guides and
 *     `worksheetBodiesRefusal` for a worksheet's items) is called, imported
 *     from its own module, before the function's first write. A function
 *     named as writing no rich text names a rich text field only to write it
 *     empty.
 *  4. EVERY EDITOR SAVES THROUGH A WRITER THAT ASKS. Every file that draws
 *     `<BlockEditor` is in `EDITORS`, both ways, with the writers it saves
 *     through, where its refusal shows and how it names a part to its author.
 *     An editor that also asks for itself (to refuse before a save of other
 *     things goes, or to show the line where its other reasons show) says
 *     how, and the words are read in its code.
 *  5. ONLY THE PREVIEWS DRAW THE STAFF LINE IN AN EMAIL. `staffPreview` is
 *     named in the email renderer, the two templates that hand it on, and the
 *     three preview routes, which pass `true`; nowhere else.
 *
 * What the scan cannot see: a write through a helper whose name it does not
 * know (a reference made in another module, say), in a file that names no
 * rich text field, helper or collection; and a rich text field written under
 * a name as common as `blocks` or `items`, which a function asking of
 * another field would have to list for itself. What each writer DOES when a
 * part is too long, and when it is not, is held by
 * `tests/rich-text-save-bounds.test.mjs`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { resolveImport, scanModule, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split(sep).join("/");
const codeOf = (file) => stripSource(readFileSync(join(REPO_ROOT, file), "utf8"), { keepStrings: true });

// ---------------------------------------------------------------------------
// 1. What holds rich text in the store
// ---------------------------------------------------------------------------

/**
 * Every field of a stored document that holds rich text blocks, as
 * `file#field` of the store module that declares it. `collections` are where
 * it is held, which the scan keys on wherever they are named; `written` is
 * the name a write gives it, where that is not its own.
 */
const RICH_TEXT_FIELDS = {
  "src/lib/firestore/events.ts#blocks": { collections: ["events"], drawn: "an event's description, on pages" },
  "src/lib/firestore/newsletterDrafts.ts#blocks": { collections: ["newsletterDrafts"], drawn: "a newsletter, in email" },
  "src/lib/firestore/applicationEmails.ts#blocks": {
    collections: ["applicationEmailTemplates"],
    drawn: "an application email's design, in email (the designs in the code are the same shape)",
  },
  "src/lib/firestore/courseEmails.ts#blocks": {
    collections: ["courseEmailTemplates"],
    drawn: "a course email's design, in email (the designs in the code are the same shape)",
  },
  "src/lib/firestore/courses.ts#summaryBlocks": { collections: ["courses"], drawn: "a course's Introduction, on the public course page" },
  "src/lib/firestore/coursePages.ts#pitchBlocks": { collections: ["coursePages"], drawn: "a course page's pitch, on the public course page" },
  "src/lib/firestore/courses.ts#guideBlocks": {
    collections: ["weeks", "courseTemplates"],
    drawn: "a week's guide, on the week pages: the weeks of a run, of a group and of a saved template each hold one",
  },
  "src/lib/firestore/worksheets.ts#body": {
    collections: ["worksheets", "circulations"],
    written: "items",
    drawn:
      "a worksheet question's or section's body, on the respond page, written inside the `items` that hold it; " +
      "a survey's questions have the same shape, and no page or email draws their bodies",
  },
  "src/lib/firestore/courses.ts#startHereBlocks": {
    collections: [],
    drawn: "a run's start-here blocks, which no page draws yet",
    why: "found by its own name, not by `courseRuns`, which many files write for a run's other fields",
  },
};

/**
 * Every property of a type in the store's modules whose type is a list of
 * blocks, as `file#property`: a field of a stored document, or of a shape
 * written inside one. Read with the compiler's parser, so a function's
 * parameter of the same type is not one.
 */
function storeFields() {
  const found = new Set();
  for (const file of walkSource(join(SRC, "lib", "firestore"))) {
    const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node) => {
      if (ts.isPropertySignature(node) && node.type && /^(?:readonly\s+)?Block\[\]$/.test(node.type.getText(source))) {
        found.add(`${rel(file)}#${node.name.getText(source)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return [...found].sort();
}

/** The collections the scan keys on. */
const COLLECTIONS = [...new Set(Object.values(RICH_TEXT_FIELDS).flatMap((field) => field.collections))].sort();
/** The names a write gives the rich text fields. */
const WRITTEN = [...new Set(Object.entries(RICH_TEXT_FIELDS).map(([key, field]) => field.written ?? key.split("#")[1]))].sort();
/**
 * Names too common to read as rich text from code alone: a request's `body`,
 * a week's Markdown `blocks`, a list's `items`. A function that asks lists
 * these itself; every other name is read from its code.
 */
const COMMON_WORDS = new Set(["blocks", "body", "items"]);
const OWN_NAMES = WRITTEN.filter((name) => !COMMON_WORDS.has(name));

/** The helpers that copy or shape one rich text field, with the name it is written under. */
const CARRIED_BY = {
  templateWeekFields: "guideBlocks",
  sanitizeCoursePageBlocks: "pitchBlocks",
  sanitizeItems: "items",
  copyItems: "items",
};

/** The questions, the module each is imported from, and the field each asks of, when it asks of one field only. */
const QUESTIONS = new Map([
  ["richTextSaveRefusal", { module: join(SRC, "lib", "html", "richTextSave.ts"), asksOf: null }],
  ["firstRichTextProblem", { module: join(SRC, "lib", "html", "richTextSave.ts"), asksOf: null }],
  ["richTextProblem", { module: join(SRC, "lib", "html", "cleanRichText.ts"), asksOf: null }],
  ["weekGuidesRefusal", { module: join(SRC, "lib", "courses", "weekGuideRefusal.ts"), asksOf: "guideBlocks" }],
  ["worksheetBodiesRefusal", { module: join(SRC, "lib", "worksheets", "bodiesRefusal.ts"), asksOf: "items" }],
]);

// ---------------------------------------------------------------------------
// The scan
// ---------------------------------------------------------------------------

/** What carries rich text blocks: the blocks module, a rich text block, and the fields and helpers that hold, shape or copy them. */
const CARRIES = new RegExp(
  String.raw`\b(?:${[...OWN_NAMES, ...Object.keys(CARRIED_BY), "sanitizeBlocks", "sanitizeSurveyItems"].join("|")})\b|["']richText["']|newsletterBlocks["']`,
);

/** A string or template literal holding a rich text collection's name, alone or as one segment of a path. */
const COLLECTION_LITERAL = String.raw`["'\`](?:[^"'\`\n]*/)?(?:${COLLECTIONS.join("|")})(?:/[^"'\`\n]*)?["'\`]`;

/** The constants exported under `src` that hold one of those names (`WORKSHEETS_COLLECTION`), named in other modules. */
const COLLECTION_CONSTANTS = (() => {
  const names = new Set();
  const declared = new RegExp(String.raw`\bexport\s+const\s+([A-Z0-9_]*COLLECTION[A-Z0-9_]*)\s*=\s*${COLLECTION_LITERAL}`, "g");
  for (const file of walkSource(SRC)) {
    for (const [, name] of stripSource(readFileSync(file, "utf8"), { keepStrings: true }).matchAll(declared)) names.add(name);
  }
  return [...names].sort();
})();

/** A rich text collection named: in a `collection(`/`doc(` call, held by a constant, or by an exported constant's name. */
const NAMES_A_COLLECTION = new RegExp(
  [
    String.raw`\b(?:collection|doc|collectionGroup)\s*\((?:[^()]|\([^()]*\))*?${COLLECTION_LITERAL}`,
    String.raw`\b[A-Z0-9_]*COLLECTION[A-Z0-9_]*\s*=\s*${COLLECTION_LITERAL}`,
    ...(COLLECTION_CONSTANTS.length > 0 ? [String.raw`\b(?:${COLLECTION_CONSTANTS.join("|")})\b`] : []),
  ].join("|"),
);

/** A store write through a handle whose name says what it is. */
const FIXED_WRITES = [
  String.raw`\b(?:setDoc|updateDoc|addDoc)\s*\(`,
  String.raw`\bwriteBatch\s*\(`,
  String.raw`\b(?:tx|txn|transaction|batch|\w+Batch|\w*[Rr]ef)\s*\.\s*(?:set|update|create)\s*\(`,
  String.raw`\.doc\([^()]*(?:\([^()]*\)[^()]*)*\)\s*\.\s*(?:set|update|create)\s*\(`,
  String.raw`\b\w*[Rr]ef\([^()]*\)\s*\.\s*(?:set|update|create)\s*\(`,
  String.raw`\.collection\([^()]*\)\s*\.\s*add\s*\(`,
];

/** The text between the bracket at `open` and the one that closes it, strings read as strings. */
function bracketed(code, open) {
  let depth = 0;
  let quote = "";
  for (let i = open; i < code.length; i += 1) {
    const c = code[i];
    if (quote) {
      if (c === "\\") i += 1;
      else if (c === quote) quote = "";
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "(") depth += 1;
    else if (c === ")") {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, i);
    }
  }
  return code.slice(open + 1);
}

/**
 * The names a file gives a transaction or a batch beyond the fixed ones: the
 * parameter of every callback handed to `runTransaction`, whatever it is
 * called; every parameter or variable typed as a `Transaction` or a
 * `WriteBatch`; every variable a batch is made into.
 */
function handlesIn(code) {
  const names = new Set();
  for (const call of code.matchAll(/\brunTransaction\s*(?:<[^>]*>)?\s*\(/g)) {
    const args = bracketed(code, call.index + call[0].length - 1);
    const callback = /(?:\basync\s*)?\(\s*([A-Za-z_$][\w$]*)[^()]*\)\s*(?::[^=]*)?=>|(?:\basync\s+)?\b([A-Za-z_$][\w$]*)\s*=>|\bfunction\b[^(]*\(\s*([A-Za-z_$][\w$]*)/.exec(args);
    if (callback) names.add(callback[1] ?? callback[2] ?? callback[3]);
  }
  for (const [, name] of code.matchAll(/\b([A-Za-z_$][\w$]*)\s*\??:\s*(?:FirebaseFirestore\.|firestore\.)?(?:Transaction|WriteBatch)\b/g)) names.add(name);
  for (const [, name] of code.matchAll(/\b([A-Za-z_$][\w$]*)\s*=\s*(?:writeBatch\s*\(|[\w$.]+\.batch\s*\(\s*\))/g)) names.add(name);
  names.delete("async");
  return names;
}

/** A store write, as this file's code names its handles. */
function writesIn(code) {
  const handles = [...handlesIn(code)];
  const parts = [...FIXED_WRITES];
  if (handles.length > 0) parts.push(String.raw`(?<![\w$.])(?:${handles.map((name) => name.replace(/\$/g, "\\$")).join("|")})\s*\.\s*(?:set|update|create)\s*\(`);
  return new RegExp(parts.join("|"));
}

/** Does this code write to the store and carry rich text blocks, or name where they are held? */
const writesRichText = (code) => (CARRIES.test(code) || NAMES_A_COLLECTION.test(code)) && writesIn(code).test(code);

/** Every file under `src` the scan reads as a writer of rich text. */
function scannedWriters() {
  const found = [];
  for (const file of walkSource(SRC)) {
    if (!/\.tsx?$/.test(file)) continue;
    if (writesRichText(stripSource(readFileSync(file, "utf8"), { keepStrings: true }))) found.push(rel(file));
  }
  return found.sort();
}

/** The functions at the top of a file that write to the store, by name, with their code, read with the file's own handles. */
function writingFunctions(file) {
  const scanned = scanModule(join(REPO_ROOT, file));
  const writes = writesIn(codeOf(file));
  const out = new Map();
  for (const [name, fn] of scanned.functions) {
    const code = stripSource(fn.text, { keepStrings: true });
    if (writes.test(code)) out.set(name, code);
  }
  return { scanned, writes, functions: out };
}

/** The rich text fields a function's code names: by their own names, and through a helper that carries one. */
function fieldsNamed(code) {
  const named = new Set();
  for (const name of OWN_NAMES) if (new RegExp(String.raw`\b${name}\b`).test(code)) named.add(name);
  for (const [helper, name] of Object.entries(CARRIED_BY)) if (new RegExp(String.raw`(?<![\w$.])${helper}\s*\(`).test(code)) named.add(name);
  return named;
}

/** The field an identifier handed to a question names: the longest rich text name it is, or ends with (`newBlocks` is `blocks`). */
function fieldOfIdentifier(identifier) {
  let best = null;
  for (const name of WRITTEN) {
    const ends = identifier.endsWith(name[0].toUpperCase() + name.slice(1));
    if ((identifier === name || ends) && (!best || name.length > best.length)) best = name;
  }
  return best;
}

/** Every question a function calls: its name, where, and the fields it asks of. */
function questionsAsked(code) {
  const asked = [];
  const call = new RegExp(String.raw`(?<![A-Za-z0-9_$.])(${[...QUESTIONS.keys()].join("|")})\s*\(`, "g");
  for (const match of code.matchAll(call)) {
    const [, name] = match;
    const fields = new Set();
    const { asksOf } = QUESTIONS.get(name);
    if (asksOf) fields.add(asksOf);
    else {
      const args = bracketed(code, match.index + match[0].length - 1);
      // A name a call is made with is a helper, not a field.
      for (const [, identifier] of args.matchAll(/(?<![\w$])([A-Za-z_$][\w$]*)\b(?!\s*\()/g)) {
        const field = fieldOfIdentifier(identifier);
        if (field) fields.add(field);
      }
    }
    asked.push({ name, index: match.index, fields });
  }
  return asked;
}

/**
 * What is wrong with a function named as asking, handed the rich text fields
 * it says it writes: a field its code names that is not listed, a listed
 * field no question asks of before the first write.
 */
function askingProblems(code, fields, writes = writesIn(code)) {
  const problems = [];
  for (const name of fieldsNamed(code)) if (!fields.includes(name)) problems.push(`it writes ${name} and does not list it`);
  const first = writes.exec(code);
  const before = questionsAsked(code).filter((question) => !first || question.index < first.index);
  for (const field of fields) {
    if (!WRITTEN.includes(field)) problems.push(`${field} is not a rich text field`);
    else if (!before.some((question) => question.fields.has(field))) problems.push(`no question asks of ${field} before its first write`);
  }
  if (fields.length === 0) problems.push("it lists no rich text field");
  return problems;
}

/** What is wrong with a function named as writing no rich text: it names a rich text field other than to write it empty. */
function writingNoneProblems(code) {
  const problems = [];
  for (const name of OWN_NAMES) {
    const named = [...code.matchAll(new RegExp(String.raw`\b${name}\b`, "g"))].length;
    const empty = [...code.matchAll(new RegExp(String.raw`\b${name}\s*:\s*\[\s*\]`, "g"))].length;
    if (named > empty) problems.push(`it names ${name} other than to write it empty`);
  }
  for (const [helper, name] of Object.entries(CARRIED_BY)) {
    if (new RegExp(String.raw`(?<![\w$.])${helper}\s*\(`).test(code)) problems.push(`it calls ${helper}, which carries ${name}`);
  }
  return problems;
}

describe("what holds rich text in the store", () => {
  test("every field typed as rich text blocks in the store's modules is listed, and every listed one is there", () => {
    assert.deepEqual(storeFields(), Object.keys(RICH_TEXT_FIELDS).sort());
  });

  test("each says where it is held and what draws it; one held nowhere the scan keys on says why", () => {
    for (const [key, field] of Object.entries(RICH_TEXT_FIELDS)) {
      assert.ok(field.drawn.length > 20, `${key}: say what draws it`);
      if (field.collections.length === 0) assert.ok(field.why?.length > 20, `${key}: say how its writers are found`);
    }
    assert.deepEqual(COLLECTIONS, [
      "applicationEmailTemplates",
      "circulations",
      "courseEmailTemplates",
      "coursePages",
      "courseTemplates",
      "courses",
      "events",
      "newsletterDrafts",
      "weeks",
      "worksheets",
    ]);
    assert.deepEqual(OWN_NAMES, ["guideBlocks", "pitchBlocks", "startHereBlocks", "summaryBlocks"]);
  });

  test("every collection the scan keys on is named by some file under src", () => {
    for (const collection of COLLECTIONS) {
      const one = new RegExp(String.raw`\b(?:collection|doc|collectionGroup)\s*\((?:[^()]|\([^()]*\))*?["'\`](?:[^"'\`\n]*/)?${collection}(?:/[^"'\`\n]*)?["'\`]|=\s*["']${collection}["']`);
      let found = false;
      for (const file of walkSource(SRC)) {
        if (one.test(stripSource(readFileSync(file, "utf8"), { keepStrings: true }))) {
          found = true;
          break;
        }
      }
      assert.ok(found, `nothing under src names ${collection}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. The writers
// ---------------------------------------------------------------------------

/**
 * Every file the scan reads as a writer of rich text. `none` says what such a
 * file writes instead. `moves` says how a file that writes stored rich text
 * only moves it: the same documents to new addresses, the old ones deleted,
 * so it adds no block the store did not already hold. Otherwise `asks` names
 * each function at its top that writes rich text blocks, with the rich text
 * fields it writes and what they are, and `writesNone` each other function
 * there that writes, with what it writes.
 */
const WRITERS = {
  // ---- written from the browser, under the rules ----
  "src/features/events/eventMutations.ts": {
    asks: { updateEvent: { fields: ["blocks"], what: "an event's description, before it is published (drawn on pages)" } },
    writesNone: {
      createEvent: "a new event, its description an empty list",
      submitEventForReview: "the event's status",
      approveEvent: "the event's status and who approved it",
      rejectEvent: "the event's status and the note saying what needs changing",
      revertEventToDraft: "the event's status",
      cancelEvent: "the event's status",
    },
  },
  "src/features/newsletter/draftMutations.ts": {
    asks: { updateDraft: { fields: ["blocks"], what: "a newsletter's blocks (drawn in email)" } },
    writesNone: {
      createDraft: "a new draft, its blocks an empty list",
      submitDraftForReview: "the draft's status",
      approveDraft: "the draft's status and who approved it",
      rejectDraft: "the draft's status and the reviewer's note",
      revertToDraft: "the draft's status",
    },
  },
  "src/features/courses/courseMutations.ts": {
    asks: {
      updateCourse: { fields: ["summaryBlocks"], what: "a course's Introduction (drawn on the public course page)" },
      updateRun: { fields: ["startHereBlocks"], what: "a run's settings, and its start-here blocks, asked as a page draws them" },
      saveWeek: { fields: ["guideBlocks"], what: "a run's week guide (drawn on the week pages)" },
    },
    writesNone: {
      createCourse: "a new course, its Introduction an empty list",
      createRun: "a new run's settings",
      createGroup: "a new group's settings",
      updateGroup: "a group's settings",
      ensureWeekDoc: "a week's empty page, its guide an empty list",
    },
  },
  "src/features/worksheets/worksheetMutations.ts": {
    asks: {
      updateWorksheet: { fields: ["items"], what: "a worksheet's questions and sections, their bodies drawn on the respond page" },
      duplicateWorksheet: { fields: ["items"], what: "a copy of a worksheet, bodies and all" },
    },
    writesNone: {
      createWorksheet: "a new worksheet with no items",
      setWorksheetPrivate: "whether a worksheet is private",
      createFolder: "a folder's name",
      renameFolder: "a folder's name",
      deleteFolder: "which folder each worksheet sits in, and the folder going",
    },
  },
  "src/features/worksheets/circulation/CopyEditor.tsx": {
    asks: { CopyEditor: { fields: ["items"], what: "a circulation's own copy of the questions, autosaved" } },
    writesNone: {},
  },
  "src/features/admin/emailDesigns/EmailDesignEditor.tsx": {
    asks: { EmailDesignEditor: { fields: ["blocks"], what: "an application email's design (drawn in email)" } },
    writesNone: {},
  },
  "src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx": {
    asks: { CourseEmailDesignEditor: { fields: ["blocks"], what: "a course email's design (drawn in email)" } },
    writesNone: {},
  },
  // ---- written by a route, or by the server for a page ----
  "src/features/admin/emailDesigns/seedTemplates.ts": {
    asks: { ensureTemplatesSeeded: { fields: ["blocks"], what: "each application email design not yet stored, from the design in the code" } },
    writesNone: {},
  },
  "src/app/api/events/[id]/update/route.ts": {
    asks: { POST: { fields: ["blocks"], what: "a published event's description" } },
    writesNone: {},
  },
  "src/app/api/courses/[courseId]/page/route.ts": {
    asks: { PUT: { fields: ["pitchBlocks"], what: "a course page's pitch" } },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/route.ts": {
    asks: { PATCH: { fields: ["guideBlocks"], what: "a group's own copy of a week, its guide among the fields" } },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/fork/route.ts": {
    asks: { POST: { fields: ["guideBlocks"], what: "a group's own copy of a run's week, the guide carried across" } },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/blocks/route.ts": {
    asks: { PUT: { fields: ["guideBlocks"], what: "a group's first copy of a run's week, the guide carried across under the pasted blocks" } },
    writesNone: {},
  },
  "src/app/api/courses/runs/[runId]/clone-weeks/route.ts": {
    asks: { POST: { fields: ["guideBlocks"], what: "a run's weeks copied from another run of the course" } },
    writesNone: {},
  },
  "src/app/api/courses/runs/[runId]/apply-template/route.ts": {
    asks: { POST: { fields: ["guideBlocks"], what: "a run's weeks replaced from a saved template (the copy into empty weeks asks in fill.ts)" } },
    writesNone: {},
  },
  "src/lib/courses/weeksTab/fill.ts": {
    asks: { fillEmptyWeeks: { fields: ["guideBlocks"], what: "a saved template's weeks copied into a run's empty weeks" } },
    writesNone: {},
  },
  "src/app/api/courses/[courseId]/templates/route.ts": {
    asks: { POST: { fields: ["guideBlocks"], what: "a run's weeks saved as a template" } },
    writesNone: {},
  },
  "src/app/api/worksheets/circulations/route.ts": {
    asks: { POST: { fields: ["items"], what: "a worksheet's questions copied into a new circulation" } },
    writesNone: {},
  },
  // ---- files that only move stored rich text: the same week pages at new addresses ----
  "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts": {
    moves:
      "moves a draft run's week pages to the addresses its plan names, each page's fields as they are stored, " +
      "and deletes each old address no page moved to",
  },
  "src/lib/courses/weekPlanEdit/write.ts": {
    moves:
      "moves a run's week pages to the addresses a changed week plan gives them, each page as it is stored " +
      "with its new number, and deletes an address left empty",
  },
  // ---- files that carry rich text, or name where it is held, and write, but no rich text ----
  // Courses.
  "src/app/api/courses/[courseId]/crest/route.ts": { none: "writes the crest a course is drawn with, and when it changed" },
  "src/app/api/courses/[courseId]/kind-and-colour/route.ts": { none: "writes a course's kind and colour, and when they changed" },
  "src/app/api/courses/[courseId]/page/generate-themes/route.ts": {
    none: "writes a course page's weekly themes, made from its weeks' titles, and where they came from, merged into the page",
  },
  "src/app/api/courses/[courseId]/predictions/route.ts": { none: "writes a course's prediction card, or takes it off" },
  "src/app/api/courses/[courseId]/publish/route.ts": { none: "writes that a course is published, and the run its page shows" },
  "src/app/api/courses/[courseId]/routes/route.ts": { none: "writes a course's routes, read from Markdown, or takes them off" },
  "src/app/api/courses/[courseId]/rubric/route.ts": { none: "writes a course's rubric, its levels and its rows, or takes it off" },
  "src/lib/applications/handover/run.ts": {
    none: "writes a new draft run's settings, which hold no blocks, and the term's note of which run its programme names",
  },
  "src/lib/applications/intakes/write.ts": {
    none:
      "writes a new term, an intake's place on its term, its settings and question sets, and a new draft run's " +
      "settings and changes to them; through the week plan, only the plan and the removal of empty weeks",
  },
  "src/lib/courses/certificates/send.ts": { none: "writes certificates, the state of each one's email, and the markers of a send and a test" },
  "src/lib/firestore/courseDeletion.ts": {
    none: "writes the record of a course or run being destroyed and clears what pointed at it; the weeks it reaches it deletes",
  },
  "src/lib/testimonials/store.ts": { none: "writes a course's testimonials and their order" },
  // A run's weeks, other than their guides.
  "src/app/api/courses/groups/[groupId]/attendance/route.ts": {
    none: "writes a group's registers and the course's history of them; it reads the weeks only for their sessions",
  },
  "src/app/api/courses/runs/[runId]/guide/[doc]/route.ts": {
    none: "writes a run's start-here page or glossary, read from Markdown into its own shape, not rich text blocks",
  },
  "src/app/api/courses/runs/[runId]/material-notes/route.ts": { none: "writes one person's note on a week's material, in its own collection" },
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/owner/route.ts": { none: "writes who owns a run's week" },
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/published/route.ts": { none: "writes that a run's week is no longer published" },
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/ready/route.ts": { none: "writes whether a run's week is ready, and published with it" },
  "src/app/api/courses/runs/[runId]/weeks/[weekId]/settings/route.ts": {
    none:
      "writes a run's week's title, summary, pitching and questions, and a saved version of its Markdown blocks " +
      "(the week's own blocks, not its guide)",
  },
  // Events, other than their descriptions.
  "src/app/api/events/[id]/archive/route.ts": { none: "writes whether an event is archived" },
  "src/app/api/events/[id]/audience/route.ts": { none: "writes who an event is for, in its own collection, and the event's programme" },
  "src/app/api/events/[id]/cancel/route.ts": { none: "writes that an event is cancelled" },
  "src/app/api/events/[id]/collaborators/route.ts": { none: "writes who may edit an event alongside its author" },
  "src/app/api/events/[id]/publish/route.ts": {
    none: "writes that an event is published, the claim on its announcement, and the invitations it sends",
  },
  "src/app/api/events/[id]/rsvp/route.ts": {
    none: "writes an RSVP, with when and where the event was as it was made, and the event's count of RSVPs waiting",
  },
  "src/app/api/events/[id]/rsvp/[rsvpId]/approve/route.ts": { none: "writes an RSVP's status and who decided it, and the event's counts of RSVPs" },
  "src/app/api/events/[id]/rsvp/[rsvpId]/approve-change/route.ts": { none: "writes an RSVP's answers from the change it asked for" },
  "src/app/api/events/[id]/rsvp/[rsvpId]/cancel/route.ts": {
    none: "writes an RSVP cancelled, the next one waiting confirmed, and the event's counts of RSVPs",
  },
  "src/app/api/events/[id]/rsvp/[rsvpId]/deny/route.ts": { none: "writes an RSVP's status and note, and the event's count of RSVPs waiting" },
  "src/app/api/events/[id]/rsvp/[rsvpId]/deny-change/route.ts": { none: "clears the change an RSVP asked for" },
  "src/app/api/events/[id]/rsvp/[rsvpId]/request-change/route.ts": { none: "writes the change an RSVP asks for, to wait for a decision" },
  "src/app/api/events/[id]/test-rsvps/route.ts": { none: "writes made-up RSVPs to an event, each marked as made up, so its views can be tried" },
  "src/lib/events/checkIns.ts": { none: "writes check-ins at an event, when its door was opened, and takes names and addresses off check-ins when they go" },
  "src/lib/scheduler/jobs/eventAnnouncements.ts": { none: "writes the state of an event's queued announcement and what became of it" },
  "src/lib/surveys/events/create.ts": {
    none: "writes the survey after an event; a survey question's body is never drawn by any page or email",
  },
  // Worksheets and circulations, other than their items.
  "src/app/api/worksheets/circulations/[circulationId]/close/route.ts": { none: "writes a circulation closed and its recipients' tasks archived" },
  "src/app/api/worksheets/circulations/[circulationId]/responses/[uid]/return/route.ts": {
    none: "writes a response reviewed with its returned feedback, the circulation's count, and the task's status",
  },
  "src/app/api/worksheets/circulations/[circulationId]/responses/[uid]/unfreeze/route.ts": {
    none: "writes a response opened again, the circulation's counts, and the task's status",
  },
  "src/app/api/worksheets/circulations/[circulationId]/submit/route.ts": {
    none: "writes a response submitted, the circulation's count, and the task's status",
  },
  "src/features/worksheets/circulation/SettingsPanel.tsx": {
    none: "writes a circulation's settings: its due date, its switches and its reminders",
  },
  "src/features/worksheets/respond/useAnswerAutosave.ts": { none: "writes a recipient's own answers to their response" },
  "src/features/worksheets/respond/useResponseActivity.ts": {
    none: "writes when a response was opened and how long it was worked on, and its task started",
  },
  "src/features/worksheets/reviewMutations.ts": { none: "writes a reviewer's feedback and scores on one response" },
  "src/lib/worksheets/destroy.ts": { none: "writes the marker that a circulation is being destroyed and closes it; what it reaches it deletes" },
  "src/lib/worksheets/mint.ts": {
    none: "writes each recipient's task and response and the circulation's count of recipients; it reads the items only to count",
  },
  // Sends, which read stored rich text and write what they did.
  "src/app/api/newsletter/[id]/send/route.ts": {
    none: "writes when a newsletter was claimed and sent, and how many it reached; it reads the blocks to send them",
  },
  "src/lib/courses/allocationPublish.ts": {
    none: "writes the markers that say who was emailed at Publish, and the wording a test was made from; the email's blocks are composed and sent",
  },
  "src/lib/email/courseFacilitatorEmails.ts": {
    none: "writes the count that paces a facilitator's emails; the email's blocks are composed from typed words and sent",
  },
  // Surveys, whose question bodies nothing draws.
  "src/lib/surveys/create.ts": {
    none: "writes a survey and its questions; a question's body is never drawn by any page or email",
  },
  "src/lib/surveys/events/setUp.ts": {
    none: "writes the survey after an event and the event's setting for it; a question's body is never drawn by any page or email",
  },
};

describe("every place that writes a rich text block asks first whether the site can draw it", () => {
  test("the scan and the list name the same files", () => {
    assert.deepEqual(
      scannedWriters(),
      Object.keys(WRITERS).sort(),
      "a file writes to the store and carries rich text blocks or names where they are held: add it to WRITERS, " +
        "saying which of its functions ask or what it writes instead",
    );
  });

  test("each file that writes no rich text says what it writes, and names a rich text field only to write it empty", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if (!("none" in entry)) continue;
      assert.ok(entry.none.length > 25, `${file}: say what it writes`);
      assert.equal(entry.asks, undefined, `${file}: a file that writes no rich text asks nothing`);
      assert.deepEqual(writingNoneProblems(codeOf(file)), [], file);
    }
  });

  test("each file that moves stored rich text says how, and asks nothing", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if (!("moves" in entry)) continue;
      assert.match(entry.moves, /^moves .{40,}\bdeletes\b/, `${file}: say what it moves, and that the old address goes`);
      assert.equal(entry.asks, undefined, file);
    }
  });

  test("in every other file, each function that writes is named, as asking or as writing no rich text, and each name is a function that writes", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if ("none" in entry || "moves" in entry) continue;
      const { functions } = writingFunctions(file);
      const named = [...Object.keys(entry.asks), ...Object.keys(entry.writesNone)].sort();
      assert.deepEqual([...functions.keys()].sort(), named, `${file}: the functions that write and the list disagree`);
      for (const [name, { what }] of Object.entries(entry.asks)) assert.ok(what.length > 10, `${file} ${name}: say what it writes`);
      for (const [name, what] of Object.entries(entry.writesNone)) assert.ok(what.length > 10, `${file} ${name}: say what it writes`);
      assert.ok(Object.keys(entry.asks).length > 0, `${file}: a file that writes rich text names a function that asks`);
    }
  });

  test("each function that writes rich text asks of every rich text field it writes, through a question imported from its own module, before its first write", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if ("none" in entry || "moves" in entry) continue;
      const { scanned, writes, functions } = writingFunctions(file);
      for (const [name, { fields }] of Object.entries(entry.asks)) {
        const code = functions.get(name);
        assert.deepEqual(askingProblems(code, fields, writes), [], `${file} ${name}`);
        for (const question of new Set(questionsAsked(code).map((asked) => asked.name))) {
          const from = scanned.imports.get(question);
          assert.ok(from, `${file}: ${question} is not imported`);
          assert.equal(resolveImport(join(REPO_ROOT, file), from, SRC), QUESTIONS.get(question).module, `${file}: ${question} is not the question's own`);
        }
      }
    }
  });

  test("each function that writes no rich text names a rich text field only to write it empty", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if ("none" in entry || "moves" in entry) continue;
      const { functions } = writingFunctions(file);
      for (const name of Object.keys(entry.writesNone)) assert.deepEqual(writingNoneProblems(functions.get(name)), [], `${file} ${name}`);
    }
  });

  test("the copies of weeks and of worksheets ask through one function each, which asks the question and names the part by where it is", () => {
    const weeks = codeOf("src/lib/courses/weekGuideRefusal.ts");
    assert.match(weeks, /import \{ richTextSaveRefusal \} from "@\/lib\/html\/richTextSave";/);
    assert.match(weeks, /const refused = richTextSaveRefusal\(\s*week\.guideBlocks,\s*"web",/);
    assert.match(weeks, /`Text block \$\{found\.textBlock\} of week \$\{week\.weekNumber\}`/);
    const worksheets = codeOf("src/lib/worksheets/bodiesRefusal.ts");
    assert.match(worksheets, /import \{ richTextSaveRefusal \} from "@\/lib\/html\/richTextSave";/);
    assert.match(worksheets, /const refused = richTextSaveRefusal\(item\.body, "web", \(found\) => `Text block \$\{found\.textBlock\} of \$\{name\}`\);/);
  });
});

// ---------------------------------------------------------------------------
// 3. The editors
// ---------------------------------------------------------------------------

/**
 * Every file that draws the block editor: the writers it saves through
 * (`file#function`, each one that asks), where its refusal shows, how it names
 * a part to its author, and, where it also asks for itself, the words in its
 * code that ask and that show the line.
 */
const EDITORS = {
  "src/features/events/EventEditor.tsx": {
    through: ["src/features/events/eventMutations.ts#updateEvent", "src/app/api/events/[id]/update/route.ts#POST"],
    shows: "the editor's line of errors, before who it is for is saved",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(blocks, "web");', "if (tooLong) throw new Error(tooLong);"],
  },
  "src/features/newsletter/DraftEditor.tsx": {
    through: ["src/features/newsletter/draftMutations.ts#updateDraft"],
    shows: "the editor's line of errors (Save, Submit, Approve) or the test send's line",
    part: "Text block k",
  },
  "src/features/admin/emailDesigns/EmailDesignEditor.tsx": {
    through: ["src/features/admin/emailDesigns/EmailDesignEditor.tsx#EmailDesignEditor"],
    shows: "the editor's status line",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(blocks, "email");', "setError(tooLong);"],
  },
  "src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx": {
    through: ["src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx#CourseEmailDesignEditor"],
    shows: "the editor's status line",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(blocks, "email");', "setError(tooLong);"],
  },
  "src/features/courses/CourseEditor.tsx": {
    through: ["src/features/courses/courseMutations.ts#updateCourse"],
    shows: "the course settings' line of errors",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(meta.summaryBlocks, "web");', "setMetaError(tooLong);"],
  },
  "src/features/courses/CoursePageEditor.tsx": {
    through: ["src/app/api/courses/[courseId]/page/route.ts#PUT"],
    shows: "the page editor's line of errors",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(page.pitchBlocks, "web");', "if (tooLong) return { error: tooLong };"],
  },
  "src/features/courses/WeekEditor.tsx": {
    through: ["src/features/courses/courseMutations.ts#saveWeek"],
    shows: "the guide's line of errors",
    part: "Text block k",
    itself: ['const tooLong = richTextSaveRefusal(guide, "web");', "setGuideError(tooLong);"],
  },
  "src/features/worksheets/editor/QuestionEditor.tsx": {
    through: ["src/features/worksheets/worksheetMutations.ts#updateWorksheet", "src/features/worksheets/circulation/CopyEditor.tsx#CopyEditor"],
    shows: "the autosave's own line, \"That change is not stored: ...\"",
    part: "Text block k of the item's title (or \"Untitled question\" or \"Untitled section\", as its row shows), k counted within that item",
  },
  "src/features/worksheets/editor/SectionEditor.tsx": {
    through: ["src/features/worksheets/worksheetMutations.ts#updateWorksheet", "src/features/worksheets/circulation/CopyEditor.tsx#CopyEditor"],
    shows: "the autosave's own line, \"That change is not stored: ...\"",
    part: "Text block k of the item's title (or \"Untitled question\" or \"Untitled section\", as its row shows), k counted within that item",
  },
};

describe("every editor that saves rich text saves through a writer that asks", () => {
  test("the files that draw the block editor and the list are the same", () => {
    const drawn = [];
    for (const file of walkSource(SRC)) {
      if (!file.endsWith(".tsx")) continue;
      if (/<BlockEditor\b/.test(stripSource(readFileSync(file, "utf8")))) drawn.push(rel(file));
    }
    assert.deepEqual(drawn.sort(), Object.keys(EDITORS).sort());
  });

  test("each saves through writers that ask, and says where its refusal shows and how it names a part", () => {
    for (const [file, entry] of Object.entries(EDITORS)) {
      assert.ok(entry.through.length > 0, file);
      for (const writer of entry.through) {
        const [writerFile, name] = writer.split("#");
        const listed = WRITERS[writerFile];
        assert.ok(listed && listed.asks && Object.hasOwn(listed.asks, name), `${file}: ${writer} is not a writer that asks`);
      }
      assert.ok(entry.shows.length > 10 && entry.part.startsWith("Text block k"), file);
    }
  });

  test("an editor that asks for itself asks before its save and shows the line where its other reasons show", () => {
    for (const [file, entry] of Object.entries(EDITORS)) {
      if (!entry.itself) continue;
      const code = codeOf(file);
      assert.match(code, /import \{ richTextSaveRefusal \} from "@\/lib\/html\/richTextSave";/, file);
      for (const words of entry.itself) assert.ok(code.includes(words), `${file}: ${JSON.stringify(words)} is no longer in its code`);
      const [ask, show] = entry.itself;
      assert.ok(code.indexOf(ask) < code.indexOf(show), `${file}: the line is shown before it is asked for`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Only the previews draw the staff line in an email
// ---------------------------------------------------------------------------

describe("an email draws the line about a part too long to show only in a preview", () => {
  const ALLOWED = {
    "src/emails/blocks/BlockRenderer.tsx": "the renderer, which draws the line only when it is passed, off unless it is",
    "src/emails/ApplicationEmail.tsx": "hands what it is given on to each block",
    "src/emails/NewsletterEmail.tsx": "hands what it is given on to each block",
    "src/app/api/newsletter/preview/route.ts": "the newsletter editor's preview",
    "src/app/api/admin/application-emails/preview/route.ts": "the application email designs' preview",
    "src/app/api/admin/course-emails/preview/route.ts": "the course email designs' preview, through each of its four renders",
  };
  const PREVIEWS = {
    "src/app/api/newsletter/preview/route.ts": 1,
    "src/app/api/admin/application-emails/preview/route.ts": 1,
    "src/app/api/admin/course-emails/preview/route.ts": 4,
  };

  test("only the renderer, the two templates and the three preview routes name it", () => {
    const naming = [];
    for (const file of walkSource(SRC)) {
      if (!/\.tsx?$/.test(file)) continue;
      if (/\bstaffPreview\b/.test(stripSource(readFileSync(file, "utf8")))) naming.push(rel(file));
    }
    assert.deepEqual(naming.sort(), Object.keys(ALLOWED).sort());
  });

  test("the three preview routes pass it as true, every time they render, and nothing else passes it", () => {
    for (const [file, renders] of Object.entries(PREVIEWS)) {
      const code = codeOf(file);
      assert.equal([...code.matchAll(/\bstaffPreview\b/g)].length, renders, file);
      assert.equal([...code.matchAll(/\bstaffPreview: true,/g)].length, renders, file);
    }
    for (const file of ["src/emails/ApplicationEmail.tsx", "src/emails/NewsletterEmail.tsx"]) {
      const code = codeOf(file);
      assert.match(code, /staffPreview\?: boolean;/, file);
      assert.match(code, /<BlockRenderer key=\{block\.id\} block=\{block\} staffPreview=\{staffPreview\} \/>/, file);
    }
    const renderer = codeOf("src/emails/blocks/BlockRenderer.tsx");
    assert.match(renderer, /export default function BlockRenderer\(\{ block, staffPreview = false \}/);
    assert.match(renderer, /if \(staffPreview && clean === "" && richTextProblem\(block\.html, "email"\) !== null\)/);
  });
});

// ---------------------------------------------------------------------------
// The scan's own reading, on made-up code
// ---------------------------------------------------------------------------

describe("the scan reads what it claims to", () => {
  test("a store write, through every handle, and nothing that only looks like one", () => {
    for (const write of [
      'await updateDoc(doc(db, "events", id), patch)',
      'await setDoc(ref, { blocks })',
      "tx.set(write.ref, write.data)",
      "firstBatch.create(templateRef, {})",
      "await pageRef.set({ pitchBlocks })",
      'await db.collection("circulations").doc(candidate).create(payload)',
      "await groupWeekRef(db, groupId, weekId).create({})",
      'db.collection("events").add({})',
      "const batch = writeBatch(db)",
      // A transaction or a batch under a name of the file's own choosing.
      "await db.runTransaction(async (t) => { t.set(ref, data); })",
      "await db.runTransaction<Done>(async (work: Transaction) => { work.update(ref, data); })",
      "await runTransaction(getClientDb(), async (step) => { step.update(ref, data); })",
      "function apply(write: FirebaseFirestore.Transaction) { write.update(runRef, data); }",
      "const writes = db.batch();\nwrites.set(ref, data);",
    ]) {
      assert.ok(writesIn(write).test(write), write);
    }
    for (const notWrite of [
      "seen.add(id)",
      "byId.set(doc.id, week)",
      "createHash('sha256').update(lines)",
      "new Set(prev).add(x)",
      // A name the file gives no transaction is not one.
      "await db.runTransaction(work);\nt.set(ref, data);",
    ]) {
      assert.ok(!writesIn(notWrite).test(notWrite), notWrite);
    }
  });

  test("what carries rich text: the blocks module, a field, a helper, or a collection that holds it", () => {
    assert.ok(writesRichText('import type { Block } from "@/lib/firestore/newsletterBlocks";\nawait updateDoc(ref, { blocks });'));
    assert.ok(writesRichText("tx.set(ref, { guideBlocks: week.guideBlocks })"));
    assert.ok(writesRichText("await updateDoc(doc(db, \"courseRuns\", id), { startHereBlocks })"));
    assert.ok(!writesRichText("tx.set(ref, { title })"));
    assert.ok(!writesRichText("// guideBlocks\ntx.set(ref, { title })".replace(/\/\/.*\n/, "")));
    assert.ok(!writesRichText('await db.collection("eventRsvps").doc(id).set({ ...snap.data() })'));
    assert.ok(writesRichText('await db.collection(WORKSHEETS_COLLECTION).doc(id).set(data)'), "an exported constant holding the collection's name");
    assert.ok(writesRichText('await setDoc(doc(db, "courseRuns", runId, "weeks", weekId), data)'), "a collection as a segment of a path");
    assert.ok(writesRichText("await db.doc(`courseGroups/${groupId}/weeks/${weekId}`).set(data)"), "a collection inside a template path");
  });

  test("the four shapes a writer that does not ask can take each fail the guard", () => {
    // 1. A stored document duplicated by spreading it: found by the collection
    //    it is read from and written to, so a file of this shape is in the scan
    //    and fails the first test above until it is listed.
    const spread = 'const snap = await db.collection("events").doc(id).get();\nawait db.collection("events").doc(copyId).set({ ...snap.data(), title });';
    assert.ok(writesRichText(spread));
    // 2. Blocks copied as a field of another document, under a name as common as `blocks`.
    const copied = 'const data = (await getDoc(doc(db, "newsletterDrafts", id))).data();\nawait addDoc(collection(db, "newsletterDrafts"), { subject, blocks: data.blocks });';
    assert.ok(writesRichText(copied));
    // 3. A write through a transaction callback's own parameter, under a name
    //    the fixed handles do not know: found as a write, so a function of a
    //    listed file that makes it must be named, and one named as asking must
    //    ask before it.
    const handle = 'export async function POST(req) {\n  const body = await req.json();\n  await db.runTransaction(async (t) => {\n    t.set(ref, { guideBlocks: sanitizeBlocks(body.guideBlocks) });\n  });\n}';
    assert.ok(writesRichText(handle));
    assert.deepEqual(askingProblems(handle, ["guideBlocks"]), ["no question asks of guideBlocks before its first write"]);
    // 4. A function that asks of one rich text field and writes a second.
    const second =
      'export async function updateCourse(id, patch) {\n' +
      '  const refused = richTextSaveRefusal(patch.summaryBlocks, "web");\n' +
      "  if (refused) throw new Error(refused);\n" +
      '  await updateDoc(doc(db, "courses", id), { summaryBlocks: patch.summaryBlocks, startHereBlocks: patch.startHereBlocks });\n' +
      "}";
    assert.deepEqual(askingProblems(second, ["summaryBlocks"]), ["it writes startHereBlocks and does not list it"]);
    assert.deepEqual(askingProblems(second, ["summaryBlocks", "startHereBlocks"]), ["no question asks of startHereBlocks before its first write"]);
    // And the same function asking of both passes; named as writing none, it fails.
    const both = second.replace(
      "  if (refused) throw new Error(refused);\n",
      '  if (refused) throw new Error(refused);\n  const also = richTextSaveRefusal(patch.startHereBlocks, "web");\n  if (also) throw new Error(also);\n',
    );
    assert.deepEqual(askingProblems(both, ["summaryBlocks", "startHereBlocks"]), []);
    assert.deepEqual(writingNoneProblems(both), ["it names startHereBlocks other than to write it empty", "it names summaryBlocks other than to write it empty"]);
    assert.deepEqual(writingNoneProblems("await setDoc(ref, { title, summaryBlocks: [] })"), []);
  });

  test("a question asks of the field it is handed, through a helper or under a longer name, and asks after a write too late", () => {
    const asked = (code) => questionsAsked(code).map(({ name, fields }) => [name, [...fields].sort()]);
    assert.deepEqual(asked('richTextSaveRefusal(sanitizeBlocks(body.pitchBlocks), "web")'), [["richTextSaveRefusal", ["pitchBlocks"]]]);
    assert.deepEqual(asked('richTextSaveRefusal(newBlocks, "web")'), [["richTextSaveRefusal", ["blocks"]]]);
    assert.deepEqual(asked("weekGuidesRefusal(copied)"), [["weekGuidesRefusal", ["guideBlocks"]]]);
    assert.deepEqual(asked("worksheetBodiesRefusal(items)"), [["worksheetBodiesRefusal", ["items"]]]);
    assert.deepEqual(asked("other.richTextSaveRefusal(blocks)"), []);
    const late = 'export async function save(blocks) {\n  await updateDoc(ref, { blocks });\n  const refused = richTextSaveRefusal(blocks, "web");\n}';
    assert.deepEqual(askingProblems(late, ["blocks"]), ["no question asks of blocks before its first write"]);
    assert.deepEqual(askingProblems(late.replace("updateDoc(ref, { blocks })", "updateDoc(ref, { blocks: templateWeekFields(week) })"), ["blocks"]), [
      "it writes guideBlocks and does not list it",
      "no question asks of blocks before its first write",
    ]);
  });
});
