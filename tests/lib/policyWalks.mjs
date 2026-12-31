/**
 * The walks of `tests/privacy-policy.test.mjs`, read from its syntax tree (no
 * run).
 *
 *  - `walkCallsOf`: every call of a helper that holds a walk of the tree to a
 *    list, with the description it passes, which is the name an entry of
 *    `tests/policy-awaiting.registry.mjs` holds a file for. A description that
 *    is not a plain string (a template with a part decided at run time, a
 *    variable) is RETURNED in `unreadable`, never skipped: an entry could not
 *    name it.
 *  - `walkSitesOf`: every place the file reads a folder. A WALKER is a
 *    function of the file whose body reads a folder (Node's `readdirSync`,
 *    `readdir`, `opendir`, `glob` and their kin) or calls a walker; a SITE is a
 *    call of a walker, or a folder read, outside every walker's own body. Each
 *    site is ROUTED when what it found reaches the first argument of a helper
 *    (inside it, or through a `const` that the helper is handed in the same
 *    block), and otherwise is keyed by the test or describe it sits in and its
 *    own text with the white space taken out, for a guard to hold to a list.
 *  - `folderImportsOf`: what the file imports from Node's file system and
 *    process modules, so a guard sees a new way of reading a folder.
 */
import ts from "typescript";

/** The helpers that hold a walk to a list and read the registry, each taking its description third. */
export const WALK_HELPERS = ["assertExactlyTheseFiles", "assertWalkFinds"];

/** Node's calls that read a folder. */
const FOLDER_READS = new Set(["readdirSync", "readdir", "opendirSync", "opendir", "globSync", "glob"]);

