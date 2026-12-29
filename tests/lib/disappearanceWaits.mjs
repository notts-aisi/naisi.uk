/**
 * Finds every wait in a browser spec or harness file that waits for something
 * to GO, and says what the thing that goes is picked out by.
 *
 * Read with TypeScript's parser (the same one other guards here use), so a
 * string, a template or a regular expression never confuses the reading, and a
 * name is looked up where JavaScript would look it up: in the function the
 * wait is in and the ones around it, declared before the wait.
 *
 * WHAT COUNTS AS A WAIT FOR SOMETHING TO GO (the forms both browser suites
 * use, read off the tree, and the expect forms in case one arrives):
 *  - `<locator>.waitFor({ state: "detached" | "hidden" })`, the options in any order;
 *  - a polled wait, `waitFor(label, async () => (await <locator>.count()) === 0)`
 *    or `!(await <locator>.isVisible())`, in a call whose name starts with
 *    `wait` or `poll`;
 *  - `waitForFunction(() => !document.querySelector(<css>))`;
 *  - `expect(<locator>).toBeHidden()`, `.not.toBeVisible()`, `.toHaveCount(0)`.
 *
 * WHAT COUNTS AS FIXED WORDS: a `hasText`, a `getByText`, a role's `name`, a
 * `getByLabel`, `getByPlaceholder`, `getByAltText` or `getByTitle`, and a text
 * selector written as a plain string (`text=`, `:has-text(`, `:text(`),
 * anywhere in the locator's chain, including a locator handed to
 * `filter({ has })`, `and` or `or`. A value that names a person or a thing by
 * its identity (a name, a path ending in `displayName`, `email`, `uid`,
 * `name` or `id`) is not words. A test id is not words.
 *
 * WHAT IT CANNOT WORK OUT, and says so (`unresolved`): a wait on a name it
 * cannot follow back to a locator in this file (a parameter, a destructured
 * name, a helper imported from another file), and a negated `waitForFunction`
 * that is not `!document.querySelector(<string>)`.
 *
 * WHAT IT DOES NOT READ, and so passes without a word (the guard's written
 * limit, also in tests/e2e-disappearance-waits.test.mjs): a text selector
 * built from a template with substitutions; words in an attribute selector
 * (`[aria-label="…"]`); a wait for a pressed button to stop being enabled
 * (`:not([disabled])`, a state rather than words); and a `waitForFunction`
 * or polled check of any other shape, which is not counted as a wait.
 */
import ts from "typescript";

const IDENTITY = new Set(["displayName", "email", "uid", "name", "id"]);
const MAKES_A_LOCATOR = new Set(["getByRole", "getByText", "getByLabel", "getByPlaceholder", "getByAltText", "getByTitle", "getByTestId", "locator"]);
const WORDS_IN_FIRST_ARG = new Set(["getByText", "getByLabel", "getByPlaceholder", "getByAltText", "getByTitle"]);
const TEXT_SELECTOR = /(?:^|>>\s*)text=|:has-text\(|:text(?:-is|-matches)?\(/;

const squash = (text) => text.replace(/\s+/g, " ").trim();

function unwrap(node) {
  let at = node;
  while (at && (ts.isParenthesizedExpression(at) || ts.isAwaitExpression(at) || ts.isNonNullExpression(at) || ts.isAsExpression?.(at))) at = at.expression;
  return at;
}

function propertyOf(objectLiteral, name) {
  if (!objectLiteral || !ts.isObjectLiteralExpression(objectLiteral)) return null;
  for (const property of objectLiteral.properties) {
    if (ts.isPropertyAssignment(property) && property.name.getText() === name) return property.initializer;
  }
  return null;
}

function isIdentity(value) {
  const at = unwrap(value);
  if (ts.isIdentifier(at)) return IDENTITY.has(at.text);
  if (ts.isPropertyAccessExpression(at)) return IDENTITY.has(at.name.text);
  return false;
}

/** The wait this node is, with the thing it waits on, or null. */
function asDisappearanceWait(node, sf) {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const method = node.expression.name.text;
    if (method === "waitFor") {
      const state = propertyOf(node.arguments[0], "state");
      if (state && ts.isStringLiteralLike(state) && (state.text === "detached" || state.text === "hidden")) {
        return { form: `waitFor ${state.text}`, target: node.expression.expression };
      }
    }
    if (method === "waitForFunction") {
      const fn = node.arguments[0];
      const body = fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) ? bodyExpression(fn) : null;
      if (body && ts.isPrefixUnaryExpression(unwrap(body)) && unwrap(body).operator === ts.SyntaxKind.ExclamationToken) {
        return { form: "waitForFunction not", target: fn, fn: unwrap(unwrap(body).operand) };
      }
    }
    const subject = expectSubject(node.expression.expression);
    if (subject) {
      const negated = ts.isPropertyAccessExpression(node.expression.expression) && node.expression.expression.name.text === "not";
      if (method === "toBeHidden" && !negated) return { form: "expect toBeHidden", target: subject };
      if (method === "toBeVisible" && negated) return { form: "expect not.toBeVisible", target: subject };
      if (method === "toHaveCount" && !negated && node.arguments[0]?.getText(sf) === "0") return { form: "expect toHaveCount(0)", target: subject };
    }
  }
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && ts.isCallExpression(node.parent) && node.parent.arguments.includes(node)) {
    const callee = node.parent.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
    if (/^(wait|poll)/i.test(name) && name !== "waitForFunction") {
      const body = bodyExpression(node);
      const at = body ? unwrap(body) : null;
      if (at && ts.isBinaryExpression(at) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken].includes(at.operatorToken.kind)) {
        const [left, right] = [unwrap(at.left), unwrap(at.right)];
        const counted = right.getText(sf) === "0" ? left : left.getText(sf) === "0" ? right : null;
        if (counted && ts.isCallExpression(counted) && ts.isPropertyAccessExpression(counted.expression) && counted.expression.name.text === "count") {
          return { form: "polled count 0", target: counted.expression.expression };
        }
      }
      if (at && ts.isPrefixUnaryExpression(at) && at.operator === ts.SyntaxKind.ExclamationToken) {
        const inner = unwrap(at.operand);
        if (ts.isCallExpression(inner) && ts.isPropertyAccessExpression(inner.expression) && inner.expression.name.text === "isVisible") {
          return { form: "polled not visible", target: inner.expression.expression };
        }
      }
    }
  }
  return null;
}

