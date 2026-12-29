/**
 * Reads one file of test code for the ways it can hold work to a clock, for
 * `tests/clock-time-bounds.test.mjs`.
 *
 * Read with TypeScript's parser, so a string, a template, a comment or a
 * regular expression is never taken for code.
 *
 * WHAT COUNTS AS READING THE CLOCK: `performance.now()`, `Date.now()`,
 * `process.hrtime()`, `process.hrtime.bigint()`, `new Date()` with nothing
 * in the brackets, and `new Date().getTime()` or `.valueOf()`. Each is read
 * by what the file calls it: `performance` imported under another name
 * (`import { performance as perf } from "node:perf_hooks"`, or taken out of
 * an import or any object as `{ performance: perf }`, or set as
 * `const perf = performance`), `now` taken out of `performance` or `Date`
 * (`const { now } = performance`, `const now = Date.now`, or bound with
 * `.bind`), and `hrtime` imported from `node:process` or taken out of
 * `process`.
 *
 * A CLOCK NAME is a name the file sets, by `const`, `let`, `var` or a plain
 * `=`, to a reading, to a reading plus something (a deadline), or to a
 * reading minus something that is not itself a reading (a moment before
 * now). A reading minus a reading is a length of time, not a moment, and does
 * not make a clock name. Names are matched across the whole file, whatever
 * function they are in.
 *
 * A MEASURED NAME is `took`, `cpu` or `elapsed`, as a name or a property, and
 * any name the file sets from one: taken out as one
 * (`const { took: ms } = cost`), copied from one (`const t = run.took`), or
 * set to `Math.min`, `max`, `round`, `floor` or `ceil` of something that
 * holds one.
 *
 * What it hands back, each with the line it is on and the code as written:
 *  - `measurements`: a subtraction whose two sides are both a clock reading
 *    or a clock name (`performance.now() - started`), and a comparison of a
 *    clock reading or name with an expression holding another
 *    (`Date.now() < until`): how long the clock ran, measured.
 *  - `ceilings` and `floors`: EVERY comparison (`<`, `<=`, `>`, `>=`, and
 *    `expect(…).toBeLessThan`, `toBeGreaterThan` and their `OrEqual`) that
 *    mentions a measured name on either side. It is a ceiling when a measured
 *    name is on its smaller side and a floor otherwise; a floor is listed so
 *    that one written to fail (`if (run.took > 50) assert.fail()`,
 *    `assert.equal(run.took >= 50, false)`, `assert.ok(!(run.took >= 50))`)
 *    is seen, since the reader cannot tell which way a test reads it.
 *  - `costBounds`: every call of `assertCostUnder` and `assertCostInStep`,
 *    with its ceiling (and, for the second, its multiple) as a number when it
 *    is written as one or as a name the file sets once to one and never sets
 *    again, and `null` when it is not.
 *  - `cpuReads`: every mention of `process.cpuUsage`, `threadCpuUsage` or
 *    `resourceUsage`, and every import of one from `node:process`.
 *  - `limits`: every wall-clock limit a test can fail by: a call of
 *    `timeBoxed` (the box's run limit), an option named `timeout` or
 *    `loadLimitMs`, a call of `AbortSignal.timeout`, and a `Promise.race`
 *    with a `setTimeout` in it. Each with its `kind`.
 *  - `unresolved`: a `performance.now()` or `process.hrtime` reading that is
 *    neither given a name nor part of a measurement, so this reader cannot
 *    tell what it is for. (`Date.now()` and `new Date()` are read as a date
 *    far more often than as a clock, so one that is neither is taken for a
 *    date and not reported.)
 *
 * WHAT IT DOES NOT READ, and so passes without a word: `performance.mark`
 * and `measure`, `performance.timeOrigin`, `console.time`; a clock handed in
 * from another module (a helper that returns `performance.now()`); a reading
 * or a measured value kept in an object or an array and compared from there
 * (`times[0] < 50`); a measured value passed through any other function
 * before it is compared; `assertCostUnder` or `assertCostInStep` imported
 * under another name; and a timer a test waits on that is not raced
 * (`await new Promise((r) => setTimeout(r, 400))`), which is a sleep, not a
 * limit.
 */
import ts from "typescript";

