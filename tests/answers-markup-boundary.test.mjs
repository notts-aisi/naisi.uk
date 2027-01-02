/**
 * An applicant's answer is never drawn as HTML or as maths, and the one place
 * that does set HTML is a question's maths, from KaTeX, on the server.
 *
 * Run with `npm test` (Node's built-in runner, no dependencies).
 *
 * Two renderers sit side by side in `src/lib/answers` and
 * `src/components/answers`:
 *
 *  - the ANSWER RENDERER (`answerText.ts`, `AnswerText.tsx`), which draws an
 *    applicant's answer as text nodes with bullets and bold;
 *  - the MATHS RENDERER (`questionMaths.ts`, which runs KaTeX on the server,
 *    and `QuestionText.tsx`, which draws its output), for the text of a
 *    question an admin wrote.
 *
 * What keeps them apart, each held here:
 *
 *  1. ONE FILE SETS HTML. Every file under the two folders is read, whatever
 *     its kind (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`; a stylesheet is
 *     the only other kind allowed there). `QuestionText.tsx` is the only one
 *     that sets markup from a string, it does so once, from a maths segment's
 *     `html`, and the top of the file says so. Markup set from a string is
 *     looked for by the compiler's parser, in code only, under every name it
 *     goes by, however the name is written: a property (`.innerHTML`), a key
 *     in brackets or in an object (`node["innerHTML"]`, `{ innerHTML }`,
 *     `{ ["dangerouslySetInnerHTML"]: … }`), an attribute's name handed as a
 *     string (`setAttribute("srcdoc", …)`), or a call (`insertAdjacentHTML`,
 *     `createContextualFragment`, `DOMParser`, `document.write`).
 *  2. A SEGMENT'S HTML IS KATEX'S. `RenderedMaths` is made only in the maths
 *     module. In every file that deals in segments (it names `QuestionSegment`,
 *     `RenderedMaths`, `QuestionText` or the maths module, or writes
 *     `kind: "maths"`), nothing is cast to `never`, `any` or `unknown`, no
 *     cast is cast again, and no `html` is handed a cast at all.
 *  3. KATEX IS THE MATHS MODULE'S ALONE. Across `src`, only `questionMaths.ts`
 *     imports `katex`, and its first line is `import "server-only"` (so
 *     `tests/client-server-boundary.test.mjs` keeps it out of every browser
 *     bundle).
 *  4. EVERY READER OF THE MATHS MODULE IS LISTED. `MATHS_READERS` names every
 *     file under `src`, `scripts` and `tests` that reaches `questionMaths.ts` in
 *     any form (an import, a type import, a re-export, `require`, `import()`),
 *     each with what text it hands `questionSegments`, both ways: a reader
 *     not on the list fails, and so does an entry that no longer reads it. No
 *     reader under `src` exports a name it took from the module, and none
 *     reaches the answer renderer.
 *  5. THE ANSWER RENDERER NEVER REACHES MATHS, AND NEITHER DOES ITS USER.
 *     Everything the two answer files import, however deep, is walked, and so
 *     is everything each file that imports them imports: none of it is the
 *     maths module or `katex`. So a helper that wraps `questionSegments` cannot
 *     sit beside the answer renderer either. A screen that shows a question
 *     with maths and an answer beneath it makes the segments where the answer
 *     renderer is not imported (a server page, say) and hands them down.
 *     Nothing re-exports the answer renderer, so every user names it.
 *
 * Each check is a function, run over the real tree and, so a check that has
 * quietly stopped looking fails rather than passes, over sources made up to
 * break it.
 *
 * What it cannot see: a name built at run time (`"inner" + "HTML"`), and
 * segments that arrive as parsed JSON, which need no cast to look like
 * segments. Segments travel from the server to a component as props.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const rel = (file) => relative(REPO_ROOT, file).split(sep).join("/");
const read = (file) => readFileSync(join(REPO_ROOT, file), "utf8");

/** The folders the two renderers live in. */
const FOLDERS = ["src/lib/answers", "src/components/answers"];

/** The one file under them that sets HTML, and why it may. */
const SETS_HTML = {
  file: "src/components/answers/QuestionText.tsx",
  why: "a maths segment of a question's text: KaTeX's MathML, rendered on the server from text an admin wrote, with trust off",
};