/** `expect(x)` or `expect(x).not` at the head of an assertion: x, or null. */
function expectSubject(head) {
  let at = head;
  if (ts.isPropertyAccessExpression(at) && at.name.text === "not") at = at.expression;
  if (ts.isCallExpression(at) && ts.isIdentifier(at.expression) && at.expression.text === "expect") return at.arguments[0] ?? null;
  return null;
}

/** The expression a function gives back: its expression body, or the expression of its one `return`. */
function bodyExpression(fn) {
  if (!fn.body) return null;
  if (!ts.isBlock(fn.body)) return fn.body;
  const returns = fn.body.statements.filter(ts.isReturnStatement);
  return returns.length === 1 ? (returns[0].expression ?? null) : null;
}

/** Where a name used at `use` is declared, looked up as JavaScript would: a variable, a parameter, or something else. */
function declarationOf(use) {
  const name = use.text;
  for (let scope = use.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope)) {
      for (const parameter of scope.parameters ?? []) {
        if (ts.isIdentifier(parameter.name) ? parameter.name.text === name : bindsName(parameter.name, name)) return { kind: "parameter" };
      }
    }
    if ((ts.isForOfStatement(scope) || ts.isForInStatement(scope) || ts.isForStatement(scope)) && scope.initializer && ts.isVariableDeclarationList(scope.initializer)) {
      for (const declaration of scope.initializer.declarations) if (bindsName(declaration.name, name)) return { kind: "loop" };
    }
    const statements = ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope) ? scope.statements : null;
    if (!statements) continue;
    let found = null;
    for (const statement of statements) {
      if (statement.pos > use.pos) break;
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === name) found = { kind: "variable", declaration };
          else if (bindsName(declaration.name, name)) found = { kind: "destructured" };
        }
      }
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) found = { kind: "function", declaration: statement };
    }
    if (found) return found;
  }
  return { kind: "unknown" };
}

function bindsName(binding, name) {
  if (ts.isIdentifier(binding)) return binding.text === name;
  if (ts.isObjectBindingPattern(binding) || ts.isArrayBindingPattern(binding)) {
    return binding.elements.some((element) => !ts.isOmittedExpression(element) && bindsName(element.name, name));
  }
  return false;
}