const MEASURED = new Set(["took", "cpu", "elapsed"]);
const CPU_READERS = new Set(["cpuUsage", "threadCpuUsage", "resourceUsage"]);
const ROUNDING = new Set(["min", "max", "round", "floor", "ceil"]);
const LIMIT_OPTIONS = new Set(["timeout", "loadLimitMs"]);
const COST_CHECKS = new Set(["assertCostUnder", "assertCostInStep"]);
const LESS = new Set([ts.SyntaxKind.LessThanToken, ts.SyntaxKind.LessThanEqualsToken]);
const GREATER = new Set([ts.SyntaxKind.GreaterThanToken, ts.SyntaxKind.GreaterThanEqualsToken]);
const ASSIGNING = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.PercentEqualsToken,
  ts.SyntaxKind.AsteriskAsteriskEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

function unwrap(node) {
  let at = node;
  while (at && (ts.isParenthesizedExpression(at) || ts.isAwaitExpression(at) || ts.isNonNullExpression(at) || ts.isAsExpression?.(at))) {
    at = at.expression;
  }
  return at;
}

const isName = (node, text) => node && ts.isIdentifier(node) && node.text === text;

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

/** The module an `import` or a `require`/`import()` of a string names, or null. */
function moduleNamed(node) {
  const bare = unwrap(node);
  if (!bare || !ts.isCallExpression(bare)) return null;
  const isImport = bare.expression.kind === ts.SyntaxKind.ImportKeyword || isName(bare.expression, "require");
  const [first] = bare.arguments;
  return isImport && first && ts.isStringLiteralLike(first) ? first.text : null;
}
const PERF_HOOKS = new Set(["perf_hooks", "node:perf_hooks"]);
const PROCESS = new Set(["process", "node:process"]);

/**
 * @param {string} source the file's text
 * @param {string} [fileName] decides how it is parsed (`.ts` and `.tsx` as TypeScript, anything else as JavaScript)
 */