const MATHS_MODULE = "src/lib/answers/questionMaths.ts";
const MATHS_PACKAGE = "katex";
const ANSWER_RENDERER = ["src/lib/answers/answerText.ts", "src/components/answers/AnswerText.tsx"];

/**
 * Every file that reaches the maths module, and what text it hands
 * `questionSegments`. Under `src` a reader is any file with a module reference
 * that resolves to the module; under `scripts` and `tests`, any file that
 * names it.
 *
 * The pages and routes that show a question's maths join this list as they
 * are built, each with the text it hands over: the form builder's preview of
 * a question, which renders as an admin types, is a route added by the
 * package that builds the form builder.
 */
const MATHS_READERS = new Map([
  [
    "src/app/api/admissions/forms/[roundId]/question-preview/route.ts",
    "a decider's route: hands questionSegments the question text the form builder posted, which a decider wrote and the route read through parsePreview",
  ],
  [
    "src/lib/applications/intakes/formLoad.ts",
    "hands questionSegments each stored question's text, which a decider wrote, so the builder's first draw of a question is made on the server",
  ],
  [
    "src/lib/applications/intakes/review/project.ts",
    "hands questionSegments each stored question's text, which a decider wrote, so a review screen's questions are drawn from segments the server made; the applicants' answers beside them are drawn by the answer renderer from a separate component",
  ],
  [
    "src/lib/applications/intakes/apply/view.ts",
    "hands questionSegments each stored question's text, which a decider wrote, so the apply screen's questions are drawn from segments the server made and maths never renders in a browser",
  ],
  [
    "src/lib/courses/facilitating/applyPage.ts",
    "hands questionSegments each question for facilitators, which an intake's lead or an admin wrote (and each as it read when sent), so the page applying to facilitate draws segments the server made and maths never renders in a browser",
  ],
  [
    "src/lib/applications/intakes/apply/props.ts",
    "imports only the type of a segment, to say that the apply screen is handed segments the server made; it hands questionSegments no text",
  ],
  [
    "src/lib/applications/intakes/apply/mine.ts",
    "hands questionSegments each stored question's text, which a decider wrote, for an application's own page, where a person's answers are drawn beside it by AnswerText and never as maths",
  ],
  [
    "src/components/answers/QuestionText.tsx",
    "imports only the type of a segment, to draw segments the server made; it hands questionSegments no text",
  ],
  [
    "tests/answers-question-maths.test.mjs",
    "hands questionSegments the question texts in its tables (ordinary, hostile and layout maths) and the form builder's example",
  ],
  [
    "tests/answers-markup-boundary.test.mjs",
    "names the module to hold this list and the rules round it; it hands questionSegments no text",
  ],
  [
    "tests/raw-html-sinks.test.mjs",
    "names the module's address to recognise the one place a maths segment's markup is drawn; it loads nothing from it and hands questionSegments no text",
  ],
  [
    "src/lib/courses/facilitating/applicationRead.ts",
    "hands questionSegments each question of a sent application to facilitate as it read when sent, which an intake's lead or an admin wrote, so the staff page draws segments the server made and maths never renders in a browser",
  ],
]);

// ---------------------------------------------------------------------------
// Reading files
// ---------------------------------------------------------------------------

const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const STYLESHEET = /\.module\.css$/;

/** Every file under a folder, any kind, depth first, leaving out installed packages. */
function* filesUnder(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir).sort()) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* filesUnder(full);
    else yield full;
  }
}

const codeFilesUnder = (folder) => [...filesUnder(join(REPO_ROOT, folder))].map(rel).filter((file) => CODE.test(file));

function parse(name, text) {
  const kind = name.endsWith(".tsx")
    ? ts.ScriptKind.TSX
    : name.endsWith(".jsx")
      ? ts.ScriptKind.JSX
      : /\.(js|mjs|cjs)$/.test(name)
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  return ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
}

/** A string written out in full: `"x"`, `'x'` or a template with nothing put into it. */
const literalText = (node) =>
  node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null;

/**
 * Every module a file refers to, in every form: an import (`typeOnly` when the
 * whole statement is erased), an export from another module (`reexport`), an
 * `import x = require(…)`, a `require(…)`, an `import(…)` and an
 * `import("…")` type. `names` are the local names an import binds.
 */
