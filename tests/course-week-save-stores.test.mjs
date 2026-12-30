/**
 * EVERY STORE A RUN'S WEEKS KEEP ROWS IN IS IN THE WEEK EDITOR'S SAVE TABLE.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule this guards
 *
 * A Save from the week editor asks first whenever anything a person made in
 * the week would no longer be shown to them where it was
 * (`src/lib/courses/weekEdit/stillShown.ts`, `lostOnSave`). It can only ask
 * about rows it reads. `SAVE_STORES` there names every store a run's weeks
 * keep rows in: `read: true` for those keyed on ids inside a week, which the
 * Save reads for its question (`readSaveWork` in `counts.ts`), and
 * `read: false`, with why, for those a Save can never stop being shown. The
 * class of failure is a new store keyed on a week's ids (a pick, a mark, a
 * vote or a note on a block) that the Save never reads, so it takes the block
 * out, or moves what the store is keyed by, and asks nothing.
 *
 * ## How it is held
 *
 * AN ID A WEEK MINTS is named after any kind of thing the week model gives a
 * fresh id (`ID_PREFIX` in `src/lib/courses/weekBlocks/model.ts`: a block's,
 * a source's, a prompt's, a pack's, a case's, a box's, a task's, …), so a
 * kind added to the model is covered at once, or after one of the older
 * general names (`itemId`, `blockId`, `exerciseId`, `materialId`,
 * `answerId`): `sourceId`, `packId`, `checkItemId`, `answerBoxId`, and with
 * anything before it in camel case, `weekItemId`, `materialItemId`. A store
 * is found four ways, with or without a week field, and every one found must
 * be in the table:
 *
 *  1. THE WEEK PLAN'S LISTS (`WORK_COLLECTIONS` and `RECORD_COLLECTIONS` in
 *     `src/lib/courses/weekPlanEdit/kept.ts`): every store whose rows name a
 *     week, which `tests/course-week-plan.test.mjs` holds complete.
 *  2. EVERY STORE MODULE naming an id a week mints: a file in `src` that
 *     declares a collection (`const X_COLLECTION = "…"`, exported or not, or
 *     a module under `src/lib/firestore` headed by its path, `` `name/{…}` ``)
 *     and whose code (comments apart) names such an id.
 *  3. EVERY ADDRESS, QUERY AND WRITE naming one, read with the compiler's own
 *     parser: a collection or a collection group (`.collection(…)`,
 *     `.collectionGroup(…)`, and the client's `collection(db, …)`,
 *     `doc(db, …)`) whose document id, query or row names such an id, the id
 *     built in place or in a name declared before it; a path written out
 *     (`db.doc(\`x/${…}__${sourceId}\`)`); a collection held in a name
 *     (`const col = db.collection(X); col.doc(…)`); a reference a helper
 *     hands back (`weekHistoryRef(…)`, a local `const ref = (…) =>
 *     db.collection(…)`); and a row handed to a write with its reference
 *     (`tx.set(ref, { sourceId })`, `setDoc(ref, …)`), the writer under any
 *     name when the row is written out in place (`txn.set(ref, { … })`,
 *     `b.set(ref, { … })`), and a row written straight through a reference
 *     (`ref.set({ sourceId })`). A collection is named
 *     by a literal, or by a string constant of the file or exported from any
 *     file. WHAT IT CANNOT READ IT REPORTS, with the file and the line, as a
 *     failure: a collection whose name is built (a template with something
 *     in it, a property of an object), and a reference handed in from
 *     elsewhere that nothing in the file says the address of. Name it where
 *     the guard reads it.
 *  4. EVERY ID BUILDER taking one (`export function xId(…, sourceId)`): what
 *     every writer of such a row builds its address with. Each is listed
 *     below with the store it addresses, or why it addresses none.
 *
 * Both ways: an entry of the table that none of the four finds is stale and
 * fails too, and so does an id builder listed here that is gone. Every entry
 * carries its reason. The finding itself is a function of the files, and the
 * tests feed it made-up stores, one in each shape a store could otherwise
 * slip by in, to prove it finds each or reports it. And the stores marked
 * `read: true` are exactly the stores `readSaveWork` reads, each by one
 * equality on the run, and folds (`HeldRows`, by the store's name).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { walkSource } from "./lib/functionScan.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const inSrc = (file) => relative(SRC, file).split(sep).join("/");
const { loadTs } = createLoader({ stubs: new Map([["server-only", "export {};"]]) });

const { SAVE_STORES } = await loadTs(join("lib", "courses", "weekEdit", "stillShown.ts"));
const { ID_PREFIX } = await loadTs(join("lib", "courses", "weekBlocks", "model.ts"));
const kept = await loadTs(join("lib", "courses", "weekPlanEdit", "kept.ts"));

/** Every name an id a week mints goes by: each kind the model mints a fresh id for, and the older general names. */
const MINTED = [...Object.keys(ID_PREFIX), "item", "block", "exercise", "material", "answer"];
const capital = (name) => name[0].toUpperCase() + name.slice(1);
/** `sourceId` as a word of its own, or `ItemId` closing a longer name in camel case (`weekItemId`); never `resourceId`. */
const ID_A_WEEK_MINTS = new RegExp(`(?:\\b(?:${MINTED.join("|")})|\\B(?:${MINTED.map(capital).join("|")}))Id\\b`);