/** A function named `name` written in this file: a declaration or a variable holding an arrow or a function. */
function functionNamed(sf, name) {
  let found = null;
  const visit = (node) => {
    if (found) return;
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name && node.initializer && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) found = node.initializer;
    else ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/**
 * What a locator expression is picked out by: `words` (each as written), whether the chain makes a locator of its own
 * (`made`: then whatever it starts from is a page or a container), and `unresolved` when the thing it waits on could not
 * be followed.
 */
function analyse(expression, sf, seen) {
  const words = [];
  let made = false;
  const fold = (inner) => {
    words.push(...inner.words);
    made = made || inner.made;
    return inner;
  };
  let at = unwrap(expression);
  for (;;) {
    at = unwrap(at);
    if (ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression)) {
      const method = at.expression.name.text;
      const [first, second] = at.arguments;
      if (MAKES_A_LOCATOR.has(method)) made = true;
      if (WORDS_IN_FIRST_ARG.has(method) && first && !isIdentity(first)) words.push(squash(first.getText(sf)));
      if (method === "getByRole") {
        const name = propertyOf(second, "name");
        if (name && !isIdentity(name)) words.push(squash(name.getText(sf)));
      }
      if (method === "locator") {
        if (first && ts.isStringLiteralLike(first) && TEXT_SELECTOR.test(first.text)) words.push(squash(first.getText(sf)));
        const hasText = propertyOf(second, "hasText");
        if (hasText && !isIdentity(hasText)) words.push(squash(hasText.getText(sf)));
        const has = propertyOf(second, "has");
        if (has) words.push(...analyse(has, sf, seen).words);
      }
      if (method === "filter") {
        const hasText = propertyOf(first, "hasText");
        if (hasText && !isIdentity(hasText)) words.push(squash(hasText.getText(sf)));
        const has = propertyOf(first, "has");
        if (has) words.push(...analyse(has, sf, seen).words);
      }
      if ((method === "and" || method === "or") && first) words.push(...analyse(first, sf, seen).words);
      at = at.expression.expression;
      continue;
    }
    if (ts.isCallExpression(at) && ts.isIdentifier(at.expression)) {
      // A helper's call: read what the helper gives back, when it is written in this file.
      const helper = functionNamed(sf, at.expression.text);
      const given = helper && !seen.has(helper) ? bodyExpression(helper) : null;
      if (!given) return { words, made, unresolved: made ? null : `${at.expression.text}(…) is not a function written in this file that gives back one locator` };
      seen.add(helper);
      const inner = fold(analyse(given, sf, seen));
      return { words, made, unresolved: made ? null : inner.unresolved };
    }
    if (ts.isIdentifier(at)) {
      const declared = declarationOf(at);
      if (declared.kind === "variable" && declared.declaration.initializer && !seen.has(declared.declaration)) {
        seen.add(declared.declaration);
        const inner = analyse(declared.declaration.initializer, sf, seen);
        if (inner.made || inner.words.length > 0) {
          fold(inner);
          return { words, made, unresolved: made ? null : inner.unresolved };
        }
        return { words, made, unresolved: made ? null : `${at.text} holds ${squash(declared.declaration.initializer.getText(sf)).slice(0, 80)}, not a locator this file makes` };
      }
      if (declared.kind === "function") return { words, made, unresolved: made ? null : `${at.text} is a function, not a locator` };
      return { words, made, unresolved: made ? null : `${at.text} is ${declared.kind === "unknown" ? "not declared in this file" : `a ${declared.kind} name`}, handed in from elsewhere` };
    }
    if (ts.isPropertyAccessExpression(at)) {
      // `second.page`, `this.row`: a property the guard cannot follow.
      return { words, made, unresolved: made ? null : `${squash(at.getText(sf))} is a property the guard cannot follow` };
    }
    return { words, made, unresolved: made ? null : `${squash(at.getText(sf)).slice(0, 80)} is not a locator chain the guard reads` };
  }
}

/** Every wait for something to go in one file's source, with its line, its form, what it waits on, its words and what could not be followed. */
export function disappearanceWaits(source, fileName = "spec.mjs") {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const found = [];
  const visit = (node) => {
    const wait = asDisappearanceWait(node, sf);
    if (wait) {
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      let result;
      if (wait.form === "waitForFunction not") {
        const css = ts.isCallExpression(wait.fn) && wait.fn.expression.getText(sf) === "document.querySelector" ? wait.fn.arguments[0] : null;
        result =
          css && ts.isStringLiteralLike(css)
            ? { words: TEXT_SELECTOR.test(css.text) ? [squash(css.getText(sf))] : [], unresolved: null }
            : { words: [], unresolved: "a function the guard does not read" };
      } else {
        result = analyse(wait.target, sf, new Set());
      }
      found.push({ line, form: wait.form, wait: squash(wait.target.getText(sf)), words: result.words, unresolved: result.unresolved });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}
