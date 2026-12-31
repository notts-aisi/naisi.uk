/**
 * The walks of `tests/privacy-policy.test.mjs`, read from its syntax tree (no
 * run): every call of a helper that holds a walk of the tree to a list, with
 * the description it passes, which is the name an entry of
 * `tests/policy-awaiting.registry.mjs` holds a file for.
 *
 * A description that is not a plain string (a template with a part decided at
 * run time, a variable) is RETURNED in `unreadable`, never skipped: an entry
 * could not name it.
 */
import ts from "typescript";

/** The helpers that hold a walk to a list and read the registry, each taking its description third. */
export const WALK_HELPERS = ["assertExactlyTheseFiles"];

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