/** Every source file of `src`, as the finder reads it: its path under `src` and its text. */
const FILES = [...walkSource(SRC)].filter((file) => /\.tsx?$/.test(file)).map((file) => ({ path: inSrc(file), raw: readFileSync(file, "utf8") }));

/** The collections a file declares: by a constant named for one, exported or not, or, under `lib/firestore`, by the path its header begins with. */
function declaredIn({ path, raw }) {
  const names = [...raw.matchAll(/(?:export )?const [A-Z_]+_COLLECTION = "([A-Za-z]+)"/g)].map((m) => m[1]);
  const head = path.startsWith("lib/firestore/") ? /^\/\*\*\s*\n \* `([A-Za-z]+)\/\{/m.exec(raw) : null;
  if (head && !names.includes(head[1])) names.push(head[1]);
  return names;
}

const ADDRESS = new Set(["collection", "collectionGroup"]);
const CLIENT_ADDRESS = new Set(["doc", "collection", "collectionGroup"]);
const WRITES = new Set(["set", "create", "update", "add"]);
const CLIENT_WRITES = new Set(["setDoc", "updateDoc", "addDoc"]);
/** What a write handed a reference is called on: a transaction or a batch, as `tests/week-blocks-due-lock-guard.test.mjs` names them. */
const WRITERS = new Set(["tx", "t", "transaction", "batch", "bulk", "writer"]);
/** What the client's `doc(db, …)` is handed first when it is the database, not a reference: a name, or the call that hands it over. */
const DATABASE = /^(db|firestore|get\w*Db|getFirestore)$/;
const isDatabase = (arg) =>
  (ts.isIdentifier(arg) && DATABASE.test(arg.text)) || (ts.isCallExpression(arg) && ts.isIdentifier(arg.expression) && DATABASE.test(arg.expression.text));
/** A placeholder for what a template fills in, in a path written out. */
const FILLED = "§";

const parse = ({ path, raw }) =>
  ts.createSourceFile(path, raw, ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const exported = (node) => node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) === true;

/** A file's string constants at its top: `const X = "name"`, exported or not. */
function constantsOf(source) {
  const out = new Map();
  ts.forEachChild(source, (node) => {
    if (!ts.isVariableStatement(node)) return;
    for (const d of node.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer && ts.isStringLiteralLike(d.initializer)) out.set(d.name.text, d.initializer.text);
  });
  return out;
}

/**
 * Every store the files keep rows in keyed on an id a week mints, with where
 * it was found (ways 2 and 3 above), and every address naming such an id that
 * the finder cannot read, as `path:line` and what it says.
 */
function storesKeyedOnAWeeksIds(files) {
  const stores = new Map();
  const unread = [];
  const add = (name, how) => stores.set(name, [...(stores.get(name) ?? []), how]);

  // Way 2: a module declaring a collection and naming an id a week mints.
  for (const file of files) {
    const code = stripSource(file.raw, { keepStrings: true });
    const declared = declaredIn(file);
    if (declared.length > 0 && ID_A_WEEK_MINTS.test(code)) for (const name of declared) add(name, `the module ${file.path}`);
  }

  // Way 3, read by the parser.
  const parsed = [];
  for (const file of files) {
    const source = parse(file);
    if (source.parseDiagnostics?.length) unread.push(`${file.path}:1 does not parse`);
    else parsed.push({ path: file.path, source, consts: constantsOf(source) });
  }
  const exportedConsts = new Map();
  for (const { source } of parsed) {
    ts.forEachChild(source, (node) => {
      if (!ts.isVariableStatement(node) || !exported(node)) return;
      for (const d of node.declarationList.declarations) if (ts.isIdentifier(d.name) && d.initializer && ts.isStringLiteralLike(d.initializer)) exportedConsts.set(d.name.text, d.initializer.text);
    });
  }
  const literalName = (arg, consts) => {
    if (!arg) return null;
    if (ts.isStringLiteralLike(arg)) return arg.text.split("/").pop() || null;
    if (ts.isIdentifier(arg)) return consts.get(arg.text) ?? exportedConsts.get(arg.text) ?? null;
    return null;
  };
  // Functions that hand back a reference, by the collection it addresses: `export function weekHistoryRef(…) { return ….collection("history"); }`.
  const helpers = new Map();
  const lastAddress = (expr, consts) => {
    let name = null;
    const walk = (node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        walk(node.expression.expression);
        if (ADDRESS.has(node.expression.name.text)) name = literalName(node.arguments[0], consts);
      } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && helpers.has(node.expression.text)) {
        name = helpers.get(node.expression.text);
      }
    };
    walk(expr);
    return name;
  };
  // A helper may hand back another's reference with more on it: a few passes let each see the ones it calls.
  for (let pass = 0; pass < 3; pass += 1) {
    for (const { source, consts } of parsed) {
      ts.forEachChild(source, (node) => {
        if (!ts.isFunctionDeclaration(node) || !node.name || !node.body) return;
        const returns = node.body.statements.filter(ts.isReturnStatement);
        if (returns.length !== 1 || !returns[0].expression) return;
        const name = lastAddress(returns[0].expression, consts);
        if (name) helpers.set(node.name.text, name);
      });
    }
  }

  for (const { path, source, consts } of parsed) {
    // Every name declared in the file, with the function it is declared in: a name is looked up only where that function encloses its use.
    const scopeOf = (node) => {
      for (let at = node.parent; at; at = at.parent) if (ts.isFunctionLike(at) || ts.isSourceFile(at)) return at;
      return source;
    };
    const declared = new Map();
    const collect = (node) => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
        declared.set(node.name.text, [...(declared.get(node.name.text) ?? []), { init: node.initializer, scope: scopeOf(node) }]);
      }
      ts.forEachChild(node, collect);
    };
    collect(source);
    const encloses = (scope, node) => {
      for (let at = node; at; at = at.parent) if (at === scope) return true;
      return false;
    };
    const lookup = (name, at) => (declared.get(name) ?? []).filter((entry) => encloses(entry.scope, at));
    const where = (node, what) => `${path}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} ${what.replace(/\s+/g, " ").slice(0, 80)}`;

    /** Whether an expression names an id a week mints, itself or through a name declared before it (three steps deep). */
    const namesAnId = (node, depth = 0, seen = new Set()) => {
      let hit = false;
      const walk = (at) => {
        if (hit) return;
        const words = ts.isIdentifier(at) || ts.isStringLiteralLike(at) || ts.isTemplateHead(at) || ts.isTemplateMiddle(at) || ts.isTemplateTail(at);
        if (words && ID_A_WEEK_MINTS.test(at.text)) hit = true;
        if (!hit && ts.isIdentifier(at) && depth < 3 && !seen.has(at.text)) {
          const entries = lookup(at.text, at);
          if (entries.length > 0) {
            seen.add(at.text);
            for (const entry of entries) if (namesAnId(entry.init, depth + 1, seen)) hit = true;
          }
        }
        if (!hit) ts.forEachChild(at, walk);
      };
      walk(node);
      return hit;
    };
    /** The collection a document's path written out names: `x/${…}` is a document of x, `a/${…}/b/${…}` one of b. */
    const pathName = (arg, depth = 0) => {
      if (!arg) return null;
      let pattern = null;
      if (ts.isStringLiteralLike(arg)) pattern = arg.text;
      else if (ts.isTemplateExpression(arg)) pattern = arg.head.text + arg.templateSpans.map((span) => FILLED + span.literal.text).join("");
      else if (ts.isIdentifier(arg) && depth < 3) {
        for (const entry of lookup(arg.text, arg)) {
          const name = pathName(entry.init, depth + 1);
          if (name) return name;
        }
      }
      if (pattern === null) return null;
      const segments = pattern.split("/");
      if (segments.length < 2 || segments.length % 2 !== 0) return null;
      const name = segments[segments.length - 2];
      return name && !name.includes(FILLED) ? name : null;
    };
    const isWrite = (call) => ts.isCallExpression(call) && ts.isPropertyAccessExpression(call.expression) && WRITES.has(call.expression.name.text);
    /** What says how an address is keyed: the calls chained on it up to the next address, a write handed it, and the same for a name holding it. */
    const evidence = (node) => {
      const out = [];
      let top = node;
      for (;;) {
        const access = top.parent;
        if (!access || !ts.isPropertyAccessExpression(access) || access.expression !== top) break;
        const call = access.parent;
        if (!call || !ts.isCallExpression(call) || call.expression !== access || ADDRESS.has(access.name.text)) break;
        out.push(...call.arguments);
        top = call;
      }
      let up = top.parent;
      while (up && (ts.isAwaitExpression(up) || ts.isParenthesizedExpression(up) || ts.isAsExpression(up))) up = up.parent;
      if (up && isWrite(up) && up.arguments.includes(top)) out.push(...up.arguments.filter((arg) => arg !== top));
      if (up && ts.isVariableDeclaration(up) && ts.isIdentifier(up.name)) {
        const held = up.name.text;
        const isHeld = (arg) => ts.isIdentifier(arg) && arg.text === held;
        const scan = (at) => {
          if (ts.isCallExpression(at)) {
            const callee = at.expression;
            if (ts.isPropertyAccessExpression(callee) && isHeld(callee.expression) && !ADDRESS.has(callee.name.text)) out.push(...at.arguments);
            if (isWrite(at) && at.arguments.some(isHeld)) out.push(...at.arguments.filter((arg) => !isHeld(arg)));
          }
          ts.forEachChild(at, scan);
        };
        scan(scopeOf(up));
      }
      return out;
    };
    /** The collection a client address names: `collection(db, "x")`, `doc(db, "x", id)`, `doc(collection(db, "x"))`, `collection(ref, "y")`. */
    const clientName = (call) => {
      const [first, ...rest] = call.arguments;
      const doc = call.expression.text === "doc";
      if (first && !isDatabase(first) && (ts.isCallExpression(first) || ts.isIdentifier(first))) {
        if (doc && rest.length <= 1) return addressOf(first);
        if (!doc && rest.length === 1) return literalName(rest[0], consts);
        return null;
      }
      if (rest.length === 1) return doc ? pathName(rest[0]) : literalName(rest[0], consts);
      const at = doc ? rest.length - 2 : rest.length - 1;
      return at >= 0 && at % 2 === 0 ? literalName(rest[at], consts) : null;
    };
    /** The collection a reference addresses, where the file says: a chain, a client address, a helper, a local function, a name holding one. */
    const addressOf = (expr, depth = 0) => {
      if (!expr) return null;
      if (ts.isAwaitExpression(expr) || ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr)) return addressOf(expr.expression, depth);
      if (ts.isCallExpression(expr) && ts.isIdentifier(expr.expression)) {
        if (CLIENT_ADDRESS.has(expr.expression.text)) return clientName(expr);
        if (helpers.has(expr.expression.text)) return helpers.get(expr.expression.text);
        if (depth < 3) {
          for (const entry of lookup(expr.expression.text, expr)) {
            const fn = entry.init;
            if ((ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && !ts.isBlock(fn.body)) {
              const name = addressOf(fn.body, depth + 1);
              if (name) return name;
            }
          }
        }
        return null;
      }
      if (ts.isCallExpression(expr)) {
        const chained = lastAddress(expr, consts);
        if (chained) return chained;
        if (ts.isPropertyAccessExpression(expr.expression) && expr.expression.name.text === "doc") {
          return pathName(expr.arguments[0]) ?? addressOf(expr.expression.expression, depth);
        }
        return null;
      }
      if (ts.isIdentifier(expr) && depth < 3) {
        for (const entry of lookup(expr.text, expr)) {
          const name = addressOf(entry.init, depth + 1);
          if (name) return name;
        }
      }
      return null;
    };
    const visit = (node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
        const method = node.expression.name.text;
        const on = node.expression.expression;
        if (ADDRESS.has(method)) {
          if (evidence(node).some((arg) => namesAnId(arg))) {
            const name = literalName(node.arguments[0], consts);
            if (name) add(name, `an address or query in ${path}`);
            else unread.push(where(node, `a ${method} whose name is not written where it can be read: ${node.getText(source)}`));
          }
        } else if (method === "doc") {
          const chained = ts.isCallExpression(on) && ts.isPropertyAccessExpression(on.expression) && (ADDRESS.has(on.expression.name.text) || on.expression.name.text === "doc");
          if (!chained && [node.arguments[0], ...evidence(node)].some((arg) => arg && namesAnId(arg))) {
            const name = (ts.isIdentifier(on) || ts.isCallExpression(on) ? addressOf(on) : null) ?? pathName(node.arguments[0]);
            if (name) add(name, `a document addressed in ${path}`);
            else unread.push(where(node, `a document of a reference handed in, or of a path not written out: ${node.getText(source)}`));
          }
        } else if (WRITES.has(method)) {
          // A row is written through a reference: a transaction's or a batch's write handed one (`tx.set(ref, row)`,
          // under any name when the row is written out in place), or the reference's own write (`ref.set({ … })`).
          // A row written out in place is what tells a write from a Map's `set` or a Set's `add`.
          const [first, second] = node.arguments;
          const rowInPlace = (arg) => Boolean(arg) && ts.isObjectLiteralExpression(arg) && namesAnId(arg);
          const throughWriter = node.arguments.length >= 2 && ts.isIdentifier(on) && WRITERS.has(on.text) && node.arguments.slice(1).some((arg) => namesAnId(arg));
          // A writer under another name is a name (`txn`, `b`) never made as a Map, a Set or a property of something else.
          const isCollectionInMemory = (name) => lookup(name.text, name).some((entry) => ts.isNewExpression(entry.init) && /^(Map|Set|WeakMap|WeakSet)$/.test(entry.init.expression.getText(source)));
          const inMemory = ts.isIdentifier(on) && isCollectionInMemory(on);
          const otherWriter = node.arguments.length >= 2 && ts.isIdentifier(on) && !inMemory && rowInPlace(second);
          const ref = throughWriter || otherWriter ? first : !inMemory && rowInPlace(first) && node.arguments.length <= 2 ? on : null;
          const inline = ref && ts.isCallExpression(ref) && ts.isPropertyAccessExpression(ref.expression) && ["collection", "collectionGroup", "doc"].some((m) => ref.getText(source).includes(`.${m}(`));
          if (ref && !inline) {
            const name = addressOf(ref);
            if (name) add(name, `a row written in ${path}`);
            else unread.push(where(node, `a row written through a reference the file does not address: ${ref.getText(source)}`));
          }
        }
      }
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const fn = node.expression.text;
        if (CLIENT_ADDRESS.has(fn) && node.arguments.length >= 2 && [...node.arguments.slice(2), ...evidence(node)].some((arg) => namesAnId(arg))) {
          const name = clientName(node);
          if (name) add(name, `a client address in ${path}`);
          else unread.push(where(node, `a client address whose collection is not written where it can be read: ${node.getText(source)}`));
        }
        if (CLIENT_WRITES.has(fn) && node.arguments.length >= 2 && node.arguments.slice(1).some((arg) => namesAnId(arg))) {
          const name = addressOf(node.arguments[0]);
          if (name) add(name, `a row written in ${path}`);
          else unread.push(where(node, `a row written through a reference the file does not address: ${node.arguments[0].getText(source)}`));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { stores, unread };
}

/** Every exported id builder whose parameters take an id a week mints, by its name and file. */
function idBuilders(files) {
  const found = new Map();
  for (const { path, raw } of files) {
    const code = stripSource(raw);
    for (const match of code.matchAll(/export function (\w+Id)\(([^)]*)\)\s*:\s*string/g)) {
      if (ID_A_WEEK_MINTS.test(match[2])) found.set(match[1], path);
    }
  }
  return found;
}

/**
 * The id builders that take an id a week mints, and the store each builds an
 * address in. `store: null`: it addresses no store, with why.
 */
const BUILDERS = {
  courseProgressId: "courseProgress",
  exerciseResponseId: "courseExerciseResponses",
  packCaseRecordId: "coursePacksAndCases",
  courseMaterialNoteId: "courseMaterialNotes",
  pairRecordId: "coursePairs",
  legacyCardId: {
    store: null,
    why: "the id of a card a page draws for feedback given before pieces of feedback existed: no row is stored by it",
  },
};

const TREE = storesKeyedOnAWeeksIds(FILES);

test("every store a run's weeks keep rows in is in the Save's table, in both directions, each with its reason", () => {
  const weekPlan = new Set([...kept.WORK_COLLECTIONS, ...kept.RECORD_COLLECTIONS].map(([collection]) => collection));
  const keyed = TREE.stores;
  const builders = new Set(
    Object.values(BUILDERS)
      .map((entry) => (typeof entry === "string" ? entry : entry.store))
      .filter(Boolean),
  );
  const found = new Set([...weekPlan, ...keyed.keys(), ...builders]);
  const table = new Set(Object.keys(SAVE_STORES));
  const missing = [...found].filter((name) => !table.has(name)).sort();
  assert.deepEqual(
    missing,
    [],
    "a store keyed on a week, or on an id a week mints, is not in SAVE_STORES (src/lib/courses/weekEdit/stillShown.ts): say whether the week editor's Save reads it for its question, and how a page finds its rows again",
  );
  const stale = [...table].filter((name) => !found.has(name)).sort();
  assert.deepEqual(stale, [], "SAVE_STORES names a store nothing finds any more");
  for (const [name, entry] of Object.entries(SAVE_STORES)) {
    assert.equal(typeof entry.read, "boolean", name);
    assert.ok(typeof entry.why === "string" && entry.why.length > 60, `${name} needs its reason`);
  }
});

test("every address, query and write in src that names an id a week mints is one the guard can read", () => {
  assert.deepEqual(
    TREE.unread,
    [],
    "the guard cannot tell which store these address, and each names an id a week mints: write the collection's name as a literal or a string constant, " +
      "or address it through a function that returns the reference, so the store is found and must be in SAVE_STORES",
  );
});

test("a store keyed on a source's id with no week field is found, as a module of its own and addressed only by a literal", () => {
  // Made up for this test, in the shape the review tried: a vote per person per source, keyed on run, person and source.
  const asModule = {
    path: "lib/firestore/courseSourceVotes.ts",
    raw:
      "/**\n * `courseSourceVotes/{runId}__{uid}__{sourceId}`: one person's vote on one source.\n */\n" +
      'export const COURSE_SOURCE_VOTES_COLLECTION = "courseSourceVotes";\n' +
      "export function courseSourceVoteId(runId: string, uid: string, sourceId: string): string {\n  return `${runId}__${uid}__${sourceId}`;\n}\n",
  };
  const asLiteral = {
    path: "app/api/courses/runs/[runId]/votes/[sourceId]/route.ts",
    raw:
      "export async function PUT() {\n" +
      '  await db.collection("courseSourceMarks").doc(`${runId}__${actor.uid}__${sourceId}`).set({ runId, uid: actor.uid, sourceId, vote: 1 });\n' +
      "}\n",
  };
  const keyed = storesKeyedOnAWeeksIds([...FILES, asModule, asLiteral]).stores;
  assert.ok(keyed.has("courseSourceVotes"), "a module keyed on a source's id with no week field is missed");
  assert.ok(keyed.has("courseSourceMarks"), "a store addressed only by a literal, keyed on a source's id, is missed");
  assert.ok(!Object.hasOwn(SAVE_STORES, "courseSourceVotes") && !Object.hasOwn(SAVE_STORES, "courseSourceMarks"), "the made-up stores are in the table");
  assert.equal(idBuilders([asModule]).get("courseSourceVoteId"), asModule.path, "its id builder is missed");
  // And every kind of id the model mints is a name the finder knows, alone and closing a longer name.
  for (const kind of ["source", "prompt", "pack", "case", "box", "answerBox", "task", "linkBox", "checkItem", "part"]) {
    assert.ok(ID_A_WEEK_MINTS.test(`${kind}Id`), kind);
    assert.ok(ID_A_WEEK_MINTS.test(`week${capital(kind)}Id`), `week${capital(kind)}Id`);
  }
  for (const other of ["resourceId", "contextId", "inboxId", "subtaskId", "ItemId"]) assert.ok(!ID_A_WEEK_MINTS.test(other), other);
});

/**
 * Made-up stores, each keyed on a source's id in one shape a store could
 * otherwise slip by in: each must be found by its name, or reported with its
 * file and line. None is in the table, so a tree holding any of them fails.
 */
const SHAPES = [
  {
    shape: "a collection named by a constant that is not exported",
    file: {
      path: "app/api/courses/runs/[runId]/votes-a/route.ts",
      raw:
        'const VOTES_COLLECTION = "courseVotesA";\n' +
        "export async function PUT() {\n" +
        "  await db.collection(VOTES_COLLECTION).doc(`${runId}__${uid}__${sourceId}`).set({ vote: 1 });\n" +
        "}\n",
    },
    found: "courseVotesA",
  },
  {
    shape: "a document id built into a local first",
    file: {
      path: "lib/courses/votesB.ts",
      raw:
        "export async function vote(db, runId, uid, sourceId) {\n" +
        "  const id = `${runId}__${uid}__${sourceId}`;\n" +
        '  await db.collection("courseVotesB").doc(id).set({ runId, uid, vote: 1 });\n' +
        "}\n",
    },
    found: "courseVotesB",
  },
  {
    shape: "a key named with something before the id, in camel case",
    file: {
      path: "lib/courses/votesC.ts",
      raw:
        "export async function votesOn(db, runId, weekItemId) {\n" +
        '  return db.collection("courseVotesC").where("runId", "==", runId).where("weekItemId", "==", weekItemId).get();\n' +
        "}\n",
    },
    found: "courseVotesC",
  },
  {
    shape: "a collection group read, written through a reference handed in",
    file: {
      path: "lib/courses/votesD.ts",
      raw:
        "export async function votesOn(db, sourceId) {\n" +
        '  return db.collectionGroup("votesD").where("sourceId", "==", sourceId).get();\n' +
        "}\n" +
        "export async function vote(parent, key) {\n" +
        '  await parent.collection("votesD").doc(key).set({ vote: 1 });\n' +
        "}\n",
    },
    found: "votesD",
  },
  {
    shape: "a document addressed by its path written out, at the top or under a run",
    file: {
      path: "lib/courses/votesE.ts",
      raw:
        "export async function vote(db, runId, uid, sourceId) {\n" +
        "  await db.doc(`courseVotesE/${runId}__${uid}__${sourceId}`).set({ vote: 1 });\n" +
        "  await db.doc(`courseRuns/${runId}/votesE/${uid}__${sourceId}`).set({ vote: 1 });\n" +
        "}\n",
    },
    found: ["courseVotesE", "votesE"],
  },
  {
    shape: "a collection whose name is built from a template",
    file: {
      path: "lib/courses/votesF.ts",
      raw:
        "export async function vote(db, kind, runId, sourceId) {\n" +
        "  await db.collection(`course${kind}Votes`).doc(`${runId}__${sourceId}`).set({ vote: 1 });\n" +
        "}\n",
    },
    reported: "lib/courses/votesF.ts:2",
  },
  {
    shape: "a collection held in a name, then addressed",
    file: {
      path: "lib/courses/votesG.ts",
      raw:
        'const VOTES = "courseVotesG";\n' +
        "export async function vote(db, uid, sourceId) {\n" +
        "  const col = db.collection(VOTES);\n" +
        "  await col.doc(`${uid}__${sourceId}`).set({ vote: 1 });\n" +
        "}\n",
    },
    found: "courseVotesG",
  },
  {
    shape: "a row written through a reference handed in from elsewhere",
    file: {
      path: "lib/courses/votesH.ts",
      raw:
        "export function vote(tx, ref, sourceId) {\n" +
        "  tx.set(ref, { sourceId, vote: 1 });\n" +
        "}\n" +
        "export async function voteIn(col, uid, sourceId) {\n" +
        "  await col.doc(`${uid}__${sourceId}`).set({ vote: 1 });\n" +
        "}\n",
    },
    reported: ["lib/courses/votesH.ts:2", "lib/courses/votesH.ts:5"],
  },
  {
    shape: "a row written straight through a reference handed in, with or without a merge",
    file: {
      path: "lib/courses/votesI.ts",
      raw:
        "export async function vote(ref, sourceId) {\n" +
        "  await ref.set({ sourceId, vote: 1 });\n" +
        "  await ref.set({ sourceId, vote: 2 }, { merge: true });\n" +
        "}\n",
    },
    reported: ["lib/courses/votesI.ts:2", "lib/courses/votesI.ts:3"],
  },
  {
    shape: "a row written by a transaction or a batch under a name of its own",
    file: {
      path: "lib/courses/votesJ.ts",
      raw:
        "export function vote(txn, ref, sourceId) {\n" +
        "  txn.set(ref, { sourceId, vote: 1 });\n" +
        "}\n" +
        "export function voteAll(db, ref, sourceId) {\n" +
        "  const b = writeBatch(db);\n" +
        "  b.set(ref, { sourceId, vote: 1 });\n" +
        "}\n",
    },
    reported: ["lib/courses/votesJ.ts:2", "lib/courses/votesJ.ts:6"],
  },
];

for (const { shape, file, found, reported } of SHAPES) {
  test(`a store in this shape is found or reported, never missed: ${shape}`, () => {
    const read = storesKeyedOnAWeeksIds([file]);
    for (const name of [found ?? []].flat()) {
      assert.ok(read.stores.has(name), `${name}: missed`);
      assert.ok(!Object.hasOwn(SAVE_STORES, name), `${name} is made up and must not be in the table`);
    }
    for (const at of [reported ?? []].flat()) {
      assert.ok(
        read.unread.some((line) => line.startsWith(`${at} `)),
        `${at}: not reported (${JSON.stringify(read.unread)})`,
      );
    }
    assert.ok(read.stores.size > 0 || read.unread.length > 0, "neither found nor reported");
    // Beside the tree, the guard's own first two tests would fail.
    const beside = storesKeyedOnAWeeksIds([...FILES, file]);
    const missing = [...beside.stores.keys()].filter((name) => !Object.hasOwn(SAVE_STORES, name));
    assert.ok(missing.length > 0 || beside.unread.length > 0, "the tree with this store passes the guard");
  });
}

test("every id builder taking an id a week mints is listed with the store it addresses, in both directions", () => {
  const found = idBuilders(FILES);
  assert.deepEqual([...found.keys()].sort(), Object.keys(BUILDERS).sort(), "an id builder takes an id a week mints and is not listed here");
  for (const [name, entry] of Object.entries(BUILDERS)) {
    const path = found.get(name);
    const file = FILES.find((each) => each.path === path);
    if (typeof entry === "string") {
      assert.ok(declaredIn(file).includes(entry), `${name} sits in ${path}, which does not declare ${entry}`);
      assert.equal(SAVE_STORES[entry]?.read, true, `${entry}'s rows are keyed on an id inside a week, so the Save reads them`);
    } else {
      assert.equal(entry.store, null);
      assert.ok(entry.why.length > 40, `${name} needs its reason`);
      assert.deepEqual(declaredIn(file), [], `${name} sits in ${path}, which declares a store`);
    }
  }
});

