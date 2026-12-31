/**
 * NO WEEK'S WORDS ARE TYPED, KEPT OR SENT AS HTML. The week editor types a
 * week's words in place with a rich text editor (Tiptap), and the site has
 * other editors of that kind that save HTML (the newsletter's rich text block,
 * the task board's comments). This guard holds the line between them.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. EVERY MODULE THAT USES THE EDITOR IS LISTED, BOTH WAYS. Every `.ts` and
 *     `.tsx` file under `src` is read, comments set aside, for an import of
 *     `@tiptap/*` (static, a re-export, or `import()`). Each is in
 *     `WEEK_EDITOR` (types a week's words: they leave only as a week's own
 *     data, through the converter) or `HTML_EDITORS` (an older editor whose
 *     output never reaches a week), with why. A new user fails until it is
 *     listed; a listed file that no longer uses the editor fails too.
 *  2. THE WEEK EDITOR'S MODULES WRITE NO MARKUP. They sit in the week editor's
 *     own folder; they never name `getHTML`, `generateHTML`, `innerHTML`,
 *     `outerHTML`, `insertAdjacentHTML`, `DOMParser`, `parseFromString`,
 *     `createContextualFragment`, `setHTMLUnsafe`, `dangerouslySetInnerHTML`,
 *     `insertContent` or `insertContentAt` (which read a string as HTML),
 *     `pasteHTML`, `pasteText`, `createDocument`, `createNodeFromContent`,
 *     `generateHTML` or `generateJSON`: no module in the week editor's two
 *     folders does, whether it imports the editor or not. In the editor's own
 *     users, the document put in (`content:` and `setContent(`) is exactly
 *     the converter's own (`proseToEditor` / `runsToEditor`, imported from
 *     the converter and never declared beside it, and nothing more in the
 *     argument), and what they take out of it (`getJSON()`) goes to the
 *     converter's `proseOut` / `runsOut`, nowhere else. They import nothing
 *     of the HTML editors' (`@/components/blocks`, `@/lib/html`), and the
 *     HTML editors import nothing of a week's.
 *  2a. A COURSE PAGE'S EDITOR IS HELD THE SAME WAY, TO ITS OWN CONVERTER.
 *     Start here is typed as one text editor with a heading
 *     (`COURSE_PAGE_EDITOR`): its users sit in the week editor's folder, are
 *     held to rule 2's names, and the document put in is exactly the course
 *     page's converter's own (`startHereToEditor`, imported from it and never
 *     declared beside it), and what they take out (`getJSON()`) goes to its
 *     `startHereOut`, nowhere else.
 *  2b. A PASTE IS TAKEN IN TWO PLACES, AND ITS HTML READ IN ONE PLACE. Of
 *     the week editor's modules, only the paste's extension (`pastePlugin.ts`)
 *     and the box that brings a document in (`BringIn.tsx`, `CLIPBOARD_TAKERS`)
 *     name a way to take a clipboard (`clipboardData`, `handlePaste`,
 *     `transformPasted…`, a clipboard parser, `onPaste`, a "paste" listener):
 *     the first hands the HTML to the field as data, the second sends it to
 *     the bring-in route as a string. Only the paste module
 *     (`pasteDoc.ts`) imports the HTML parser, and it reads what it parsed
 *     back through the converter (`proseFromEditor`), so what a paste makes
 *     is a week's words.
 *  3. WHAT THE CONVERTER RETURNS IS WHAT THE STORE KEEPS. Over every week the
 *     tree's fixtures build, read as the store reads it (`sanitizeWeekBlocks`):
 *     every `Prose` and every line of `Run`s, to the editor's document and
 *     back, then through the reader of weeks, is the same words
 *     (`sanitizeProse(fromEditor(toEditor(p))) === p`); the fixtures between
 *     them hold every shape a week's words take.
 *
 * Each rule of 1 and 2 has a red case below, put back in memory.
 *
 * What it cannot see: a name built at run time (`"get" + "HTML"`).
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { remindWeek } from "./lib/remindWeek.mjs";
import { sectionedWeekBlocks, syntheticGuideMarkdown, syntheticWeekBlocks } from "./lib/weekBlocksFixture.mjs";
import { weekBlocksFor } from "./lib/packsAndCasesWorld.mjs";
import { weekOneBlocks } from "./lib/weekBlocksPageWorld.mjs";
import { weekSixBlocks } from "./lib/weekSixWorld.mjs";
import { NOW } from "./lib/hubAttendanceWorld.mjs";

// The fixtures come from worlds on fixed days; nothing here reads the clock, but it is pinned as every such suite's is.
mock.timers.enable({ apis: ["Date"], now: NOW });

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const rel = (file) => relative(ROOT, file).split(sep).join("/");

/** The week editor's own users of the editor: a week's words in and out as data, through the converter. */
const WEEK_EDITOR = new Map([
  [
    "src/features/courses/weekEditor/ProseSlot.tsx",
    "types a week's words where they stand: the stored words go in through proseToEditor or runsToEditor, and the " +
      "document comes out through proseOut or runsOut (the converter, then the reader of weeks) to the store's setBlock",
  ],
  [
    "src/features/courses/weekEditor/proseSchema.ts",
    "the extensions the week's editor is made with: exactly a week's words (paragraphs, lists, a table, code, bold, " +
      "italic and a link a week keeps) and the limits; it reads a document only through the converter",
  ],
  [
    "src/features/courses/weekEditor/pastePlugin.ts",
    "a paste with HTML, handed to the field as a string to read (pasteDoc.ts reads it into a week's words); the editor is " +
      "handed the converter's own document of those words as the piece put in, a step of its own in the history",
  ],
]);

