/**
 * Every place under `src` that hands a string to a browser or a mail client as
 * markup is listed here with what it draws and how that is made safe, and a
 * rich text block's HTML reaches a page or an email only through
 * `src/lib/html/cleanRichText.ts`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  1. THE LIST IS THE TREE. Every `.ts` and `.tsx` file under `src` is read
 *     with the compiler for every name that hands markup over or opens a
 *     document (`SINK_NAMES`, `document.write`, `window.open`, `new Blob`, a
 *     `text/html` content type, and `createElement` of a script, a frame, an
 *     object, an embed, a style, a link, a meta or a base element, or of a
 *     component). A name counts wherever it is code: a JSX attribute, a
 *     property, an identifier or a string. So a prop object written anywhere
 *     and spread onto an element, or handed to `createElement`, is found where
 *     it is written. Each file that names one is in `SINKS` with how many times
 *     it names each, what it draws and how that is made safe; an entry with no
 *     file, a file with no entry, or a count that moved fails, and a literal in
 *     an entry's `proof` must still be in the file's code.
 *  2. HOW EACH IS MADE SAFE IS READ, NOT BELIEVED. Every
 *     `dangerouslySetInnerHTML` is read for where its `__html` comes from: a
 *     call to `cleanRichText`, a name bound to exactly such a call (or to a
 *     `useMemo` whose callback is exactly one), a constant with no
 *     substitutions, or the maths of a question's text (a maths segment's
 *     `html`, in the branch its `kind` chooses, in a file that takes the
 *     segment's type from the maths module), and its entry must say the same.
 *     The cleaner counts only when it is imported from its own module, and a
 *     name only when it is a `const`, bound once in its file and used inside
 *     the block it is bound in. Any other source fails as unreadable, a name
 *     bound to an expression that merely contains a call to the cleaner
 *     included. Where a maths segment's markup comes from is held by
 *     `tests/answers-markup-boundary.test.mjs`. Every frame handed
 *     a whole document carries a literal `sandbox` without `allow-scripts`.
 *     Only the cleaner imports the sanitising library.
 *  3. THE CLEANER. For each list (a page's and an email's), markup that is not
 *     on the list does not reach the output, every link keeps only an address
 *     on the list and opens a new tab safely, the output is well formed,
 *     cleaning twice equals cleaning once, and what the site's editor and the
 *     server's own emails write comes through as written. The output is read
 *     back with a grammar of this file's own, which shares nothing with the
 *     library. A block longer or deeper than the cleaner reads, or holding
 *     more images, is not drawn, and the cleaner's counts of open elements and
 *     of images are never below the counts the library's own parser keeps. An
 *     email keeps a style only up to a length, and a longer one never reaches
 *     the library's style parser.
 *  4. THE REAL COMPONENTS. `BlockView` and `BlockRenderer` draw what the
 *     cleaner keeps, and the editor's own copy as it was drawn before.
 *  5. A NAME IN AN EMAIL is written as text: `personaliseBlocks`.
 *  6. THE PUBLIC COURSE PAGE draws a course's Introduction in place of its
 *     pitch only cleaned.
 *  7. THE NEWSLETTER PREVIEW route answers a cleaned email with headers that
 *     keep it a sandboxed document, and the editor draws it in its own frame.
 *     Each of the three preview routes refuses a request longer than one
 *     stored document before it reads it.
 *
 * What it cannot see: a name built at run time (`"inner" + "HTML"`).
 */
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { render } from "@react-email/render";
import ts from "typescript";
import { createLoader } from "./lib/tsLoader.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { makeDb } from "./lib/applicationsStore.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const rel = (file) => relative(REPO_ROOT, file).split(sep).join("/");

// ---------------------------------------------------------------------------
// 1. The places
// ---------------------------------------------------------------------------

/** Names that hand markup over, set a document, or make an object URL. */
const SINK_NAMES = new Set([
  "dangerouslySetInnerHTML",
  "__html",
  "srcDoc",
  "srcdoc",
  "innerHTML",
  "outerHTML",
  "insertAdjacentHTML",
  "createContextualFragment",
  "parseFromString",
  "setHTMLUnsafe",
  "parseHTMLUnsafe",
  "createObjectURL",
  "EMAIL_PREVIEW_HEADERS",
]);

/** Elements that run, load or frame something when a page creates them. */
const ACTIVE_ELEMENTS = new Set(["script", "iframe", "frame", "object", "embed", "style", "link", "meta", "base"]);

/**
 * Every file under `src` that names a sink, with what it draws and how that is
 * made safe. `kind` is one of:
 *
 *  - `cleaned`: stored or composed rich text, through `cleanRichText`;
 *  - `static`: the site's own static markup;
 *  - `maths`: the maths in a question's text, as the maths module rendered it;
 *  - `frame`: a whole document in a frame whose sandbox runs no script;
 *  - `route`: a route's answer that is a document;
 *  - `download`: a file handed to the browser to save, never opened;
 *  - `element`: an element the page creates with the site's own address or props;
 *  - `window`: a window the page opens, or watches being opened.
 */
const SINKS = [
  {
    file: "src/features/events/BlockView.tsx",
    names: { dangerouslySetInnerHTML: 1, __html: 1 },
    kind: "cleaned",
    draws: "a rich text block on a page (events, course pages, week pages, worksheets)",
    safe: "stored rich text, through cleanRichText with the page list, once per string",
    proof: ['cleanRichText(html, "web")', 'import { cleanRichText, richTextProblem } from "@/lib/html/cleanRichText";'],
  },
  {
    file: "src/emails/blocks/BlockRenderer.tsx",
    names: { dangerouslySetInnerHTML: 1, __html: 1 },
    kind: "cleaned",
    draws: "a rich text block in an email",
    safe: "stored and composed rich text, through cleanRichText with the email list",
    proof: ['cleanRichText(block.html, "email")', 'import { cleanRichText, richTextProblem } from "@/lib/html/cleanRichText";'],
  },
  {
    file: "src/features/pwa/StandaloneFlag.tsx",
    names: { dangerouslySetInnerHTML: 1, __html: 1 },
    kind: "static",
    draws: "the inline script that marks an installed app before the first paint",
    safe: "the site's own static markup: a constant with no substitutions",
    proof: ["<script dangerouslySetInnerHTML={{ __html: SCRIPT }} />"],
  },
  {
    file: "src/components/answers/QuestionText.tsx",
    names: { dangerouslySetInnerHTML: 1, __html: 1 },
    kind: "maths",
    draws: "the maths in a question's text, as MathML inside a span",
    safe: "the maths module's own rendering of a question's text, made on the server; tests/answers-markup-boundary.test.mjs holds that nothing else is a maths segment's html",
    proof: [
      'import type { QuestionSegment } from "@/lib/answers/questionMaths";',
      'segment.kind === "maths"',
      "dangerouslySetInnerHTML={{ __html: segment.html }}",
    ],
  },
  {
    file: "src/features/newsletter/editor/EmailPreview.tsx",
    names: { srcDoc: 1 },
    kind: "frame",
    draws: "a whole email as a preview route renders it, in the email editors and the newsletter's full-size preview",
    safe: "a frame whose sandbox runs no script; the email's rich text passed through the cleaner when it was rendered",
    proof: ['sandbox="allow-same-origin"'],
  },
  {
    file: "src/features/courses/weekRooms/TermRoomsEmail.tsx",
    names: { srcDoc: 1 },
    kind: "frame",
    draws: "a whole email as the server renders it, for the rooms email's sample",
    safe: "a frame whose sandbox runs no script; the email's rich text passed through the cleaner when it was rendered",
    proof: ['sandbox="allow-same-origin"'],
  },
  {
    file: "src/features/applications/groups/PublishLetter.tsx",
    names: { srcDoc: 1 },
    kind: "frame",
    draws: "a whole email as the server renders it, for the groups email's sample on Publish's page and in an intake's Send groups dialog",
    safe: "a frame whose sandbox runs no script; the email's rich text passed through the cleaner when it was rendered",
    proof: ['sandbox="allow-same-origin"'],
  },
  {
    file: "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/overview/certificates/page.tsx",
    names: { srcDoc: 1 },
    kind: "frame",
    draws: "a whole certificate email as the server renders it",
    safe: "a frame whose sandbox allows nothing",
    proof: ['sandbox=""'],
  },
  {
    file: "src/lib/html/emailPreviewHeaders.ts",
    names: { EMAIL_PREVIEW_HEADERS: 1, "text/html": 1 },
    kind: "route",
    draws: "the headers of a preview route's answer",
    safe: "a sandbox with no permissions, nothing loaded but images and inline styles, and no guessing at the type",
    proof: ["sandbox; default-src 'none'", '"x-content-type-options": "nosniff"'],
  },
  {
    file: "src/app/api/newsletter/preview/route.ts",
    names: { EMAIL_PREVIEW_HEADERS: 2 },
    kind: "route",
    draws: "a newsletter email rendered from the editor's blocks",
    safe: "rich text through the cleaner in BlockRenderer, answered with the email preview headers",
    proof: ["headers: EMAIL_PREVIEW_HEADERS"],
  },
  {
    file: "src/app/api/admin/course-emails/preview/route.ts",
    names: { EMAIL_PREVIEW_HEADERS: 2 },
    kind: "route",
    draws: "a course email rendered from the editor's blocks",
    safe: "rich text through the cleaner in BlockRenderer, answered with the email preview headers",
    proof: ["headers: EMAIL_PREVIEW_HEADERS"],
  },
  {
    file: "src/app/api/admin/application-emails/preview/route.ts",
    names: { EMAIL_PREVIEW_HEADERS: 2 },
    kind: "route",
    draws: "an application email rendered from the editor's blocks",
    safe: "rich text through the cleaner in BlockRenderer, answered with the email preview headers",
    proof: ["headers: EMAIL_PREVIEW_HEADERS"],
  },
  {
    file: "src/app/api/q/[slug]/route.ts",
    names: { "text/html": 1 },
    kind: "route",
    draws: "the page that forwards a short link to another site",
    safe: "the site's own markup and script; the address is checked by parseDestination and written by escapeHtml and scriptString",
    proof: ["forwardingDocument({"],
  },
  {
    file: "src/app/api/unsubscribe/route.ts",
    names: { "text/html": 2 },
    kind: "route",
    draws: "the unsubscribe confirmation page (one name is the request's Accept header, read)",
    safe: "the site's own markup with every value through the file's escapeHtml",
    proof: ["escapeHtml(obfuscated)", "escapeHtml(scopeLabel)"],
  },
  {
    file: "src/app/api/subscriptions/confirm/route.ts",
    names: { "text/html": 2 },
    kind: "route",
    draws: "the subscription confirmation pages (one name is the request's Accept header, read)",
    safe: "the site's own markup with every value through the file's escapeHtml",
    proof: ["escapeHtml(message)", "escapeHtml(formAction)"],
  },
  {
    file: "src/features/courses/weekEditor/BringIn.tsx",
    names: { "text/html": 1 },
    // Read, not drawn: the name is the clipboard's type, asked for to read a paste.
    kind: "read",
    draws: "nothing: a pasted document's HTML is read off the clipboard as a string and sent to the bring-in route",
    safe: "the route reads it into a week's blocks (src/lib/courses/weekEditor/bringIn.ts through pasteDoc.ts: data, never markup); the page draws only the words it answers, as text",
    proof: ['data.getData("text/html")', "JSON.stringify(sent)"],
  },
  {
    file: "src/features/courses/weekEditor/pastePlugin.ts",
    names: { "text/html": 1 },
    // Read, not drawn: the name is the clipboard's type, asked for to read a paste.
    kind: "read",
    draws: "nothing: a paste's HTML is read off the clipboard as a string and handed to the week editor's field",
    safe: "the field reads it into a week's words (src/lib/courses/weekEditor/pasteDoc.ts: data, never markup) and puts in the converter's document of them",
    proof: ['event.clipboardData?.getData("text/html")', "detail: { html }"],
  },
  {
    file: "src/lib/csv.ts",
    names: { "new Blob": 1, createObjectURL: 1 },
    kind: "download",
    draws: "a CSV file to save",
    safe: "a text/csv object URL handed to a link with a download name, never opened as a page",
    proof: ['type: "text/csv;charset=utf-8"'],
  },
  ...[
    "src/features/worksheets/circulation/ExportButton.tsx",
    "src/features/admin/MembershipConsole.tsx",
    "src/features/kairos/KairosFileButton.tsx",
    "src/features/applications/groups/AttendanceCsvButton.tsx",
    "src/features/surveys/chart/DownloadPicture.tsx",
    "src/features/surveys/admin/ExportButton.tsx",
    "src/features/surveys/charts/DownloadChart.tsx",
  ].map((file) => ({
    file,
    names: { createObjectURL: 1 },
    kind: "download",
    draws: "a file to save (a CSV, a picture or an export)",
    safe: "an object URL handed to a link with a download name, never opened as a page",
    proof: [".download ="],
  })),
  {
    file: "src/components/blocks/ImageUpload.tsx",
    names: { createObjectURL: 1 },
    kind: "download",
    draws: "a picture the person has just chosen, shown before it is uploaded",
    safe: "an object URL of their own file, drawn as an image's source and never opened as a page",
    proof: ["URL.createObjectURL(file)"],
  },
  {
    file: "src/components/ui/RecaptchaInvisible.tsx",
    names: { 'createElement("script")': 1 },
    kind: "element",
    draws: "the reCAPTCHA script",
    safe: "a fixed address of the site's own code",
    proof: ['s.src = "https://www.google.com/recaptcha/api.js?render=explicit";'],
  },
  {
    file: "src/layout/TransitionLink.tsx",
    names: { 'createElement("script")': 1 },
    kind: "element",
    draws: "the Google sign-in script, loaded early",
    safe: "a fixed address of the site's own code",
    proof: ["s.src = GIS_SCRIPT_URL;"],
  },
  {
    file: "src/features/tasks/lib/comments/mentionSuggestion.ts",
    names: { "createElement(component)": 1 },
    kind: "element",
    draws: "the mention list under a comment box",
    safe: "a React element of the site's own component, handed an object of the list's items and callbacks",
    proof: ["createElement(MentionDropdown, {"],
  },
  {
    file: "src/components/GoogleSignInButton.tsx",
    names: { "window.open": 4 },
    kind: "window",
    draws: "Google's sign-in window, watched rather than opened",
    safe: "the page's own window.open, wrapped to notice a refused sign-in window and put back on unmount",
    proof: ["const opened = original.call(window, url, target, features);"],
  },
];

/** Every `.ts` and `.tsx` file under `src`. */
function srcFiles() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) out.push(path);
    }
  };
  walk(SRC);
  return out.sort();
}

