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
 *  1. THE WRITERS ARE THE TREE. Every `.ts` and `.tsx` file under `src` is
 *     read, comments set aside, for two things together: a store write (the
 *     browser SDK's `setDoc`, `updateDoc`, `addDoc` or `writeBatch`, or the
 *     Admin SDK's `set`, `update`, `create` or `add` on a reference, a batch
 *     or a transaction) and something that carries rich text blocks (the
 *     blocks module, a `richText` block, or the names of the fields and the
 *     helpers that hold or copy them). Each such file is in `WRITERS`, both
 *     ways: either it writes no rich text, and says what it writes instead,
 *     or every function at the top of it that writes is named, as one that
 *     asks or as one that writes no rich text, with what it writes.
 *  2. A WRITER THAT ASKS ASKS FIRST. In each function named as asking, a
 *     question (`richTextSaveRefusal`, `firstRichTextProblem`,
 *     `richTextProblem`, or `weekGuidesRefusal` or `worksheetBodiesRefusal`,
 *     which ask the first) is
 *     called, imported from its own module, before the function's first
 *     write.
 *  3. EVERY EDITOR SAVES THROUGH A WRITER THAT ASKS. Every file that draws
 *     `<BlockEditor` is in `EDITORS`, both ways, with the writers it saves
 *     through, where its refusal shows and how it names a part to its author.
 *     An editor that also asks for itself (to refuse before a save of other
 *     things goes, or to show the line where its other reasons show) says
 *     how, and the words are read in its code.
 *  4. ONLY THE PREVIEWS DRAW THE STAFF LINE IN AN EMAIL. `staffPreview` is
 *     named in the email renderer, the two templates that hand it on, and the
 *     three preview routes, which pass `true`; nowhere else.
 *
 * What the scan cannot see: a write through a helper whose name it does not
 * know, in a file that names nothing that carries rich text. A writer is
 * expected to shape its blocks through the blocks module (`sanitizeBlocks`,
 * the `Block` type), which the scan does see. What each writer DOES when a
 * part is too long, and when it is not, is held by
 * `tests/rich-text-save-bounds.test.mjs`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveImport, scanModule, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split(sep).join("/");
const codeOf = (file) => stripSource(readFileSync(join(REPO_ROOT, file), "utf8"), { keepStrings: true });

// ---------------------------------------------------------------------------
// The scan
// ---------------------------------------------------------------------------

/** What carries rich text blocks: the blocks module, a rich text block, and the fields and helpers that hold or copy them. */
const CARRIES =
  /\b(?:guideBlocks|summaryBlocks|pitchBlocks|sanitizeBlocks|sanitizeItems|sanitizeSurveyItems|copyItems|templateWeekFields|sanitizeCoursePageBlocks|startHereBlocks)\b|["']richText["']|newsletterBlocks["']/;

/** A store write, from the browser or the server. */
const WRITES = new RegExp(
  [
    String.raw`\b(?:setDoc|updateDoc|addDoc)\s*\(`,
    String.raw`\bwriteBatch\s*\(`,
    String.raw`\b(?:tx|txn|transaction|batch|\w+Batch|\w*[Rr]ef)\s*\.\s*(?:set|update|create)\s*\(`,
    String.raw`\.doc\([^()]*(?:\([^()]*\)[^()]*)*\)\s*\.\s*(?:set|update|create)\s*\(`,
    String.raw`\b\w*[Rr]ef\([^()]*\)\s*\.\s*(?:set|update|create)\s*\(`,
    String.raw`\.collection\([^()]*\)\s*\.\s*add\s*\(`,
  ].join("|"),
);

/** The questions, and the module each is imported from. */
const QUESTIONS = new Map([
  ["richTextSaveRefusal", join(SRC, "lib", "html", "richTextSave.ts")],
  ["firstRichTextProblem", join(SRC, "lib", "html", "richTextSave.ts")],
  ["richTextProblem", join(SRC, "lib", "html", "cleanRichText.ts")],
  ["weekGuidesRefusal", join(SRC, "lib", "courses", "weekGuideRefusal.ts")],
  ["worksheetBodiesRefusal", join(SRC, "lib", "worksheets", "bodiesRefusal.ts")],
]);
const ASKS = new RegExp(String.raw`(?<![A-Za-z0-9_$.])(?:${[...QUESTIONS.keys()].join("|")})\s*\(`);