/**
 * The course page's users of the editor (Start here, typed where it stands):
 * a week's words and a heading of two levels, in and out as data through the
 * course page's own converter.
 */
const COURSE_PAGE_EDITOR = new Map([
  [
    "src/features/courses/weekEditor/coursePage/StartHereWords.tsx",
    "types Start here's opening and sections where they stand, as one text editor with a heading: the stored words go in " +
      "through startHereToEditor and the document comes out through startHereOut (the course page's converter, then the " +
      "reader of weeks) to the page's own store; a paste is read by the week editor's own reading and put in as its document",
  ],
  [
    "src/features/courses/weekEditor/coursePageSchema.ts",
    "the extensions a course page's one text editor is made with: a week's words and a heading of levels 2 and 3, Start " +
      "here's limits, and a quiet staff line drawn beside the words and never part of them; it reads a document only through " +
      "the course page's converter",
  ],
]);

/** The older editors, which save HTML or a text format of their own, and whose output never reaches a week. */
const HTML_EDITORS = new Map([
  [
    "src/components/blocks/RichTextEditor.tsx",
    "the rich text block of the newsletter, the email designs and other block pages: saved as HTML and drawn only " +
      "through cleanRichText (tests/raw-html-sinks.test.mjs); no week's words are written with it",
  ],
  ["src/features/tasks/components/CommentComposer.tsx", "the task board's new comment: its document saved as the comments' own text with mentions"],
  ["src/features/tasks/components/CommentEditor.tsx", "the task board's comment, changed: its document saved as the comments' own text with mentions"],
  ["src/features/tasks/components/CommentToolbar.tsx", "the task board's comment toolbar: it is handed the comment's editor, and writes nothing"],
  ["src/features/tasks/components/DescriptionEditor.tsx", "the task board's description: its document saved as the comments' own text"],
  ["src/features/tasks/lib/comments/mentionSuggestion.ts", "the task board's @-mention list, for the comment editors"],
]);

/** The week editor's folder: its users of the editor sit here and nowhere else. */
const WEEK_FOLDER = "src/features/courses/weekEditor/";

/** Every module of the week editor, the editor's users or not: none of them names a way to markup. */
const WEEK_FOLDERS = [WEEK_FOLDER, "src/lib/courses/weekEditor/"];

/**
 * Names that write or read markup, or read a string as HTML, never named by
 * the week editor's modules: each a pattern, so `insertContentAt` is caught
 * with `insertContent`.
 */