export function clockReadings(source, fileName = "file.mjs") {
  const kind = fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : fileName.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  const at = (node) => ({ line: lineOf(node), text: node.getText(sf).replace(/\s+/g, " ") });

  const out = {
    measurements: [],
    ceilings: [],
    floors: [],
    costBounds: [],
    cpuReads: [],
    limits: [],
    unresolved: [],
    parseErrors: sf.parseDiagnostics.length,
  };

  // --- What the file calls the clock -------------------------------------
  const perfNames = new Set(["performance"]); // names for `performance`
  const perfModules = new Set(); // names for the perf_hooks module
  const processNames = new Set(["process"]); // names for `process`
  const clockFns = new Map(); // a bare name that reads the clock -> "wall" | "date"
  const isPerf = (node) => {
    const bare = unwrap(node);
    if (!bare) return false;
    if (ts.isIdentifier(bare)) return perfNames.has(bare.text);
    return ts.isPropertyAccessExpression(bare) && bare.name.text === "performance";
  };
  const isProcess = (node) => {
    const bare = unwrap(node);
    return Boolean(bare) && ((ts.isIdentifier(bare) && processNames.has(bare.text)) || (ts.isPropertyAccessExpression(bare) && bare.name.text === "process"));
  };
  /** `performance.now` or `Date.now` (or bound), as a value: the kind it reads, or null. */
  const nowFunction = (node) => {
    let bare = unwrap(node);
    if (bare && ts.isCallExpression(bare) && ts.isPropertyAccessExpression(bare.expression) && bare.expression.name.text === "bind") bare = unwrap(bare.expression.expression);
    if (!bare || !ts.isPropertyAccessExpression(bare) || bare.name.text !== "now") return null;
    if (isPerf(bare.expression)) return "wall";
    if (isName(bare.expression, "Date")) return "date";
    return null;
  };

  const learn = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteralLike(node.moduleSpecifier)) {
      const from = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (clause && (PERF_HOOKS.has(from) || PROCESS.has(from))) {
        if (clause.name) (PERF_HOOKS.has(from) ? perfModules : processNames).add(clause.name.text);
        const bindings = clause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) (PERF_HOOKS.has(from) ? perfModules : processNames).add(bindings.name.text);
        if (bindings && ts.isNamedImports(bindings)) {
          for (const element of bindings.elements) {
            const imported = (element.propertyName ?? element.name).text;
            if (PERF_HOOKS.has(from) && imported === "performance") perfNames.add(element.name.text);
            if (PROCESS.has(from) && imported === "hrtime") clockFns.set(element.name.text, "wall");
            if (PROCESS.has(from) && CPU_READERS.has(imported)) out.cpuReads.push(at(element));
          }
        }
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrap(node.initializer);
      const from = moduleNamed(init);
      if (ts.isIdentifier(node.name)) {
        if (from !== null && PERF_HOOKS.has(from)) perfModules.add(node.name.text);
        if (from !== null && PROCESS.has(from)) processNames.add(node.name.text);
        if (isPerf(init) || (ts.isPropertyAccessExpression(init) && init.name.text === "performance")) perfNames.add(node.name.text);
        const fn = nowFunction(init);
        if (fn) clockFns.set(node.name.text, fn);
      }
      if (ts.isObjectBindingPattern(node.name)) {
        for (const element of node.name.elements) {
          if (!ts.isIdentifier(element.name)) continue;
          const property = element.propertyName && ts.isIdentifier(element.propertyName) ? element.propertyName.text : element.name.text;
          if (property === "performance") perfNames.add(element.name.text);
          if (property === "now" && isPerf(init)) clockFns.set(element.name.text, "wall");
          if (property === "now" && isName(init, "Date")) clockFns.set(element.name.text, "date");
          if (property === "hrtime" && (isProcess(init) || (from !== null && PROCESS.has(from)))) clockFns.set(element.name.text, "wall");
          if (CPU_READERS.has(property) && (isProcess(init) || (from !== null && PROCESS.has(from)))) out.cpuReads.push(at(element));
        }
      }
    }
    ts.forEachChild(node, learn);
  };
  learn(sf);
  // `perf_hooks.performance` reads as `performance` through the module's name.
  const isPerfModuleMember = (node) => ts.isPropertyAccessExpression(node) && node.name.text === "performance" && ts.isIdentifier(node.expression) && perfModules.has(node.expression.text);

  /** What kind of clock reading this node is ("wall" for one the reader reports when it is left unexplained), or null. */
  const clockReading = (node) => {
    if (!node) return null;
    if (ts.isNewExpression(node)) return isName(node.expression, "Date") && (node.arguments?.length ?? 0) === 0 ? "date" : null;
    if (!ts.isCallExpression(node)) return null;
    const callee = node.expression;
    if (ts.isIdentifier(callee)) return clockFns.get(callee.text) ?? null;
    if (!ts.isPropertyAccessExpression(callee)) return null;
    const method = callee.name.text;
    if (method === "now") {
      if (isPerf(callee.expression) || isPerfModuleMember(callee.expression)) return "wall";
      if (isName(callee.expression, "Date")) return "date";
      return null;
    }
    if (method === "hrtime" && isProcess(callee.expression)) return "wall";
    if (method === "bigint") {
      const inner = callee.expression;
      if (ts.isPropertyAccessExpression(inner) && inner.name.text === "hrtime" && isProcess(inner.expression)) return "wall";
      if (ts.isIdentifier(inner) && clockFns.get(inner.text) === "wall") return "wall";
    }
    if ((method === "getTime" || method === "valueOf") && clockReading(unwrap(callee.expression)) === "date") return "date";
    return null;
  };

  // --- Every name the file sets, and what to -------------------------------
  const settings = [];
  const numbers = new Map();
  const reassigned = new Set();
  const visitNames = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      settings.push([node.name.text, node.initializer]);
      const init = unwrap(node.initializer);
      const value = ts.isNumericLiteral(init) ? Number(init.text.replace(/_/g, "")) : NaN;
      const seen = numbers.get(node.name.text) ?? new Set();
      seen.add(value);
      numbers.set(node.name.text, seen);
    }
    if (ts.isBinaryExpression(node) && ASSIGNING.has(node.operatorToken.kind) && ts.isIdentifier(node.left)) {
      reassigned.add(node.left.text);
      if (node.operatorToken.kind === ts.SyntaxKind.EqualsToken) settings.push([node.left.text, node.right]);
    }
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) && ts.isIdentifier(node.operand)) {
      if (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken) reassigned.add(node.operand.text);
    }
    ts.forEachChild(node, visitNames);
  };
  visitNames(sf);

  // The clock names: first a name set to a reading itself, then one set to a
  // reading plus anything, or minus anything that is not itself a reading.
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

  // The measured names: the three, and every name set from one.
  const measured = new Set(MEASURED);
  const mentionsMeasured = (node) => mentions(node, (child) => ts.isIdentifier(child) && measured.has(child.text));
  const copiesAMeasure = (init) => {
    const bare = unwrap(init);
    if (!bare) return false;
    if (ts.isIdentifier(bare)) return measured.has(bare.text);
    if (ts.isPropertyAccessExpression(bare)) return measured.has(bare.name.text);
    if (ts.isCallExpression(bare) && ts.isPropertyAccessExpression(bare.expression) && isName(bare.expression.expression, "Math") && ROUNDING.has(bare.expression.name.text)) {
      return bare.arguments.some((argument) => mentionsMeasured(argument));
    }
    return false;
  };
  for (let grew = true; grew; ) {
    grew = false;
    const add = (name) => {
      if (!measured.has(name)) {
        measured.add(name);
        grew = true;
      }
    };
    const visitMeasures = (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        if (ts.isIdentifier(node.name) && copiesAMeasure(node.initializer)) add(node.name.text);
        if (ts.isObjectBindingPattern(node.name)) {
          for (const element of node.name.elements) {
            const property = element.propertyName && ts.isIdentifier(element.propertyName) ? element.propertyName.text : null;
            if (property && MEASURED.has(property) && ts.isIdentifier(element.name)) add(element.name.text);
          }
        }
      }
      ts.forEachChild(node, visitMeasures);
    };
    visitMeasures(sf);
  }

  /** A ceiling or a multiple handed to a cost check, as a number, or null. */
  const numberOf = (node) => {
    const bare = node ? unwrap(node) : null;
    if (!bare) return null;
    if (ts.isNumericLiteral(bare)) return Number(bare.text.replace(/_/g, ""));
    if (!ts.isIdentifier(bare) || reassigned.has(bare.text)) return null;
    const values = numbers.get(bare.text);
    if (!values || values.size !== 1) return null;
    const [only] = values;
    return Number.isFinite(only) ? only : null;
  };

  // --- The readings ---------------------------------------------------------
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
      } else if (LESS.has(op) || GREATER.has(op)) {
        if ((clocky(node.left) && holdsAReading(node.right)) || (clocky(node.right) && holdsAReading(node.left))) {
          out.measurements.push(at(node));
          explain(node);
        }
        const smaller = LESS.has(op) ? node.left : node.right;
        const larger = LESS.has(op) ? node.right : node.left;
        if (mentionsMeasured(smaller)) out.ceilings.push(at(node));
        else if (mentionsMeasured(larger)) out.floors.push(at(node));
      } else if (op === ts.SyntaxKind.EqualsToken && setsAClockName(node.right)) {
        explain(node.right);
      }
    }
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name) && setsAClockName(node.initializer)) {
      explain(node.initializer);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text;
        const upper = method === "toBeLessThan" || method === "toBeLessThanOrEqual";
        const lower = method === "toBeGreaterThan" || method === "toBeGreaterThanOrEqual";
        if (upper || lower) {
          let subject = callee.expression;
          while (subject && ts.isPropertyAccessExpression(subject)) subject = subject.expression;
          if (subject && ts.isCallExpression(subject) && isName(subject.expression, "expect") && subject.arguments[0] && mentionsMeasured(subject.arguments[0])) {
            (upper ? out.ceilings : out.floors).push(at(node));
          }
        }
        if (method === "timeout" && isName(callee.expression, "AbortSignal")) out.limits.push({ ...at(node), kind: "timeout" });
        if (method === "race" && isName(callee.expression, "Promise") && mentions(node, (child) => ts.isCallExpression(child) && isName(child.expression, "setTimeout"))) {
          out.limits.push({ ...at(node), kind: "timer race" });
        }
      }
      if (ts.isIdentifier(callee) && COST_CHECKS.has(callee.text)) {
        const inStep = callee.text === "assertCostInStep";
        out.costBounds.push({
          ...at(node),
          check: callee.text,
          bound: numberOf(node.arguments[1]),
          ceiling: node.arguments[1] ? node.arguments[1].getText(sf) : "(none)",
          multiple: inStep ? numberOf(node.arguments[2]) : undefined,
          multipleText: inStep ? (node.arguments[2] ? node.arguments[2].getText(sf) : "(none)") : undefined,
        });
      }
      if (ts.isIdentifier(callee) && callee.text === "timeBoxed") out.limits.push({ ...at(node), kind: "time box" });
    }
    if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && LIMIT_OPTIONS.has(node.name.text)) {
      out.limits.push({ ...at(node), kind: "timeout" });
    }
    if (ts.isShorthandPropertyAssignment(node) && LIMIT_OPTIONS.has(node.name.text)) {
      out.limits.push({ ...at(node), kind: "timeout" });
    }
    if (ts.isPropertyAccessExpression(node) && isProcess(node.expression) && CPU_READERS.has(node.name.text)) {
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