/** Does this code write to the store and carry rich text blocks? */
const writesRichText = (code) => CARRIES.test(code) && WRITES.test(code);

/** Every file under `src` the scan reads as a writer of rich text. */
function scannedWriters() {
  const found = [];
  for (const file of walkSource(SRC)) {
    if (!/\.tsx?$/.test(file)) continue;
    if (writesRichText(stripSource(readFileSync(file, "utf8"), { keepStrings: true }))) found.push(rel(file));
  }
  return found.sort();
}

/** The functions at the top of a file that write to the store, by name, with their code. */
function writingFunctions(file) {
  const scanned = scanModule(join(REPO_ROOT, file));
  const out = new Map();
  for (const [name, fn] of scanned.functions) {
    const code = stripSource(fn.text, { keepStrings: true });
    if (WRITES.test(code)) out.set(name, code);
  }
  return { scanned, functions: out };
}

// ---------------------------------------------------------------------------
// 1. The writers
// ---------------------------------------------------------------------------

/**
 * Every file the scan reads as a writer of rich text. `none` says what such a
 * file writes instead. Otherwise `asks` names each function at its top that
 * writes rich text blocks (and asks first), and `writesNone` each other
 * function there that writes, with what it writes.
 */
const WRITERS = {
  // ---- written from the browser, under the rules ----
  "src/features/events/eventMutations.ts": {
    asks: { updateEvent: "an event's description, before it is published (drawn on pages)" },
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
    asks: { updateDraft: "a newsletter's blocks (drawn in email)" },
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
      updateCourse: "a course's Introduction (drawn on the public course page)",
      updateRun: "a run's settings, and its start-here blocks, asked as a page draws them",
      saveWeek: "a run's week guide (drawn on the week pages)",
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
      updateWorksheet: "a worksheet's questions and sections, their bodies drawn on the respond page",
      duplicateWorksheet: "a copy of a worksheet, bodies and all",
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
    asks: { CopyEditor: "a circulation's own copy of the questions, autosaved" },
    writesNone: {},
  },
  "src/features/admin/emailDesigns/EmailDesignEditor.tsx": {
    asks: { EmailDesignEditor: "an application email's design (drawn in email)" },
    writesNone: {},
  },
  "src/features/admin/emailDesigns/CourseEmailDesignEditor.tsx": {
    asks: { CourseEmailDesignEditor: "a course email's design (drawn in email)" },
    writesNone: {},
  },
  // ---- written by a route ----
  "src/app/api/events/[id]/update/route.ts": {
    asks: { POST: "a published event's description" },
    writesNone: {},
  },
  "src/app/api/courses/[courseId]/page/route.ts": {
    asks: { PUT: "a course page's pitch" },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/route.ts": {
    asks: { PATCH: "a group's own copy of a week, its guide among the fields" },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/fork/route.ts": {
    asks: { POST: "a group's own copy of a run's week, the guide carried across" },
    writesNone: {},
  },
  "src/app/api/courses/groups/[groupId]/weeks/[weekId]/blocks/route.ts": {
    asks: { PUT: "a group's first copy of a run's week, the guide carried across under the pasted blocks" },
    writesNone: {},
  },
  "src/app/api/courses/runs/[runId]/clone-weeks/route.ts": {
    asks: { POST: "a run's weeks copied from another run of the course" },
    writesNone: {},
  },
  "src/app/api/courses/runs/[runId]/apply-template/route.ts": {
    asks: { POST: "a run's weeks replaced from a saved template (the copy into empty weeks asks in fill.ts)" },
    writesNone: {},
  },
  "src/lib/courses/weeksTab/fill.ts": {
    asks: { fillEmptyWeeks: "a saved template's weeks copied into a run's empty weeks" },
    writesNone: {},
  },
  "src/app/api/courses/[courseId]/templates/route.ts": {
    asks: { POST: "a run's weeks saved as a template" },
    writesNone: {},
  },
  "src/app/api/worksheets/circulations/route.ts": {
    asks: { POST: "a worksheet's questions copied into a new circulation" },
    writesNone: {},
  },
  // ---- files that carry rich text and write, but no rich text ----
  "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts": {
    none:
      "moves a draft run's week pages to the addresses its plan names, each page's fields as they are stored, " +
      "and deletes the old address: it adds no block the run did not already hold",
  },
  "src/app/api/newsletter/[id]/send/route.ts": {
    none: "writes when a newsletter was claimed and sent, and how many it reached; it reads the blocks to send them",
  },
  "src/lib/courses/allocationPublish.ts": {
    none: "writes the markers that say who was emailed at Publish, and the wording a test was made from; the email's blocks are composed and sent",
  },
  "src/lib/email/courseFacilitatorEmails.ts": {
    none: "writes the count that paces a facilitator's emails; the email's blocks are composed from typed words and sent",
  },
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
      "a file writes to the store and carries rich text blocks: add it to WRITERS, saying which of its functions ask or what it writes instead",
    );
  });

  test("each file that writes no rich text says what it writes", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if (!("none" in entry)) continue;
      assert.ok(entry.none.length > 40, `${file}: say what it writes`);
      assert.equal(entry.asks, undefined, `${file}: a file that writes no rich text asks nothing`);
    }
  });

  test("in every other file, each function that writes is named, as asking or as writing no rich text, and each name is a function that writes", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if ("none" in entry) continue;
      const { functions } = writingFunctions(file);
      const named = [...Object.keys(entry.asks), ...Object.keys(entry.writesNone)].sort();
      assert.deepEqual([...functions.keys()].sort(), named, `${file}: the functions that write and the list disagree`);
      for (const [name, what] of [...Object.entries(entry.asks), ...Object.entries(entry.writesNone)]) {
        assert.ok(what.length > 10, `${file} ${name}: say what it writes`);
      }
      assert.ok(Object.keys(entry.asks).length > 0, `${file}: a file that writes rich text names a function that asks`);
    }
  });

  test("each function that writes rich text calls a question, imported from its own module, before its first write", () => {
    for (const [file, entry] of Object.entries(WRITERS)) {
      if ("none" in entry) continue;
      const { scanned, functions } = writingFunctions(file);
      for (const name of Object.keys(entry.asks)) {
        const code = functions.get(name);
        const asked = ASKS.exec(code);
        assert.ok(asked, `${file} ${name}: no question is asked`);
        const question = asked[0].replace(/\s*\($/, "");
        const from = scanned.imports.get(question);
        assert.ok(from, `${file}: ${question} is not imported`);
        assert.equal(resolveImport(join(REPO_ROOT, file), from, SRC), QUESTIONS.get(question), `${file}: ${question} is not the question's own`);
        const wrote = WRITES.exec(code);
        assert.ok(asked.index < wrote.index, `${file} ${name}: it writes before it asks`);
      }
    }
  });

  test("the copies of weeks ask through one function, which asks the question", () => {
    const code = codeOf("src/lib/courses/weekGuideRefusal.ts");
    assert.match(code, /import \{ richTextSaveRefusal \} from "@\/lib\/html\/richTextSave";/);
    assert.match(code, /const refused = richTextSaveRefusal\(\s*week\.guideBlocks,\s*"web",/);
    assert.match(code, /`Text block \$\{found\.textBlock\} of week \$\{week\.weekNumber\}`/);
  });
});

// ---------------------------------------------------------------------------
// 2. The editors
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
// 3. Only the previews draw the staff line in an email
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

test("the scan reads what it claims to", () => {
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
  ]) {
    assert.ok(WRITES.test(write), write);
  }
  for (const notWrite of ["seen.add(id)", "byId.set(doc.id, week)", "createHash('sha256').update(lines)", "new Set(prev).add(x)"]) {
    assert.ok(!WRITES.test(notWrite), notWrite);
  }
  assert.ok(writesRichText('import type { Block } from "@/lib/firestore/newsletterBlocks";\nawait updateDoc(ref, { blocks });'));
  assert.ok(writesRichText("tx.set(ref, { guideBlocks: week.guideBlocks })"));
  assert.ok(!writesRichText("tx.set(ref, { title })"));
  assert.ok(!writesRichText("// guideBlocks\ntx.set(ref, { title })".replace(/\/\/.*\n/, "")));
  assert.ok(ASKS.test("const refused = richTextSaveRefusal(blocks, \"web\");"));
  assert.ok(!ASKS.test("const refused = other.richTextSaveRefusal(blocks);"));
});