const MARKUP_NAMES = [
  "getHTML",
  "generateHTML",
  "generateJSON",
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "DOMParser",
  "parseFromString",
  "createContextualFragment",
  "setHTMLUnsafe",
  "dangerouslySetInnerHTML",
  "insertContent\\w*",
  "pasteHTML",
  "pasteText",
  "createDocument",
  "createNodeFromContent",
];

/**
 * The modules of the week editor's that take a clipboard, each with why: the
 * field's paste hands a paste's HTML to the field, as data to read; bringing
 * a document in hands it to the bring-in route, which reads it with the same
 * reader, so neither reads HTML itself.
 */
const CLIPBOARD_TAKERS = new Map([
  ["src/features/courses/weekEditor/BringIn.tsx", "the one box that asks for a whole week: its HTML and plain words sent as strings to the bring-in route, which reads them through pasteDoc.ts"],
  ["src/features/courses/weekEditor/pastePlugin.ts", "a paste into a week's words: its HTML handed to the field as a string, which reads it through pasteDoc.ts"],
]);
const CLIPBOARD_TAKER = [...CLIPBOARD_TAKERS.keys()].join(" or ");

/** Names that take a clipboard, each a pattern. */
const CLIPBOARD_NAMES = ["clipboardData", "handlePaste", "transformPasted\\w*", "clipboardParser", "clipboardTextParser", "onPaste"];

/** The one module of the week editor's that reads HTML: into a week's words, through the converter. */
const HTML_READER = "src/lib/courses/weekEditor/pasteDoc.ts";

/** The converter's names a week module may hand the editor or the store: imported from the converter, never its own. */
const CONVERTER = "@/lib/courses/weekEditor/proseDoc";
const CONVERTER_NAMES = ["proseToEditor", "runsToEditor", "proseOut", "runsOut"];

/** The course page's converter: the names a course page's module hands the editor or the store, imported from it, never its own. */
const PAGE_CONVERTER = "@/lib/courses/weekEditor/coursePageDoc";
const PAGE_CONVERTER_NAMES = ["startHereToEditor", "startHereOut"];
/** Exactly the course page's converter's document, and nothing else. */
const PAGE_DOCUMENT = /^startHereToEditor\([^()]*\)$/;

/** Exactly the converter's document: `line ? runsToEditor(x) : proseToEditor(y)`, or one of the two alone, and nothing else. */
const CONVERTER_DOCUMENT = /^(?:line\s*\?\s*runsToEditor\([^()]*\)\s*:\s*proseToEditor\([^()]*\)|runsToEditor\([^()]*\)|proseToEditor\([^()]*\))$/;

/** The import specifiers of a source: static, re-exported, dynamic. Comments set aside, strings kept. */
function specifiersOf(source) {
  const code = stripSource(source, { keepStrings: true });
  const out = [];
  for (const [, spec] of code.matchAll(/\b(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g)) out.push(spec);
  for (const [, spec] of code.matchAll(/\bimport\s*["']([^"']+)["']/g)) out.push(spec);
  for (const [, spec] of code.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) out.push(spec);
  return out;
}

/** The first argument in some call's arguments: up to the first comma outside brackets and strings. */
function firstOf(args) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < args.length; i += 1) {
    const ch = args[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
    else if (ch === "," && depth === 0) return args.slice(0, i).trim();
  }
  return args.trim();
}

/** The value of `key:` in an object's text: up to the next comma outside brackets and strings. */
function valueOf(objectText, key) {
  const found = new RegExp(`\\b${key}\\s*:`).exec(objectText);
  return found ? firstOf(objectText.slice(found.index + found[0].length)) : null;
}

/** The text after `start` up to its matching close bracket. */
function argumentAfter(code, start) {
  let depth = 1;
  let i = start;
  while (i < code.length && depth > 0) {
    if (code[i] === "(") depth += 1;
    else if (code[i] === ")") depth -= 1;
    i += 1;
  }
  return code.slice(start, i - 1);
}

