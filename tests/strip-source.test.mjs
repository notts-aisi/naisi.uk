/**
 * The source reader the guards read through: `tests/lib/stripSource.mjs`.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * A guard is only as good as its reading of the file. When this reader loses
 * its place it does not throw: it returns less text, and a scanner handed
 * less text reports "nothing to see". That is the failure these tests exist
 * for, and it happened. In `keepStrings` mode the reader did not track strings
 * at all, so the `//` in `"https://example.com"` read as the start of a
 * comment and the rest of the line was dropped, code included. Seven guards
 * read through that mode. Nothing in `src` happened to be hidden by it, which
 * is luck and not a property.
 *
 * So this file pins the reader directly, both modes, and then walks the tree:
 * every file the `keepStrings` guards read must come back with every line of
 * code that the ordinary mode sees.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import v8 from "node:v8";
import vm from "node:vm";
import { flatText } from "./lib/flatText.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const keep = (src) => stripSource(src, { keepStrings: true });

describe("keepStrings: comments go, strings stay, and code after a string survives", () => {
  test("a // inside a string is not a comment", () => {
    const src = 'const url = "https://example.com/a"; await rateLimit(key);';
    assert.equal(keep(src), src);
  });

  test("a /* inside a string is not a comment", () => {
    const src = "const glob = 'src/**/*.ts'; keepGoing();";
    assert.equal(keep(src), src);
  });

  test("a // inside a template is not a comment, and the template is kept whole", () => {
    const src = "const url = `https://${host}/q/${slug}`; after();";
    assert.equal(keep(src), src);
  });

  test("the literal a guard searches for is still there, with its template", () => {
    const src = "const limit = rateLimit(`q:scan:ip:${ip}`, MAX, WINDOW); // per address\nnext();";
    const out = keep(src);
    assert.ok(out.includes("rateLimit(`q:scan:ip:${ip}`"));
    assert.ok(out.includes("next();"));
    assert.ok(!out.includes("per address"));
  });

  test("a real comment after a string is still removed", () => {
    assert.equal(keep('const a = "x"; // gone\nb();'), 'const a = "x";  \nb();');
    assert.equal(keep('const a = "x"; /* gone */ b();'), 'const a = "x";   b();');
  });

  test("an escaped quote does not end the string early", () => {
    const src = 'const s = "she said \\"hi\\" // not a comment"; after();';
    assert.equal(keep(src), src);
  });

  test("an apostrophe in a trailing comment does not open a string", () => {
    // The desync the tokeniser was written to end, in this mode too.
    const out = keep("first(); // don't\nsecond(); // won't\nthird();");
    assert.ok(out.includes("second();") && out.includes("third();"));
  });

  test("a mention of a literal in a comment is not the literal", () => {
    const out = keep('// call rateLimit("x") here one day\nnothing();');
    assert.ok(!out.includes("rateLimit"));
  });

  test("an unterminated string gives up at the line break, not at the end of the file", () => {
    const out = keep('const broken = "oops\nstillHere();');
    assert.ok(out.includes("stillHere();"));
  });
});

describe("the ordinary mode is unchanged: bodies emptied, shape kept", () => {
  test("a string keeps its quotes and loses its body", () => {
    assert.equal(stripSource('doc("tasks.completerUids").get()'), 'doc("").get()');
  });

  test("a template loses its body, substitutions included", () => {
    assert.equal(stripSource("const k = `a:${b}`; c();"), "const k = ``; c();");
  });

  test("comments become a single space and line breaks inside a block comment are kept", () => {
    assert.equal(stripSource("a(); // x\nb();"), "a();  \nb();");
    assert.equal(stripSource("a(); /* one\ntwo */ b();"), "a();  \n b();");
  });

  test("a // inside a string was never a comment here either", () => {
    assert.equal(stripSource('go("https://example.com"); after();'), 'go(""); after();');
  });
});

describe("across the tree, keepStrings never sees less code than the ordinary mode", () => {
  // The two modes differ only in what they write for a string's body. With
  // every string and template body taken out of both, what is left has to be
  // the same text. If keepStrings ever loses its place again, this is where
  // it shows, on a real file, whichever file it is.
  const emptied = (text) => stripSource(text);

  function* walk(dir) {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) yield* walk(full);
      else if (/\.(ts|tsx)$/.test(entry)) yield full;
    }
  }

  test("every .ts and .tsx file under src reads the same in both modes once strings are emptied", () => {
    const desynced = [];
    let files = 0;
    for (const file of walk(join(REPO_ROOT, "src"))) {
      files += 1;
      const source = readFileSync(file, "utf8");
      if (emptied(keep(source)) !== emptied(source)) {
        desynced.push(relative(REPO_ROOT, file).split("\\").join("/"));
      }
    }
    assert.ok(files > 500, `only ${files} files were walked`);
    assert.deepEqual(desynced, [], "keepStrings lost its place in these files");
  });
});