function moduleRefsIn(name, text) {
  const source = parse(name, text);
  const refs = [];
  const allTypes = (elements) => elements.length > 0 && elements.every((element) => element.isTypeOnly);
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const names = [];
      if (clause?.name) names.push(clause.name.text);
      if (named && ts.isNamespaceImport(named)) names.push(named.name.text);
      if (named && ts.isNamedImports(named)) for (const element of named.elements) names.push(element.name.text);
      const typeOnly =
        clause !== undefined &&
        (clause.isTypeOnly || (!clause.name && named !== undefined && ts.isNamedImports(named) && allTypes(named.elements)));
      refs.push({ specifier: node.moduleSpecifier.text, typeOnly, reexport: false, names });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const typeOnly =
        node.isTypeOnly ||
        (node.exportClause !== undefined && ts.isNamedExports(node.exportClause) && allTypes(node.exportClause.elements));
      refs.push({ specifier: node.moduleSpecifier.text, typeOnly, reexport: true, names: [] });
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const specifier = literalText(node.moduleReference.expression);
      if (specifier !== null) refs.push({ specifier, typeOnly: node.isTypeOnly, reexport: false, names: [node.name.text] });
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isImport = callee.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(callee) && callee.text === "require";
      const specifier = literalText(node.arguments[0]);
      if ((isImport || isRequire) && specifier !== null) {
        refs.push({ specifier, typeOnly: false, reexport: false, names: [] });
      }
    } else if (ts.isImportTypeNode(node)) {
      const specifier = ts.isLiteralTypeNode(node.argument) ? literalText(node.argument.literal) : null;
      if (specifier !== null) refs.push({ specifier, typeOnly: true, reexport: false, names: [] });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return refs;
}

/** Specifiers that are not code and import nothing. */
const NOT_CODE = /\.(css|scss|sass|json|png|jpe?g|svg|webp|gif|avif|woff2?|md|txt|ico)$/i;

const RESOLVE_ORDER = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", "/index.ts", "/index.tsx", "/index.js", "/index.jsx"];

/** The real tree: a file is read off disk, and a local specifier resolved to a code file. */
const REAL = {
  read,
  resolve(from, specifier) {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return { package: specifier };
    if (NOT_CODE.test(specifier)) return { none: true };
    const base = specifier.startsWith("@/") ? join(REPO_ROOT, "src", specifier.slice(2)) : join(REPO_ROOT, from, "..", specifier);
    for (const ending of RESOLVE_ORDER) {
      const candidate = `${base}${ending}`;
      if (CODE.test(candidate) && existsSync(candidate) && statSync(candidate).isFile()) return { file: rel(candidate) };
    }
    return { unresolved: `${from} -> ${specifier}` };
  },
};

// ---------------------------------------------------------------------------
// The checks, as functions of what they read
// ---------------------------------------------------------------------------

/** The names markup is set from a string under, in lower case. */
const HTML_SETTERS = new Set([
  "dangerouslysetinnerhtml",
  "__html",
  "innerhtml",
  "outerhtml",
  "insertadjacenthtml",
  "createcontextualfragment",
  "sethtmlunsafe",
  "parsehtmlunsafe",
  "sethtml",
  "domparser",
  "parsefromstring",
  "srcdoc",
  "inserthtml",
]);

/**
 * Each name a piece of code sets markup from a string under, once per time it
 * is written: as a name, a property, an attribute, a key, or a string handed
 * to anything. And `document.write`, however it is reached. Comments are not
 * code, so a comment naming one is not counted.
 */