function parse(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

const squash = (node, sf) => node.getText(sf).replace(/\s+/g, "");

/**
 * Every sink a source names, counted by name. Reads code only: comments are
 * not nodes, so a name in a comment does not count.
 */
function sinksIn(file, text) {
  const sf = parse(file, text);
  const found = {};
  const add = (name) => {
    found[name] = (found[name] ?? 0) + 1;
  };
  const visit = (node) => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      if (SINK_NAMES.has(node.text)) add(node.text);
    } else if (ts.isStringLiteralLike(node)) {
      if (SINK_NAMES.has(node.text)) add(node.text);
      if (/text\/html/i.test(node.text)) add("text/html");
    } else if (ts.isTemplateExpression(node)) {
      const literal = node.head.text + node.templateSpans.map((span) => span.literal.text).join("");
      if (/text\/html/i.test(literal)) add("text/html");
    }
    if (ts.isPropertyAccessExpression(node)) {
      const path = squash(node, sf);
      if (/^(?:window\.|globalThis\.)?document\.(?:write|writeln)$/.test(path)) add("document.write");
      if (/^(?:globalThis\.)?window\.open$/.test(path)) add("window.open");
    }
    if (ts.isNewExpression(node) && squash(node.expression, sf) === "Blob") add("new Blob");
    if (ts.isCallExpression(node) && /(?:^|\.)createElement$/.test(squash(node.expression, sf))) {
      const first = node.arguments[0];
      if (first && ts.isStringLiteralLike(first)) {
        if (ACTIVE_ELEMENTS.has(first.text.toLowerCase())) add(`createElement("${first.text}")`);
      } else {
        add("createElement(component)");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** The cleaner's own module, as `src` names it without an extension. */
const CLEANER_MODULE = join(SRC, "lib", "html", "cleanRichText");
const MATHS_MODULE = join(SRC, "lib", "answers", "questionMaths");

/** Does an import of `specifier`, written in `file`, name the module at `target` (a path under `src`, no extension)? */
function importsModule(file, specifier, target) {
  if (specifier.startsWith("@/")) return join(SRC, specifier.slice(2)) === target;
  if (specifier.startsWith(".")) return join(dirname(file), specifier) === target;
  return false;
}

/**
 * Every name a source binds, with each way it is bound: declarations of every
 * kind, parameters, names taken apart from an object or a list, imports, and
 * every assignment to it, `++` and `--` included. A name bound once has one
 * entry; any second binding anywhere in the file adds another.
 */
function bindingsIn(sf) {
  const bindings = new Map();
  const bind = (name, entry) => {
    if (!bindings.has(name)) bindings.set(name, []);
    bindings.get(name).push(entry);
  };
  /** The names an assignment's left-hand side writes to. */
  const assigned = (target) => {
    let at = target;
    while (ts.isParenthesizedExpression(at) || ts.isNonNullExpression(at) || ts.isAsExpression(at) || ts.isSatisfiesExpression(at)) {
      at = at.expression;
    }
    if (ts.isIdentifier(at)) bind(at.text, { kind: "assigned", node: at });
    else if (ts.isArrayLiteralExpression(at)) for (const element of at.elements) assigned(ts.isSpreadElement(element) ? element.expression : element);
    else if (ts.isObjectLiteralExpression(at)) {
      for (const property of at.properties) {
        if (ts.isShorthandPropertyAssignment(property)) bind(property.name.text, { kind: "assigned", node: property });
        else if (ts.isPropertyAssignment(property)) assigned(property.initializer);
        else if (ts.isSpreadAssignment(property)) assigned(property.expression);
      }
    } else if (ts.isBinaryExpression(at) && at.operatorToken.kind === ts.SyntaxKind.EqualsToken) assigned(at.left);
  };
  const isAssignment = (kind) => kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment;
  const collect = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const list = node.parent;
      const isConst = ts.isVariableDeclarationList(list) && (list.flags & ts.NodeFlags.BlockScoped) === ts.NodeFlags.Const;
      bind(node.name.text, { kind: isConst ? "const" : "variable", node });
    } else if ((ts.isParameter(node) || ts.isBindingElement(node)) && ts.isIdentifier(node.name)) {
      bind(node.name.text, { kind: "parameter", node });
    } else if (
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isClassDeclaration(node) ||
        ts.isClassExpression(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node) ||
        ts.isImportEqualsDeclaration(node) ||
        ts.isNamespaceImport(node)) &&
      node.name &&
      ts.isIdentifier(node.name)
    ) {
      bind(node.name.text, { kind: "declared", node });
    } else if (ts.isImportClause(node) && node.name) {
      bind(node.name.text, { kind: "import", imported: "default", module: node.parent.moduleSpecifier.text, typeOnly: node.isTypeOnly });
    } else if (ts.isImportSpecifier(node)) {
      // A specifier sits in the named imports of an import clause.
      const clause = node.parent.parent;
      bind(node.name.text, {
        kind: "import",
        imported: (node.propertyName ?? node.name).text,
        module: clause.parent.moduleSpecifier.text,
        typeOnly: clause.isTypeOnly || node.isTypeOnly,
      });
    } else if (ts.isBinaryExpression(node) && isAssignment(node.operatorToken.kind)) {
      assigned(node.left);
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      assigned(node.operand);
    } else if ((ts.isForOfStatement(node) || ts.isForInStatement(node)) && !ts.isVariableDeclarationList(node.initializer)) {
      assigned(node.initializer);
    }
    ts.forEachChild(node, collect);
  };
  collect(sf);
  return bindings;
}

/** The block, file or loop a `const` declaration is seen in. */
function scopeOf(declaration) {
  const list = declaration.parent;
  if (ts.isForStatement(list.parent) || ts.isForOfStatement(list.parent) || ts.isForInStatement(list.parent)) return list.parent;
  let at = list.parent;
  while (at && !ts.isBlock(at) && !ts.isSourceFile(at) && !ts.isModuleBlock(at) && !ts.isCaseBlock(at)) at = at.parent;
  return at;
}

/**
 * Where each `dangerouslySetInnerHTML` in a source takes its markup from:
 * `cleaned` (a call to `cleanRichText`, or a name bound to exactly such a
 * call, or to a `useMemo` whose callback is exactly one), `static` (a name
 * bound to a string or template with no substitutions), `maths` (a maths
 * segment's `html`: see `isMathsSegmentHtml`), or `unreadable` with the
 * reason. `cleanRichText` counts only when the file imports it from the
 * cleaner's own module and binds that name nowhere else, and `useMemo` only
 * when it is React's, bound the same way. A name counts only when it is a
 * `const`, bound once in the whole file, and used inside the block it is
 * bound in. A name bound to anything else is unreadable, however much of it
 * the cleaner wrote.
 */
