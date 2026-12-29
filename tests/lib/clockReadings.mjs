/**
 * Reads one file of test code for the ways it can hold work to a clock, for
 * `tests/clock-time-bounds.test.mjs`.
 *
 * Read with TypeScript's parser, so a string, a template, a comment or a
 * regular expression is never taken for code.
 *
 * WHAT COUNTS AS READING THE CLOCK: `performance.now()`, `Date.now()`,
 * `process.hrtime()`, `process.hrtime.bigint()`, and `new Date().getTime()`
 * or `.valueOf()`. A CLOCK NAME is a name the file sets, by `const`, `let`,
 * `var` or a plain `=`, to one of those, to one of those plus something (a
 * deadline), or to one of those minus something that is not itself a reading
 * (a moment before now). A reading minus a reading is a length of time, not a
 * moment, and does not make a clock name. Names are matched across the whole
 * file, whatever function they are in.
 *
 * What it hands back, each with the line it is on and the code as written:
 *  - `measurements`: a subtraction whose two sides are both a clock reading
 *    or a clock name (`performance.now() - started`), and a comparison of a
 *    clock reading or name with an expression holding another
 *    (`Date.now() < until`): how long the clock ran, measured.
 *  - `ceilings`: an upper bound on something named for a measured time: a
 *    comparison whose smaller side (left of `<` or `<=`, right of `>` or
 *    `>=`) mentions `took`, `cpu` or `elapsed`, as a name or a property, and
 *    `expect(…).toBeLessThan(…)` or `toBeLessThanOrEqual(…)` around one.
 *  - `costBounds`: every call of `assertCostUnder`, with its ceiling as a
 *    number when it is written as one or as a name the file sets once to one,
 *    and `null` when it is not.
 *  - `cpuReads`: every mention of `process.cpuUsage`, `process.threadCpuUsage`
 *    or `process.resourceUsage`.
 *  - `unresolved`: a `performance.now()` or `process.hrtime` reading that is
 *    neither given a name nor part of a measurement, so this reader cannot
 *    tell what it is for. (`Date.now()` is read as a date far more often
 *    than as a clock, so one that is neither is taken for a date and not
 *    reported.)
 *
 * WHAT IT DOES NOT READ, and so passes without a word: a `Date` object's
 * arithmetic (`new Date() - started`, `+new Date()`); `performance.mark` and
 * `measure`, `performance.timeOrigin`, `console.time`; `hrtime` or `now`
 * imported as a bare name; a measured time renamed as it is taken out
 * (`const { took: t } = …`) or copied into a name of another kind
 * (`const t = run.took`) and then compared; `assertCostUnder` imported under
 * another name.
 */
import ts from "typescript";

