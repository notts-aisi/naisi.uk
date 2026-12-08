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
 *  1. ONE FILE SETS HTML. Under the two folders, `QuestionText.tsx` is the
 *     only file that sets markup from a string, it does so once, from a
 *     maths segment's `html`, and the top of the file says so. Every way of
 *     setting markup from a string is looked for, in code only (comments and
 *     the words inside strings are not code).
 *  2. KATEX IS THE MATHS MODULE'S ALONE. Across `src`, only `questionMaths.ts`
 *     imports `katex`, its first line is `import "server-only"` (so
 *     `tests/client-server-boundary.test.mjs` keeps it out of every browser
 *     bundle), and only it makes a `RenderedMaths`.
 *  3. THE ANSWER RENDERER NEVER REACHES MATHS. Everything the two answer
 *     files import, however deep, is walked: none of it is the maths module,
 *     the maths component or `katex`.
 *  4. NOTHING THAT IMPORTS THE ANSWER RENDERER IMPORTS THE MATHS MODULE. A
 *     file holding both is a file where an answer could be put through
 *     KaTeX. A screen that shows a question with maths and an answer beneath
 *     it gets its segments from a file that does not import the answer
 *     renderer (a server page, say), and hands them down.
 *  5. NOTHING RE-EXPORTS EITHER, so every file that uses one names it, and
 *     the two checks above see every user.
 *
 * Each check is a function, run over the real tree and, so a check that has
 * quietly stopped looking fails rather than passes, over sources made up to
 * break it.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { resolveImport, walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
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
const MATHS_FILES = [MATHS_MODULE, SETS_HTML.file];
const MATHS_PACKAGE = "katex";
const ANSWER_RENDERER = ["src/lib/answers/answerText.ts", "src/components/answers/AnswerText.tsx"];

// ---------------------------------------------------------------------------
// The checks, as functions of what they read
// ---------------------------------------------------------------------------

/** Every way of setting markup from a string, and what to call it. */
const HTML_SETTERS = [
  [/\bdangerouslySetInnerHTML\b/g, "dangerouslySetInnerHTML"],
  [/\b__html\b/g, "an __html payload"],
  [/\.\s*(innerHTML|outerHTML)\b/g, "innerHTML or outerHTML"],
  [/\binsertAdjacentHTML\b/g, "insertAdjacentHTML"],
  [/\bdocument\s*\.\s*write(ln)?\b/g, "document.write"],
  [/\bcreateContextualFragment\b/g, "createContextualFragment"],
  [/\b(set|parse)HTMLUnsafe\b/g, "setHTMLUnsafe or parseHTMLUnsafe"],
  [/\bDOMParser\b/g, "DOMParser"],
  [/\bsrcdoc\b/gi, "an iframe's srcdoc"],
];

/** Each way a piece of source sets markup from a string, once per time it does. Code only. */
function htmlSettersIn(source) {
  const code = stripSource(source);
  const found = [];
  for (const [pattern, what] of HTML_SETTERS) {
    const times = (code.match(pattern) ?? []).length;
    for (let at = 0; at < times; at += 1) found.push(what);
  }
  return found;
}

/**
 * Every specifier a module pulls VALUES from, read with the compiler's
 * parser: imports (a type-only import is erased, so it is not one), exports
 * from another module, and `import("…")`. `reexport` marks the second kind.
 */
function valueImportsIn(name, text) {
  const source = ts.createSourceFile(
    name,
    text,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const out = [];
  const allTypes = (elements) => elements.length > 0 && elements.every((element) => element.isTypeOnly);
  const visit = (node) => {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const typeOnly =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (!clause.name &&
            clause.namedBindings !== undefined &&
            ts.isNamedImports(clause.namedBindings) &&
            allTypes(clause.namedBindings.elements)));
      if (!typeOnly) out.push({ specifier: node.moduleSpecifier.text, reexport: false });
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const typeOnly =
        node.isTypeOnly ||
        (node.exportClause !== undefined && ts.isNamedExports(node.exportClause) && allTypes(node.exportClause.elements));
      if (!typeOnly) out.push({ specifier: node.moduleSpecifier.text, reexport: true });
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length > 0 &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      out.push({ specifier: node.arguments[0].text, reexport: false });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return out;
}

/** Specifiers that are not code and import nothing. */
const NOT_CODE = /\.(css|scss|sass|json|png|jpe?g|svg|webp|gif|avif|woff2?|md|txt|ico)$/i;

/** The real tree: a file is read off disk, and a specifier resolved as the loaders resolve it. */
const REAL = {
  read,
  resolve(from, specifier) {
    if (!specifier.startsWith(".") && !specifier.startsWith("@/")) return { package: specifier };
    if (NOT_CODE.test(specifier)) return { none: true };
    const target = resolveImport(join(REPO_ROOT, from), specifier, SRC);
    return target ? { file: rel(target) } : { unresolved: `${from} -> ${specifier}` };
  },
};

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
    for (const { specifier } of valueImportsIn(file, world.read(file))) {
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
 * Of `files`, each one that imports a file of `renderer` and also imports a
 * file of `maths` or the package `mathsPackage`, with what it imports of
 * each. And each one that re-exports a file of either, which would hide a
 * user from that check.
 */
function mixingIn(files, world, { renderer, maths, mathsPackage }) {
  const mixing = [];
  const reexporting = [];
  const unresolved = [];
  for (const file of files) {
    const imports = valueImportsIn(file, world.read(file)).map((entry) => ({
      ...entry,
      target: world.resolve(file, entry.specifier),
    }));
    for (const { target } of imports) if (target.unresolved) unresolved.push(target.unresolved);
    const of = (set) => imports.filter(({ target }) => target.file && set.includes(target.file));
    const answers = of(renderer);
    const mathsImports = [...of(maths), ...imports.filter(({ target }) => target.package === mathsPackage)];
    if (answers.length > 0 && mathsImports.length > 0) {
      mixing.push({ file, answers: answers.map((a) => a.specifier), maths: mathsImports.map((m) => m.specifier) });
    }
    for (const { target, reexport, specifier } of imports) {
      if (reexport && target.file && (renderer.includes(target.file) || maths.includes(target.file))) {
        reexporting.push(`${file} re-exports ${specifier}`);
      }
    }
  }
  return { mixing, reexporting, unresolved };
}

// ---------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------

const folderFiles = FOLDERS.flatMap((folder) => [...walkSource(join(REPO_ROOT, folder))].map(rel));
const everyFile = [...walkSource(SRC)].map(rel);

describe("the walk reads what it says it reads", () => {
  test("the two folders hold both renderers", () => {
    for (const file of [...ANSWER_RENDERER, ...MATHS_FILES]) {
      assert.ok(folderFiles.includes(file), `${file} is not under ${FOLDERS.join(" or ")}`);
    }
    assert.ok(folderFiles.length >= 8, `only ${folderFiles.length} files were read under the two folders`);
  });

  test("the whole of src is read", () => {
    assert.ok(everyFile.length > 1000, `only ${everyFile.length} files were read under src`);
    assert.ok(everyFile.includes("src/components/ui/MemberText.tsx"));
  });

  test("the import reader finds the imports it is known to hold, and skips a type-only one", () => {
    const component = valueImportsIn(SETS_HTML.file, read(SETS_HTML.file)).map((entry) => entry.specifier);
    assert.deepEqual(component, ["react"], "QuestionText's type-only import of the maths module is erased");
    const renderer = valueImportsIn(ANSWER_RENDERER[1], read(ANSWER_RENDERER[1])).map((entry) => entry.specifier);
    assert.deepEqual(renderer, ["react", "@/lib/answers/answerText", "./AnswerText.module.css"]);
    assert.deepEqual(
      valueImportsIn(MATHS_MODULE, read(MATHS_MODULE)).map((entry) => entry.specifier),
      ["server-only", "katex"],
    );
  });
});

describe("one file under the two folders sets HTML", () => {
  test(`it is ${SETS_HTML.file}, and no other file does`, () => {
    const setters = folderFiles
      .map((file) => ({ file, found: htmlSettersIn(read(file)) }))
      .filter(({ found }) => found.length > 0);
    assert.deepEqual(
      setters.map(({ file }) => file),
      [SETS_HTML.file],
      "a file under the answers folders sets markup from a string. An answer is drawn as text nodes " +
        "(AnswerText); the only markup set from a string is a question's maths, in QuestionText.",
    );
  });

  test("it sets HTML once, from a maths segment's html, and nothing else", () => {
    assert.deepEqual(htmlSettersIn(read(SETS_HTML.file)).sort(), ["an __html payload", "dangerouslySetInnerHTML"]);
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

describe("KaTeX is the maths module's alone", () => {
  test("only the maths module imports katex, in any form", () => {
    const importers = everyFile
      .filter((file) => /katex/i.test(read(file)))
      .filter((file) =>
        valueImportsIn(file, read(file)).some(({ specifier }) => specifier === MATHS_PACKAGE || specifier.startsWith(`${MATHS_PACKAGE}/`)),
      );
    assert.deepEqual(importers, [MATHS_MODULE]);
  });

  test("the maths module is server-only, first thing", () => {
    const code = stripSource(read(MATHS_MODULE), { keepStrings: true }).trimStart();
    assert.ok(code.startsWith('import "server-only";'), `${MATHS_MODULE} does not open with import "server-only"`);
  });

  test("only the maths module makes a RenderedMaths", () => {
    const makers = everyFile
      .filter((file) => read(file).includes("RenderedMaths"))
      .filter((file) => /\bas\s+RenderedMaths\b/.test(stripSource(read(file))));
    assert.deepEqual(makers, [MATHS_MODULE]);
  });
});

describe("the answer renderer and the maths renderer are kept apart", () => {
  test("nothing the answer renderer imports, however deep, is maths", () => {
    const { reached, packages, unresolved } = reachOf(ANSWER_RENDERER, REAL);
    assert.deepEqual(unresolved, [], "an import the walk could not follow is a hole in it");
    // The walk is not vacuous: the renderer's own two files reach each other and react.
    assert.ok(reached.has(ANSWER_RENDERER[0]) && reached.has(ANSWER_RENDERER[1]));
    assert.ok(packages.has("react"));
    for (const file of MATHS_FILES) {
      assert.ok(!reached.has(file), `the answer renderer reaches ${file}: ${(reached.get(file) ?? []).join(" -> ")}`);
    }
    assert.ok(!packages.has(MATHS_PACKAGE), `the answer renderer reaches katex: ${(packages.get(MATHS_PACKAGE) ?? []).join(" -> ")}`);
  });

  test("no file that imports the answer renderer imports the maths module, and nothing re-exports either", () => {
    // A file that uses either names it (nothing re-exports them, held below),
    // so only files whose text names one need reading.
    const candidates = everyFile.filter((file) => /answertext|questionmaths|questiontext/i.test(read(file)));
    const { mixing, reexporting, unresolved } = mixingIn(candidates, REAL, {
      renderer: ANSWER_RENDERER,
      maths: [MATHS_MODULE],
      mathsPackage: MATHS_PACKAGE,
    });
    assert.deepEqual(unresolved, []);
    assert.deepEqual(
      mixing.map(({ file, answers, maths }) => `${file} imports ${answers.join(", ")} and ${maths.join(", ")}`),
      [],
      "a file imports the answer renderer and the maths module. Make the question's segments where " +
        "the answer renderer is not imported (a server page, say) and hand them down to QuestionText.",
    );
    assert.deepEqual(reexporting, []);
    // The candidates include the renderer's own files, so the reading happened.
    for (const file of ANSWER_RENDERER) assert.ok(candidates.includes(file));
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
  test("every way of setting markup from a string is found, and none in a comment or a string", () => {
    const setters = [
      "<div dangerouslySetInnerHTML={{ __html: text }} />",
      "node.innerHTML = text;",
      "node . outerHTML = text;",
      'node.insertAdjacentHTML("beforeend", text);',
      "document.write(text);",
      "document.writeln(text);",
      "range.createContextualFragment(text);",
      "node.setHTMLUnsafe(text);",
      "Document.parseHTMLUnsafe(text);",
      'new DOMParser().parseFromString(text, "text/html");',
      "<iframe srcDoc={text} />",
      "createElement(\"div\", { dangerouslySetInnerHTML: { __html: text } });",
    ];
    for (const line of setters) assert.ok(htmlSettersIn(line).length > 0, `${line} was not found`);
    assert.deepEqual(
      htmlSettersIn('// dangerouslySetInnerHTML is not used here\nconst note = "innerHTML"; /* __html */'),
      [],
    );
  });

  test("an answer renderer that imports maths, however deep, is found", () => {
    const files = new Map([
      ["answerText", 'import { helper } from "helper";'],
      ["AnswerText", 'import { answerBlocks } from "answerText";'],
      ["helper", 'export { questionSegments } from "questionMaths";'],
      ["questionMaths", 'import "server-only";\nimport { renderToString } from "katex";'],
    ]);
    const { reached, packages } = reachOf(["answerText", "AnswerText"], world(files));
    assert.deepEqual(reached.get("questionMaths"), ["answerText", "helper", "questionMaths"]);
    assert.ok(packages.has("katex"));
    // And a type-only import is not a reach.
    const typed = new Map([
      ["AnswerText", 'import type { QuestionSegment } from "questionMaths";\nimport { type X } from "questionMaths";'],
      ["questionMaths", 'import "katex";'],
    ]);
    assert.ok(!reachOf(["AnswerText"], world(typed)).reached.has("questionMaths"));
  });

  test("a file that imports both renderers is found, and so is one that re-exports either", () => {
    const files = new Map([
      ["AnswerText", ""],
      ["questionMaths", ""],
      ["page", 'import AnswerText from "AnswerText";\nimport { questionSegments } from "questionMaths";'],
      ["sneaky", 'import AnswerText from "AnswerText";\nconst k = await import("katex");'],
      ["typesOnly", 'import AnswerText from "AnswerText";\nimport type { QuestionSegment } from "questionMaths";'],
      ["fine", 'import { questionSegments } from "questionMaths";'],
      ["barrel", 'export { default as AnswerText } from "AnswerText";\nexport * from "questionMaths";'],
    ]);
    const { mixing, reexporting } = mixingIn([...files.keys()], world(files), {
      renderer: ["AnswerText"],
      maths: ["questionMaths"],
      mathsPackage: "katex",
    });
    assert.deepEqual(mixing.map(({ file }) => file), ["page", "sneaky", "barrel"]);
    assert.deepEqual(reexporting, ["barrel re-exports AnswerText", "barrel re-exports questionMaths"]);
  });

  test("the files this guard names are all there", () => {
    for (const file of [...ANSWER_RENDERER, ...MATHS_FILES]) {
      assert.ok(existsSync(join(REPO_ROOT, file)), `${file} is named here and does not exist`);
    }
    assert.ok(SETS_HTML.why.length >= 20);
  });
});