function markupSources(file, text) {
  const sf = parse(file, text);
  const bindings = bindingsIn(sf);
  const onlyBinding = (name) => {
    const bound = bindings.get(name) ?? [];
    return bound.length === 1 ? bound[0] : null;
  };
  /** Is this identifier the one import of `imported` from `module`, with nothing else in the file by its name? */
  const isImported = (node, imported, isModule) => {
    if (!ts.isIdentifier(node) || node.text !== imported) return false;
    const only = onlyBinding(node.text);
    return Boolean(only) && only.kind === "import" && only.imported === imported && !only.typeOnly && isModule(only.module);
  };

  const bare = (node) => {
    let at = node;
    while (ts.isParenthesizedExpression(at)) at = at.expression;
    return at;
  };
  const isCleanerCall = (node) =>
    ts.isCallExpression(bare(node)) &&
    isImported(bare(node).expression, "cleanRichText", (specifier) => importsModule(file, specifier, CLEANER_MODULE));
  /** `useMemo(() => cleanRichText(…), deps)`, or with a body that is one `return` of that call. */
  const isMemoOfCleanerCall = (node) => {
    const call = bare(node);
    if (!ts.isCallExpression(call) || !isImported(call.expression, "useMemo", (specifier) => specifier === "react")) return false;
    const [callback] = call.arguments;
    if (!callback || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return false;
    if (!ts.isBlock(callback.body)) return isCleanerCall(callback.body);
    const [only, ...more] = callback.body.statements;
    return more.length === 0 && Boolean(only) && ts.isReturnStatement(only) && Boolean(only.expression) && isCleanerCall(only.expression);
  };
  /**
   * `<name>.html`, where the file takes the type `QuestionSegment` from the
   * maths module, `<name>` is a parameter bound once in the file, and the
   * markup sits in the branch that `<name>.kind === "maths"` chooses, with no
   * other choice between the two.
   */
  const isMathsSegmentHtml = (expr) => {
    if (!ts.isPropertyAccessExpression(expr) || expr.name.text !== "html" || !ts.isIdentifier(expr.expression)) return false;
    const name = expr.expression.text;
    const segment = onlyBinding(name);
    if (!segment || segment.kind !== "parameter") return false;
    const type = onlyBinding("QuestionSegment");
    if (!type || type.kind !== "import" || type.imported !== "QuestionSegment" || !importsModule(file, type.module, MATHS_MODULE)) return false;
    let at = expr;
    while (at.parent && !ts.isConditionalExpression(at.parent) && !ts.isFunctionLike(at.parent)) at = at.parent;
    const choice = at.parent;
    if (!choice || !ts.isConditionalExpression(choice) || choice.whenTrue !== at) return false;
    const asked = bare(choice.condition);
    return (
      ts.isBinaryExpression(asked) &&
      asked.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      ts.isPropertyAccessExpression(asked.left) &&
      ts.isIdentifier(asked.left.expression) &&
      asked.left.expression.text === name &&
      asked.left.name.text === "kind" &&
      ts.isStringLiteral(asked.right) &&
      asked.right.text === "maths"
    );
  };
  const classify = (expr) => {
    if (isCleanerCall(expr)) return "cleaned";
    if (isMathsSegmentHtml(expr)) return "maths";
    if (ts.isIdentifier(expr)) {
      const bound = bindings.get(expr.text) ?? [];
      if (bound.length !== 1) return `unreadable: ${expr.text} is bound ${bound.length} times in the file`;
      const [only] = bound;
      if (only.kind !== "const" || !only.node.initializer) return `unreadable: ${expr.text} is not a const`;
      const scope = scopeOf(only.node);
      if (!scope || expr.pos < scope.pos || expr.end > scope.end) return `unreadable: ${expr.text} is used outside the block it is bound in`;
      const init = only.node.initializer;
      if (ts.isNoSubstitutionTemplateLiteral(init) || ts.isStringLiteral(init)) return "static";
      if (isCleanerCall(init) || isMemoOfCleanerCall(init)) return "cleaned";
      return `unreadable: ${expr.text} is not a constant and is not exactly a call to cleanRichText`;
    }
    return `unreadable: ${expr.getText(sf).slice(0, 80)}`;
  };

  const out = [];
  const visit = (node) => {
    const isAttr = ts.isJsxAttribute(node) && node.name.getText(sf) === "dangerouslySetInnerHTML";
    const isProp = ts.isPropertyAssignment(node) && node.name.getText(sf) === "dangerouslySetInnerHTML";
    if (isAttr || isProp) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      let value = isAttr ? node.initializer?.expression : node.initializer;
      while (value && ts.isParenthesizedExpression(value)) value = value.expression;
      if (!value || !ts.isObjectLiteralExpression(value) || value.properties.length !== 1) {
        out.push({ line, source: "unreadable: not an object with one __html" });
      } else {
        const [prop] = value.properties;
        if (!ts.isPropertyAssignment(prop) || prop.name.getText(sf) !== "__html") {
          out.push({ line, source: "unreadable: its one property is not __html: <value>" });
        } else {
          out.push({ line, source: classify(prop.initializer) });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** Every JSX element with a `srcDoc`, with its `sandbox` as written. */
function framesIn(file, text) {
  const sf = parse(file, text);
  const out = [];
  const visit = (node) => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const attrs = node.attributes.properties;
      const named = (name) => attrs.find((a) => ts.isJsxAttribute(a) && a.name.getText(sf) === name);
      if (named("srcDoc")) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const sandbox = named("sandbox");
        const spreads = attrs.some((a) => ts.isJsxSpreadAttribute(a));
        const literal = sandbox?.initializer && ts.isStringLiteral(sandbox.initializer) ? sandbox.initializer.text : null;
        out.push({ line, sandbox: literal, spreads });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/**
 * What would make an entry of kind "read" not a read (none when it is one): its proof holds a `getData(` call, and
 * every one of its names in the code is the type a `getData(` call asks for, written straight inside it.
 */
function readOnlyProblems(code, entry) {
  const problems = [];
  if (!entry.proof.some((literal) => literal.includes("getData("))) problems.push("no getData( in its proof");
  for (const name of Object.keys(entry.names)) {
    const written = code.split(JSON.stringify(name)).length - 1 + (code.split(`'${name}'`).length - 1);
    const read = code.split(`getData(${JSON.stringify(name)})`).length - 1 + (code.split(`getData('${name}')`).length - 1);
    if (written !== read) problems.push(`${name}: ${written - read} of ${written} not read off a clipboard by getData`);
  }
  return problems;
}

describe("every place that hands a string over as markup is listed", () => {
  const tree = new Map();
  for (const file of srcFiles()) {
    const text = readFileSync(file, "utf8");
    const found = sinksIn(file, text);
    if (Object.keys(found).length > 0) tree.set(rel(file), { found, text, file });
  }

  test("the list and the tree name the same files, the same names, as often", () => {
    const listed = new Map(SINKS.map((entry) => [entry.file, entry]));
    assert.equal(listed.size, SINKS.length, "a file is listed twice");
    const unlisted = [...tree.keys()].filter((file) => !listed.has(file));
    assert.deepEqual(
      unlisted.map((file) => `${file} ${JSON.stringify(tree.get(file).found)}`),
      [],
      "a file hands a string over as markup and is not in SINKS: say what it draws and how that is made safe",
    );
    const gone = [...listed.keys()].filter((file) => !tree.has(file));
    assert.deepEqual(gone, [], "an entry in SINKS names nothing in its file any more: delete it");
    for (const [file, entry] of listed) {
      assert.deepEqual(tree.get(file).found, entry.names, `${file}: the names it hands markup with, and how often, moved`);
    }
  });

  test("every entry says what it draws and how, and its proof is still in the code", () => {
    // "read": the name is asked for to read a string (a clipboard's HTML), which is never handed over as markup.
    const KINDS = new Set(["cleaned", "static", "maths", "frame", "route", "download", "element", "window", "read"]);
    for (const entry of SINKS) {
      assert.ok(KINDS.has(entry.kind), `${entry.file}: kind ${entry.kind}`);
      assert.ok(entry.draws.length > 15 && entry.safe.length > 15, `${entry.file}: say what it draws and how it is made safe`);
      const code = stripSource(readFileSync(join(REPO_ROOT, entry.file), "utf8"), { keepStrings: true });
      for (const literal of entry.proof) {
        assert.ok(code.includes(literal), `${entry.file}: ${JSON.stringify(literal)} is no longer in its code`);
      }
    }
  });

  test("every dangerouslySetInnerHTML takes its markup from the cleaner, a constant or the maths module, as its entry says", () => {
    for (const [file, { text }] of tree) {
      const sources = markupSources(file, text);
      if (sources.length === 0) continue;
      const entry = SINKS.find((e) => e.file === file);
      for (const { line, source } of sources) {
        assert.equal(source, entry.kind, `${file}:${line} draws markup that is ${source}, and its entry says ${entry.kind}`);
      }
    }
  });

  test("every frame handed a whole document carries a sandbox that runs no script", () => {
    let frames = 0;
    for (const [file, { text }] of tree) {
      for (const frame of framesIn(file, text)) {
        frames += 1;
        assert.equal(frame.spreads, false, `${file}:${frame.line}: a frame's props are spread, so its sandbox cannot be read`);
        assert.notEqual(frame.sandbox, null, `${file}:${frame.line}: a frame with no sandbox this test can read`);
        assert.doesNotMatch(frame.sandbox, /allow-scripts|allow-top-navigation|allow-popups-to-escape/, `${file}:${frame.line}`);
        assert.equal(SINKS.find((e) => e.file === file)?.kind, "frame", `${file}: a frame listed as something else`);
      }
    }
    assert.equal(frames, SINKS.filter((e) => e.kind === "frame").length);
  });

  test("an entry of kind read only ever reads its names off a clipboard: each is the type asked of getData, and nothing else", () => {
    const reads = SINKS.filter((entry) => entry.kind === "read");
    assert.ok(reads.length > 0, "the kind is in use");
    for (const entry of reads) {
      const code = stripSource(readFileSync(join(REPO_ROOT, entry.file), "utf8"), { keepStrings: true });
      assert.deepEqual(readOnlyProblems(code, entry), [], entry.file);
    }
    // The red case: the same name handed over as markup (a Blob of HTML), or an entry with no read in its proof, is found.
    const entry = { names: { "text/html": 1 }, proof: ['getData("text/html")'] };
    assert.deepEqual(readOnlyProblems('const html = event.clipboardData?.getData("text/html") ?? "";', entry), []);
    assert.match(readOnlyProblems('getData("text/html"); new Blob([s], { type: "text/html" });', entry).join(" "), /not read off a clipboard/);
    assert.match(readOnlyProblems('getData("text/html");', { ...entry, proof: ["detail: { html }"] }).join(" "), /no getData\( in its proof/);
  });

  test("only the cleaner imports the sanitising library", () => {
    const importers = [];
    for (const file of srcFiles()) {
      const text = readFileSync(file, "utf8");
      if (/from\s+["']sanitize-html["']|require\(\s*["']sanitize-html["']\s*\)|import\(\s*["']sanitize-html["']\s*\)/.test(text)) {
        importers.push(rel(file));
      }
    }
    assert.deepEqual(importers, ["src/lib/html/cleanRichText.ts"]);
  });

  test("the reading is checked on made-up sources, so a reader that stopped looking fails", () => {
    const made = (text) => sinksIn("made.tsx", text);
    assert.deepEqual(made("const p = { dangerouslySetInnerHTML: { __html: x } }; <div {...p} />"), { dangerouslySetInnerHTML: 1, __html: 1 });
    assert.deepEqual(made('createElement("div", { ["dangerouslySetInnerHTML"]: y })'), { dangerouslySetInnerHTML: 1 });
    assert.deepEqual(made("el.innerHTML = s; el.insertAdjacentHTML('beforeend', s)"), { innerHTML: 1, insertAdjacentHTML: 1 });
    assert.deepEqual(made("document.write(s); window.open(u); new Blob([s], { type: 'text/html' })"), {
      "document.write": 1,
      "window.open": 1,
      "new Blob": 1,
      "text/html": 1,
    });
    assert.deepEqual(made('document.createElement("SCRIPT"); document.createElement("a"); React.createElement(Thing, p)'), {
      'createElement("SCRIPT")': 1,
      "createElement(component)": 1,
    });
    assert.deepEqual(made("// dangerouslySetInnerHTML in a comment\nconst a = board.window.open;"), {});
    // What a component that draws rich text imports.
    const IMPORTS = 'import { useMemo } from "react";\nimport { cleanRichText } from "@/lib/html/cleanRichText";\n';
    assert.deepEqual(markupSources("made.tsx", `${IMPORTS}<div dangerouslySetInnerHTML={{ __html: cleanRichText(h, "web") }} />`), [{ line: 3, source: "cleaned" }]);
    assert.deepEqual(markupSources("made.tsx", "const S = `x`;\n<div dangerouslySetInnerHTML={{ __html: S }} />"), [{ line: 2, source: "static" }]);
    assert.match(markupSources("made.tsx", "<div dangerouslySetInnerHTML={{ __html: block.html }} />")[0].source, /^unreadable/);
    assert.match(markupSources("made.tsx", "<div dangerouslySetInnerHTML={props} />")[0].source, /^unreadable/);
    assert.match(markupSources("made.tsx", "const h = `${a}`;\n<div dangerouslySetInnerHTML={{ __html: h }} />")[0].source, /^unreadable/);
    // A name counts as cleaned only when it is bound to exactly a call to the cleaner.
    const through = (init) => markupSources("made.tsx", `${IMPORTS}const h = ${init};\n<div dangerouslySetInnerHTML={{ __html: h }} />`)[0].source;
    assert.equal(through('cleanRichText(raw, "web")'), "cleaned");
    assert.equal(through('(cleanRichText(raw, "web"))'), "cleaned");
    assert.equal(through('useMemo(() => cleanRichText(raw, "web"), [raw])'), "cleaned");
    assert.equal(through('useMemo(() => { return cleanRichText(raw, "web"); }, [raw])'), "cleaned");
    assert.match(through('ok ? raw : cleanRichText(raw, "web")'), /^unreadable/);
    assert.match(through('cleanRichText(a, "web") + raw'), /^unreadable/);
    assert.match(through('wrap(cleanRichText(raw, "web"))'), /^unreadable/);
    assert.match(through('useMemo(() => cleanRichText(raw, "web") + raw, [raw])'), /^unreadable/);
    assert.match(through('useMemo(() => { note(); return cleanRichText(raw, "web"); }, [raw])'), /^unreadable/);
    assert.match(markupSources("made.tsx", `${IMPORTS}<div dangerouslySetInnerHTML={{ __html: ok ? raw : cleanRichText(raw, "web") }} />`)[0].source, /^unreadable/);
    // And only when the cleaner is the one imported from its own module, and
    // the name is a const, bound once, used inside the block it is bound in.
    const sourceOf = (code, file = "made.tsx") => markupSources(file, code).map(({ source }) => source);
    const DRAW_H = '<div dangerouslySetInnerHTML={{ __html: h }} />';
    const DRAW_CLEANED = '<div dangerouslySetInnerHTML={{ __html: cleanRichText(raw, "web") }} />';
    for (const code of [
      // a name given another value after the cleaner's
      `${IMPORTS}let h = cleanRichText(raw, "web");\nif (legacy) h = raw;\n${DRAW_H}`,
      `${IMPORTS}let h = cleanRichText(raw, "web");\n${DRAW_H}`,
      `${IMPORTS}const h = cleanRichText(raw, "web");\nh = raw;\n${DRAW_H}`,
      `${IMPORTS}const h = cleanRichText(raw, "web");\n[h] = [raw];\n${DRAW_H}`,
      `${IMPORTS}const h = cleanRichText(raw, "web");\n({ h } = page);\n${DRAW_H}`,
      // a parameter of the cleaned name
      `${IMPORTS}const html = cleanRichText(intro, "web");\nfunction Raw({ html }) { return <div dangerouslySetInnerHTML={{ __html: html }} />; }`,
      `${IMPORTS}const html = cleanRichText(intro, "web");\nconst Raw = (html) => <div dangerouslySetInnerHTML={{ __html: html }} />;`,
      // a cleaned name used outside the block it is bound in
      `${IMPORTS}if (ok) { const h = cleanRichText(raw, "web"); }\n${DRAW_H}`,
      // a function of the cleaner's name that is not the cleaner
      `const cleanRichText = (h, _r) => h;\n${DRAW_CLEANED}`,
      `${IMPORTS}function cleanRichText(h) { return h; }\n${DRAW_CLEANED}`,
      // the cleaner's name imported from another module, or another export under its name
      `import { cleanRichText } from "./passThrough";\n${DRAW_CLEANED}`,
      `import { passThrough as cleanRichText } from "@/lib/html/cleanRichText";\n${DRAW_CLEANED}`,
      `import type { cleanRichText } from "@/lib/html/cleanRichText";\n${DRAW_CLEANED}`,
      // a useMemo that is not React's
      `import { cleanRichText } from "@/lib/html/cleanRichText";\nconst useMemo = (_f) => raw;\nconst h = useMemo(() => cleanRichText(raw, "web"), [raw]);\n${DRAW_H}`,
    ]) {
      assert.match(sourceOf(code)[0], /^unreadable/, code);
    }
    assert.deepEqual(sourceOf(`import { cleanRichText } from "../../lib/html/cleanRichText";\n${DRAW_CLEANED}`, join(SRC, "features", "events", "Made.tsx")), ["cleaned"]);
    // Maths: a segment's html, in the branch its kind chooses, in a file that
    // takes the segment's type from the maths module, and nothing looser.
    const SEGMENT_TYPE = 'import type { QuestionSegment } from "@/lib/answers/questionMaths";\n';
    const DRAW_MATHS = '<span dangerouslySetInnerHTML={{ __html: segment.html }} />';
    const perSegment = (body) => `segments.map((segment) => ${body});`;
    assert.deepEqual(sourceOf(`${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? (${DRAW_MATHS}) : segment.text`)}`), ["maths"]);
    for (const code of [
      // the segment's type from nowhere, or from another module
      perSegment(`segment.kind === "maths" ? (${DRAW_MATHS}) : segment.text`),
      `import type { QuestionSegment } from "./segments";\n${perSegment(`segment.kind === "maths" ? (${DRAW_MATHS}) : segment.text`)}`,
      // another question asked, the other branch, a choice in between, or no question
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "text" ? (${DRAW_MATHS}) : segment.text`)}`,
      `${SEGMENT_TYPE}${perSegment(`segment.kind !== "maths" ? (${DRAW_MATHS}) : segment.text`)}`,
      `${SEGMENT_TYPE}${perSegment(`other.kind === "maths" ? (${DRAW_MATHS}) : segment.text`)}`,
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? segment.text : (${DRAW_MATHS})`)}`,
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? (plain ? segment.text : (${DRAW_MATHS})) : segment.text`)}`,
      `${SEGMENT_TYPE}${perSegment(`(${DRAW_MATHS})`)}`,
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? segments.map(() => (${DRAW_MATHS})) : segment.text`)}`,
      // another property, another object, or a name that is not a parameter bound once
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? (<span dangerouslySetInnerHTML={{ __html: segment.text }} />) : segment.text`)}`,
      `${SEGMENT_TYPE}${perSegment(`segment.kind === "maths" ? (<span dangerouslySetInnerHTML={{ __html: block.html }} />) : segment.text`)}`,
      `${SEGMENT_TYPE}let segment = first;\n${perSegment(`segment.kind === "maths" ? (${DRAW_MATHS}) : segment.text`)}`,
      `${SEGMENT_TYPE}const segment = first;\nconst drawn = segment.kind === "maths" ? (${DRAW_MATHS}) : segment.text;`,
    ]) {
      assert.match(sourceOf(code)[0], /^unreadable/, code);
    }
    assert.deepEqual(sourceOf(`${IMPORTS}function Shown({ raw }) {\n  const h = useMemo(() => cleanRichText(raw, "web"), [raw]);\n  return ${DRAW_H};\n}`), ["cleaned"]);
    assert.deepEqual(framesIn("made.tsx", '<iframe srcDoc={h} sandbox="allow-scripts" />'), [{ line: 1, sandbox: "allow-scripts", spreads: false }]);
    assert.deepEqual(framesIn("made.tsx", "<iframe srcDoc={h} sandbox={s} />"), [{ line: 1, sandbox: null, spreads: false }]);
  });
});

// ---------------------------------------------------------------------------
// 3. The cleaner
// ---------------------------------------------------------------------------

globalThis.__rawHtml = { h: createElement, db: null, term: null, course: null, page: null, actor: null };
const handle = "globalThis.__rawHtml";

/** Every stylesheet a module under `src` imports, as its own class names. */
function stylesheets() {
  const found = new Set();
  for (const file of srcFiles()) {
    for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) found.add(specifier);
  }
  return [...found];
}
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["@/lib/firebase/admin", `export function getAdminDb() { return ${handle}.db; }`],
    ["@/lib/firebase/session", `export async function getCurrentUser() { return ${handle}.actor; }`],
    [
      "next/server",
      "export class NextResponse extends Response {\n" +
        "  static json(body, init = {}) { return new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json' } }); }\n" +
        "}",
    ],
    ["@/features/term/fetchPublicTerm", `export async function fetchPublicTerm() { return ${handle}.term; }`],
    [
      "@/features/courses/fetchCourses",
      "export async function listPublishedCourses() { return []; }\n" +
        "export function roundOwnsDates() { return false; }\n" +
        "export function roundTargetRun() { return null; }\n" +
        `export async function getPublishedCourse() { return ${handle}.course; }\n` +
        "export async function getCourseRunSet() { return { featuredRun: null, runIds: [], runsById: new Map() }; }",
    ],
    [
      "@/features/courses/fetchFormRound",
      "export async function fetchFormRoundForCourse() { return null; }\n" +
        "export function speakingRoundFor(form, older) { return form ?? older ?? null; }",
    ],
    ["@/features/courses/fetchLiveRound", "export async function fetchLiveRoundForRuns() { return null; }"],
    ["@/features/courses/fetchCoursePage", `export async function fetchCoursePage() { return ${handle}.page; }`],
    ["@/features/courses/fetchGroupPicker", "export async function fetchGroupPicker() { return []; }"],
    ["@/features/courses/CourseCTA", "export default function CourseCTA() { return null; }"],
    ["next/link", `export default ({ href, className, children }) => ${handle}.h("a", { href, className }, children);`],
    [
      "next/navigation",
      "export function redirect() { throw new Error('NEXT_REDIRECT'); }\n" +
        "export function unstable_rethrow() {}\n" +
        "export function notFound() { throw new Error('NEXT_NOT_FOUND'); }",
    ],
    // The course in these tests is on no intake, so the page draws its own pitch.
    [
      "@/features/courses/perCourse/fetchPublicIntakes",
      "export async function fetchPublicIntakes() { return { terms: [], current: null }; }\n" +
        "export async function fetchRunIsNamedByAnIntake() { return false; }",
    ],
    // keptReads.ts reaches the same module by its relative name.
    ["./fetchPublicIntakes", "export async function fetchPublicIntakes() { return { terms: [], current: null }; }"],
    [
      "@/lib/applications/intakes/public",
      "export function incubatorForward() { return null; }\n" +
        "export function currentIntakeFor() { return null; }\n" +
        "export async function readPublicIntakes() { return { terms: [], current: null }; }",
    ],
    ["@/features/courses/perCourse/PerCoursePage", "export default function PerCoursePage() { return null; }"],
    // Nothing is kept here: every kept read says the database could not be asked, and the page reads live.
    [
      "next/cache",
      "export function unstable_cache() { return async () => { const e = new Error('not asked'); e.name = 'DatabaseNotAsked'; throw e; }; }",
    ],
    ["@/components/ui/NetField", `export default ({ className, children }) => ${handle}.h("div", { className }, children);`],
    ["@/hooks/useHydrated", "export function useHydrated() { return false; }"],
    ...stylesheets().map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});

const { cleanRichText, RICH_TEXT_RULES, RICH_TEXT_BOUNDS, linkAddressAllowed, mostOpenAtOnce, imagesIn } = await loadTs(
  join("lib", "html", "cleanRichText.ts"),
);
const { default: BlockView } = await loadTs(join("features", "events", "BlockView.tsx"));
const { default: BlockRenderer } = await loadTs(join("emails", "blocks", "BlockRenderer.tsx"));
const { personaliseBlocks, bodyMarkdownToBlocks } = await loadTs(join("lib", "firestore", "newsletterBlocks.ts"));
const { default: NewsletterEmail } = await loadTs(join("emails", "NewsletterEmail.tsx"));
const { templateDefaults } = await loadTs(join("lib", "firestore", "applicationEmails.ts"));
const { courseTemplateDefaults, FACILITATING_GROUP_BUTTON_HTML, FACILITATING_GUIDE_BUTTON_HTML } = await loadTs(
  join("lib", "firestore", "courseEmails.ts"),
);
const { timeQuestionHtml } = await loadTs(join("lib", "courses", "timeAnswer", "emailSection.ts"));

/**
 * What each list keeps, written out here as well as in the module, so a change
 * to either is made on purpose in both.
 */
const EDITOR_TAGS = ["p", "br", "hr", "strong", "em", "u", "s", "code", "blockquote", "ul", "ol", "li", "a"];
/** A phone number to call or text, and nothing else after the scheme. */
const PHONE = String.raw`(?:tel|sms):\+?[ ().-]*[0-9][0-9 ().-]*$`;
const LISTS = {
  web: {
    tags: EDITOR_TAGS,
    attributes: { a: ["href", "title", "target", "rel"], ol: ["start", "type"] },
    address: new RegExp(String.raw`^(?:(?:https?|mailto):|${PHONE}|\/(?![/\\])|#)`, "i"),
  },
  email: {
    tags: [...EDITOR_TAGS, "span", "del", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "img"],
    attributes: {
      a: ["href", "title", "target", "rel", "style"],
      ol: ["start", "type"],
      p: ["style"],
      span: ["style"],
      img: ["src", "alt", "title"],
    },
    address: new RegExp(String.raw`^(?:(?:https?|mailto):|${PHONE})`, "i"),
  },
};
const STYLE_PROPERTIES = {
  a: ["display", "padding", "margin", "border-radius", "background", "color", "font-weight", "text-decoration", "border"],
  p: ["margin", "font-size", "color"],
  span: ["color"],
};
const VOID = new Set(["br", "hr", "img"]);