function htmlSettersIn(name, text) {
  const found = [];
  const isDocument = (node) => /(^|\.)document$/.test(node.getText());
  const visit = (node) => {
    const written = ts.isIdentifier(node) || ts.isPrivateIdentifier(node) ? node.text : literalText(node);
    if (written !== null && HTML_SETTERS.has(written.toLowerCase())) found.push(written.toLowerCase());
    if (ts.isPropertyAccessExpression(node) && /^write(ln)?$/.test(node.name.text) && isDocument(node.expression)) {
      found.push("document.write");
    }
    if (ts.isElementAccessExpression(node) && /^write(ln)?$/.test(literalText(node.argumentExpression) ?? "") && isDocument(node.expression)) {
      found.push("document.write");
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(name, text));
  return found;
}

/** A file that deals in segments, so its casts are read. */
const DEALS_IN_SEGMENTS = /QuestionSegment|RenderedMaths|QuestionText|questionMaths|\bkind\s*:\s*["'`]maths["'`]/;

/**
 * The casts a file deals in segments with that could pass anything off as a
 * segment's markup: one to `never`, `any` or `unknown`, a cast of a cast, any
 * cast handed to `html`, and a cast to `RenderedMaths` anywhere but the maths
 * module.
 */
function castsIn(name, text, { mathsModule }) {
  const found = [];
  const unwrap = (node) => (ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node);
  const isCast = (node) => ts.isAsExpression(node) || ts.isTypeAssertionExpression(node);
  const visit = (node) => {
    if (isCast(node)) {
      const type = node.type.getText().trim();
      if (/^(never|any|unknown)$/.test(type)) found.push(`as ${type}`);
      if (isCast(unwrap(node.expression))) found.push("a cast of a cast");
      if (/\bRenderedMaths\b/.test(type) && name !== mathsModule) found.push("as RenderedMaths");
    }
    if (ts.isPropertyAssignment(node)) {
      const key = ts.isIdentifier(node.name) ? node.name.text : literalText(node.name);
      if (key === "html" && isCast(unwrap(node.initializer))) found.push("html handed a cast");
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(name, text));
  return found;
}

/**
 * Everything `entries` reach through value imports, however deep: each module
 * with the shortest chain to it, each package with the chain to the module
 * that imports it, and each specifier that would not resolve.
 */
function reachOf(entries, world) {
  const reached = new Map(entries.map((entry) => [entry, [entry]]));
  const packages = new Map();
  const unresolved = [];
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.shift();
    for (const { specifier, typeOnly } of moduleRefsIn(file, world.read(file))) {
      if (typeOnly) continue;
      const target = world.resolve(file, specifier);
      if (target.package) {
        if (!packages.has(target.package)) packages.set(target.package, reached.get(file));
      } else if (target.unresolved) {
        unresolved.push(target.unresolved);
      } else if (target.file && !reached.has(target.file)) {
        reached.set(target.file, [...reached.get(file), target.file]);
        queue.push(target.file);
      }
    }
  }
  return { reached, packages, unresolved };
}

/**
 * Of `files`, every one with a module reference that resolves to one of
 * `targets`, with the references, and every specifier that would not resolve.
 */
function referrersOf(files, targets, world) {
  const referrers = new Map();
  const unresolved = [];
  for (const file of files) {
    for (const ref of moduleRefsIn(file, world.read(file))) {
      const target = world.resolve(file, ref.specifier);
      if (target.unresolved) unresolved.push(target.unresolved);
      if (target.file && targets.includes(target.file)) {
        if (!referrers.has(file)) referrers.set(file, []);
        referrers.get(file).push({ ...ref, target: target.file });
      }
    }
  }
  return { referrers, unresolved };
}

/**
 * The names a file exports that it took from `module`: a re-export from it,
 * an imported name in an export list, `export default` of one, an exported
 * constant that is one, and an exported type that is one.
 */
function exportsTakenFrom(file, module, world) {
  const text = world.read(file);
  const refs = moduleRefsIn(file, text);
  const taken = new Set();
  const out = [];
  for (const ref of refs) {
    if (world.resolve(file, ref.specifier).file !== module) continue;
    if (ref.reexport) out.push(`re-exports ${ref.specifier}`);
    for (const one of ref.names) taken.add(one);
  }
  const isTaken = (node) => {
    let at = node;
    while (ts.isPropertyAccessExpression(at)) at = at.expression;
    return ts.isIdentifier(at) && taken.has(at.text);
  };
  const exported = (node) => (node.modifiers ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  for (const statement of parse(file, text).statements) {
    if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const element of statement.exportClause.elements) {
        const local = (element.propertyName ?? element.name).text;
        if (taken.has(local)) out.push(`exports ${local}`);
      }
    } else if (ts.isExportAssignment(statement) && isTaken(statement.expression)) {
      out.push(`exports ${statement.expression.getText()} as its default`);
    } else if (ts.isVariableStatement(statement) && exported(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.initializer && isTaken(declaration.initializer)) out.push(`exports ${declaration.initializer.getText()}`);
      }
    } else if (ts.isTypeAliasDeclaration(statement) && exported(statement) && ts.isTypeReferenceNode(statement.type)) {
      let typeName = statement.type.typeName;
      while (ts.isQualifiedName(typeName)) typeName = typeName.left;
      if (taken.has(typeName.text)) out.push(`exports the type ${statement.type.getText()}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------

const folderFiles = FOLDERS.flatMap((folder) => [...filesUnder(join(REPO_ROOT, folder))].map(rel));
const folderCode = folderFiles.filter((file) => CODE.test(file));
const srcCode = codeFilesUnder("src");

describe("the walk reads what it says it reads", () => {
  test("the two folders hold both renderers, and only code and stylesheets", () => {
    for (const file of [...ANSWER_RENDERER, MATHS_MODULE, SETS_HTML.file]) {
      assert.ok(folderCode.includes(file), `${file} is not under ${FOLDERS.join(" or ")}`);
    }
    assert.ok(folderCode.length >= 8, `only ${folderCode.length} code files were read under the two folders`);
    assert.deepEqual(
      folderFiles.filter((file) => !CODE.test(file) && !STYLESHEET.test(file)),
      [],
      "a file under the answers folders is neither code nor a stylesheet, so nothing here reads it",
    );
  });

  test("the whole of src is read, whatever kind of code a file is", () => {
    assert.ok(srcCode.length > 1000, `only ${srcCode.length} files were read under src`);
    assert.ok(srcCode.includes("src/components/ui/MemberText.tsx"));
    assert.ok(srcCode.some((file) => file.endsWith(".js")), "no .js file under src was read");
  });

  test("the reference reader finds the references it is known to hold", () => {
    assert.deepEqual(
      moduleRefsIn(SETS_HTML.file, read(SETS_HTML.file)).map(({ specifier, typeOnly }) => [specifier, typeOnly]),
      [["react", false], ["@/lib/answers/questionMaths", true]],
    );
    assert.deepEqual(
      moduleRefsIn(ANSWER_RENDERER[1], read(ANSWER_RENDERER[1])).map(({ specifier }) => specifier),
      ["react", "@/lib/answers/answerText", "./AnswerText.module.css"],
    );
    assert.deepEqual(
      moduleRefsIn(MATHS_MODULE, read(MATHS_MODULE)).map(({ specifier }) => specifier),
      ["server-only", "katex"],
    );
  });
});

describe("one file under the two folders sets HTML", () => {
  test(`it is ${SETS_HTML.file}, and no other file does`, () => {
    const setters = folderCode
      .map((file) => ({ file, found: htmlSettersIn(file, read(file)) }))
      .filter(({ found }) => found.length > 0);
    assert.deepEqual(
      setters.map(({ file, found }) => `${file}: ${found.join(", ")}`),
      [`${SETS_HTML.file}: dangerouslysetinnerhtml, __html`],
      "a file under the answers folders sets markup from a string. An answer is drawn as text nodes " +
        "(AnswerText); the only markup set from a string is a question's maths, in QuestionText.",
    );
  });

  test("it sets HTML once, from a maths segment's html, and nothing else", () => {
    const code = stripSource(read(SETS_HTML.file), { keepStrings: true });
    assert.match(
      code,
      /segment\.kind === "maths" \? \(\s*<span key=\{at\} dangerouslySetInnerHTML=\{\{ __html: segment\.html \}\} \/>\s*\) : \(\s*<Fragment key=\{at\}>\{segment\.text\}<\/Fragment>/,
      "QuestionText sets HTML from something other than a maths segment's html",
    );
    assert.match(code, /import type \{ QuestionSegment \} from "@\/lib\/answers\/questionMaths";/);
  });

  test("the top of the file says so", () => {
    const head = read(SETS_HTML.file).split("*/")[0];
    assert.match(head, /^\/\*\s*\n \* THIS FILE SETS MARKUP AS HTML, IN ONE PLACE: a maths segment/);
    assert.match(head.replace(/\s*\n \*\s*/g, " "), /KaTeX's own output, rendered on the server/);
  });
});

describe("a segment's html is KaTeX's", () => {
  test("no file that deals in segments casts anything to look like one", () => {
    const dealing = srcCode.filter((file) => DEALS_IN_SEGMENTS.test(read(file)));
    for (const file of [MATHS_MODULE, SETS_HTML.file]) assert.ok(dealing.includes(file), `${file} was not read`);
    const casting = dealing
      .map((file) => ({ file, found: castsIn(file, read(file), { mathsModule: MATHS_MODULE }) }))
      .filter(({ found }) => found.length > 0)
      .map(({ file, found }) => `${file}: ${found.join(", ")}`);
    assert.deepEqual(casting, [], "a segment's html is made by questionSegments and by nothing else");
  });

  test("the maths module makes RenderedMaths, from KaTeX's output, in one place", () => {
    const code = stripSource(read(MATHS_MODULE), { keepStrings: true });
    assert.equal((code.match(/\bas RenderedMaths\b/g) ?? []).length, 1);
    assert.match(code, /return renderToString\(source, \{ \.\.\.KATEX_OPTIONS \}\) as RenderedMaths;/);
  });
});

describe("KaTeX is the maths module's alone", () => {
  test("only the maths module refers to katex, in any form", () => {
    const referrers = srcCode
      .filter((file) => /katex/i.test(read(file)))
      .filter((file) =>
        moduleRefsIn(file, read(file)).some(({ specifier }) => specifier === MATHS_PACKAGE || specifier.startsWith(`${MATHS_PACKAGE}/`)),
      );
    assert.deepEqual(referrers, [MATHS_MODULE]);
  });

  test("the maths module is server-only, first thing", () => {
    const code = stripSource(read(MATHS_MODULE), { keepStrings: true }).trimStart();
    assert.ok(code.startsWith('import "server-only";'), `${MATHS_MODULE} does not open with import "server-only"`);
  });
});

describe("every reader of the maths module is listed", () => {
  const { referrers, unresolved } = referrersOf(
    srcCode.filter((file) => /questionmaths/i.test(read(file))),
    [MATHS_MODULE],
    REAL,
  );
  const srcReaders = [...referrers.keys()];
  const otherReaders = [...codeFilesUnder("scripts"), ...codeFilesUnder("tests")].filter((file) =>
    read(file).includes("questionMaths"),
  );

  test("the list and the files that read it agree, both ways", () => {
    assert.deepEqual(unresolved, [], "a reference the reader could not follow is a hole in it");
    assert.deepEqual(
      [...srcReaders, ...otherReaders].sort(),
      [...MATHS_READERS.keys()].sort(),
      "the files that reach src/lib/answers/questionMaths.ts and MATHS_READERS disagree. A new reader goes " +
        "on the list with what text it hands questionSegments; an entry that no longer reads it comes off.",
    );
    for (const [file, why] of MATHS_READERS) assert.ok(why.length >= 40, `${file} is listed with no real reason`);
  });

  test("a file under src that names the module in code reaches it in a form the reader follows", () => {
    for (const file of srcCode) {
      if (file === MATHS_MODULE) continue;
      if (/questionMaths/.test(stripSource(read(file), { keepStrings: true }))) {
        assert.ok(referrers.has(file), `${file} names the maths module in a way the reader cannot follow`);
      }
    }
  });

  test("no reader under src exports a name it took from the module", () => {
    const exporting = srcReaders.flatMap((file) => exportsTakenFrom(file, MATHS_MODULE, REAL).map((what) => `${file} ${what}`));
    assert.deepEqual(exporting, []);
  });

  test("no reader reaches the answer renderer", () => {
    for (const file of srcReaders) {
      const { reached, unresolved: holes } = reachOf([file], REAL);
      assert.deepEqual(holes, []);
      for (const renderer of ANSWER_RENDERER) {
        assert.ok(!reached.has(renderer), `${file} reaches the answer renderer: ${(reached.get(renderer) ?? []).join(" -> ")}`);
      }
    }
    for (const file of otherReaders) {
      if (file === "tests/answers-markup-boundary.test.mjs") continue;
      assert.ok(!/answerText|AnswerText/.test(read(file)), `${file} loads the answer renderer as well as the maths module`);
    }
  });
});

describe("the answer renderer and the maths renderer are kept apart", () => {
  test("nothing the answer renderer imports, however deep, is maths", () => {
    const { reached, packages, unresolved } = reachOf(ANSWER_RENDERER, REAL);
    assert.deepEqual(unresolved, [], "an import the walk could not follow is a hole in it");
    assert.ok(reached.has(ANSWER_RENDERER[0]) && reached.has(ANSWER_RENDERER[1]));
    assert.ok(packages.has("react"));
    for (const file of [MATHS_MODULE, SETS_HTML.file]) {
      assert.ok(!reached.has(file), `the answer renderer reaches ${file}: ${(reached.get(file) ?? []).join(" -> ")}`);
    }
    assert.ok(!packages.has(MATHS_PACKAGE), `the answer renderer reaches katex: ${(packages.get(MATHS_PACKAGE) ?? []).join(" -> ")}`);
  });

  test("nothing a user of the answer renderer imports, however deep, is the maths module, and nothing re-exports the renderer", () => {
    const { referrers, unresolved } = referrersOf(
      srcCode.filter((file) => /answertext/i.test(read(file))),
      ANSWER_RENDERER,
      REAL,
    );
    assert.deepEqual(unresolved, []);
    // The renderer's own component imports its function, so the reading happened.
    assert.ok(referrers.has(ANSWER_RENDERER[1]));
    const users = [...referrers.keys()];
    for (const user of users) {
      for (const ref of referrers.get(user)) {
        assert.ok(!ref.reexport, `${user} re-exports ${ref.specifier}, which hides its users from this check`);
      }
      const { reached, packages, unresolved: holes } = reachOf([user], REAL);
      assert.deepEqual(holes, []);
      assert.ok(
        !reached.has(MATHS_MODULE),
        `${user} imports the answer renderer and reaches the maths module: ${(reached.get(MATHS_MODULE) ?? []).join(" -> ")}. ` +
          "Make the question's segments where the answer renderer is not imported and hand them down to QuestionText.",
      );
      assert.ok(!packages.has(MATHS_PACKAGE), `${user} imports the answer renderer and reaches katex`);
    }
  });
});

// ---------------------------------------------------------------------------
// Each check, broken on purpose
// ---------------------------------------------------------------------------

/** A made-up tree: files are names in a map, and a name in the map is a module. */
function world(files) {
  return {
    read: (file) => files.get(file),
    resolve: (from, specifier) => (files.has(specifier) ? { file: specifier } : { package: specifier }),
  };
}

describe("each check fails when the thing it looks for is there", () => {
  test("markup set from a string is found, however it is written, and never in a comment", () => {
    const setters = {
      "a JSX attribute": "const a = <div dangerouslySetInnerHTML={{ __html: text }} />;",
      "a computed JSX key": 'const a = <div {...{ ["dangerouslySetInnerHTML"]: { ["__html"]: text } }} />;',
      "a property": "node.innerHTML = text;",
      "a key in brackets": 'node["innerHTML"] = text;',
      "a key in a template": "node[`outerHTML`] = text;",
      "an object handed over": "Object.assign(node, { innerHTML: text });",
      "a quoted key": 'Object.assign(node, { "outerHTML": text });',
      "outerHTML": "node.outerHTML = text;",
      "insertAdjacentHTML": 'node.insertAdjacentHTML("beforeend", text);',
      "document.write": "document.write(text);",
      "document.writeln": "window.document.writeln(text);",
      "document['write']": 'document["write"](text);',
      "createContextualFragment": "range.createContextualFragment(text);",
      "setHTMLUnsafe": "node.setHTMLUnsafe(text);",
      "parseHTMLUnsafe": "Document.parseHTMLUnsafe(text);",
      "DOMParser": 'new DOMParser().parseFromString(text, "text/html");',
      "an iframe's srcdoc": "const a = <iframe srcDoc={text} />;",
      "srcdoc as an attribute name": 'frame.setAttribute("srcdoc", text);',
      "srcdoc in any letter case": 'frame.setAttribute("SRCDOC", text);',
      "createElement with the key": 'createElement("div", { dangerouslySetInnerHTML: { __html: text } });',
      "execCommand": 'document.execCommand("insertHTML", false, text);',
    };
    for (const [what, line] of Object.entries(setters)) {
      for (const name of ["probe.tsx", "probe.js", "probe.jsx"]) {
        if (name === "probe.js" && line.includes("<")) continue;
        assert.ok(htmlSettersIn(name, line).length > 0, `${what} in ${name} was not found: ${line}`);
      }
    }
    assert.deepEqual(
      htmlSettersIn("probe.ts", '// dangerouslySetInnerHTML and node.innerHTML\n/* __html */\nconst note = "plain";\nstream.write(x);'),
      [],
    );
  });

  test("a cast that passes something off as a segment's markup is found", () => {
    const casts = {
      "as never": 'const s = { kind: "maths", source, html: text as never };',
      "as any": "const html = text as any;",
      "as unknown as": "const html = text as unknown as RenderedMaths;",
      "an angle cast": "const html = <never>text;",
      "a cast handed to html": "const s = { html: (text as string) };",
      "a quoted html key": 'const s = { "html": text as Brand };',
      "RenderedMaths outside the module": "const html = text as RenderedMaths;",
    };
    for (const [what, line] of Object.entries(casts)) {
      assert.ok(castsIn("probe.ts", line, { mathsModule: "elsewhere.ts" }).length > 0, `${what} was not found: ${line}`);
    }
    assert.deepEqual(castsIn("module.ts", "const h = render(x) as RenderedMaths; const l = [1] as const;", { mathsModule: "module.ts" }), []);
    assert.ok(DEALS_IN_SEGMENTS.test('const s = { kind: "maths" };'));
    assert.ok(!DEALS_IN_SEGMENTS.test('const option = { id: "maths" };'));
  });

  test("every form of reaching the maths module is a reference to it", () => {
    const files = new Map([
      ["questionMaths", ""],
      ["valueImport", 'import { questionSegments } from "questionMaths";'],
      ["typeImport", 'import type { QuestionSegment } from "questionMaths";'],
      ["typeOfImport", 'type S = import("questionMaths").QuestionSegment;'],
      ["reexport", 'export * from "questionMaths";'],
      ["required", 'const maths = require("questionMaths");'],
      ["importEquals", 'import maths = require("questionMaths");'],
      ["dynamic", 'const maths = await import("questionMaths");'],
      ["templateDynamic", "const maths = await import(`questionMaths`);"],
      ["unrelated", 'import { other } from "elsewhere";'],
    ]);
    const { referrers } = referrersOf([...files.keys()], ["questionMaths"], world(files));
    assert.deepEqual([...referrers.keys()], [
      "valueImport",
      "typeImport",
      "typeOfImport",
      "reexport",
      "required",
      "importEquals",
      "dynamic",
      "templateDynamic",
    ]);
  });

  test("a reader that hands on what it took from the module is found", () => {
    const files = new Map([
      ["questionMaths", ""],
      ["relay", 'export { questionSegments } from "questionMaths";'],
      ["list", 'import { questionSegments } from "questionMaths";\nexport { questionSegments as segments };'],
      ["byDefault", 'import { questionSegments } from "questionMaths";\nexport default questionSegments;'],
      ["constant", 'import * as maths from "questionMaths";\nexport const segments = maths.questionSegments;'],
      ["typeAlias", 'import type { QuestionSegment } from "questionMaths";\nexport type Segment = QuestionSegment;'],
      ["wrapper", 'import { questionSegments } from "questionMaths";\nexport function segmentsOf(t: string) { return questionSegments(t); }'],
    ]);
    const handOn = (file) => exportsTakenFrom(file, "questionMaths", world(files)).length > 0;
    for (const file of ["relay", "list", "byDefault", "constant", "typeAlias"]) assert.ok(handOn(file), `${file} was not found`);
    // A wrapper exports a name of its own: it is a reader, so it must be listed with a reason.
    assert.ok(!handOn("wrapper"));
    assert.ok(referrersOf(["wrapper"], ["questionMaths"], world(files)).referrers.has("wrapper"));
  });

  test("a user of the answer renderer that reaches maths through a helper is found", () => {
    const files = new Map([
      ["AnswerText", ""],
      ["questionMaths", 'import "server-only";\nimport { renderToString } from "katex";'],
      ["helper", 'import { questionSegments } from "questionMaths";\nexport const segmentsOf = (t: string) => questionSegments(t);'],
      ["page", 'import AnswerText from "AnswerText";\nimport { segmentsOf } from "helper";'],
      ["typesOnly", 'import AnswerText from "AnswerText";\nimport type { QuestionSegment } from "questionMaths";'],
    ]);
    const reaches = (file) => reachOf([file], world(files)).reached.has("questionMaths");
    assert.ok(reaches("page"));
    assert.ok(!reaches("typesOnly"));
    assert.deepEqual(reachOf(["page"], world(files)).reached.get("questionMaths"), ["page", "helper", "questionMaths"]);
  });
});