test("the stores the table marks as read are exactly the ones the Save reads, each by one equality on the run", () => {
  const read = Object.entries(SAVE_STORES)
    .filter(([, entry]) => entry.read)
    .map(([name]) => name)
    .sort();
  const counts = stripSource(readFileSync(join(SRC, "lib", "courses", "weekEdit", "counts.ts"), "utf8"), { keepStrings: true });
  // The rows' own type names the same stores, so a store read is a store folded.
  const rowsType = /export type HeldRows = \{([^}]*)\}/.exec(counts);
  assert.ok(rowsType, "HeldRows is not where this guard reads it");
  assert.deepEqual([...rowsType[1].matchAll(/(\w+): readonly Row\[\];/g)].map((m) => m[1]).sort(), read, "HeldRows and the table disagree");
  const start = counts.indexOf("export async function readSaveWork(");
  const end = counts.indexOf("\n}\n", start);
  assert.ok(start > 0 && end > start, "readSaveWork is not where this guard reads it");
  const body = counts.slice(start, end);
  // Each store, by its literal name or by the constant its module exports.
  const constants = new Map();
  for (const { raw } of FILES) {
    for (const [, constant, name] of raw.matchAll(/export const ([A-Z_]+_COLLECTION) = "([A-Za-z]+)"/g)) constants.set(constant, name);
  }
  const addressed = new Set();
  for (const [, literal] of body.matchAll(/\.collection\(\s*"([A-Za-z]+)"\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(literal);
  for (const [, constant] of body.matchAll(/\.collection\(\s*([A-Z_]+_COLLECTION)\s*\)\.where\("runId", "==", runId\)/g)) addressed.add(constants.get(constant));
  assert.deepEqual([...addressed].sort(), read, "readSaveWork does not read every store the table marks as read, by one equality on the run");
  // And each is folded: the rows go to `heldWorkOf` under the store's own name.
  for (const name of read) assert.match(body, new RegExp(`\\b${name}: rowsOf\\(`), `${name} is read and never folded`);
});