describe("literals: every string and template body, and nothing a comment says", () => {
  test("a name inside a path string or a template is read, and one in a comment is not", () => {
    const literals = [];
    const source = [
      '// db.doc("intakeReviews/x")',
      "/* `intakeDecisions/${id}` */",
      "const a = db.doc(`intakeDecisions/${id}`);",
      'const b = db.doc("intakeReviews/" + id);',
      "const c = 'it\\'s';",
    ].join("\n");
    const out = stripSource(source, { literals });
    assert.deepEqual(literals, ["intakeDecisions/${id}", "intakeReviews/", "it\\'s"]);
    assert.equal(out, stripSource(source), "collecting the literals changes nothing returned");
    assert.equal(stripSource(source, { keepStrings: true, literals: [] }), stripSource(source, { keepStrings: true }));
  });

  test("an unterminated string is handed over at the line break, and the code after it is read", () => {
    const literals = [];
    stripSource('const a = "open\nconst b = "shut";', { literals });
    assert.deepEqual(literals, ["open", "shut"]);
  });
});

/**
 * FLAT TEXT. A reader that appends a character at a time gets back from V8 a
 * tree of joins, about thirty bytes a character until something reads it, and
 * a guard that keeps every file of the tree held all of that (the failure is
 * told in `tests/lib/flatText.mjs`). Nothing about a string says which it is,
 * so this measures: text is made, held unread, and the heap it costs is
 * divided by its length.
 */
describe("what a reader hands back is flat: about a byte a character, held unread", () => {
  v8.setFlagsFromString("--expose-gc");
  const collect = vm.runInNewContext("gc");
  const heapNow = () => {
    collect();
    collect();
    return process.memoryUsage().heapUsed;
  };

  /** A file's worth of code, comments and strings (about 600,000 characters), different for each `n`. */
  const sample = (n) =>
    Array.from(
      { length: 6000 },
      (_, i) => `const value${n}x${i} = read("field${i}"); // why ${i}\nexport function made${n}x${i}() { return \`x\${value${n}x${i}}\`; }\n`,
    ).join("");

  /** The bytes of heap each character costs while six results of `make` are held and never read. */
  function bytesACharacter(make) {
    const sources = Array.from({ length: 6 }, (_, n) => sample(n));
    const before = heapNow();
    const held = sources.map(make);
    const after = heapNow();
    const characters = held.reduce((sum, text) => sum + text.length, 0);
    assert.ok(characters > 1_000_000, "the sample is too small to measure");
    return (after - before) / characters;
  }

  /** Text copied a character at a time and handed back as it stands: what the readers did. */
  const appended = (source) => {
    let out = "";
    for (let i = 0; i < source.length; i += 1) out += source[i];
    return out;
  };

  const FLAT = 4; // a flat string of these characters costs about one byte each
  const TREE = 12; // a tree of joins costs about thirty

  test("both modes of the reader cost about a byte a character", () => {
    const plain = bytesACharacter((source) => stripSource(source));
    assert.ok(plain < FLAT, `stripSource hands back text costing ${plain.toFixed(1)} bytes a character: return it through flatText()`);
    const kept = bytesACharacter((source) => stripSource(source, { keepStrings: true }));
    assert.ok(kept < FLAT, `stripSource with keepStrings hands back text costing ${kept.toFixed(1)} bytes a character: return it through flatText()`);
  });

  test("the measure can fail: text appended and handed back as it stands costs many times that, and flatText mends it", () => {
    const tree = bytesACharacter(appended);
    assert.ok(
      tree > TREE,
      `appended text cost ${tree.toFixed(1)} bytes a character, so this Node no longer keeps it as a tree of joins and the measure above ` +
        "cannot tell flat text from any other. Say so in tests/lib/flatText.mjs and take this case out.",
    );
    assert.ok(bytesACharacter((source) => flatText(appended(source))) < FLAT);
  });

  test("flatText changes no character, a lone surrogate included", () => {
    const odd = "a\uD800b\n\uDC00c\r\n\u2028d\0e" + appended("tail\nof\nlines\n");
    assert.equal(flatText(odd), odd);
    assert.equal(flatText(""), "");
    assert.equal(flatText("\n\n"), "\n\n");
  });
});

/**
 * The walk for the class: a function under `tests` or `scripts` that copies a
 * text a character at a time into a string and returns that string as it
 * stands. What it looks for is a `let name = "";` that is appended to with a
 * single character of something (`name += c`, `name += source[i]`) and then
 * `return name;`, all inside the block the declaration sits in (read by its
 * indent, so a file the formatter has not laid out is read wrongly). It does not see text built some other way (pushed to an
 * array and joined is flat already; a `+=` of whole lines makes a tree with a
 * node a line, which costs nothing worth holding).
 */