const lineOf = (file, node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;

/** A string the code writes whole: a literal, or a template with no part decided at run time. */
function plainString(node) {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text;
  return null;
}

/** Every call of a helper in `source`, with its description, and those whose description cannot be read. */
export function walkCallsOf(source, helpers = WALK_HELPERS) {
  const file = ts.createSourceFile("policy.test.mjs", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const calls = [];
  const unreadable = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && helpers.includes(node.expression.text)) {
      const what = plainString(node.arguments[2]);
      const at = { helper: node.expression.text, line: lineOf(file, node) };
      if (what === null) unreadable.push({ ...at, text: node.arguments[2]?.getText(file) ?? "(none)" });
      else calls.push({ ...at, what });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { calls, unreadable };
}

/** The descriptions passed more than once: a file held for one would be held for every walk that passes it. */
export function repeatedDescriptions(calls) {
  const seen = new Map();
  for (const call of calls) seen.set(call.what, (seen.get(call.what) ?? 0) + 1);
  return [...seen].filter(([, count]) => count > 1).map(([what]) => what).sort();
}

const parse = (source) => ts.createSourceFile("policy.test.mjs", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

/** The name a call is made by: `name(` or `<anything>.name(`. */
function calleeName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return callee.text;
  if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
  return null;
}

/** Every named function of the file: a declaration, or a `const` given an arrow or a function. */
function namedFunctions(file) {
  const out = [];
  const visit = (node) => {
    if (ts.isFunctionDeclaration(node) && node.name) out.push({ name: node.name.text, node });
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      out.push({ name: node.name.text, node: node.initializer });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

const within = (inner, outer) => inner.getStart() >= outer.getStart() && inner.getEnd() <= outer.getEnd();

function callsIn(node, test) {
  const out = [];
  const visit = (child) => {
    if (ts.isCallExpression(child) && test(child)) out.push(child);
    ts.forEachChild(child, visit);
  };
  visit(node);
  return out;
}

const namesIdentifier = (node, name) => {
  let hit = false;
  const visit = (child) => {
    if (hit) return;
    if (ts.isIdentifier(child) && child.text === name) hit = true;
    else ts.forEachChild(child, visit);
  };
  visit(node);
  return hit;
};

/** The title of the innermost `test(`, `it(` or `describe(` around a node, as written. */
function titleAround(node, file) {
  for (let at = node.parent; at; at = at.parent) {
    if (ts.isCallExpression(at) && ts.isIdentifier(at.expression) && ["test", "it", "describe"].includes(at.expression.text)) {
      const title = at.arguments[0];
      if (!title) continue;
      return ts.isStringLiteral(title) || ts.isNoSubstitutionTemplateLiteral(title) ? title.text : title.getText(file);
    }
  }
  return "(top level)";
}

/** The helper call a site's finding reaches, or null. */
function routeOf(site) {
  const helperOf = (call) => WALK_HELPERS.includes(calleeName(call) ?? "") && ts.isIdentifier(call.expression);
  for (let at = site.parent; at; at = at.parent) {
    if (ts.isCallExpression(at) && helperOf(at) && at.arguments[0] && within(site, at.arguments[0])) return at;
    if (ts.isVariableDeclaration(at)) {
      if (!ts.isIdentifier(at.name) || !at.initializer || !within(site, at.initializer)) return null;
      let block = at.parent;
      while (block && !ts.isBlock(block) && !ts.isSourceFile(block)) block = block.parent;
      const handed = callsIn(block, (call) => helperOf(call) && call.arguments[0] !== undefined && namesIdentifier(call.arguments[0], at.name.text));
      return handed[0] ?? null;
    }
    if (ts.isFunctionLike(at)) return null;
  }
  return null;
}

/** Every walker of the file, and every site: routed (with the description it reaches) or keyed. */
export function walkSitesOf(source) {
  const file = parse(source);
  const functions = namedFunctions(file);
  const walkers = new Set();
  for (let grew = true; grew; ) {
    grew = false;
    for (const { name, node } of functions) {
      if (walkers.has(name)) continue;
      const reads = callsIn(node, (call) => {
        const callee = calleeName(call);
        return callee !== null && (FOLDER_READS.has(callee) || (ts.isIdentifier(call.expression) && walkers.has(callee)));
      });
      if (reads.length > 0) {
        walkers.add(name);
        grew = true;
      }
    }
  }
  const bodies = functions.filter(({ name }) => walkers.has(name)).map(({ node }) => node);
  const sites = callsIn(file, (call) => {
    const callee = calleeName(call);
    if (callee === null) return false;
    const reads = FOLDER_READS.has(callee) || (ts.isIdentifier(call.expression) && walkers.has(callee));
    return reads && !bodies.some((body) => within(call, body));
  }).map((call) => {
    const helper = routeOf(call);
    const what = helper ? plainString(helper.arguments[2]) : null;
    return {
      line: lineOf(file, call),
      key: `${titleAround(call, file)} :: ${call.getText(file).replace(/\s+/g, "")}`,
      routedBy: helper ? (what ?? helper.arguments[2]?.getText(file) ?? "(none)") : null,
    };
  });
  return { walkers: [...walkers].sort(), sites };
}

/**
 * What the file imports that could read a folder: each name it takes from
 * Node's file system and process modules (`node:fs: readdirSync`), and each of
 * its own modules (`./lib/...`), whose functions this reader does not see
 * into. Dynamic imports of a written string are read too.
 */
export function folderImportsOf(source) {
  const file = parse(source);
  const out = [];
  const READER = /^(?:node:)?(?:fs|fs\/promises|child_process)$/;
  const take = (from, names) => {
    if (READER.test(from)) out.push(...names.map((name) => `${from}: ${name}`));
    else if (from.startsWith(".")) out.push(from);
  };
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    const names = [];
    if (!clause) names.push("(side effects)");
    if (clause?.name) names.push("default");
    const bindings = clause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) names.push(`* as ${bindings.name.text}`);
    if (bindings && ts.isNamedImports(bindings)) names.push(...bindings.elements.map((element) => (element.propertyName ?? element.name).text));
    take(statement.moduleSpecifier.text, names);
  }
  for (const call of callsIn(file, (node) => node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
    const from = plainString(call.arguments[0]);
    if (from === null) out.push(`(an import this reader cannot read: ${call.getText(file).replace(/\s+/g, "")})`);
    else take(from, ["(dynamic)"]);
  }
  return out.sort();
}