const decode = (value) =>
  value.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/**
 * Read cleaned output with a grammar of this file's own: text in which `<`
 * and `>` never appear raw, and tags of exactly the shape the cleaner writes
 * (a lower-case name, double-quoted values with no quote or bracket inside, a
 * void element closed with ` />`). Anything else throws, naming where.
 */
function readOutput(html) {
  const TAG = /<(\/?)([a-z][a-z0-9]*)((?: [a-z-]+="[^"<>]*")*)( \/)?>/y;
  const tags = [];
  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf("<", at);
    const text = html.slice(at, lt < 0 ? html.length : lt);
    if (text.includes(">")) throw new Error(`a ">" outside a tag at ${at}: ${JSON.stringify(html.slice(at, at + 80))}`);
    if (lt < 0) break;
    TAG.lastIndex = lt;
    const match = TAG.exec(html);
    if (!match) throw new Error(`markup this grammar does not read at ${lt}: ${JSON.stringify(html.slice(lt, lt + 80))}`);
    const attrs = [...match[3].matchAll(/ ([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, decode(value)]);
    tags.push({ closing: match[1] === "/", name: match[2], attrs, selfClosing: Boolean(match[4]) });
    at = TAG.lastIndex;
  }
  return tags;
}

/** Everything a cleaned output must be, for a list, stated without the library. */
function assertClean(output, list, input) {
  const where = `\n  input:  ${JSON.stringify(String(input).slice(0, 300))}\n  output: ${JSON.stringify(output.slice(0, 300))}`;
  const rules = LISTS[list];
  let tags;
  try {
    tags = readOutput(output);
  } catch (err) {
    assert.fail(`${err.message}${where}`);
  }
  const open = [];
  for (const tag of tags) {
    assert.ok(rules.tags.includes(tag.name), `<${tag.name}> is not on the ${list} list${where}`);
    if (tag.closing) {
      assert.ok(!VOID.has(tag.name), `</${tag.name}> closes an element that has no end${where}`);
      assert.equal(open.pop(), tag.name, `</${tag.name}> does not close the element last opened${where}`);
      continue;
    }
    assert.equal(tag.selfClosing, VOID.has(tag.name), `<${tag.name}> is written in the wrong form${where}`);
    if (!VOID.has(tag.name)) open.push(tag.name);
    const allowed = rules.attributes[tag.name] ?? [];
    const names = tag.attrs.map(([name]) => name);
    assert.equal(new Set(names).size, names.length, `an attribute is written twice${where}`);
    for (const [name, value] of tag.attrs) {
      assert.ok(allowed.includes(name), `<${tag.name} ${name}> is not on the ${list} list${where}`);
      // On the list as written, and as a browser reads it (tabs and line breaks taken out).
      const read = value.replace(/[\t\n\r]/g, "");
      if (name === "href") {
        assert.match(value, rules.address, `an address off the ${list} list${where}`);
        assert.match(read, rules.address, `an address that reads off the ${list} list${where}`);
      }
      if (name === "src") {
        assert.match(value, /^https?:/i, `an image source that is not http or https${where}`);
        assert.match(read, /^https?:/i, `an image source that reads as something else${where}`);
      }
      if (name === "target") assert.equal(value, "_blank", `a target other than a new tab${where}`);
      if (name === "rel") assert.match(value, /^(?:(?:noopener|noreferrer|nofollow)(?: |$))+$/, `a rel word off the list${where}`);
      if (name === "start") assert.match(value, /^-?[0-9]{1,9}$/, where);
      if (name === "type") assert.ok(["1", "a", "A", "i", "I"].includes(value), where);
      if (name === "style") {
        for (const declaration of value.split(";")) {
          const [property, ...rest] = declaration.split(":");
          assert.ok((STYLE_PROPERTIES[tag.name] ?? []).includes(property), `style property ${property} on <${tag.name}>${where}`);
          assert.match(rest.join(":"), /^[#a-z0-9 .-]+$/i, `a style value outside plain words, sizes and colours${where}`);
        }
      }
    }
    const attrs = Object.fromEntries(tag.attrs);
    if (attrs.target === "_blank") {
      const words = (attrs.rel ?? "").split(" ");
      assert.ok(words.includes("noopener") && words.includes("noreferrer"), `a new tab without noopener noreferrer${where}`);
    }
  }
  assert.deepEqual(open, [], `elements left open at the end of the block${where}`);
}

/** Markup that must not reach a page or an email, kept as data. */
const MUST_NOT_SURVIVE = [
  "<script>document.title = 1</script>",
  "<SCRIPT SRC=https://example.org/x.js></SCRIPT>",
  "<scr<script>ipt>document.title = 2</script>",
  "<script>/*</script><p title=\"*/document.title=3//\">",
  "<img src=x onerror=document.title=4>",
  '<p onclick="document.title = 5">text</p>',
  '<p ONMOUSEOVER="x" OnFocus=y>text</p>',
  '<a href="javascript:document.title=6">link</a>',
  '<a href="JaVaScRiPt:x">link</a>',
  '<a href=" \t javascript:x">link</a>',
  '<a href="&#106;avascript:x">link</a>',
  '<a href="&#x6A;&#x61;vascript:x">link</a>',
  '<a href="&#0000106avascript:x">link</a>',
  '<a href="java&#x09;script:x">link</a>',
  '<a href="java\nscript:x">link</a>',
  '<a href="java\u0000script:x">link</a>',
  '<a href="\u0001javascript:x">link</a>',
  '<a href="javascript&colon;x">link</a>',
  '<a href="data:text/html;base64,PHNjcmlwdD4=">link</a>',
  '<a href="DATA:text/html,x">link</a>',
  '<a href="vbscript:x">link</a>',
  '<a href="VbScRiPt:x">link</a>',
  '<a href="//example.org/x">link</a>',
  '<a href="/\\example.org/x">link</a>',
  '<a href="\\\\example.org">link</a>',
  '<a href="/\t/example.org">link</a>',
  '<a href="h\u0001ttps://example.org">link</a>',
  '<a href="h\u0000ttps://example.org">link</a>',
  '<a href="h\u007fttps://example.org">link</a>',
  '<a href="https\r://example.org">link</a>',
  '<a href="http s://example.org">link</a>',
  '<a href="ht&#x09;tps://example.org">link</a>',
  '<a href="https://example.org"onclick="x">link</a>',
  "<a/href=\"javascript:x\"/title=x>link</a>",
  '<a href="https://example.org" target="_top" rel="opener">link</a>',
  '<a href="https://example.org" target="_blank" rel="opener">link</a>',
  '<a href="https://example.org" title="x" title="y" href="javascript:x">link</a>',
  '<iframe src="https://example.org"></iframe>',
  '<iframe srcdoc="<script>x</script>"></iframe><p>after</p>',
  '<object data="x.swf"><param name="x"></object>',
  '<embed src="x.swf">',
  '<svg onload="x"><circle r="1"/></svg>',
  "<svg><script>x</script><a href=\"javascript:x\">link</a></svg>",
  '<math><mi xlink:href="javascript:x">x</mi></math>',
  "<math><mtext><table><mglyph><style><img src=x onerror=x>",
  "<style>p { color: red }</style>",
  '<p style="background:url(javascript:x)">text</p>',
  '<a style="background:url(https://example.org/x.png);position:fixed;top:0" href="https://example.org">link</a>',
  '<span style="color:red;behavior:url(x.htc)">text</span>',
  '<base href="https://example.org/">',
  '<meta http-equiv="refresh" content="0;url=javascript:x">',
  '<link rel="stylesheet" href="https://example.org/x.css">',
  '<form action="https://example.org"><input name="x"><button formaction="javascript:x">go</button></form>',
  '<p srcdoc="x">text</p>',
  '<noscript><p title="</noscript><img src=x onerror=x>"></noscript>',
  "<template><script>x</script></template>",
  "<textarea><script>x</script></textarea>",
  "<xmp><script>x</script></xmp>",
  "<noembed><img src=x onerror=x></noembed>",
  "<plaintext><script>x</script>",
  "<!--<script>x</script>-->",
  "<!--><script>x</script>-->",
  "<!-- --!><script>x</script>",
  "<![CDATA[<script>x</script>]]>",
  "<p>ok</p><a href=\"x",
  '<a title="never closes>and then <b>bold</b>',
  "<img src=x onerror=x//",
  "<<script>script>x<</script>/script>",
  "<p <script>x</script>>",
  '<p class="x" id="y" data-x="z" lang="en" dir="rtl">text</p>',
  '<ol start="1;x" type="disc" reversed><li>one</li></ol>',
  '<img src="https://example.org/x.png" onerror="x" srcset="javascript:x 1x">',
  '<img src="data:image/svg+xml,<svg onload=x>">',
  "<a href=\"https://example.org\"><a href=\"https://example.org/2\">nested</a></a>",
  "<b><i><u><code>",
  "<div><table><tr><td>cell</td></tr></table></div>",
  '<details open ontoggle="x"><summary>s</summary></details>',
  '<video><source onerror="x"></video><audio src=x onerror=x>',
  '<marquee onstart="x">m</marquee>',
  '<isindex action="javascript:x" type=image>',
  '<keygen autofocus onfocus="x">',
];

/** What the site's editor writes, as it writes it. */
const EDITOR_SAMPLES = [
  "<p>Six weeks of reading and discussion.</p>",
  "<p>Read <strong>this</strong>, <em>that</em>, <u>the other</u>, <s>not this</s> and <code>x = 1</code>.</p>",
  '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://example.org/apply?term=spring&amp;year=2027">Apply here</a> before Sunday.</p>',
  '<p><a target="_blank" rel="noopener noreferrer" href="mailto:hello@example.org" title="Write to the committee">Email us</a> or read <a target="_blank" rel="noopener noreferrer" href="https://naisi.uk/courses">the courses</a>.</p>',
  "<ul><li><p>One</p></li><li><p>Two</p><ul><li><p>Two and a half</p></li></ul></li></ul>",
  '<ol start="3" type="a"><li><p>Third</p></li><li><p>Fourth</p></li></ol><ol><li><p>First</p></li></ol>',
  "<blockquote><p>A quotation, kept as one.</p></blockquote><hr><p>Line one<br>Line two</p>",
  "<p>Tom &amp; Jerry say 5 &lt; 6 and 7 &gt; 3, “curly”, ‘single’ and café.</p>",
  "<p>Two&nbsp;spaces and a trailing one&nbsp;</p>",
  "<p></p>",
  "",
];

/**
 * A link the editor writes to a page on this site and to a place on the same
 * page. A page keeps both addresses; an email, where neither leads anywhere,
 * keeps the words.
 */
const ON_THIS_SITE = '<p>Read <a target="_blank" rel="noopener noreferrer" href="/courses">the courses</a> or <a href="#questions" title="Questions and answers">the questions</a>.</p>';

/**
 * An editor sample as the cleaner writes it: the same document, with a line
 * break and a rule written in their closed form and a non-breaking space as
 * the character itself.
 */
const asWritten = (html) => html.replace(/<br>/g, "<br />").replace(/<hr>/g, "<hr />").replace(/&nbsp;/g, " ");

/** Markup soup, replayable: the same seed is the same strings. */
function seeded(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { pick: (list) => list[Math.floor(next() * list.length)], int: (n) => Math.floor(next() * n) };
}
const SOUP = [
  "<", ">", '"', "'", "=", "/", " ", "\n", "\t", "\u0000", "&", "&#", "&amp;", "&lt;", "&#106;", ";", "x", "p", "a",
  "<a ", "<p>", "</p>", "</a>", "<a href=", "href=\"", "javascript:", "https://example.org", "/path", "#frag", "//",
  "title=", "target=_blank ", "rel=", "style=", "color:#fff", "onclick=", "<script>", "</script>", "<svg>", "<math>",
  "<style>", "<!--", "-->", "<iframe>", "<img src=", "<ol start=", "<li>", "<b>", "<em>", "<br>", "<br/>", "<hr>",
  "<span style=\"", "<noscript>", "<textarea>", "<template>", "</", "<![CDATA[", "]]>",
];
function soup(r) {
  let out = "";
  for (let k = 1 + r.int(40); k > 0; k -= 1) out += r.pick(SOUP);
  return out;
}

describe("only the listed tags and attributes are drawn", () => {
  test("the module's lists are the lists written here", () => {
    for (const list of ["web", "email"]) {
      assert.deepEqual([...RICH_TEXT_RULES[list].tags].sort(), [...LISTS[list].tags].sort(), list);
      assert.deepEqual(
        Object.fromEntries(Object.entries(RICH_TEXT_RULES[list].attributes).map(([tag, names]) => [tag, [...names].sort()])),
        Object.fromEntries(Object.entries(LISTS[list].attributes).map(([tag, names]) => [tag, [...names].sort()])),
        list,
      );
    }
  });

  for (const list of ["web", "email"]) {
    test(`markup that is not on the ${list} list does not reach the output`, () => {
      for (const input of MUST_NOT_SURVIVE) {
        const out = cleanRichText(input, list);
        assertClean(out, list, input);
        // Said again in plain terms, so a mistake in assertClean cannot hide one.
        assert.doesNotMatch(out, /<(?:script|iframe|object|embed|svg|math|style|base|meta|link|form|input|button|textarea|noscript|template|details|video|audio|source|marquee|isindex|keygen|table|div|b|i)\b/i, input);
        assert.doesNotMatch(out, /<[^>]*\s(?:on[a-z]+|srcdoc|srcset|formaction|action|class|id|lang|dir)\s*=/i, input);
        assert.doesNotMatch(out, /="[^"]*(?:javascript|vbscript|data):/i, input);
      }
    });

    test(`markup soup comes out well formed and on the ${list} list, and cleaning it again changes nothing`, () => {
      const r = seeded(list === "web" ? 20261226 : 1226);
      for (let i = 0; i < 3000; i += 1) {
        const input = soup(r);
        const once = cleanRichText(input, list);
        assertClean(once, list, input);
        assert.equal(cleanRichText(once, list), once, `cleaning twice is not cleaning once: ${JSON.stringify(input)}`);
      }
    });

    test(`cleaning twice equals cleaning once on the ${list} list, for every listed input`, () => {
      for (const input of [...MUST_NOT_SURVIVE, ...EDITOR_SAMPLES]) {
        const once = cleanRichText(input, list);
        assert.equal(cleanRichText(once, list), once, JSON.stringify(input));
      }
    });

    test(`what the site's editor writes comes through as written on the ${list} list`, () => {
      for (const input of EDITOR_SAMPLES) {
        const out = cleanRichText(input, list);
        assert.equal(out, asWritten(input));
        assertClean(out, list, input);
      }
    });
  }

  test("a page keeps a path on this site and a fragment; an email keeps neither", () => {
    assert.equal(cleanRichText(ON_THIS_SITE, "web"), ON_THIS_SITE);
    assert.equal(
      cleanRichText(ON_THIS_SITE, "email"),
      '<p>Read <a target="_blank" rel="noopener noreferrer">the courses</a> or <a title="Questions and answers">the questions</a>.</p>',
    );
    for (const address of ["/courses", "/courses?x=1#y", "#questions"]) {
      assert.equal(linkAddressAllowed(address, "web"), true, address);
      assert.equal(linkAddressAllowed(address, "email"), false, address);
    }
    for (const address of ["https://example.org", "HTTP://example.org", "mailto:a@example.org", " https://example.org"]) {
      assert.equal(linkAddressAllowed(address, "web"), true, address);
      assert.equal(linkAddressAllowed(address, "email"), true, address);
    }
    for (const address of ["javascript:x", "data:x", "ftp://x", "//example.org", "/\\example.org", "{groupUrl}", "example.org", "?a=1"]) {
      assert.equal(linkAddressAllowed(address, "web"), false, address);
      assert.equal(linkAddressAllowed(address, "email"), false, address);
    }
  });

  test("a link to a phone number keeps its address on a page and in an email, and nothing may follow the number", () => {
    for (const address of [
      "tel:+441154960123",
      "tel:+44 115 496 0123",
      "TEL:(0115) 496-0123",
      "tel:0115.496.0123",
      "sms:+447700900123",
      "SMS:07700 900123",
    ]) {
      assert.equal(linkAddressAllowed(address, "web"), true, address);
      assert.equal(linkAddressAllowed(address, "email"), true, address);
    }
    for (const address of [
      "tel:",
      "tel:+",
      "tel:()",
      "tel:emergency",
      "tel:+44 115 496 0123;ext=2",
      "tel:+441154960123#1",
      "tel:+44\t1154960123",
      "sms:+447700900123?body=Hello",
      "sms:+447700900123,+447700900456",
      "tel://+441154960123",
    ]) {
      assert.equal(linkAddressAllowed(address, "web"), false, address);
      assert.equal(linkAddressAllowed(address, "email"), false, address);
    }
    for (const list of ["web", "email"]) {
      assert.equal(
        cleanRichText('<p><a target="_blank" rel="noopener noreferrer" href="tel:+44 115 496 0123">Call the committee</a> or <a href="sms:+447700900123">send a text</a>.</p>', list),
        '<p><a target="_blank" rel="noopener noreferrer" href="tel:+44 115 496 0123">Call the committee</a> or <a href="sms:+447700900123">send a text</a>.</p>',
        list,
      );
    }
  });

  test("a link with another scheme keeps its words and loses its address", () => {
    for (const address of ["ftp://example.org/notes.pdf", "callto:example", "xmpp:committee@example.org", "cid:part1@example.org"]) {
      for (const list of ["web", "email"]) {
        assert.equal(linkAddressAllowed(address, list), false, `${list} ${address}`);
        assert.equal(cleanRichText(`<p><a href="${address}">the notes</a></p>`, list), "<p><a>the notes</a></p>", `${list} ${address}`);
      }
    }
  });

  test("a link keeps its address and opens safely", () => {
    const one = (html) => cleanRichText(html, "web");
    assert.equal(one('<a href=" \u0001https://example.org/a ">x</a>'), '<a href="https://example.org/a">x</a>');
    assert.equal(one('<a href="/\t/example.org">x</a>'), "<a>x</a>");
    assert.equal(one('<a href="h\u0001ttps://example.org">x</a>'), "<a>x</a>");
    assert.equal(one('<a href="https://example.org" target="_blank">x</a>'), '<a href="https://example.org" target="_blank" rel="noopener noreferrer">x</a>');
    assert.equal(one('<a href="https://example.org" target="_BLANK" rel="nofollow opener">x</a>'), '<a href="https://example.org" target="_blank" rel="nofollow noopener noreferrer">x</a>');
    assert.equal(one('<a href="https://example.org" target="_self" rel="noopener">x</a>'), '<a href="https://example.org" rel="noopener">x</a>');
    assert.equal(one('<a href="javascript:x" title="Read the plan">x</a>'), '<a title="Read the plan">x</a>');
  });

  test("an ampersand in a link's address survives any number of passes unchanged", () => {
    // What the editor writes for a link whose query has two parts.
    const written = '<p><a href="https://example.org/?a=1&amp;b=2" title="R&amp;D">x</a></p>';
    let html = written;
    for (let pass = 1; pass <= 10; pass += 1) {
      html = cleanRichText(html, "web");
      assert.equal(html, written, `pass ${pass}`);
    }
    const [link] = readOutput(html).filter((tag) => tag.name === "a" && !tag.closing);
    assert.deepEqual(Object.fromEntries(link.attrs), { href: "https://example.org/?a=1&b=2", title: "R&D" });
  });

  test("an unclosed tag ends where its block ends", () => {
    for (const [input, expected] of [
      ['<p>Apply via <a href="https://example.org/apply">the form', '<p>Apply via <a href="https://example.org/apply">the form</a></p>'],
      ["<s>strike everything after", "<s>strike everything after</s>"],
      ["<b><i><u><code>", "<u><code></code></u>"],
      ["<ul><li>one<li>two", "<ul><li>one</li><li>two</li></ul>"],
    ]) {
      assert.equal(cleanRichText(input, "web"), expected, input);
      assertClean(cleanRichText(input, "email"), "email", input);
    }
  });

  test("an email keeps the inline styles of the server's own buttons, sign-offs and paragraphs, and nothing else", () => {
    const keep = [
      '<p style="margin:0 0 14px">A paragraph<br />with a break</p>',
      '<p style="margin:0;font-size:13px;color:#71717a">Sent by somebody</p>',
      '<p>A lead<br /><span style="color:#71717a">A course lead, NAISI</span></p>',
      FACILITATING_GROUP_BUTTON_HTML.replace("{groupUrl}", "https://naisi.uk/learn/g"),
      FACILITATING_GUIDE_BUTTON_HTML.replace("{guideUrl}", "https://naisi.uk/learn/guide"),
      timeQuestionHtml({ campus: "jubilee", asks: true, incubator: false, programmeUrl: "https://naisi.uk/learn/p?x=1&y=2" }),
    ];
    for (const html of keep) {
      assert.equal(cleanRichText(html, "email"), asWritten(html), html);
      assertClean(cleanRichText(html, "email"), "email", html);
    }
    assert.equal(
      cleanRichText('<p style="color: #5b6785; position: fixed; background:url(https://example.org/x)">x</p>', "email"),
      '<p style="color:#5b6785">x</p>',
    );
    assert.equal(cleanRichText('<p style="color:#5b6785">x</p>', "web"), "<p>x</p>");
  });

  test("every seeded email template's rich text comes through as written, once its addresses are filled in", () => {
    // A button's address is a token until the email is sent, when it becomes
    // a whole address on this site.
    const filled = (html) => html.replace(/href="\{[a-zA-Z][a-zA-Z0-9_]*\}"/g, 'href="https://naisi.uk/learn/x?a=1&amp;b=2"');
    let blocks = 0;
    for (const seeds of [templateDefaults, courseTemplateDefaults]) {
      for (const [id, seed] of Object.entries(seeds)) {
        for (const block of seed.blocks) {
          if (block.type !== "richText") continue;
          blocks += 1;
          assert.equal(cleanRichText(filled(block.html), "email"), asWritten(filled(block.html)), id);
        }
      }
    }
    assert.ok(blocks > 20, `only ${blocks} seeded blocks were read`);
  });
});

/** The library's own parser, the copy the sanitising library reads with. */
const requireHere = createRequire(import.meta.url);
const { Parser } = await import(pathToFileURL(createRequire(requireHere.resolve("sanitize-html")).resolve("htmlparser2")).href);

/**
 * The most elements the library's parser holds open at once while it reads a
 * block, read off its own list as it opens each one. The library spells a
 * CDATA opener differently before it parses, so that is done here too.
 */
function parserMostOpen(html) {
  let most = 0;
  const parser = new Parser(
    {
      onopentagname() {
        most = Math.max(most, parser.stack.length);
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.end(html.replaceAll("<![CDATA[", "<!&#91;CDATA["));
  return most;
}

/** The cleaner again, behind a library that counts how often it is asked. */
globalThis.__rawHtml.sanitize = requireHere("sanitize-html");
globalThis.__rawHtml.libraryCalls = 0;
const { cleanRichText: countedClean } = await createLoader({
  stubs: new Map([
    [
      "sanitize-html",
      `export default (html, options) => { ${handle}.libraryCalls += 1; return ${handle}.sanitize(html, options); };`,
    ],
  ]),
}).loadTs(join("lib", "html", "cleanRichText.ts"));

/**
 * The cleaner again, behind its own copy of the library, loaded while the
 * style parser the library reads with counted how often it was asked. The
 * library takes the parser when it loads, so the count goes with this copy
 * alone, and the parser is put back as it was straight after.
 */
const libraryPath = requireHere.resolve("sanitize-html");
const styleParser = requireHere(createRequire(libraryPath).resolve("postcss"));
const parseStyle = styleParser.parse;
const loadedLibrary = requireHere.cache[libraryPath];
globalThis.__rawHtml.styleParses = 0;
styleParser.parse = (...args) => {
  globalThis.__rawHtml.styleParses += 1;
  return parseStyle(...args);
};
delete requireHere.cache[libraryPath];
globalThis.__rawHtml.sanitizeCountingStyles = requireHere(libraryPath);
styleParser.parse = parseStyle;
if (loadedLibrary) requireHere.cache[libraryPath] = loadedLibrary;
else delete requireHere.cache[libraryPath];
const { cleanRichText: styleCountedClean } = await createLoader({
  stubs: new Map([["sanitize-html", `export default (html, options) => ${handle}.sanitizeCountingStyles(html, options);`]]),
}).loadTs(join("lib", "html", "cleanRichText.ts"));

/** Markup that keeps many elements open, or that the parser reads in one of its less usual ways. */
const OPEN_ELEMENT_SHAPES = [
  '<div title="</div>">'.repeat(30),
  "<p><div></p>".repeat(30),
  "<li>a<li>b".repeat(30),
  "<b><p></b></p>".repeat(30),
  "<script></div><div>".repeat(30),
  "<title><div></title><div>".repeat(30),
  "<textarea>&lt;/textarea&gt;<div></textarea><div>".repeat(30),
  "<style>\u001c/style><div>".repeat(30),
  "<xmp></xmp ><div>".repeat(30),
  "<iframe></iframe\t<div>".repeat(30),
  "<!--></div><div>".repeat(30),
  "<!---></div><div>".repeat(30),
  "<!-- </div> --!><div>".repeat(30),
  "<![CDATA[</div>]]><div>".repeat(30),
  "<!doctype </div>><div>".repeat(30),
  "<?x </div>?><div>".repeat(30),
  "</ div></div x><div>".repeat(30),
  '<a b"c d="x></div>"><div>'.repeat(30),
  "<p title='>'</p><div>".repeat(30),
  "<x/><y />".repeat(30),
  "<form><form></form>".repeat(30),
  "<image></image><div>".repeat(30),
  "</br><br></p>".repeat(30),
  "<svg><style><div></style></svg>".repeat(30),
  "<math><mi><div></mi></math>".repeat(30),
  "<svg><foreignObject><p></foreignObject></svg>".repeat(30),
  "<plaintext></div><div>",
  "<div".repeat(30),
  "<div>".repeat(30) + "</div".repeat(30),
];

describe("a block longer or deeper than the cleaner reads is not drawn", () => {
  const { characters: MOST, open: DEEPEST } = RICH_TEXT_BOUNDS;

  /** What the editor writes, repeated to as long a block as fits in `limit` characters. */
  const longBlock = (limit) => {
    const pieces = EDITOR_SAMPLES.filter((html) => html && asWritten(html) === html);
    let html = "";
    for (let i = 0; html.length + pieces[i % pieces.length].length <= limit; i += 1) html += pieces[i % pieces.length];
    return html;
  };
  /** Lists inside lists, with `open` elements open at the deepest point. */
  const deepBlock = (open) => {
    const levels = Math.floor((open - 2) / 2);
    const extra = open - 2 - levels * 2 === 1 ? "<blockquote>" : "";
    return `${extra}${"<ul><li>".repeat(levels)}<p><strong>deepest</strong></p>${"</li></ul>".repeat(levels)}${extra ? "</blockquote>" : ""}`;
  };

  test("the bounds are what the module says, and the helpers build what they say", () => {
    assert.deepEqual(RICH_TEXT_BOUNDS, { characters: 100_000, open: 100, images: 50, styleCharacters: 1_000 });
    assert.ok(longBlock(MOST).length > MOST - 400 && longBlock(MOST).length <= MOST);
    assert.equal(mostOpenAtOnce(deepBlock(DEEPEST)), DEEPEST);
    assert.equal(parserMostOpen(deepBlock(DEEPEST)), DEEPEST);
    assert.equal(mostOpenAtOnce(deepBlock(DEEPEST + 1)), DEEPEST + 1);
  });

  /** About `size` characters of the editor's own prose in ONE block: paragraphs with marks and links, a list, a quotation. */
  const longProse = (size) => {
    let html = "";
    for (let week = 1; html.length < size; week += 1) {
      html +=
        `<p>Week ${week} looks at how a model's goals can drift from the ones its makers meant. Read <strong>both</strong> pieces before the session and bring <em>one</em> question you could not answer yourself; the group spends the first half hour on those questions.</p>` +
        `<p>The main reading is <a target="_blank" rel="noopener noreferrer" href="https://example.org/readings/week-${week}?section=2&amp;print=1">the chapter on specification</a>, about forty minutes. If you have time, <a target="_blank" rel="noopener noreferrer" href="https://example.org/notes/${week}">the short notes</a> cover the same ground with worked examples, and <u>the second half</u> of each is optional.</p>` +
        `<ul><li><p>Before the session: the reading, and the exercise on page ${week + 3}.</p></li><li><p>In the session: discussion in pairs, then the whole group.</p></li><li><p>Afterwards: a short reflection, <s>due on Friday</s> due on Sunday.</p></li></ul>` +
        `<blockquote><p>“A system optimises what you measure, not what you meant.” Note one place where the authors disagree with it.</p></blockquote>` +
        `<p>Questions about week ${week} go to <a href="mailto:courses@example.org">the course team</a> or <a href="tel:+44 115 496 0123">the office</a>. The examples write <code>x = 1</code> for an assignment.</p>`;
    }
    return html;
  };

  test("sixty thousand characters of the editor's prose in one block come through as written on both lists", () => {
    const html = longProse(60_000);
    assert.ok(html.length >= 60_000 && html.length < 62_000, `${html.length} characters`);
    for (const list of ["web", "email"]) {
      assert.equal(cleanRichText(html, list), html, list);
      assert.equal(cleanRichText(cleanRichText(html, list), list), html, list);
    }
    assert.equal(drawnByBlockView(renderToStaticMarkup(createElement(BlockView, { blocks: [{ id: "b", type: "richText", html }] }))), html);
  });

  test("an older newsletter written in Markdown, twenty thousand characters long, is sent in full", async () => {
    let markdown = "";
    let sections = 0;
    while (markdown.length < 20_000) {
      sections += 1;
      markdown +=
        `## Update ${sections}\n\n` +
        `This is paragraph ${sections} of the update. We met on **Thursday** at 6pm, read *two* short pieces and talked about them for an hour; the notes for section ${sections} are [on the shared page](https://example.org/notes/${sections}?a=1&b=2).\n\n` +
        `- Reading for next time: chapter ${sections}\n- Bring a question\n- Tea provided\n\n` +
        `> A quotation for section ${sections}, kept as one.\n\n`;
    }
    // As the send reads a draft that has only Markdown: one rich text block, filled in for the reader.
    const blocks = bodyMarkdownToBlocks(markdown);
    assert.equal(blocks.length, 1);
    assert.ok(blocks[0].html.length > 20_000, `${blocks[0].html.length} characters as HTML`);
    const email = await render(
      NewsletterEmail({
        subject: "The term so far",
        blocks: personaliseBlocks(blocks, { preferredName: "Sam" }),
        recipientName: "Sam",
        unsubscribeUrl: "https://example.org/unsubscribe",
      }),
    );
    for (let n = 1; n <= sections; n += 1) {
      for (const words of [`Update ${n}<`, `This is paragraph ${n} of the update.`, `Reading for next time: chapter ${n}<`, `A quotation for section ${n}, kept as one.`]) {
        assert.ok(email.includes(words), `${words} is not in the email`);
      }
    }
    assert.ok(email.includes(`href="https://example.org/notes/${sections}?a=1&amp;b=2"`));
  });

  for (const list of ["web", "email"]) {
    test(`what the editor writes just under both bounds comes through as written on the ${list} list`, () => {
      for (const html of [longBlock(MOST), deepBlock(DEEPEST)]) {
        assert.equal(cleanRichText(html, list), html);
        assert.equal(cleanRichText(cleanRichText(html, list), list), html);
      }
    });

    test(`a block longer than the cleaner reads is not drawn on the ${list} list, once or twice`, () => {
      const editorCopy = longBlock(MOST);
      for (const html of [editorCopy + "x".repeat(MOST + 1 - editorCopy.length), "a".repeat(MOST + 1), "<p>x</p>".repeat(MOST)]) {
        assert.equal(html.length > MOST, true);
        assert.equal(cleanRichText(html, list), "");
        assert.equal(cleanRichText(cleanRichText(html, list), list), "");
      }
    });

    test(`a block holding more elements open than the cleaner reads is not drawn on the ${list} list, left open or closed`, () => {
      for (const html of [
        deepBlock(DEEPEST + 1),
        "<blockquote>".repeat(DEEPEST + 1),
        `${"<blockquote>".repeat(DEEPEST + 1)}text${"</blockquote>".repeat(DEEPEST + 1)}`,
        "<p>a<x><ul><li>b".repeat(Math.ceil(DEEPEST / 4) + 1),
        "<div>".repeat(DEEPEST + 1),
        `<svg>${"<p>".repeat(DEEPEST)}`,
        "<noscript></p>".repeat(DEEPEST + 1),
        `${"<div>".repeat(DEEPEST + 1)}${"</div>".repeat(DEEPEST + 1)}`,
      ]) {
        assert.ok(html.length <= MOST);
        assert.ok(mostOpenAtOnce(html) > DEEPEST, html.slice(0, 60));
        assert.equal(cleanRichText(html, list), "", html.slice(0, 60));
        assert.equal(cleanRichText(cleanRichText(html, list), list), "");
      }
    });

    test(`a block that would be written back longer than the cleaner writes is not drawn on the ${list} list`, () => {
      for (const html of [`<p>${"&".repeat(MOST / 2)}</p>`, `<p>${"<".repeat(MOST / 2)}</p>`, `<p>${"<br>".repeat(MOST / 4 - 4)}</p>`]) {
        assert.ok(html.length <= MOST);
        assert.equal(cleanRichText(html, list), "");
      }
    });
  }

  test("a block over either bound never reaches the library", () => {
    for (const html of ["a".repeat(MOST + 1), "<div>".repeat(DEEPEST + 1), deepBlock(DEEPEST + 1)]) {
      globalThis.__rawHtml.libraryCalls = 0;
      assert.equal(countedClean(html, "web"), "");
      assert.equal(globalThis.__rawHtml.libraryCalls, 0);
    }
    globalThis.__rawHtml.libraryCalls = 0;
    assert.equal(countedClean(deepBlock(DEEPEST), "web"), deepBlock(DEEPEST));
    assert.ok(globalThis.__rawHtml.libraryCalls >= 1, "the counting library is not the one the cleaner calls");
  });

  test("every seeded email template block and every editor sample is inside both bounds", () => {
    for (const seeds of [templateDefaults, courseTemplateDefaults]) {
      for (const [id, seed] of Object.entries(seeds)) {
        for (const block of seed.blocks) {
          if (block.type !== "richText") continue;
          assert.ok(block.html.length <= MOST / 4, `${id}: ${block.html.length} characters`);
          assert.ok(mostOpenAtOnce(block.html) <= DEEPEST / 4, id);
        }
      }
    }
    for (const html of EDITOR_SAMPLES) assert.ok(mostOpenAtOnce(html) <= 5, html);
  });

  test("the cleaner never counts fewer open elements than the library's parser holds", () => {
    for (const html of OPEN_ELEMENT_SHAPES) {
      assert.ok(mostOpenAtOnce(html) >= parserMostOpen(html), `${mostOpenAtOnce(html)} < ${parserMostOpen(html)}: ${JSON.stringify(html.slice(0, 80))}`);
    }
    const PIECES = [
      "<", ">", "/", "!", "?", "-", "--", "'", '"', "=", " ", "\t", "\n", "\f", "\u001c", "\u000f", "&", "&lt;", "a", "p",
      "<p>", "</p>", "<p", "</p", "<div>", "</div>", "<b>", "</b>", "<a href=", "</a>", "<li>", "<ul>", "</ul>", "<br>", "</br>",
      "<hr/>", "<img", "<script>", "</script>", "</script", "<style>", "</style>", "<title>", "</title>", "<textarea>",
      "</textarea>", "<xmp>", "</xmp>", "<iframe>", "</iframe>", "<noembed>", "</noembed>", "<noframes>", "</noframes>",
      "<plaintext>", "<noscript>", "</noscript>", "<svg>", "</svg>", "<math>", "</math>", "<foreignObject>", "<mi>", "<image>",
      "<!--", "-->", "--!>", "<!-->", "<!--->", "<!>", "<!doctype x>", "<![CDATA[", "]]>", "<?x?>", "<form>", "</form>",
      "<input>", "<table>", "<td>", "<option>", "<select>", "<h1>", "<SCRIPT>", "</SCRIPT >", "<ScRiPt/>", "title='",
      'title="', "x=y ", "<x/>",
    ];
    const r = seeded(20261227);
    for (let i = 0; i < 20_000; i += 1) {
      let html = "";
      for (let k = 1 + r.int(60); k > 0; k -= 1) html += r.pick(PIECES);
      const counted = mostOpenAtOnce(html);
      const held = parserMostOpen(html);
      assert.ok(counted >= held, `${counted} < ${held}: ${JSON.stringify(html)}`);
    }
  });
});

/** How many images the library's parser opens while it reads a block. */
function parserImages(html) {
  let images = 0;
  const parser = new Parser(
    {
      onopentag(name) {
        if (name === "img") images += 1;
      },
    },
    { decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true },
  );
  parser.end(html.replaceAll("<![CDATA[", "<!&#91;CDATA["));
  return images;
}

describe("an email keeps a style up to a length, and a block is read with up to a number of images", () => {
  const { images: MOST_IMAGES, styleCharacters: LONGEST_STYLE } = RICH_TEXT_BOUNDS;

  /** A style of exactly `length` characters, every declaration one an email keeps on a paragraph, a span and a link. */
  const colours = (length) => {
    // Declarations of 10 and 13 characters, each after the first with a `;` before it.
    for (let long = 0; long * 14 <= length + 1; long += 1) {
      const rest = length + 1 - long * 14;
      if (rest % 11 === 0) {
        return [...Array(rest / 11).fill("color:#fff"), ...Array(long).fill("color:#71717a")].join(";");
      }
    }
    throw new Error(`no style of ${length} characters`);
  };
  const ELEMENTS = [
    (style) => `<p style="${style}">Sent by the committee</p>`,
    (style) => `<p>A lead<br /><span style="${style}">A course lead, NAISI</span></p>`,
    (style) => `<p><a href="https://example.org/learn" style="${style}">Open your group</a></p>`,
  ];
  /** An image with an address and words, as an email keeps it. */
  const IMAGE = '<img src="https://example.org/a.png" alt="A photo of the room" />';
  const withImages = (count) => `<h2>The term so far</h2><p>Pictures from the sessions.</p><p>${IMAGE.repeat(count)}</p>`;

  test("the helpers build what they say", () => {
    for (const length of [LONGEST_STYLE - 1, LONGEST_STYLE, LONGEST_STYLE + 1]) assert.equal(colours(length).length, length);
    assert.equal(imagesIn(withImages(MOST_IMAGES)), MOST_IMAGES);
    assert.equal(parserImages(withImages(MOST_IMAGES)), MOST_IMAGES);
  });

  test("a style as long as an email keeps comes through as written, and a longer one is taken off with its element kept", () => {
    for (const element of ELEMENTS) {
      for (const length of [LONGEST_STYLE - 1, LONGEST_STYLE]) {
        const html = element(colours(length));
        assert.equal(cleanRichText(html, "email"), html, `${length}: ${html.slice(0, 40)}`);
      }
      const over = element(colours(LONGEST_STYLE + 1));
      assert.equal(cleanRichText(over, "email"), element("").replace(' style=""', ""), over.slice(0, 40));
      assert.equal(cleanRichText(cleanRichText(over, "email"), "email"), cleanRichText(over, "email"));
      // A page keeps no style at all.
      assert.equal(cleanRichText(element(colours(LONGEST_STYLE)), "web"), cleanRichText(element(""), "web"));
    }
  });

  test("a style longer than an email keeps never reaches the style parser", () => {
    for (const element of ELEMENTS) {
      globalThis.__rawHtml.styleParses = 0;
      assert.equal(styleCountedClean(element(colours(LONGEST_STYLE + 1)), "email"), element("").replace(' style=""', ""));
      assert.equal(styleCountedClean(element(`color:${" a".repeat(40_000)} important`), "email"), element("").replace(' style=""', ""));
      assert.equal(globalThis.__rawHtml.styleParses, 0, element("x").slice(0, 40));
      globalThis.__rawHtml.styleParses = 0;
      assert.equal(styleCountedClean(element(colours(LONGEST_STYLE)), "email"), element(colours(LONGEST_STYLE)));
      assert.ok(globalThis.__rawHtml.styleParses >= 1, "the counting parser is not the one the library reads with");
    }
  });

  for (const list of ["web", "email"]) {
    test(`a block with as many images as the cleaner reads is read on the ${list} list, and one with more is not drawn`, () => {
      const most = withImages(MOST_IMAGES);
      const drawn = cleanRichText(most, list);
      // A page keeps no heading inside rich text and no image, and keeps the words.
      assert.equal(drawn, list === "email" ? most : "The term so far<p>Pictures from the sessions.</p><p></p>");
      assert.equal(cleanRichText(drawn, list), drawn);
      for (const html of [
        withImages(MOST_IMAGES + 1),
        `<p>${"<img>".repeat(MOST_IMAGES + 1)}</p>`,
        `<p>${"<IMG SRC=x>".repeat(MOST_IMAGES)}<image></p>`,
        `<svg></svg><p>${"<img>".repeat(MOST_IMAGES + 1)}</p>`,
      ]) {
        assert.ok(imagesIn(html) > MOST_IMAGES, html.slice(0, 60));
        assert.equal(cleanRichText(html, list), "", html.slice(0, 60));
        assert.equal(cleanRichText(cleanRichText(html, list), list), "");
      }
    });
  }

  test("a block with more images than the cleaner reads never reaches the library", () => {
    globalThis.__rawHtml.libraryCalls = 0;
    assert.equal(countedClean(withImages(MOST_IMAGES + 1), "email"), "");
    assert.equal(globalThis.__rawHtml.libraryCalls, 0);
    assert.equal(countedClean(withImages(MOST_IMAGES), "email"), withImages(MOST_IMAGES));
    assert.ok(globalThis.__rawHtml.libraryCalls >= 1, "the counting library is not the one the cleaner calls");
  });

  test("every seeded email template block and the server's own buttons are far inside the image and style bounds", () => {
    const written = [
      FACILITATING_GROUP_BUTTON_HTML,
      FACILITATING_GUIDE_BUTTON_HTML,
      timeQuestionHtml({ campus: "jubilee", asks: true, incubator: false, programmeUrl: "https://naisi.uk/learn/p" }),
      timeQuestionHtml({ campus: null, asks: true, incubator: true, programmeUrl: "https://naisi.uk/learn/p" }),
    ];
    for (const seeds of [templateDefaults, courseTemplateDefaults]) {
      for (const seed of Object.values(seeds)) for (const block of seed.blocks) if (block.type === "richText") written.push(block.html);
    }
    let styles = 0;
    for (const html of written) {
      assert.ok(imagesIn(html) <= MOST_IMAGES / 10, html.slice(0, 60));
      for (const [, style] of html.matchAll(/ style="([^"]*)"/g)) {
        styles += 1;
        assert.ok(style.length <= LONGEST_STYLE / 4, `${style.length} characters: ${style}`);
      }
    }
    assert.ok(styles > 5, `only ${styles} styles were read`);
  });

  test("the cleaner never counts fewer images than the library's parser opens", () => {
    for (const html of OPEN_ELEMENT_SHAPES) {
      assert.ok(imagesIn(html) >= parserImages(html), JSON.stringify(html.slice(0, 80)));
    }
    const PIECES = [
      "<", ">", "/", "!", "-", "--", "'", '"', "=", " ", "\t", "\n", "\f", "\u001c", "&", "a", "p", "<p>", "</p>", "<b>", "</b>",
      "<img", "<img>", "<IMG src=x>", "<Img/>", "<image>", "<IMAGE ", "<imgx>", "<i mg>", "</img>", "<img\u0000>", "<script>",
      "</script>", "<style>", "</style>", "<title>", "</title>", "<textarea>", "</textarea>", "<xmp>", "</xmp>", "<iframe>",
      "</iframe>", "<noscript>", "</noscript>", "<plaintext>", "<svg>", "</svg>", "<math>", "</math>", "<foreignObject>",
      "<!--", "-->", "--!>", "<!-->", "<!>", "<![CDATA[", "]]>", "<?x?>", "title='", 'title="', "x=y ",
    ];
    const r = seeded(20261228);
    for (let i = 0; i < 20_000; i += 1) {
      let html = "";
      for (let k = 1 + r.int(60); k > 0; k -= 1) html += r.pick(PIECES);
      const counted = imagesIn(html);
      const opened = parserImages(html);
      assert.ok(counted >= opened, `${counted} < ${opened}: ${JSON.stringify(html)}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. Through the real components
// ---------------------------------------------------------------------------

/** The markup inside the one rich text block BlockView drew. */
function drawnByBlockView(html) {
  const head = '<div class="wrap"><div class="richText">';
  const foot = "</div></div>";
  assert.ok(html.startsWith(head) && html.endsWith(foot), html);
  return html.slice(head.length, -foot.length);
}

describe("the shared components draw only what the cleaner keeps", () => {
  test("BlockView draws the editor's own copy as it was drawn before, and nothing off the page list", () => {
    for (const html of EDITOR_SAMPLES) {
      const drawn = renderToStaticMarkup(createElement(BlockView, { blocks: [{ id: "b", type: "richText", html }] }));
      assert.equal(drawn, `<div class="wrap"><div class="richText">${asWritten(html)}</div></div>`);
    }
    for (const html of MUST_NOT_SURVIVE) {
      const drawn = renderToStaticMarkup(createElement(BlockView, { blocks: [{ id: "b", type: "richText", html }] }));
      assert.equal(drawnByBlockView(drawn), cleanRichText(html, "web"), html);
    }
  });

  test("a block that never closes its tags does not reach the block after it", () => {
    const drawn = renderToStaticMarkup(
      createElement(BlockView, {
        blocks: [
          { id: "a", type: "richText", html: '<p>Apply via <a href="https://example.org/apply">the form' },
          { id: "b", type: "heading", level: 2, text: "Next" },
        ],
      }),
    );
    assert.equal(
      drawn,
      '<div class="wrap"><div class="richText"><p>Apply via <a href="https://example.org/apply">the form</a></p></div><h2 class="h2">Next</h2></div>',
    );
  });

  test("BlockRenderer draws an email's rich text through the email list", () => {
    for (const html of [...MUST_NOT_SURVIVE, ...EDITOR_SAMPLES, FACILITATING_GROUP_BUTTON_HTML]) {
      const drawn = renderToStaticMarkup(createElement(BlockRenderer, { block: { id: "b", type: "richText", html } }));
      const inner = drawn.match(/<div style="[^"]*">([\s\S]*)<\/div><\/td>/)?.[1];
      assert.equal(inner, cleanRichText(html, "email"), html);
    }
  });
});

// ---------------------------------------------------------------------------
// 5. A name in an email
// ---------------------------------------------------------------------------

describe("a name put into an email's rich text is written as text", () => {
  const NAME = `<b>Ann</b> & "Bo" O'Neil`;

  test("a token's value in a rich text block is escaped, and reads as typed once drawn", () => {
    const [richText, heading] = personaliseBlocks(
      [
        { id: "r", type: "richText", html: '<p>Hi {preferredName}, <a href="{groupUrl}">open your group</a>.</p>' },
        { id: "h", type: "heading", level: 2, text: "Welcome, {preferredName}" },
      ],
      { preferredName: NAME, groupUrl: "https://naisi.uk/learn/g?a=1&b=2" },
    );
    assert.equal(
      richText.html,
      '<p>Hi &lt;b&gt;Ann&lt;/b&gt; &amp; &quot;Bo&quot; O&#39;Neil, <a href="https://naisi.uk/learn/g?a=1&amp;b=2">open your group</a>.</p>',
    );
    // A heading is drawn as text by the component, so its value goes in as typed.
    assert.equal(heading.text, `Welcome, ${NAME}`);

    const drawn = renderToStaticMarkup(createElement(BlockRenderer, { block: richText }));
    assert.ok(drawn.includes("Hi &lt;b&gt;Ann&lt;/b&gt; &amp; &quot;Bo&quot; O&#x27;Neil,") || drawn.includes(`Hi &lt;b&gt;Ann&lt;/b&gt; &amp; "Bo" O'Neil,`), drawn);
    assert.doesNotMatch(drawn, /<b>Ann/);
    const [link] = readOutput(cleanRichText(richText.html, "email")).filter((tag) => tag.name === "a" && !tag.closing);
    assert.equal(Object.fromEntries(link.attrs).href, "https://naisi.uk/learn/g?a=1&b=2");
  });

  test("a token with no value stays as the token", () => {
    const [block] = personaliseBlocks([{ id: "r", type: "richText", html: "<p>{cohortLabel}</p>" }], {});
    assert.equal(block.html, "<p>{cohortLabel}</p>");
  });
});

// ---------------------------------------------------------------------------
// 6. The public course page
// ---------------------------------------------------------------------------

const { default: PublicCoursePage } = await loadTs(join("app", "(public)", "courses", "[courseId]", "page.tsx"));
const { normalizeCourse } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCoursePage, toPublicCoursePage } = await loadTs(join("lib", "firestore", "coursePages.ts"));

const COURSE = "technical-ai-safety__c0urse01";

/** A course's Introduction as stored, with copy around markup no page may draw. */
const INTRODUCTION_WITH_MARKUP = [
  { id: "b1", type: "richText", html: "<p>Six weeks of reading and discussion.</p><script>document.title = 'x'</script>" },
  { id: "b2", type: "richText", html: '<p onclick="document.title = 1">One session a week.</p><img src="x" onerror="document.title = 2">' },
  { id: "b3", type: "richText", html: '<p><a href="javascript:document.title = 3">Read the plan</a> before you apply.</p>' },
  { id: "b4", type: "richText", html: '<p>Bring a question.</p><iframe src="https://example.org/frame"></iframe>' },
  { id: "b5", type: "richText", html: '<svg onload="document.title = 4"><circle r="1"></circle></svg><p>No prerequisites.</p>' },
  { id: "b6", type: "richText", html: '<p>Read <a href="https://example.org/apply">the guide' },
];

async function drawCoursePage({ introduction, pitch = [] }) {
  globalThis.__rawHtml.course = {
    course: normalizeCourse(COURSE, { title: "Technical AI Safety", status: "published", summaryBlocks: introduction }),
    showcaseRun: null,
    weeks: [],
  };
  globalThis.__rawHtml.page = toPublicCoursePage(normalizeCoursePage(COURSE, { pitchBlocks: pitch }));
  return renderToStaticMarkup(await PublicCoursePage({ params: Promise.resolve({ courseId: COURSE }) }));
}

/** The pitch of a drawn page: from its first rich text block to the end of its section. */
function pitchOf(html) {
  const start = html.indexOf('<div class="wrap"><div class="richText">');
  assert.ok(start >= 0, "the page drew no pitch");
  return html.slice(start, html.indexOf("</section>", start));
}

describe("the public course page draws a course's Introduction only cleaned", () => {
  beforeEach(() => {
    globalThis.__rawHtml.db = makeDb({});
    globalThis.__rawHtml.term = { stage: "none", label: "", programmes: [] };
  });

  test("a script, a handler, a javascript: address, a frame and an unclosed link do not reach the page", async () => {
    const html = await drawCoursePage({ introduction: INTRODUCTION_WITH_MARKUP });
    const pitch = pitchOf(html);
    for (const forbidden of [/<script/i, /\son[a-z]+\s*=/i, /javascript:/i, /<iframe/i]) {
      assert.doesNotMatch(html, forbidden, `${forbidden} reached the page`);
    }
    for (const forbidden of [/<svg/i, /<img/i, /<circle/i]) {
      assert.doesNotMatch(pitch, forbidden, `${forbidden} reached the pitch`);
    }
    for (const copy of ["Six weeks of reading and discussion.", "One session a week.", "Read the plan", "Bring a question.", "No prerequisites."]) {
      assert.ok(pitch.includes(copy), `${copy} is missing from the pitch`);
    }
    assert.ok(pitch.includes('<p>Read <a href="https://example.org/apply">the guide</a></p></div>'), pitch);
  });

  test("what the editor writes in an Introduction is drawn as written", async () => {
    const written = EDITOR_SAMPLES.filter(Boolean).map((html, i) => ({ id: `b${i}`, type: "richText", html }));
    const pitch = pitchOf(await drawCoursePage({ introduction: written }));
    for (const { html } of written) assert.ok(pitch.includes(asWritten(html)), html);
  });

  test("a course with a pitch draws its pitch, and not its Introduction", async () => {
    const pitch = pitchOf(
      await drawCoursePage({
        introduction: [{ id: "b1", type: "richText", html: "<p>The introduction.</p>" }],
        pitch: [{ id: "p1", type: "richText", html: "<p>The pitch.</p><script>x</script>" }],
      }),
    );
    assert.ok(pitch.includes("<p>The pitch.</p>"));
    assert.equal(pitch.includes("The introduction."), false);
    assert.equal(pitch.includes("<script"), false);
  });
});

// ---------------------------------------------------------------------------
// 7. The newsletter preview
// ---------------------------------------------------------------------------

const { POST: previewNewsletter } = await loadTs(join("app", "api", "newsletter", "preview", "route.ts"));
const { EMAIL_PREVIEW_HEADERS } = await loadTs(join("lib", "html", "emailPreviewHeaders.ts"));

const DRAFTER = { uid: "drafter-1", role: "member", permissions: { draftNewsletter: true } };

async function preview(body, actor = DRAFTER) {
  globalThis.__rawHtml.actor = actor;
  const response = await previewNewsletter(
    new Request("http://localhost/api/newsletter/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { response, text: await response.text() };
}

describe("the newsletter preview is a cleaned email in a sandboxed document", () => {
  test("a draft's markup that is not on the email list does not reach the answer", async () => {
    const { response, text } = await preview({
      subject: "October news",
      previewName: "Ann",
      blocks: [
        { id: "a", type: "richText", html: "<p>Our first social is on Friday.</p><script>document.title = 1</script>" },
        { id: "b", type: "richText", html: '<p><a href="javascript:x" onmouseover="x">Read more</a></p><img src=x onerror=x>' },
        { id: "c", type: "richText", html: '<p>See <a target="_blank" rel="noopener noreferrer" href="https://example.org/?a=1&amp;b=2">the plan</a>.</p>' },
      ],
    });
    assert.equal(response.status, 200);
    assert.doesNotMatch(text, /<script|onmouseover|onerror|javascript:/i);
    for (const copy of ["Our first social is on Friday.", "Read more", '<a target="_blank" rel="noopener noreferrer" href="https://example.org/?a=1&amp;b=2">the plan</a>']) {
      assert.ok(text.includes(copy), copy);
    }
  });

  test("the answer carries headers that run no script and load nothing but images and inline styles", async () => {
    const { response } = await preview({ subject: "S", blocks: [] });
    const policy = response.headers.get("content-security-policy");
    assert.match(policy, /(?:^|;)\s*sandbox\s*(?:;|$)/);
    assert.match(policy, /default-src 'none'/);
    assert.doesNotMatch(policy, /script-src|allow-scripts|unsafe-eval/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(response.headers.get("content-type"), /^text\/html;\s*charset=utf-8$/i);
    assert.deepEqual(
      Object.fromEntries(Object.keys(EMAIL_PREVIEW_HEADERS).map((k) => [k, response.headers.get(k)])),
      EMAIL_PREVIEW_HEADERS,
    );
  });

  test("somebody who cannot draft or approve a newsletter is refused", async () => {
    const { response } = await preview({ subject: "S", blocks: [] }, { uid: "m", role: "member", permissions: {} });
    assert.equal(response.status, 403);
  });

  test("the editor's full-size preview is its own sandboxed frame, not a document of its own", () => {
    const code = stripSource(readFileSync(join(SRC, "features", "newsletter", "DraftEditor.tsx"), "utf8"), { keepStrings: true });
    assert.match(code, /<Modal[\s\S]*?<EmailPreview subject=\{subject\} blocks=\{blocks\} previewName=\{previewName\} \/>[\s\S]*?<\/Modal>/);
    assert.doesNotMatch(code, /createObjectURL|window\.open|new Blob/);
  });
});

const { POST: previewCourseEmail } = await loadTs(join("app", "api", "admin", "course-emails", "preview", "route.ts"));
const { POST: previewApplicationEmail } = await loadTs(join("app", "api", "admin", "application-emails", "preview", "route.ts"));
const { EMAIL_PREVIEW_BODY_MOST_BYTES, EMAIL_PREVIEW_TOO_BIG } = await loadTs(join("lib", "html", "emailPreviewBody.ts"));

const ADMIN = { uid: "admin-1", role: "admin", permissions: {} };
const PREVIEW_ROUTES = [
  { name: "the newsletter preview", POST: previewNewsletter, actor: DRAFTER, path: "/api/newsletter/preview" },
  { name: "the course email preview", POST: previewCourseEmail, actor: ADMIN, path: "/api/admin/course-emails/preview" },
  { name: "the application email preview", POST: previewApplicationEmail, actor: ADMIN, path: "/api/admin/application-emails/preview" },
];

/** A request body handed over a piece at a time, with no length given, that says how much of it was taken. */
function piecemeal(totalBytes, pieceBytes = 65_536) {
  const piece = new TextEncoder().encode(" ".repeat(pieceBytes));
  let taken = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (taken >= totalBytes) return controller.close();
      taken += piece.byteLength;
      controller.enqueue(piece);
    },
  });
  return { stream, taken: () => taken };
}

describe("a preview request longer than one stored document is refused before it is read", () => {
  for (const route of PREVIEW_ROUTES) {
    const send = async (init) => {
      globalThis.__rawHtml.actor = route.actor;
      const response = await route.POST(new Request(`http://localhost${route.path}`, { method: "POST", ...init }));
      return { status: response.status, text: await response.text() };
    };

    test(`${route.name}: a body that says it is longer is refused with 413 and the words for it`, async () => {
      const { status, text } = await send({
        headers: { "content-type": "application/json", "content-length": String(EMAIL_PREVIEW_BODY_MOST_BYTES + 1) },
        body: JSON.stringify({ subject: "S", blocks: [] }),
      });
      assert.equal(status, 413);
      assert.deepEqual(JSON.parse(text), { error: EMAIL_PREVIEW_TOO_BIG });
    });

    test(`${route.name}: a body with no length given is read no further than the limit`, async () => {
      const body = piecemeal(EMAIL_PREVIEW_BODY_MOST_BYTES * 4);
      const { status } = await send({ headers: { "content-type": "application/json" }, body: body.stream, duplex: "half" });
      assert.equal(status, 413);
      assert.ok(body.taken() <= EMAIL_PREVIEW_BODY_MOST_BYTES + 2 * 65_536, `${body.taken()} bytes were taken`);
    });

    test(`${route.name}: a body just inside the limit is read, and one that is not a JSON object is refused as before`, async () => {
      const filler = " ".repeat(EMAIL_PREVIEW_BODY_MOST_BYTES - 200);
      const inside = await send({ headers: { "content-type": "application/json" }, body: `{"subject":"S","blocks":[]}${filler}` });
      assert.equal(inside.status, 200);
      for (const body of ["[]", "null", "not json"]) {
        const { status, text } = await send({ headers: { "content-type": "application/json" }, body });
        assert.equal(status, 400, body);
        assert.deepEqual(JSON.parse(text), { error: "Invalid JSON body" });
      }
    });
  }

  test("the limit is one stored document", () => {
    assert.equal(EMAIL_PREVIEW_BODY_MOST_BYTES, 1024 * 1024);
  });
});

// ---------------------------------------------------------------------------
// 8. A part too long to draw
// ---------------------------------------------------------------------------

const { richTextProblem } = await loadTs(join("lib", "html", "cleanRichText.ts"));
const { PART_TOO_LONG_TO_SHOW } = await loadTs(join("lib", "html", "richTextSave.ts"));
const { sanitizeCoursePageBlocks } = await loadTs(join("lib", "firestore", "coursePages.ts"));
const { default: ApplicationEmail } = await loadTs(join("emails", "ApplicationEmail.tsx"));

/**
 * `BlockView` again, with who is signed in set by the suite: the provider the
 * root layout mounts, as the browser has it once it knows. The loader above
 * has the real provider, which knows nobody, as a page's server does.
 */
const { loadTs: loadSignedIn } = createLoader({
  stubs: new Map([
    ["@/auth/AuthProvider", `export function useAuth() { return ${handle}.auth; }`],
    ...stylesheets().map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const { default: SignedInBlockView } = await loadSignedIn(join("features", "events", "BlockView.tsx"));

/** A word no other copy here holds, to find a block's text by. */
const MARK = "Kestrel";
const CAP = RICH_TEXT_BOUNDS.characters;
/** Paragraphs of the marked word, `length` characters in all. */
const markedOfLength = (length) => {
  const open = "<p>";
  const close = "</p>";
  const words = `${MARK} `.repeat(Math.ceil(length / (MARK.length + 1)));
  return `${open}${words.slice(0, length - open.length - close.length)}${close}`;
};
/** Each way a block can be too much to draw. */
const TOO_MUCH = {
  "too long": markedOfLength(CAP + 1),
  "nested too deeply": `${"<blockquote>".repeat(RICH_TEXT_BOUNDS.open + 1)}${MARK}${"</blockquote>".repeat(RICH_TEXT_BOUNDS.open + 1)}`,
  "holding too many pictures": `<p>${MARK}</p>${'<img src="https://example.org/a.png" alt="">'.repeat(RICH_TEXT_BOUNDS.images + 1)}`,
};

/** Who might be reading, and whether they are staff. */
const READERS = [
  ["somebody signed out", { role: null, permissions: {} }, false],
  ["a member", { role: "member", permissions: {} }, false],
  ["a member waiting to be approved", { role: "pending", permissions: {} }, false],
  ["a member who may circulate worksheets", { role: "member", permissions: { circulateWorksheet: true } }, false],
  ["a member who may draft events", { role: "member", permissions: { draftEvent: true } }, true],
  ["a member who may approve events", { role: "member", permissions: { approveEvent: true } }, true],
  ["a member who may draft newsletters", { role: "member", permissions: { draftNewsletter: true } }, true],
  ["a member who may approve newsletters", { role: "member", permissions: { approveNewsletter: true } }, true],
  ["a member who may draft courses", { role: "member", permissions: { draftCourse: true } }, true],
  ["a member who may approve courses", { role: "member", permissions: { approveCourse: true } }, true],
  ["a committee member", { role: "committee", permissions: {} }, true],
  ["an admin", { role: "admin", permissions: {} }, true],
];

const drawnFor = (reader, blocks) => {
  globalThis.__rawHtml.auth = reader;
  return renderToStaticMarkup(createElement(SignedInBlockView, { blocks }));
};

describe("a stored part too long to draw is a quiet line for staff and nothing for anybody else", () => {
  for (const [why, html] of Object.entries(TOO_MUCH)) {
    test(`a block ${why}: the cleaner draws nothing, and says why`, () => {
      assert.equal(cleanRichText(html, "web"), "");
      assert.notEqual(richTextProblem(html, "web"), null);
    });

    for (const [who, reader, staff] of READERS) {
      test(`a block ${why}, drawn for ${who}: ${staff ? "the line" : "nothing"}, and none of the block`, () => {
        const drawn = drawnFor(reader, [
          { id: "a", type: "richText", html: "<p>Before it.</p>" },
          { id: "b", type: "richText", html },
          { id: "c", type: "richText", html: "<p>After it.</p>" },
        ]);
        assert.equal(drawn.includes(MARK), false, "the block's own words were drawn");
        assert.equal(drawn.includes(PART_TOO_LONG_TO_SHOW), staff);
        assert.ok(drawn.includes("<p>Before it.</p>") && drawn.includes("<p>After it.</p>"), "the other blocks are drawn as before");
      });
    }
  }

  test("the line is the owner's words, exactly, and is the same for every such block", () => {
    assert.equal(PART_TOO_LONG_TO_SHOW, "This part is too long to show. Edit it to split it up.");
    const admin = READERS.find(([who]) => who === "an admin")[1];
    const lines = Object.values(TOO_MUCH).map((html) => drawnFor(admin, [{ id: "b", type: "richText", html }]));
    assert.equal(new Set(lines).size, 1);
    assert.equal(lines[0], `<div class="wrap"><p class="note">${PART_TOO_LONG_TO_SHOW}</p></div>`);
  });

  test("a block exactly as long as the site draws is drawn for everybody, and staff see no line", () => {
    const html = markedOfLength(CAP);
    assert.equal(html.length, CAP);
    for (const [who, reader] of READERS) {
      const drawn = drawnFor(reader, [{ id: "b", type: "richText", html }]);
      assert.ok(drawn.includes(MARK), who);
      assert.equal(drawn.includes(PART_TOO_LONG_TO_SHOW), false, who);
    }
  });

  test("a block the cleaner draws nothing of for another reason is not called too long", () => {
    for (const html of ["", "<script>x</script>", "<p></p>"]) {
      const drawn = drawnFor({ role: "admin", permissions: {} }, [{ id: "b", type: "richText", html }]);
      assert.equal(drawn.includes(PART_TOO_LONG_TO_SHOW), false, html);
    }
  });

  test("the line is drawn by a component handed nothing of the block", () => {
    const code = stripSource(readFileSync(join(SRC, "features", "events", "BlockView.tsx"), "utf8"), { keepStrings: true });
    assert.match(code, /if \(tooLong\) return <PartTooLongNote \/>;/);
    assert.equal([...code.matchAll(/<PartTooLongNote\b/g)].length, 1);
    const note = stripSource(readFileSync(join(SRC, "components", "blocks", "PartTooLongNote.tsx"), "utf8"), { keepStrings: true });
    assert.match(note, /^\s*"use client";/);
    assert.match(note, /export default function PartTooLongNote\(\) \{/);
  });

  test("the provider the line reads who is signed in from wraps every page", () => {
    const layout = stripSource(readFileSync(join(SRC, "app", "layout.tsx"), "utf8"));
    assert.match(layout, /<AuthProvider>[\s\S]*\{children\}[\s\S]*<\/AuthProvider>/);
  });
});

describe("the public course page holds none of a part too long to draw, and none of the line", () => {
  beforeEach(() => {
    globalThis.__rawHtml.db = makeDb({});
    globalThis.__rawHtml.term = { stage: "none", label: "", programmes: [] };
  });

  for (const [why, html] of Object.entries(TOO_MUCH)) {
    test(`a pitch block ${why}`, async () => {
      const page = await drawCoursePage({
        introduction: [],
        pitch: [
          { id: "p1", type: "richText", html: "<p>The pitch.</p>" },
          { id: "p2", type: "richText", html },
        ],
      });
      assert.ok(page.includes("<p>The pitch.</p>"));
      assert.equal(page.includes(MARK), false);
      assert.equal(page.includes(PART_TOO_LONG_TO_SHOW), false);
    });

    test(`an Introduction block ${why}, drawn in place of a pitch`, async () => {
      const page = await drawCoursePage({
        introduction: [
          { id: "b1", type: "richText", html: "<p>The introduction.</p>" },
          { id: "b2", type: "richText", html },
        ],
      });
      assert.ok(page.includes("<p>The introduction.</p>"));
      assert.equal(page.includes(MARK), false);
      assert.equal(page.includes(PART_TOO_LONG_TO_SHOW), false);
    });
  }

  test("the page's blocks keep such a part as stored, so the draw can tell staff, and clean every other", () => {
    const tooLong = TOO_MUCH["too long"];
    const kept = sanitizeCoursePageBlocks([
      { id: "a", type: "richText", html: "<p>Kept<script>x</script></p>" },
      { id: "b", type: "richText", html: tooLong },
    ]);
    assert.deepEqual(kept, [
      { id: "a", type: "richText", html: "<p>Kept</p>" },
      { id: "b", type: "richText", html: tooLong },
    ]);
    const admin = { role: "admin", permissions: {} };
    assert.equal(drawnFor(admin, kept), `<div class="wrap"><div class="richText"><p>Kept</p></div><p class="note">${PART_TOO_LONG_TO_SHOW}</p></div>`);
  });
});

/** A preview route's answer for one body, as `actor`. */
async function previewOf(route, body) {
  globalThis.__rawHtml.actor = route.actor;
  const response = await route.POST(
    new Request(`http://localhost${route.path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, text: await response.text() };
}

describe("an email preview says a part is too long to show, and a real send draws nothing of it", () => {
  for (const route of PREVIEW_ROUTES) {
    for (const [why, html] of Object.entries(TOO_MUCH)) {
      test(`${route.name}: a block ${why} is the line, and the blocks around it are drawn`, async () => {
        const { status, text } = await previewOf(route, {
          subject: "October news",
          blocks: [
            { id: "a", type: "richText", html: "<p>Before it.</p>" },
            { id: "b", type: "richText", html },
            { id: "c", type: "richText", html: "<p>After it.</p>" },
          ],
        });
        assert.equal(status, 200);
        assert.equal(text.includes(MARK), false);
        assert.equal(text.split(PART_TOO_LONG_TO_SHOW).length - 1, 1);
        assert.ok(text.includes("<p>Before it.</p>") && text.includes("<p>After it.</p>"));
      });
    }

    test(`${route.name}: a block inside every bound is drawn as before, with no line`, async () => {
      const { text } = await previewOf(route, { subject: "S", blocks: [{ id: "b", type: "richText", html: markedOfLength(CAP) }] });
      assert.ok(text.includes(MARK));
      assert.equal(text.includes(PART_TOO_LONG_TO_SHOW), false);
    });
  }

  test("the course email preview says so through each email's own composer too", async () => {
    const route = PREVIEW_ROUTES.find((r) => r.path.includes("course-emails"));
    for (const templateId of ["course-allocated", "course-facilitating", "course-allocated-incubator"]) {
      const { status, text } = await previewOf(route, {
        templateId,
        subject: "Your place",
        blocks: [
          { id: "a", type: "richText", html: "<p>Hi {firstName},</p>" },
          { id: "b", type: "richText", html: TOO_MUCH["too long"] },
        ],
      });
      assert.equal(status, 200, templateId);
      assert.equal(text.includes(MARK), false, templateId);
      assert.ok(text.includes(PART_TOO_LONG_TO_SHOW), templateId);
    }
  });

  test("a real send's email holds neither the part nor the line", async () => {
    const blocks = [
      { id: "a", type: "richText", html: "<p>Before it.</p>" },
      ...Object.values(TOO_MUCH).map((html, i) => ({ id: `b${i}`, type: "richText", html })),
    ];
    for (const html of [
      await render(NewsletterEmail({ subject: "S", blocks, recipientName: "Ann", unsubscribeUrl: "https://example.org/u", preheader: "S" })),
      await render(ApplicationEmail({ subject: "S", blocks, preheader: "S" })),
    ]) {
      assert.ok(html.includes("<p>Before it.</p>"));
      assert.equal(html.includes(MARK), false);
      assert.equal(html.includes(PART_TOO_LONG_TO_SHOW), false);
    }
  });
});