const SINGLE_CHARACTER = String.raw`(?:c|ch|char|\w+\[\w+\])(?:\s*\+\s*\([^;\n]*\))?`;

/** The lines from a declaration to the end of the block it sits in: the first later line that closes at a shallower indent. */
function blockFrom(lines, at) {
  const indent = /^\s*/.exec(lines[at])[0].length;
  let end = at + 1;
  while (end < lines.length && !(/^\s*\}/.test(lines[end]) && /^\s*/.exec(lines[end])[0].length < indent)) end += 1;
  return lines.slice(at, end).join("\n");
}

function returnsAppendedTextAsItStands(source) {
  const found = [];
  const lines = source.split("\n");
  for (let at = 0; at < lines.length; at += 1) {
    const declared = /^\s*let (\w+) = "";/.exec(lines[at]);
    if (!declared) continue;
    const name = declared[1];
    const block = blockFrom(lines, at);
    const copies = new RegExp(String.raw`\b${name} \+= ${SINGLE_CHARACTER};`).test(block);
    if (copies && new RegExp(String.raw`\breturn ${name};`).test(block)) found.push(name);
  }
  return [...new Set(found)];
}

/** A file that may return appended text as it stands, with why. Checked both ways. Empty. */
const AS_IT_STANDS = new Map([]);

function scriptFilesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) scriptFilesUnder(full, out);
    else if (/\.(?:mjs|cjs|js|ts)$/.test(name)) out.push(full);
  }
  return out;
}

describe("no reader under tests or scripts returns text it copied a character at a time as it stands", () => {
  test("the walk", () => {
    const files = [...scriptFilesUnder(join(REPO_ROOT, "tests")), ...scriptFilesUnder(join(REPO_ROOT, "scripts"))];
    assert.ok(files.length > 500, "the walk found too few files, so it is reading the tree wrongly");
    const findings = [];
    const excused = new Set();
    for (const file of files) {
      const path = relative(REPO_ROOT, file).split("\\").join("/");
      if (path === "tests/strip-source.test.mjs") continue; // this file holds the case that does it on purpose
      const names = returnsAppendedTextAsItStands(readFileSync(file, "utf8"));
      if (names.length === 0) continue;
      if (AS_IT_STANDS.has(path)) excused.add(path);
      else findings.push(`${path}: returns ${names.join(", ")} as appended`);
    }
    assert.deepEqual(
      findings,
      [],
      'text copied a character at a time is a tree of joins costing about thirty bytes a character until it is read. Return it through flatText() from tests/lib/flatText.mjs.',
    );
    assert.deepEqual([...AS_IT_STANDS.keys()].filter((path) => !excused.has(path)), [], "these files are excused and no longer do it. Drop the entry.");
    for (const [path, why] of AS_IT_STANDS) assert.ok(why.length > 20, `${path} is excused with no reason a reader can weigh`);
  });

  test("the walk can fail, and is not fooled by text built a line at a time", () => {
    assert.deepEqual(returnsAppendedTextAsItStands('let out = "";\nfor (const c of text) out += c;\nreturn out;'), ["out"]);
    assert.deepEqual(returnsAppendedTextAsItStands('let kept = "";\nwhile (i < src.length) { kept += src[i]; i += 1; }\nreturn kept;'), ["kept"]);
    assert.deepEqual(returnsAppendedTextAsItStands('let out = "";\nout += c + (next ?? "");\nreturn out;'), ["out"]);
    assert.deepEqual(returnsAppendedTextAsItStands('let out = "";\nfor (const c of text) out += c;\nreturn flatText(out);'), []);
    assert.deepEqual(returnsAppendedTextAsItStands('let out = "";\nfor (const line of lines) out += line + "\\n";\nreturn out;'), []);
    assert.deepEqual(returnsAppendedTextAsItStands('let code = "";\ncode += ALPHABET[byte % 32];\nreturn code;'), []);
    // Each function is read by itself: one that is mended does not excuse one that is not, nor the other way round.
    const two = [
      "function a(text) {",
      '  let out = "";',
      "  for (const c of text) out += c;",
      "  return flatText(out);",
      "}",
      "function b(dir, out = []) {",
      "  return out;",
      "}",
      "function d(text) {",
      '  let out = "";',
      "  for (const c of text) out += c;",
      "  return out;",
      "}",
    ];
    assert.deepEqual(returnsAppendedTextAsItStands(two.slice(0, 8).join("\n")), []);
    assert.deepEqual(returnsAppendedTextAsItStands(two.join("\n")), ["out"]);
  });
});