/**
 * Every problem in a tree: `files` maps a path under the repository to its
 * source, `lists` the two registries. Empty when the tree keeps every rule.
 */
function problemsOf(files, { week = WEEK_EDITOR, html = HTML_EDITORS, page = COURSE_PAGE_EDITOR } = {}) {
  const problems = [];
  const users = new Set();
  for (const [path, source] of files) {
    const specs = specifiersOf(source);
    if (specs.some((spec) => spec.startsWith("@tiptap/"))) users.add(path);
  }
  const listed = new Set([...week.keys(), ...page.keys(), ...html.keys()]);
  for (const path of users) if (!listed.has(path)) problems.push(`${path} uses the text editor and is not listed: add it to WEEK_EDITOR, COURSE_PAGE_EDITOR or HTML_EDITORS with why`);
  for (const path of listed) if (!users.has(path)) problems.push(`${path} is listed but no longer uses the text editor: take it off`);

  // Every module of the week editor's own, whether it uses the editor or not.
  for (const [path, source] of files) {
    if (!WEEK_FOLDERS.some((folder) => path.startsWith(folder)) && !week.has(path) && !page.has(path)) continue;
    const code = stripSource(source);
    for (const name of MARKUP_NAMES) {
      const found = new RegExp(`\\b${name}\\b`).exec(code);
      if (found) problems.push(`${path} names ${found[0]}: a week's words are never markup`);
    }
    if (!CLIPBOARD_TAKERS.has(path)) {
      for (const name of CLIPBOARD_NAMES) {
        const found = new RegExp(`\\b${name}\\b`).exec(code);
        if (found) problems.push(`${path} names ${found[0]}: only ${CLIPBOARD_TAKER} takes a clipboard`);
      }
      if (/addEventListener\s*\(\s*["'`]paste["'`]/.test(stripSource(source, { keepStrings: true }))) problems.push(`${path} listens for a paste: only ${CLIPBOARD_TAKER} takes a clipboard`);
    }
    if (path !== HTML_READER && specifiersOf(source).some((spec) => /^htmlparser2(?:\/|$)/.test(spec))) problems.push(`${path} imports the HTML parser: only ${HTML_READER} reads HTML`);
  }
  const reader = files.get(HTML_READER);
  if (reader !== undefined && !/\bproseFromEditor\s*\(/.test(stripSource(reader))) problems.push(`${HTML_READER} reads HTML without reading what it made back through the converter (proseFromEditor)`);

  for (const path of week.keys()) {
    const source = files.get(path);
    if (source === undefined) continue;
    if (!path.startsWith(WEEK_FOLDER)) problems.push(`${path}: the week editor's use of the text editor sits in ${WEEK_FOLDER}`);
    const code = stripSource(source);
    const withStrings = stripSource(source, { keepStrings: true });
    // The converter's names are the converter's: imported from it, never declared here.
    const imported = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*"${CONVERTER.replace(/[/@]/g, "\\$&")}"`).exec(withStrings)?.[1] ?? "";
    for (const name of CONVERTER_NAMES) {
      if (!new RegExp(`\\b${name}\\b`).test(code)) continue;
      if (!new RegExp(`\\b${name}\\b`).test(imported)) problems.push(`${path} uses ${name} without importing it from ${CONVERTER}`);
      if (new RegExp(`\\b(?:function|const|let|var|class)\\s+${name}\\b`).test(code)) problems.push(`${path} declares a ${name} of its own`);
    }
    for (const match of withStrings.matchAll(/\bsetContent\s*\(/g)) {
      const argument = firstOf(argumentAfter(withStrings, match.index + match[0].length));
      if (!CONVERTER_DOCUMENT.test(argument)) problems.push(`${path}: setContent is handed ${argument.slice(0, 60)}, not exactly the converter's own document`);
    }
    for (const match of withStrings.matchAll(/\buseEditor\s*\(/g)) {
      const content = valueOf(argumentAfter(withStrings, match.index + match[0].length), "content");
      if (content === null || !CONVERTER_DOCUMENT.test(content)) problems.push(`${path}: the editor's first document is not exactly the converter's own`);
    }
    if (/\bgetJSON\s*\(/.test(code)) {
      if (!/\bproseOut\s*\(/.test(code) || !/\brunsOut\s*\(/.test(code)) problems.push(`${path} reads the editor's document without handing it to proseOut and runsOut`);
      if (/\bgetText\s*\(/.test(code)) problems.push(`${path} reads the editor's words as text past the converter`);
    }
    for (const spec of specifiersOf(source)) {
      if (spec.startsWith("@/components/blocks") || spec.startsWith("@/lib/html")) problems.push(`${path} imports ${spec}, an HTML editor's`);
    }
  }
  // A course page's users: the same rules, to the course page's own converter.
  for (const path of page.keys()) {
    const source = files.get(path);
    if (source === undefined) continue;
    if (!path.startsWith(WEEK_FOLDER)) problems.push(`${path}: a course page's use of the text editor sits in ${WEEK_FOLDER}`);
    const code = stripSource(source);
    const withStrings = stripSource(source, { keepStrings: true });
    const imported = new RegExp(`import\\s*\\{([^}]*)\\}\\s*from\\s*"${PAGE_CONVERTER.replace(/[/@]/g, "\\$&")}"`).exec(withStrings)?.[1] ?? "";
    for (const name of PAGE_CONVERTER_NAMES) {
      if (!new RegExp(`\\b${name}\\b`).test(code)) continue;
      if (!new RegExp(`\\b${name}\\b`).test(imported)) problems.push(`${path} uses ${name} without importing it from ${PAGE_CONVERTER}`);
      if (new RegExp(`\\b(?:function|const|let|var|class)\\s+${name}\\b`).test(code)) problems.push(`${path} declares a ${name} of its own`);
    }
    for (const match of withStrings.matchAll(/\bsetContent\s*\(/g)) {
      const argument = firstOf(argumentAfter(withStrings, match.index + match[0].length));
      if (!PAGE_DOCUMENT.test(argument)) problems.push(`${path}: setContent is handed ${argument.slice(0, 60)}, not exactly the course page converter's own document`);
    }
    for (const match of withStrings.matchAll(/\buseEditor\s*\(/g)) {
      const content = valueOf(argumentAfter(withStrings, match.index + match[0].length), "content");
      if (content === null || !PAGE_DOCUMENT.test(content)) problems.push(`${path}: the editor's first document is not exactly the course page converter's own`);
    }
    if (/\bgetJSON\s*\(/.test(code)) {
      if (!/\bstartHereOut\s*\(/.test(code)) problems.push(`${path} reads the editor's document without handing it to startHereOut`);
      if (/\bgetText\s*\(/.test(code)) problems.push(`${path} reads the editor's words as text past the converter`);
    }
    for (const spec of specifiersOf(source)) {
      if (spec.startsWith("@/components/blocks") || spec.startsWith("@/lib/html")) problems.push(`${path} imports ${spec}, an HTML editor's`);
    }
  }
  for (const path of html.keys()) {
    const source = files.get(path);
    if (source === undefined) continue;
    for (const spec of specifiersOf(source)) {
      if (/courses\/week|weekEditor|weekBlocks/.test(spec)) problems.push(`${path} imports ${spec}: an HTML editor's output never reaches a week`);
    }
  }
  return problems;
}

/** The tree as it is. */
function tree() {
  const files = new Map();
  for (const file of walkSource(SRC)) if (/\.(ts|tsx)$/.test(file)) files.set(rel(file), readFileSync(file, "utf8"));
  return files;
}

describe("1 and 2. every user of the text editor is listed, and the week editor's write no markup", () => {
  test("the tree keeps every rule", () => {
    assert.deepEqual(problemsOf(tree()), []);
  });

  test("every reason says why", () => {
    for (const [path, why] of [...WEEK_EDITOR, ...COURSE_PAGE_EDITOR, ...HTML_EDITORS]) assert.ok(why.length > 40, path);
  });

  test("the week editor's modules hand what is typed to the converter, and the converter to the store", () => {
    const slot = readFileSync(join(ROOT, "src/features/courses/weekEditor/ProseSlot.tsx"), "utf8");
    assert.match(slot, /const next = props\.line \? runsOut\(doc, cap\) : proseOut\(doc, cap\);/);
    assert.match(slot, /if \(props\.line\) props\.onChange\(next as Run\[\]\);\s*else props\.onChange\(next as ProseData\);/);
    assert.match(slot, /enableInputRules: false,\s*enablePasteRules: false,/);
  });

  describe("red cases, put back in memory", () => {
    const with_ = (path, edit) => {
      const files = tree();
      files.set(path, edit(files.get(path) ?? ""));
      return problemsOf(files);
    };
    const SLOT = "src/features/courses/weekEditor/ProseSlot.tsx";
    const fails = (problems, pattern) => assert.ok(problems.some((line) => pattern.test(line)), JSON.stringify(problems));

    test("a week module that reads the editor as HTML", () => {
      fails(with_(SLOT, (s) => `${s}\nexport const leak = (e) => e.getHTML();\n`), /names getHTML/);
    });
    for (const name of ["innerHTML", "outerHTML", "insertAdjacentHTML", "DOMParser", "dangerouslySetInnerHTML", "insertContent"]) {
      test(`a week module that names ${name}`, () => {
        fails(with_(SLOT, (s) => `${s}\nexport const leak = (x) => x.${name};\n`), new RegExp(`names ${name}`));
      });
    }
    test("a new module that uses the editor, unlisted (a static import, and import())", () => {
      fails(with_("src/features/courses/weekEditor/Another.tsx", () => 'import { useEditor } from "@tiptap/react";\nexport default useEditor;\n'), /Another\.tsx uses the text editor and is not listed/);
      fails(with_("src/lib/somewhere.ts", () => 'export const load = () => import("@tiptap/core");\n'), /somewhere\.ts uses the text editor/);
    });
    test("a listed module that no longer uses the editor", () => {
      fails(with_("src/features/tasks/lib/comments/mentionSuggestion.ts", () => "export const nothing = 1;\n"), /listed but no longer uses/);
    });
    test("setContent handed a string, and a first document that is not the converter's", () => {
      fails(with_(SLOT, (s) => s.replace(".setContent(line ?", '.setContent("<p>x</p>", { emitUpdate: false }).setContent(line ?')), /setContent is handed "<p>x<\/p>"/);
      fails(with_(SLOT, (s) => s.replace("content: line ? runsToEditor(", 'content: "<p></p>" || runsToEditor(')), /first document is not exactly the converter's own/);
    });
    test("the document read without the converter, or as text", () => {
      fails(with_(SLOT, (s) => s.replace(/proseOut\(doc, cap\)/g, "doc")), /without handing it to proseOut and runsOut/);
      fails(with_(SLOT, (s) => `${s}\nexport const words = (e) => e.getText();\n`), /as text past the converter/);
    });
    test("a week module outside the week editor's folder, or importing an HTML editor's", () => {
      fails(with_(SLOT, (s) => `import { cleanRichText } from "@/lib/html/cleanRichText";\n${s}`), /imports @\/lib\/html\/cleanRichText, an HTML editor's/);
      const files = tree();
      files.set("src/features/elsewhere/Words.tsx", files.get(SLOT));
      const week = new Map([...WEEK_EDITOR, ["src/features/elsewhere/Words.tsx", "a week's words typed somewhere else"]]);
      fails(problemsOf(files, { week }), /elsewhere\/Words\.tsx: the week editor's use of the text editor sits in/);
    });
    test("the ways round the names: insertContentAt, pasteHTML, createDocument, generateJSON, pasteText, createNodeFromContent", () => {
      for (const name of ["insertContentAt", "pasteHTML", "createDocument", "generateJSON", "pasteText", "createNodeFromContent"]) {
        fails(with_(SLOT, (s) => `${s}\nexport const leak = (e) => e.${name};\n`), new RegExp(`names ${name}`));
      }
    });
    test("a converter call with more after it, or a converter of the module's own", () => {
      fails(with_(SLOT, (s) => s.replace(".setContent(line ?", '.setContent(proseToEditor(value) && "<img src=x>", { emitUpdate: false }).setContent(line ?')), /not exactly the converter's own document/);
      fails(with_(SLOT, (s) => `${s}\nfunction proseToEditor(html) { return html; }\n`), /declares a proseToEditor of its own/);
      fails(with_(SLOT, (s) => s.replace("  proseToEditor,\n", "")), /uses proseToEditor without importing it/);
    });
    test("a helper in the week editor's folders that uses no editor import, and names a way to markup", () => {
      fails(with_("src/features/courses/weekEditor/helper.ts", () => "export const html = (editor) => editor.getHTML();\n"), /helper\.ts names getHTML/);
      fails(with_("src/lib/courses/weekEditor/helper.ts", () => "export const put = (editor, html) => editor.commands.insertContent(html);\n"), /helper\.ts names insertContent/);
    });
    test("a clipboard taken anywhere else in the week editor, the HTML parser imported anywhere else, the HTML read past the converter", () => {
      fails(with_(SLOT, (s) => `${s}\nexport const take = (e) => e.clipboardData;\n`), /ProseSlot\.tsx names clipboardData: only .*pastePlugin\.ts takes a clipboard/);
      fails(with_(SLOT, (s) => `${s}\nexport const props = { handlePaste: () => true };\n`), /ProseSlot\.tsx names handlePaste/);
      fails(with_("src/lib/courses/weekEditor/helper.ts", () => "export const p = { transformPastedHTML: (h) => h };\n"), /helper\.ts names transformPastedHTML/);
      fails(with_(SLOT, (s) => `${s}\nexport const listen = (el) => el.addEventListener("paste", () => {});\n`), /ProseSlot\.tsx listens for a paste/);
      fails(with_(SLOT, (s) => `import { Parser } from "htmlparser2";\n${s}\nexport const P = Parser;\n`), /ProseSlot\.tsx imports the HTML parser/);
      fails(with_("src/lib/courses/weekEditor/pasteDoc.ts", (s) => s.replace(/proseFromEditor\(/g, "ownReading(")), /reads HTML without reading what it made back through the converter/);
    });
    test("a course page's editor: a document that is not its converter's, read past its converter, or a converter of its own", () => {
      const WORDS = "src/features/courses/weekEditor/coursePage/StartHereWords.tsx";
      fails(with_(WORDS, (s) => s.replace(".setContent(startHereToEditor(value)", '.setContent("<h2>x</h2>", { emitUpdate: false }).setContent(startHereToEditor(value)')), /setContent is handed "<h2>x<\/h2>", not exactly the course page converter's own/);
      fails(with_(WORDS, (s) => s.replace("content: startHereToEditor(value),", 'content: "<p></p>",')), /first document is not exactly the course page converter's own/);
      fails(with_(WORDS, (s) => s.replace(/startHereOut\(/g, "ownReading(")), /without handing it to startHereOut/);
      fails(with_(WORDS, (s) => `${s}\nfunction startHereToEditor(html) { return html; }\n`), /declares a startHereToEditor of its own/);
      fails(with_(WORDS, (s) => `${s}\nexport const leak = (e) => e.getHTML();\n`), /StartHereWords\.tsx names getHTML/);
      const files = tree();
      files.set("src/features/elsewhere/Page.tsx", files.get(WORDS));
      const page = new Map([...COURSE_PAGE_EDITOR, ["src/features/elsewhere/Page.tsx", "a course page typed somewhere else"]]);
      fails(problemsOf(files, { page }), /elsewhere\/Page\.tsx: a course page's use of the text editor sits in/);
    });
    test("an HTML editor that imports a week's words", () => {
      fails(with_("src/components/blocks/RichTextEditor.tsx", (s) => `import { proseOut } from "@/lib/courses/weekEditor/proseDoc";\n${s}`), /an HTML editor's output never reaches a week/);
    });
  });
});

// ---------------------------------------------------------------------------
// 3. What the converter returns is what the store keeps
// ---------------------------------------------------------------------------

const { loadTs } = createLoader({ stubs: [["server-only", "export {};"]] });
const D = await loadTs("lib/courses/weekEditor/proseDoc.ts");
const P = await loadTs("lib/courses/weekBlocks/prose.ts");
const { sanitizeWeekBlocks } = await loadTs("lib/courses/weekBlocks/model.ts");
const { readPastedWeek } = await loadTs("lib/courses/weekBlocks/paste.ts");
let minted = 0;
const pastedGuide = readPastedWeek({ markdown: syntheticGuideMarkdown(), weekNumber: 3, stored: null, dayBeforeTime: null, mint: (prefix) => `${prefix}-g${++minted}` });

const PROSE_TYPES = ["p", "ul", "ol", "table", "code"];
const isProse = (node) => Array.isArray(node) && node.length > 0 && node.every((item) => item && typeof item === "object" && PROSE_TYPES.includes(item.type));
const isLine = (node) =>
  Array.isArray(node) &&
  node.length > 0 &&
  node.every((item) => item && typeof item === "object" && typeof item.text === "string" && Object.keys(item).every((key) => ["text", "bold", "italic", "href"].includes(key)));

/** Every `Prose`, and every line of `Run`s outside one, in some blocks. */
function wordsIn(blocks) {
  const prose = [];
  const lines = [];
  const walk = (node, inProse) => {
    if (Array.isArray(node)) {
      const here = isProse(node);
      if (here) prose.push(node);
      else if (!inProse && isLine(node)) lines.push(node);
      node.forEach((item) => walk(item, inProse || here));
    } else if (node && typeof node === "object") Object.values(node).forEach((value) => walk(value, inProse));
  };
  walk(blocks, false);
  return { prose, lines };
}

/** Every week the tree's fixtures build, as the store reads it. */
const WEEKS = [
  ["the synthetic week", syntheticWeekBlocks()],
  ["the sectioned week", sectionedWeekBlocks()],
  ["the guide's own Markdown, pasted", pastedGuide.blocks],
  ["week 1's shape", weekOneBlocks("w1x", "Before session 1")],
  ["week 6's shape", weekSixBlocks("w6x")],
  ["the packs and cases week", weekBlocksFor("pcx")],
  ["the reminders' week", remindWeek("rmx", { checklist: true })],
].map(([name, blocks]) => [name, sanitizeWeekBlocks(blocks)]);

describe("3. what the converter returns is what the store keeps", () => {
  test("every week's words, to the editor's document and back, then through the reader of weeks, are the same words", () => {
    let proseCount = 0;
    let lineCount = 0;
    for (const [name, blocks] of WEEKS) {
      assert.ok(blocks.length > 0, name);
      const { prose, lines } = wordsIn(blocks);
      for (const p of prose) {
        assert.deepEqual(P.sanitizeProse(D.proseFromEditor(D.proseToEditor(p))), p, `${name}: ${JSON.stringify(p).slice(0, 120)}`);
        assert.deepEqual(D.proseOut(D.proseToEditor(p), D.capOf(false)), p, name);
        proseCount += 1;
      }
      for (const runs of lines) {
        assert.deepEqual(P.sanitizeRuns(D.runsFromEditor(D.runsToEditor(runs))), runs, `${name}: ${JSON.stringify(runs).slice(0, 120)}`);
        lineCount += 1;
      }
    }
    assert.ok(proseCount > 20 && lineCount > 10, `${proseCount} prose, ${lineCount} lines`);
  });

  test("the fixtures between them hold every shape a week's words take", () => {
    const all = WEEKS.flatMap(([, blocks]) => wordsIn(blocks).prose).flat();
    for (const type of PROSE_TYPES) assert.ok(all.some((p) => p.type === type), `a ${type}`);
    const runs = WEEKS.flatMap(([, blocks]) => {
      const { prose, lines } = wordsIn(blocks);
      return [...prose.flatMap((p) => P.proseLines(p)), ...lines].flat();
    });
    for (const mark of ["bold", "italic", "href"]) assert.ok(runs.some((run) => run[mark]), mark);
  });
});