const MEASURED_NAMES = new Set(["took", "cpu", "elapsed"]);
const CPU_READERS = new Set(["cpuUsage", "threadCpuUsage", "resourceUsage"]);
const RELATIONAL = new Set([
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

function unwrap(node) {
  let at = node;
  while (at && (ts.isParenthesizedExpression(at) || ts.isAwaitExpression(at) || ts.isNonNullExpression(at) || ts.isAsExpression?.(at))) {
    at = at.expression;
  }
  return at;
}

const isName = (node, text) => node && ts.isIdentifier(node) && node.text === text;
const isAccess = (node, object, name) => node && ts.isPropertyAccessExpression(node) && isName(node.expression, object) && node.name.text === name;

/** What kind of clock reading this call is ("wall" for one the reader reports when it is left unexplained), or null. */
function clockReading(at) {
  if (!at || !ts.isCallExpression(at)) return null;
  const callee = at.expression;
  if (!ts.isPropertyAccessExpression(callee)) return null;
  const method = callee.name.text;
  // performance.now(), globalThis.performance.now()
  if (method === "now") {
    const object = callee.expression;
    if (isName(object, "performance") || (ts.isPropertyAccessExpression(object) && object.name.text === "performance")) return "wall";
    if (isName(object, "Date")) return "date";
    return null;
  }
  // process.hrtime(), process.hrtime.bigint()
  if (isAccess(callee, "process", "hrtime")) return "wall";
  if (method === "bigint" && isAccess(callee.expression, "process", "hrtime")) return "wall";
  // new Date().getTime(), new Date().valueOf()
  if ((method === "getTime" || method === "valueOf") && ts.isNewExpression(unwrap(callee.expression))) {
    const made = unwrap(callee.expression);
    if (isName(made.expression, "Date") && (made.arguments?.length ?? 0) === 0) return "date";
  }
  return null;
}

function mentions(node, test) {
  let found = false;
  const visit = (child) => {
    if (found) return;
    if (test(child)) {
      found = true;
      return;
    }
    ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

/** `took`, `cpu` or `elapsed`, as a name or as a property. */
const mentionsMeasured = (node) => mentions(node, (child) => ts.isIdentifier(child) && MEASURED_NAMES.has(child.text));

/**
 * @param {string} source the file's text
 * @param {string} [fileName] decides how it is parsed (`.ts` and `.tsx` as TypeScript, anything else as JavaScript)
 */
export function clockReadings(source, fileName = "file.mjs") {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const at = (node) => ({ line: lineOf(node), text: node.getText(sf).replace(/\s+/g, " ") });

  const out = { measurements: [], ceilings: [], costBounds: [], cpuReads: [], unresolved: [], parseErrors: sf.parseDiagnostics.length };

  // Every name the file sets, with what it sets it to, and every numeric constant by name.
  const settings = [];
  const numbers = new Map();
  const visitNames = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      settings.push([node.name.text, node.initializer]);
      const init = unwrap(node.initializer);
      const value = ts.isNumericLiteral(init) ? Number(init.text.replace(/_/g, "")) : NaN;
      const seen = numbers.get(node.name.text) ?? new Set();
      seen.add(value);
      numbers.set(node.name.text, seen);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) {
      settings.push([node.left.text, node.right]);
    }
    ts.forEachChild(node, visitNames);
  };
  visitNames(sf);

  // The clock names: first a name set to a reading itself, then one set to a
  // reading plus anything, or minus anything that is not itself a reading (a
  // deadline, or a moment before now; a reading minus a reading is a length
  // of time, not a moment).
  const clockNames = new Set(settings.filter(([, init]) => clockReading(unwrap(init)) !== null).map(([name]) => name));
  const holdsAReading = (node) => mentions(node, (child) => clockReading(child) !== null || (ts.isIdentifier(child) && clockNames.has(child.text)));
  const setsAClockName = (init) => {
    const bare = unwrap(init);
    if (clockReading(bare)) return true;
    if (!ts.isBinaryExpression(bare) || clockReading(unwrap(bare.left)) === null) return false;
    if (bare.operatorToken.kind === ts.SyntaxKind.PlusToken) return true;
    return bare.operatorToken.kind === ts.SyntaxKind.MinusToken && !holdsAReading(bare.right);
  };
  for (const [name, init] of settings) if (setsAClockName(init)) clockNames.add(name);

  const clocky = (node) => {
    const bare = unwrap(node);
    return clockReading(bare) !== null || (ts.isIdentifier(bare) && clockNames.has(bare.text));
  };

  // The readings a measurement or a name accounts for.
  const explained = new Set();
  const explain = (node) =>
    mentions(node, (child) => {
      if (clockReading(child)) explained.add(child);
      return false;
    });

  const visit = (node) => {
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.MinusToken && clocky(node.left) && clocky(node.right)) {
        out.measurements.push(at(node));
        explain(node);
      } else if (RELATIONAL.has(op)) {
        if ((clocky(node.left) && holdsAReading(node.right)) || (clocky(node.right) && holdsAReading(node.left))) {
          out.measurements.push(at(node));
          explain(node);
        }
        const smaller = op === ts.SyntaxKind.LessThanToken || op === ts.SyntaxKind.LessThanEqualsToken ? node.left : node.right;
        if (mentionsMeasured(smaller)) out.ceilings.push(at(node));
      } else if (op === ts.SyntaxKind.EqualsToken && setsAClockName(node.right)) {
        explain(node.right);
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name) && setsAClockName(node.initializer)) {
      explain(node.initializer);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee) && (callee.name.text === "toBeLessThan" || callee.name.text === "toBeLessThanOrEqual")) {
        let subject = callee.expression;
        while (subject && ts.isPropertyAccessExpression(subject)) subject = subject.expression;
        if (subject && ts.isCallExpression(subject) && isName(subject.expression, "expect") && subject.arguments[0] && mentionsMeasured(subject.arguments[0])) {
          out.ceilings.push(at(node));
        }
      }
      if (isName(callee, "assertCostUnder")) {
        const ceiling = node.arguments[1] ? unwrap(node.arguments[1]) : null;
        let bound = null;
        if (ceiling && ts.isNumericLiteral(ceiling)) bound = Number(ceiling.text.replace(/_/g, ""));
        else if (ceiling && ts.isIdentifier(ceiling)) {
          const values = numbers.get(ceiling.text);
          if (values && values.size === 1) {
            const [only] = values;
            if (Number.isFinite(only)) bound = only;
          }
        }
        out.costBounds.push({ ...at(node), bound, ceiling: ceiling ? ceiling.getText(sf) : "(none)" });
      }
    }
    if (ts.isPropertyAccessExpression(node) && isName(node.expression, "process") && CPU_READERS.has(node.name.text)) {
      out.cpuReads.push(at(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  // Last: a wall-clock reading nothing above accounts for.
  const visitReadings = (node) => {
    if (clockReading(node) === "wall" && !explained.has(node)) out.unresolved.push(at(node));
    ts.forEachChild(node, visitReadings);
  };
  visitReadings(sf);
  return out;
}
