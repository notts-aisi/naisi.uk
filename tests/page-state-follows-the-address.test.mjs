/**
 * A COMPONENT THAT KEEPS STATE ABOUT WHAT THE ADDRESS'S QUERY NAMES IS KEYED
 * BY IT, so a change of query alone never leaves it holding the record before.
 *
 * ## The bug this exists for
 *
 * The App Router keeps a page's components mounted when only the query
 * changes: it keys a segment by its path without the search params
 * (`node_modules/next/dist/client/components/layout-router.js`, "search
 * params do not cause state to be lost"). A page at `.../coursework/[uid]`
 * drew another week of the same person at `?week=4`, and the panel kept
 * week 3's boxes and week 3's saved feedback id: the next press changed, or
 * deleted, week 3's feedback. The same fault was found the same day on
 * another page by another builder. A `key` built from the query value makes
 * React draw the component afresh when that value changes.
 *
 * ## What this does
 *
 * It walks every `page.tsx` under `src/app` and parses it with TypeScript.
 * For a page that reads its query (`searchParams`, or `useSearchParams()`
 * on a client page), it follows each value worked out from the query by
 * name, labelled by the query value it comes from (`query.week` is "week";
 * the whole query handed on is "*"), through declarations, assignments, the
 * slots of `await Promise.all([...])`, and the props and arguments of the
 * page's own functions. Then, for every element the page draws from a module
 * of its own that is handed such a value:
 *
 *  - when the component keeps state (`useState`, `useReducer` or `useRef` in
 *    its own function, in a `"use client"` module), the element carries a
 *    `key` worked out from EVERY query value it is handed;
 *  - and ONE LEVEL DOWN: inside the component's module (its function and the
 *    module's own functions it draws), every element of a component that
 *    keeps state, in a `"use client"` module, and is handed such a value
 *    carries such a key itself, or under the page's key. IT GOES NO FURTHER:
 *    a component two modules below the page is not read.
 *
 * Or the element is on `RIGHTLY_KEPT` below, with the query values its state
 * may outlive and why. A key "names" a value when it is worked out from it,
 * read the same way, by names, props and plain coercions (`Number`, a
 * string's own `trim`). A key worked out from what a CALL answers (a
 * loader's view, a helper's answer) names nothing by itself: which part of
 * an answer changes with which value is not something the walk can settle,
 * so `view.person.uid` and `view.weekNumber` look alike to it. Such a key is
 * reported until it is rewritten from the query value itself, or listed in
 * `KEYS_NOT_FOLLOWED` with, for each value, why it changes exactly when the
 * value does. A key handed the whole query ("*") names every value; an
 * element handed the whole query needs a key worked out from some of it.
 *
 * ## What it cannot see
 *
 * Names are followed by name across a whole module, not by scope, so two
 * functions using one name share what it carries (more is reported, never
 * less). A value carried in an object's property and read back elsewhere, a
 * component chosen at run time (`const Panel = big ? A : B`), a tag written
 * `<Parts.Panel>`, a hook other than the three, and a component a client
 * module draws below the first level. A function component whose function
 * this cannot find (a class, a component built by a call it cannot read) is
 * judged by its whole module.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import ts from "typescript";
import { SRC, isClientModule, repoPath, resolveSpecifier } from "./lib/clientGraph.mjs";

// ---------------------------------------------------------------------------
// Reading a module
// ---------------------------------------------------------------------------

const STATE_HOOKS = new Set(["useState", "useReducer", "useRef"]);

function parse(file, text) {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

function unwrap(node) {
  while (
    node &&
    (ts.isParenthesizedExpression(node) ||
      ts.isAwaitExpression(node) ||
      ts.isNonNullExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isTypeAssertionExpression(node))
  ) {
    node = node.expression;
  }
  return node;
}

const isFunctionLike = (node) => !!node && (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node));

/** The value imports of a module: each local name, with the specifier and the name it is imported as ("default" for a default). */
function importsOf(sf) {
  const out = new Map();
  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause || statement.importClause.isTypeOnly) continue;
    const specifier = statement.moduleSpecifier.text;
    const clause = statement.importClause;
    if (clause.name) out.set(clause.name.text, { specifier, imported: "default" });
    const bindings = clause.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const each of bindings.elements) {
        if (each.isTypeOnly) continue;
        out.set(each.name.text, { specifier, imported: (each.propertyName ?? each.name).text });
      }
    }
  }
  return out;
}

/** A module's own top-level functions (declared, or a constant holding one), by name. */
function localFunctionsOf(sf) {
  const out = new Map();
  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) out.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
        const fn = componentFunctionOf(sf, declaration.initializer, new Set());
        if (fn) out.set(declaration.name.text, fn);
      }
    }
  }
  return out;
}

/** The function a component expression is: itself, a name declared in the module, or the function inside `memo(...)` or `forwardRef(...)`. */
function componentFunctionOf(sf, node, seen) {
  node = unwrap(node);
  if (!node) return null;
  if (isFunctionLike(node)) return node;
  if (ts.isIdentifier(node)) {
    if (seen.has(node.text)) return null;
    seen.add(node.text);
    for (const statement of sf.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === node.text) return statement;
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === node.text && declaration.initializer) return componentFunctionOf(sf, declaration.initializer, seen);
        }
      }
    }
    return null;
  }
  if (ts.isCallExpression(node)) {
    for (const arg of node.arguments) {
      const fn = componentFunctionOf(sf, arg, seen);
      if (fn) return fn;
    }
  }
  return null;
}

const hasModifier = (node, kind) => (ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []).some((each) => each.kind === kind) : false);

/**
 * The function of the component a module exports as `name` ("default" for
 * its default), following a re-export to its module; `{ file, sf, fn }`,
 * with `fn` null when the export is there and its function is not readable.
 */
function exportedComponent(io, file, name, depth = 0) {
  const sf = io.module(file);
  if (!sf || depth > 4) return null;
  for (const statement of sf.statements) {
    if (name === "default") {
      if (ts.isFunctionDeclaration(statement) && hasModifier(statement, ts.SyntaxKind.ExportKeyword) && hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) return { file, sf, fn: statement };
      if (ts.isExportAssignment(statement) && !statement.isExportEquals) return { file, sf, fn: componentFunctionOf(sf, statement.expression, new Set()) };
    } else {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name && hasModifier(statement, ts.SyntaxKind.ExportKeyword)) return { file, sf, fn: statement };
      if (ts.isVariableStatement(statement) && hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.name.text === name) return { file, sf, fn: declaration.initializer ? componentFunctionOf(sf, declaration.initializer, new Set()) : null };
        }
      }
    }
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const each of statement.exportClause.elements) {
        if (each.name.text !== name) continue;
        const local = (each.propertyName ?? each.name).text;
        if (statement.moduleSpecifier) {
          const target = io.resolve(statement.moduleSpecifier.text, file);
          return target ? exportedComponent(io, target, local, depth + 1) : null;
        }
        return { file, sf, fn: componentFunctionOf(sf, ts.factory.createIdentifier(local), new Set()) ?? findLocal(sf, local) };
      }
    }
  }
  return null;
}

function findLocal(sf, name) {
  return localFunctionsOf(sf).get(name) ?? null;
}

/**
 * Whether a component keeps state: one of the three hooks called in its
 * function or in any of its module's own functions it draws or calls (a
 * part of it, or a hook of the module's own), followed through the module;
 * its whole module when its function cannot be found.
 */
function keepsState(sf, fn) {
  if (!fn) return callsAHook(sf, () => {});
  const locals = localFunctionsOf(sf);
  const reach = [fn];
  const seen = new Set(reach);
  for (let at = 0; at < reach.length; at += 1) {
    const more = (name) => {
      const next = locals.get(name);
      if (next && !seen.has(next)) {
        seen.add(next);
        reach.push(next);
      }
    };
    if (callsAHook(reach[at], more)) return true;
  }
  return false;
}

/** Whether `node` calls one of the three hooks; every name it draws as a tag or calls is handed to `more`. */
function callsAHook(node, more) {
  let found = false;
  const visit = (each) => {
    if (found) return;
    if (ts.isCallExpression(each)) {
      const callee = each.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      if (STATE_HOOKS.has(name)) {
        found = true;
        return;
      }
      if (ts.isIdentifier(callee)) more(callee.text);
    }
    if ((ts.isJsxSelfClosingElement(each) || ts.isJsxOpeningElement(each)) && ts.isIdentifier(each.tagName)) more(each.tagName.text);
    ts.forEachChild(each, visit);
  };
  visit(node);
  return found;
}

// ---------------------------------------------------------------------------
// What is worked out from the query, by name and by query value
// ---------------------------------------------------------------------------

/** A label carried through a call's answer: "~week". */
const throughACall = (label) => (label.startsWith("~") ? label : `~${label}`);
/** The query value a label is of, marked or not. */
const bare = (label) => (label.startsWith("~") ? label.slice(1) : label);

/** Calls whose answer is the value they are handed, turned: followed as the value itself. */
const FOLLOWED_FUNCTIONS = new Set(["Number", "String", "Boolean", "parseInt", "parseFloat", "encodeURIComponent", "decodeURIComponent"]);
const FOLLOWED_METHODS = new Set(["trim", "toLowerCase", "toUpperCase", "toString", "slice", "split", "join", "replace", "replaceAll", "padStart", "padEnd", "at"]);

function followedCall(node) {
  const callee = node.expression;
  if (ts.isIdentifier(callee)) return FOLLOWED_FUNCTIONS.has(callee.text);
  if (ts.isPropertyAccessExpression(callee)) return FOLLOWED_METHODS.has(callee.name.text);
  return false;
}

const union = (...sets) => {
  const out = new Set();
  for (const set of sets) for (const each of set ?? []) out.add(each);
  return out;
};

/** The names a binding declares (a name, or every name in a pattern). */
function namesIn(binding, out = []) {
  if (ts.isIdentifier(binding)) out.push(binding.text);
  else if (ts.isObjectBindingPattern(binding) || ts.isArrayBindingPattern(binding)) {
    for (const element of binding.elements) if (ts.isBindingElement(element)) namesIn(element.name, out);
  }
  return out;
}

/**
 * Follows what a module works out from the query. `seed(fn, attrs)` hands a
 * component function's first parameter the labels of the props it is drawn
 * with (`attrs`: prop name to labels, "..." for a spread), which is how the
 * level below the page starts.
 */
function makeTaint(sf, { seeds = [] } = {}) {
  const query = new Set();
  const labels = new Map();
  const locals = localFunctionsOf(sf);
  let grew = false;

  const add = (name, set) => {
    if (!set || set.size === 0) return;
    const was = labels.get(name) ?? new Set();
    const now = union(was, set);
    if (now.size !== was.size) {
      labels.set(name, now);
      grew = true;
    }
  };
  const addQuery = (name) => {
    if (!query.has(name)) {
      query.add(name);
      grew = true;
    }
  };

  function isQuery(node) {
    node = unwrap(node);
    if (!node) return false;
    if (ts.isIdentifier(node)) return query.has(node.text);
    if (ts.isPropertyAccessExpression(node)) return node.name.text === "searchParams";
    if (ts.isBinaryExpression(node) && (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken)) return isQuery(node.left);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) return node.expression.text === "useSearchParams";
    return false;
  }

  /** The query values an expression is worked out from. An element drawn inside it is not: it is held on its own. */
  function labelsOf(node) {
    if (!node) return new Set();
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) return new Set();
    if (ts.isTypeNode(node)) return new Set();
    if (isQuery(node)) return new Set(["*"]);
    if (ts.isPropertyAccessExpression(node)) return isQuery(node.expression) ? new Set([node.name.text]) : labelsOf(node.expression);
    if (ts.isElementAccessExpression(node)) {
      if (isQuery(node.expression)) return ts.isStringLiteralLike(node.argumentExpression) ? new Set([node.argumentExpression.text]) : new Set(["*"]);
      return union(labelsOf(node.expression), labelsOf(node.argumentExpression));
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && isQuery(node.expression.expression)) {
      const [first] = node.arguments;
      return ["get", "getAll", "has"].includes(node.expression.name.text) && first && ts.isStringLiteralLike(first) ? new Set([first.text]) : new Set(["*"]);
    }
    // What a call answers (a loader, a helper) is worked out from what it is handed, but which part of the answer
    // changes with which value is not something the walk can follow: its labels are marked, and a key carrying only
    // marked labels does not name the value (see `KEYS_NOT_FOLLOWED`). A plain coercion or a string's own method is followed.
    if (ts.isCallExpression(node) && !followedCall(node)) {
      const out = new Set();
      ts.forEachChild(node, (child) => {
        for (const each of labelsOf(child)) out.add(throughACall(each));
      });
      return out;
    }
    if (ts.isIdentifier(node)) return new Set(labels.get(node.text) ?? []);
    if (ts.isPropertyAssignment(node)) return labelsOf(node.initializer);
    if (ts.isShorthandPropertyAssignment(node)) return labelsOf(node.name);
    if (ts.isParameter(node) || ts.isBindingElement(node)) return labelsOf(node.initializer);
    const out = new Set();
    ts.forEachChild(node, (child) => {
      for (const each of labelsOf(child)) out.add(each);
    });
    return out;
  }

  /** A declaration `binding = init`: the query itself, a slot of `Promise.all([...])`, or something worked out from it. */
  function bind(binding, init) {
    if (!init) return;
    const bare = unwrap(init);
    if (
      ts.isArrayBindingPattern(binding) &&
      bare &&
      ts.isCallExpression(bare) &&
      ts.isPropertyAccessExpression(bare.expression) &&
      bare.expression.getText(sf) === "Promise.all" &&
      bare.arguments[0] &&
      ts.isArrayLiteralExpression(bare.arguments[0])
    ) {
      binding.elements.forEach((element, at) => {
        if (ts.isBindingElement(element)) bind(element.name, bare.arguments[0].elements[at]);
      });
      return;
    }
    if (isQuery(init)) {
      if (ts.isIdentifier(binding)) addQuery(binding.text);
      else if (ts.isObjectBindingPattern(binding)) {
        for (const element of binding.elements) {
          if (element.dotDotDotToken && ts.isIdentifier(element.name)) addQuery(element.name.text);
          else {
            const key = element.propertyName ? element.propertyName.getText(sf) : element.name.getText(sf);
            for (const name of namesIn(element.name)) add(name, new Set([key]));
          }
        }
      }
      return;
    }
    const set = labelsOf(init);
    for (const name of namesIn(binding)) add(name, set);
  }

  /** A function's first parameter, handed the labels of the props it is drawn with. */
  function seedProps(fn, attrs, whole = new Set()) {
    const param = fn.parameters?.[0];
    if (!param) return;
    if (ts.isObjectBindingPattern(param.name)) {
      for (const element of param.name.elements) {
        const key = element.dotDotDotToken ? null : (element.propertyName ?? element.name).getText(sf);
        if (key !== null && whole.has(key) && ts.isIdentifier(element.name)) {
          addQuery(element.name.text);
          continue;
        }
        const set = key === null ? union(...attrs.values()) : union(attrs.get(key), attrs.get("..."));
        for (const name of namesIn(element.name)) add(name, set);
      }
    } else {
      for (const name of namesIn(param.name)) add(name, union(...attrs.values()));
    }
  }

  function pass() {
    const visit = (node) => {
      if (ts.isParameter(node) && ts.isObjectBindingPattern(node.name)) {
        for (const element of node.name.elements) {
          const key = (element.propertyName ?? element.name).getText(sf);
          if (key === "searchParams" && ts.isIdentifier(element.name)) addQuery(element.name.text);
        }
      }
      if (ts.isVariableDeclaration(node)) bind(node.name, node.initializer);
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.left)) add(node.left.text, labelsOf(node.right));
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && locals.has(node.expression.text)) {
        const fn = locals.get(node.expression.text);
        node.arguments.forEach((arg, at) => {
          const param = fn.parameters?.[at];
          if (!param) return;
          if (isQuery(arg) && ts.isIdentifier(param.name)) addQuery(param.name.text);
          else for (const name of namesIn(param.name)) add(name, labelsOf(arg));
        });
      }
      if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && ts.isIdentifier(node.tagName) && locals.has(node.tagName.text)) {
        const drawn = attrsOf(node);
        seedProps(locals.get(node.tagName.text), drawn.props, drawn.whole);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  /** An element's props by name, with their labels; its key's labels, or null with no key. */
  function attrsOf(opening) {
    const props = new Map();
    const whole = new Set();
    let key = null;
    for (const attr of opening.attributes.properties) {
      if (ts.isJsxSpreadAttribute(attr)) props.set("...", union(props.get("..."), labelsOf(attr.expression)));
      else {
        const name = attr.name.getText(sf);
        const expression = attr.initializer && ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : null;
        const set = expression ? labelsOf(expression) : new Set();
        if (name === "key") key = set;
        else props.set(name, set);
        if (expression && name !== "key" && isQuery(expression)) whole.add(name);
      }
    }
    const parent = opening.parent;
    if (ts.isJsxOpeningElement(opening) && ts.isJsxElement(parent)) {
      for (const child of parent.children) if (ts.isJsxExpression(child)) props.set("children", union(props.get("children"), labelsOf(child.expression)));
    }
    return { props, key, whole };
  }

  for (const { fn, attrs, whole } of seeds) seedProps(fn, attrs, whole);
  for (let round = 0; round < 30; round += 1) {
    grew = false;
    pass();
    if (!grew) break;
  }
  return { readsQuery: query.size > 0, attrsOf, labelsOf, locals };
}

// ---------------------------------------------------------------------------
// One page
// ---------------------------------------------------------------------------

/** Every element in `root` with a capitalised name tag: the opening (or self-closing) element. */
function elementsIn(root) {
  const out = [];
  const visit = (node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && ts.isIdentifier(node.tagName) && /^[A-Z]/.test(node.tagName.text)) out.push(node);
    ts.forEachChild(node, visit);
  };
  visit(root);
  return out;
}

/** The labels of the keys on the elements above `opening`, up to the function `stop` it is drawn in. */
function keysAbove(opening, stop, taint) {
  const out = new Set();
  for (let node = ts.isJsxOpeningElement(opening) ? opening.parent.parent : opening.parent; node && node !== stop; node = node.parent) {
    if (ts.isJsxElement(node)) for (const each of taint.attrsOf(node.openingElement).key ?? []) out.add(each);
  }
  return out;
}

const intersect = (a, b) => new Set([...a].filter((each) => b.has(each)));

/**
 * Every element drawn from the functions `roots` and the module's own parts
 * they draw, each with the keys above it: on the elements around it, and on
 * the element that drew its part (a part drawn in two places keeps only the
 * keys both share).
 */
function drawnWithKeys(taint, roots) {
  const inherited = new Map(roots.map((fn) => [fn, new Set()]));
  for (let round = 0, changed = true; changed && round < 30; round += 1) {
    changed = false;
    for (const [fn, keys] of [...inherited]) {
      for (const opening of elementsIn(fn)) {
        const part = taint.locals.get(opening.tagName.text);
        if (!part || part === fn) continue;
        const here = union(keys, keysAbove(opening, fn, taint), taint.attrsOf(opening).key ?? new Set());
        const was = inherited.get(part);
        const now = was ? intersect(was, here) : here;
        if (!was || now.size !== was.size) {
          inherited.set(part, now);
          changed = true;
        }
      }
    }
  }
  const out = [];
  for (const [fn, keys] of inherited) {
    for (const opening of elementsIn(fn)) out.push({ opening, keys: union(keys, keysAbove(opening, fn, taint), taint.attrsOf(opening).key ?? new Set()) });
  }
  return out;
}

const isLocalSpecifier = (specifier) => specifier.startsWith(".") || specifier.startsWith("@/");

/**
 * What one page hands, from its query, to components that keep state:
 * `{ readsQuery, items, unresolved }`, each item `{ path, labels, key }`
 * ("Panel" for an element the page draws, "View > Panel" for one a module the
 * page draws draws itself).
 */
export function pageStateFindings(io, page) {
  const sf = io.module(page);
  const taint = makeTaint(sf);
  const items = [];
  const unresolved = [];
  if (!taint.readsQuery) return { readsQuery: false, items, unresolved };
  const imports = importsOf(sf);

  const componentOf = (moduleSf, moduleFile, tag, moduleImports) => {
    const local = localFunctionsOf(moduleSf).get(tag);
    if (local) return { local: true, file: moduleFile, sf: moduleSf, fn: local };
    const imported = moduleImports.get(tag);
    if (!imported || !isLocalSpecifier(imported.specifier)) return null;
    const file = io.resolve(imported.specifier, moduleFile);
    if (!file) {
      unresolved.push(`${io.name(moduleFile)} -> ${imported.specifier}`);
      return null;
    }
    const found = exportedComponent(io, file, imported.imported);
    if (!found) {
      unresolved.push(`${io.name(moduleFile)}: ${imported.imported} of ${imported.specifier}`);
      return null;
    }
    return { local: false, ...found };
  };
  const holds = (component) => !!component && io.isClient(component.file) && keepsState(component.sf, component.fn);

  // The page's own functions that no other draws as a tag: where its drawing starts.
  const drawnAsTags = new Set(elementsIn(sf).map((opening) => opening.tagName.text));
  const roots = [...taint.locals].filter(([name]) => !drawnAsTags.has(name)).map(([, fn]) => fn);
  for (const { opening, keys } of drawnWithKeys(taint, roots)) {
    const tag = opening.tagName.text;
    const component = componentOf(sf, page, tag, imports);
    if (!component || component.local) continue;
    const { props, whole } = taint.attrsOf(opening);
    const handed = union(...props.values());
    if (handed.size === 0) continue;
    if (holds(component)) items.push({ path: tag, labels: handed, key: keys });

    // One level down: inside the component's module, its function and the module's own functions it draws.
    if (!component.fn) continue;
    const below = makeTaint(component.sf, { seeds: [{ fn: component.fn, attrs: props, whole }] });
    const belowImports = importsOf(component.sf);
    for (const { opening: inner, keys: innerKeys } of drawnWithKeys(below, [component.fn])) {
      const child = componentOf(component.sf, component.file, inner.tagName.text, belowImports);
      // A part of the component's own module is the component: followed for what it draws, never held apart.
      if (!child || child.local) continue;
      const childHanded = union(...below.attrsOf(inner).props.values());
      if (childHanded.size === 0 || !holds(child)) continue;
      items.push({ path: `${tag} > ${inner.tagName.text}`, labels: childHanded, key: union(keys, innerKeys) });
    }
  }
  return { readsQuery: true, items: dedupe(items), unresolved };
}

/** One item per path: an element drawn twice is held by every drawing (what each is handed together, under the key they share). */
function dedupe(items) {
  const out = new Map();
  for (const item of items) {
    const was = out.get(item.path);
    if (!was) out.set(item.path, { ...item, labels: new Set(item.labels), key: new Set(item.key) });
    else {
      was.labels = union(was.labels, item.labels);
      was.key = new Set([...was.key].filter((each) => item.key.has(each)));
    }
  }
  return [...out.values()];
}

/**
 * The query values an item is handed and its key does not name. A key names a
 * value only when it is worked out from it by a way the walk follows; a key
 * from a call's answer does not (`keyFollowsOnlyThroughACall`).
 */
export function missingFromKey(item) {
  if (item.key.has("*")) return [];
  const handed = new Set([...item.labels].map(bare));
  const direct = [...item.key].filter((label) => !label.startsWith("~"));
  return [...handed].filter((label) => (label === "*" ? direct.length === 0 : !item.key.has(label))).sort();
}

/** Of the values the key does not name, those it is worked out from through a call's answer: the key may follow them, and the walk cannot tell. */
export function keyFollowsOnlyThroughACall(item) {
  return missingFromKey(item).filter((label) => item.key.has(`~${label}`) || item.key.has("~*") || (label === "*" && item.key.size > 0));
}

// ---------------------------------------------------------------------------
// The tree
// ---------------------------------------------------------------------------

/** Reads the tree as it is, each module parsed once. */
function treeIo() {
  const parsed = new Map();
  const texts = new Map();
  const text = (file) => {
    if (!texts.has(file)) texts.set(file, existsSync(file) ? readFileSync(file, "utf8") : null);
    return texts.get(file);
  };
  return {
    module(file) {
      if (!parsed.has(file)) {
        const source = text(file);
        parsed.set(file, source === null ? null : parse(file, source));
      }
      return parsed.get(file);
    },
    resolve: (specifier, from) => resolveSpecifier(specifier, from),
    isClient: (file) => isClientModule(text(file) ?? ""),
    name: (file) => repoPath(file),
  };
}

function pagesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) pagesUnder(full, out);
    else if (name === "page.tsx" || name === "page.ts") out.push(full);
  }
  return out;
}

/** The group's page on the programme's side, as read. */
const GROUP_PAGE =
  "the group's page chooses the week itself (it sets the week shown, then puts it in the address so the server reads that week) and keeps its tab and its sheet on purpose; each panel is drawn only while open, from the props as they are, and is drawn afresh each time it opens";
/** A modal opened from a week's card, as read. */
const MODAL_PANELS =
  "a modal's open state, a count that draws its panel afresh each time it opens, and the line saying what the last press did; the panel is drawn only while open, from the props as they are, so no press reads the week before's state";
/** An entry of NOT_YET_READ. */
const UNREAD = "reported by the walk and not yet read: to be read, then keyed, or moved to RIGHTLY_KEPT with its reason";

/**
 * THE ELEMENTS WHOSE STATE MAY RIGHTLY OUTLIVE A CHANGE OF QUERY, by page and
 * by path, with the query values each may outlive ("*" for any) and why.
 * Held both ways: an entry the walk no longer reports, or that names a value
 * its key already names, fails.
 */
const RIGHTLY_KEPT = new Map([
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people/page.tsx",
    new Map([
      ["IntakePeople", { outlives: ["person"], why: "the list of people: its filter, its search, the rows ticked and the page shown stay as the reader left them when another person's panel opens (`?person=`); the panel is keyed by that person" }],
      ["IntakePeople > ForNextTimeBar", { outlives: ["person"], why: "the bar for the people ticked in the list, who stay ticked when a person's panel opens; it writes for the people ticked, whom the reader sees" }],
    ]),
  ],
  [
    "src/app/(app)/admin/(admin-only)/members/[uid]/page.tsx",
    new Map([
      ["MemberPage > MemberItem", { outlives: ["from"], why: "its state is about the member the path names; `?from=` only chooses where the crumb leads back to, a prop drawn as it is" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/attendance/page.tsx",
    new Map([
      ["ProgrammeAttendance", { outlives: ["group"], why: "which view (by person or by week) and which group are shown: `?group=` only names the group it starts on, and the page's own buttons choose in place after that; it writes nothing" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/page.tsx",
    new Map([
      ["LookedAtBeacon", { outlives: ["week"], why: "the watch for this mount and the newest draw's time it has been handed; a press of a week (only `?week=` changes) keeps it mounted on purpose, so what was new stays new until the reader leaves the view, and it posts for the run the path names and its own view, never a week" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/facilitators/page.tsx",
    new Map([
      ["LookedAtBeacon", { outlives: ["week"], why: "the watch for this mount and the newest draw's time it has been handed; a press of a week (only `?week=` changes) keeps it mounted on purpose, so what was new stays new until the reader leaves the view, and it posts for the run the path names and its own view, never a week" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework/page.tsx",
    new Map([
      ["CourseworkGrid > FeedbackEmails", { outlives: ["*"], why: "whether the feedback emails' list is open, and has been opened; the list is the run's whole batch, read with no part of the query, and stays mounted on purpose so that what a send answered is what is shown again" }],
      ["CourseworkGrid > GridTable", { outlives: ["*"], why: "which group rows are open, each by the group's own key; it writes nothing, and a filter, a group or a week keeps the rows the reader opened or closed" }],
      ["CourseworkGrid > ProgressBar", { outlives: ["*"], why: "its one piece of state is whether its first drawing has animated; the value and its line are props" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/page.tsx",
    new Map([
      ["PersonBeside > PersonNotes", { outlives: ["week"], why: "notes about the person on this run: the person and the run are named by the path, and a change of week changes none of its props" }],
      ["PersonBeside > PangramPanel", { outlives: ["week"], why: "Pangram on the person's answers on this run: the person and the run are named by the path, and a change of week changes none of its props" }],
      ["DeskView > ProgressBar", { outlives: ["group", "week"], why: "its one piece of state is whether its first drawing has animated; the value and its line are props" }],
      ["ReadingView > SealedPredictionRow", { outlives: ["week"], why: "the person's sealed prediction, once an admin opens it: about the person and the run, named by the path, never the week" }],
      ["DeskView > SealedPredictionRow", { outlives: ["group", "week"], why: "the person's sealed prediction, once an admin opens it: about the person and the run, named by the path, never the week" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/page.tsx",
    new Map([
      ["GroupPage", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > AttendanceTab", { outlives: ["take", "week"], why: GROUP_PAGE }],
      ["GroupPage > WeekWorkCard", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > Modal", { outlives: ["take", "week"], why: GROUP_PAGE }],
      ["GroupPage > RemindPanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > GivePanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > ChangePanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > ArchivePanel", { outlives: ["take", "week"], why: GROUP_PAGE }],
      ["GroupPage > RestorePanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > PlacesPanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > NamePanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > LinkPanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
      ["GroupPage > RoomPanel", { outlives: ["restored", "take", "week"], why: GROUP_PAGE }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move/page.tsx",
    new Map([
      ["MovePage", { outlives: ["to"], why: "the group to move to is the reader's own choice once the page is drawn: the menu, the preview and the press all read the same state, and `?to=` only names where it started" }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/rooms/page.tsx",
    new Map([
      ["WeekRoomsBoard", { outlives: ["programme", "week"], why: "what is typed, each preview and each outcome are held by the row's own key (a group's session, whose key names its week), and Save sends only the rows drawn, so nothing typed for one week or one course goes with another's press; a link to another week or course keeps the rooms typed and not yet saved" }],
      ["WeekRoomsBoard > PasteRooms", { outlives: ["programme", "week"], why: "the paste box matches what is pasted against the rows drawn, as props, and puts what it matches into those rows' own fields in the table, where the reader sees it, before anything is saved; Save is the table's own press" }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/coursework/[uid]/page.tsx",
    new Map([
      ["DeskView > ProgressBar", { outlives: ["week"], why: "its one piece of state is whether its first drawing has animated; the value and its line are props" }],
      ["ReadingView > SealedPredictionRow", { outlives: ["week"], why: "the person's sealed prediction, once an admin opens it: about the person and the run, named by the path, never the week" }],
      ["DeskView > SealedPredictionRow", { outlives: ["week"], why: "the person's sealed prediction, once an admin opens it: about the person and the run, named by the path, never the week" }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/page.tsx",
    new Map([
      ["FacilitatorWeekWork", { outlives: ["week"], why: MODAL_PANELS }],
      ["FacilitatorWeekWork > Modal", { outlives: ["week"], why: MODAL_PANELS }],
      ["FacilitatorWeekWork > RemindPanel", { outlives: ["week"], why: MODAL_PANELS }],
      ["FacilitatorMeets", { outlives: ["week"], why: MODAL_PANELS }],
      ["FacilitatorMeets > ChangePanel", { outlives: ["week"], why: MODAL_PANELS }],
      ["FacilitatorMeets > LinkPanel", { outlives: ["week"], why: MODAL_PANELS }],
      ["MeetingLinks", { outlives: ["week"], why: MODAL_PANELS }],
      ["MeetingLinks > LinkPanel", { outlives: ["week"], why: MODAL_PANELS }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/review/page.tsx",
    new Map([
      ["ReviewQueue", { outlives: ["week"], why: "the queue chooses its week itself (the week's menu inside it) and fetches that week's answers; what it draws and what each press reviews come from the same state, each answer by its own id" }],
    ]),
  ],
]);

/**
 * KEYS WORKED OUT FROM A CALL'S ANSWER (a loader's view, a helper's answer),
 * by page, by path and by query value: the walk follows a value through
 * names, props and plain coercions, never into what a call answers, so it
 * cannot tell `view.weekNumber` (which changes with `?week=`) from
 * `view.person.uid` (which does not). Each entry says why the key changes
 * exactly when that value does, read in the loader. Held both ways: an entry
 * for a value the key names, or does not take from a call, fails.
 */
const KEYS_NOT_FOLLOWED = new Map([]);

/**
 * PAGES THE WALK REPORTS THAT NOBODY HAS READ YET: each is to be read and
 * moved to a key, or to `RIGHTLY_KEPT` with its reason. Held both ways like
 * the list above, so an entry is taken off as soon as its page is settled.
 */
const NOT_YET_READ = new Map([
  [
    "src/app/(app)/admin/(admin-only)/surveys/[surveyId]/chart/page.tsx",
    new Map([
      ["MakeAChart > ChartControls", { outlives: ["*"], why: UNREAD }],
      ["MakeAChart > DownloadPicture", { outlives: ["*"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/(admin-only)/surveys/[surveyId]/results/page.tsx",
    new Map([
      ["ResultsFilters", { outlives: ["*"], why: UNREAD }],
      ["ResultsTab > DownloadChart", { outlives: ["*"], why: UNREAD }],
      ["ResultsTab > SeeWho", { outlives: ["*"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/(admin-only)/surveys/check-ins/[roundId]/[programmeId]/chart/page.tsx",
    new Map([
      ["MakeAChart > ChartControls", { outlives: ["*"], why: UNREAD }],
      ["MakeAChart > DownloadPicture", { outlives: ["*"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/(admin-only)/surveys/new/page.tsx",
    new Map([
      ["EventSurveyForm", { outlives: ["event"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/form/page.tsx",
    new Map([
      ["FormEditor", { outlives: ["set"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/page.tsx",
    new Map([
      ["PlacingBoard", { outlives: ["campus","show"], why: UNREAD }],
      ["PlacingBoard > RemoveGroup", { outlives: ["campus"], why: UNREAD }],
      ["PlacingBoard > PlacingWeek", { outlives: ["campus"], why: UNREAD }],
      ["PlacingBoard > Modal", { outlives: ["campus"], why: UNREAD }],
      ["PlacingBoard > SuggestGroups", { outlives: ["campus"], why: UNREAD }],
      ["PlacingBoard > SendGroups", { outlives: ["campus"], why: UNREAD }],
      ["PlacingBoard > StartGroupDialog", { outlives: ["campus"], why: UNREAD }],
      ["PeopleInGroups", { outlives: ["show"], why: UNREAD }],
      ["PeopleInGroups > BoardPersonPanel", { outlives: ["show"], why: UNREAD }],
      ["PeopleInGroups > Circles", { outlives: ["show"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/sessions/page.tsx",
    new Map([
      ["AllGroups", { outlives: ["archived","show"], why: UNREAD }],
      ["AllGroups > RestorePanel", { outlives: ["archived","show"], why: UNREAD }],
      ["AllGroups > TimesActionsProvider", { outlives: ["show"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/times/page.tsx",
    new Map([
      ["TimesPicture > TimesActionsProvider", { outlives: ["length"], why: UNREAD }],
      ["TimesPicture > AddGroupButton", { outlives: ["add","length"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review/page.tsx",
    new Map([
      ["IntakeReviewScreen", { outlives: ["view"], why: UNREAD }],
      ["IntakeReviewScreen > AllApplications", { outlives: ["view"], why: UNREAD }],
      ["IntakeReviewScreen > MyQueue", { outlives: ["view"], why: UNREAD }],
      ["IntakeReviewScreen > ReviewersAndBatches", { outlives: ["view"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/sessions/page.tsx",
    new Map([
      ["SessionsTab > ByPerson", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/settings/page.tsx",
    new Map([
      ["IntakeSettings", { outlives: ["edit"], why: UNREAD }],
      ["IntakeSettings > DatesFields", { outlives: ["edit"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/notes/page.tsx",
    new Map([
      ["WeekNotesScreen > DraftAll", { outlives: ["only"], why: UNREAD }],
      ["WeekNotesScreen > NoteDraftCard", { outlives: ["only"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/review/explainer/page.tsx",
    new Map([
      ["ExplainerForm", { outlives: ["theme"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/set-up/page.tsx",
    new Map([
      ["NewIntake", { outlives: ["step"], why: UNREAD }],
      ["NewIntake > DatesFields", { outlives: ["step"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/week/page.tsx",
    new Map([
      ["ThisWeeksWork > Disclosure", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/rooms/term/page.tsx",
    new Map([
      ["TermRoomsGrid", { outlives: ["programme"], why: UNREAD }],
      ["TermRoomsGrid > GridPaste", { outlives: ["programme"], why: UNREAD }],
      ["TermRoomsEmail", { outlives: ["programme"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/admissions/requests/page.tsx",
    new Map([
      ["RequestsList", { outlives: ["*"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/admin/courses/[courseId]/page.tsx",
    new Map([
      ["IntakeTab", { outlives: ["unsaved"], why: UNREAD }],
      ["TestimonialsTab", { outlives: ["tab"], why: UNREAD }],
      ["CourseEditor", { outlives: ["tab"], why: UNREAD }],
      ["CourseEditor > CourseSectionStrip", { outlives: ["tab"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/reflections/page.tsx",
    new Map([
      ["ReadOutView", { outlives: ["week"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/pitching/page.tsx",
    new Map([
      ["PitchingWeek", { outlives: ["edit"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/learn/[runId]/team/page.tsx",
    new Map([
      ["TeamPage > TeamLinks", { outlives: ["link"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/messages/page.tsx",
    new Map([
      ["MessageComposer", { outlives: ["for"], why: UNREAD }],
      ["MessageComposer > WhoIsThisFor", { outlives: ["for"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/see-as/[runId]/[role]/glossary/page.tsx",
    new Map([
      ["SeeAsBar", { outlives: ["group"], why: UNREAD }],
      ["Glossary > GlossaryFind", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/see-as/[runId]/[role]/page.tsx",
    new Map([
      ["SeeAsBar", { outlives: ["group"], why: UNREAD }],
      ["SeeAsHome > RunHomeView", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/see-as/[runId]/[role]/start-here/page.tsx",
    new Map([
      ["SeeAsBar", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(app)/see-as/[runId]/[role]/weeks/[n]/page.tsx",
    new Map([
      ["SeeAsBar", { outlives: ["group"], why: UNREAD }],
      ["SeeAsWeek > BlockWeek", { outlives: ["group"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(public)/events/[id]/rsvp/[rsvpId]/cancel/page.tsx",
    new Map([
      ["SelfCancelForm", { outlives: ["t"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/(public)/events/[id]/rsvp/[rsvpId]/change/page.tsx",
    new Map([
      ["ChangeRequestForm", { outlives: ["t"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/events/[id]/check-in/page.tsx",
    new Map([
      ["SignOutLink", { outlives: ["*"], why: UNREAD }],
      ["ImHere", { outlives: ["*"], why: UNREAD }],
    ]),
  ],
  [
    "src/app/verify-email/[tokenId]/page.tsx",
    new Map([
      ["LoginEmailVerified", { outlives: ["t"], why: UNREAD }],
    ]),
  ],
]);

/** The entries of a list the walk does not bear out: not reported, naming a value the key names, or with no reason. */
function staleEntries(name, list, found) {
  const stale = [];
  for (const [page, entries] of list) {
    for (const [path, entry] of entries) {
      if (typeof entry.why !== "string" || entry.why.length <= 20) stale.push(`${name}: ${page} <${path}> has no reason`);
      const item = found.get(page)?.items.find((each) => each.path === path);
      const missing = item ? missingFromKey(item) : [];
      if (missing.length === 0) stale.push(`${name}: ${page} <${path}> is not reported by the walk`);
      else if (entry.outlives !== "*" && entry.outlives.some((value) => !missing.includes(value))) stale.push(`${name}: ${page} <${path}> names a value its key names, or one it is not handed`);
    }
  }
  return stale;
}

/** The entries of `KEYS_NOT_FOLLOWED` the walk does not bear out: a value its key names, or one it is not worked out from through a call's answer. */
function staleFollowed(list, found) {
  const stale = [];
  for (const [page, entries] of list) {
    for (const [path, values] of entries) {
      const item = found.get(page)?.items.find((each) => each.path === path);
      const through = item ? keyFollowsOnlyThroughACall(item) : [];
      for (const [value, why] of Object.entries(values)) {
        if (typeof why !== "string" || why.length <= 20) stale.push(`KEYS_NOT_FOLLOWED: ${page} <${path}> ?${value} has no reason`);
        if (!through.includes(value)) stale.push(`KEYS_NOT_FOLLOWED: ${page} <${path}> ?${value} is not a value its key follows only through a call's answer`);
      }
    }
  }
  return stale;
}

/**
 * Every element handed a value of the query that its key does not name and
 * that no list accounts for: a value listed for the element in one of `kept`
 * (its state may outlive the value), or one its key is worked out from
 * through a call's answer and `followed` says why it changes exactly when
 * the value does.
 */
export function unaccounted(found, { kept, followed }) {
  const wrong = [];
  for (const [page, each] of found) {
    for (const item of each.items) {
      const rightly = kept.map((list) => list.get(page)?.get(item.path)).filter(Boolean);
      const reasons = followed.get(page)?.get(item.path) ?? {};
      const through = keyFollowsOnlyThroughACall(item);
      const left = missingFromKey(item).filter(
        (value) => !rightly.some((entry) => entry.outlives === "*" || entry.outlives.includes(value)) && !(through.includes(value) && typeof reasons[value] === "string"),
      );
      if (left.length === 0) continue;
      const named = left.map((value) => (value === "*" ? "the whole query" : `?${value}`)).join(", ");
      const call = left.filter((value) => through.includes(value));
      wrong.push(
        `${page}: <${item.path}> keeps state and is handed ${named}, which its key does not name` +
          (call.length > 0 ? ` (its key is worked out from a call's answer for ${call.map((value) => `?${value}`).join(", ")}, which the walk cannot follow)` : ""),
      );
    }
  }
  return wrong;
}

const io = treeIo();
const APP = join(SRC, "app");
const pages = pagesUnder(APP).sort();
const findings = new Map(pages.map((page) => [repoPath(page), pageStateFindings(io, page)]));

describe("the walk", () => {
  test("it reads every page in the tree, and sees every page that reads its query", () => {
    const listed = readdirSync(APP, { recursive: true })
      .filter((each) => /(^|[\\/])page\.tsx?$/.test(each))
      .map((each) => repoPath(join(APP, each)))
      .sort();
    assert.deepEqual([...findings.keys()].sort(), listed, "the walk read fewer pages than the tree has");
    assert.ok(listed.length > 200, `${listed.length} pages`);
    const mentions = pages.filter((page) => /\bsearchParams\b|\buseSearchParams\b/.test(readFileSync(page, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "")));
    const unseen = mentions.map(repoPath).filter((page) => !findings.get(page).readsQuery);
    assert.deepEqual(unseen, [], "the walk cannot see how these pages read their query");
    assert.ok(mentions.length > 60, `${mentions.length} pages read their query`);
  });

  test("every component a page draws, and every one it draws one level down, is found", () => {
    assert.deepEqual([...findings.values()].flatMap((each) => each.unresolved), []);
  });
});

describe("every component that keeps state about what the query names is keyed by it", () => {
  test("each element handed a value of the query carries a key naming it, or is listed with why its state may outlive it, or why its key follows it", () => {
    assert.deepEqual(
      unaccounted(findings, { kept: [RIGHTLY_KEPT, NOT_YET_READ], followed: KEYS_NOT_FOLLOWED }),
      [],
      "Key the element by the query values it is handed, worked out from them in a way the walk follows; or list it in RIGHTLY_KEPT with why its state may outlive them; or, for a key worked out from a call's answer, in KEYS_NOT_FOLLOWED with why that key changes exactly when the value does.",
    );
  });

  test("the lists are held both ways: every entry is reported by the walk, and names only values its key does not", () => {
    assert.deepEqual(
      [
        ...staleEntries("RIGHTLY_KEPT", RIGHTLY_KEPT, findings),
        ...staleEntries("NOT_YET_READ", NOT_YET_READ, findings),
        ...staleFollowed(KEYS_NOT_FOLLOWED, findings),
      ],
      [],
    );
  });
});

// ---------------------------------------------------------------------------
// Red: the reader, over sources made up to break it
// ---------------------------------------------------------------------------

/** A tree in memory: `files` by path under a made-up `src`. */
function memoryIo(files) {
  const root = "/made-up/src";
  const full = new Map(Object.entries(files).map(([path, source]) => [join(root, path), source]));
  const parsed = new Map();
  return {
    root,
    module(file) {
      if (!full.has(file)) return null;
      if (!parsed.has(file)) parsed.set(file, parse(file, full.get(file)));
      return parsed.get(file);
    },
    resolve(specifier, from) {
      const base = specifier.startsWith("@/") ? join(root, specifier.slice(2)) : resolvePath(dirname(from), specifier);
      return [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx")].find((each) => full.has(each)) ?? null;
    },
    isClient: (file) => isClientModule(full.get(file) ?? ""),
    name: (file) => file.slice(root.length + 1),
  };
}

const PANEL = `"use client";
import { useState } from "react";
export default function Panel({ week, onSave }: { week: number; onSave?: () => void }) {
  const [text, setText] = useState("");
  return <textarea value={text} onChange={(e) => setText(e.target.value)} data-week={week} />;
}`;
const BADGE = `"use client";
export function Badge({ week }: { week: number }) { return <span>{week}</span>; }`;
const CARDS = `"use client";
import { useState } from "react";
export default function Cards({ week }: { week: number }) { return <Card week={week} />; }
function Card({ week }: { week: number }) { const [open, setOpen] = useState(false); return <p onClick={() => setOpen(!open)}>{week}</p>; }`;
const VIEW = `import Panel from "./Panel";
import { Badge } from "./Badge";
export default function View({ desk, uid }: { desk: { week: number }; uid: string }) {
  return <div><Badge week={desk.week} /><Inner desk={desk} uid={uid} /></div>;
}
function Inner({ desk, uid }: { desk: { week: number }; uid: string }) {
  return <Panel KEY week={desk.week} />;
}`;
const pageOf = (body) => `import Panel from "@/parts/Panel";
import View from "@/parts/View";
import Cards from "@/parts/Cards";
export default async function Page({ params, searchParams }: { params: Promise<{ uid: string }>; searchParams: Promise<{ week?: string; group?: string }> }) {
  const [{ uid }, query] = await Promise.all([params, searchParams]);
  const week = Number(query.week ?? 1);
  const group = typeof query.group === "string" ? query.group : "all";
  const loaded = { week, group };
  ${body}
}`;
const findingsOf = (body, view = VIEW.replace("KEY", "")) => {
  const tree = memoryIo({ "parts/Panel.tsx": PANEL, "parts/Badge.tsx": BADGE, "parts/Cards.tsx": CARDS, "parts/View.tsx": view, "app/x/page.tsx": pageOf(body) });
  const found = pageStateFindings(tree, join(tree.root, "app/x/page.tsx"));
  return found.items.map((item) => [item.path, missingFromKey(item)]);
};

describe("red", () => {
  test("an element that keeps state, handed a query value, with no key", () => {
    assert.deepEqual(findingsOf("return <Panel week={week} />;"), [["Panel", ["week"]]]);
  });

  test("a key that does not name the value that changed: the path's own id, or another query value", () => {
    assert.deepEqual(findingsOf("return <Panel key={uid} week={week} />;"), [["Panel", ["week"]]]);
    assert.deepEqual(findingsOf("return <Panel key={group} week={loaded.week} />;"), [["Panel", ["week"]]]);
  });

  test("a key naming every value handed passes; a loader's answer worked out from both needs a key from both", () => {
    assert.deepEqual(findingsOf("return <Panel key={`${uid} ${week}`} week={week} />;"), [["Panel", []]]);
    assert.deepEqual(findingsOf("return <Panel key={week} week={loaded.week} />;"), [["Panel", ["group"]]]);
    assert.deepEqual(findingsOf("return <Panel key={`${week} ${group}`} week={loaded.week} />;"), [["Panel", []]]);
  });

  test("one level down: a module the page draws, which draws a component that keeps state, unkeyed; keyed there, or under the page's key", () => {
    assert.deepEqual(findingsOf("return <View desk={loaded} uid={uid} />;"), [["View > Panel", ["group", "week"]]]);
    assert.deepEqual(findingsOf("return <View desk={loaded} uid={uid} />;", VIEW.replace("KEY", "key={`${uid} ${desk.week}`}")), [["View > Panel", []]]);
    assert.deepEqual(findingsOf("return <View key={`${week} ${group}`} desk={loaded} uid={uid} />;"), [["View > Panel", []]]);
    // A client component with no state of its own (the badge) is not reported, and nothing handed only the path is.
    assert.deepEqual(findingsOf("return <Panel week={Number(uid)} />;"), []);
    // A key on what is drawn around it, or on the module's own part that draws it, counts.
    assert.deepEqual(findingsOf("return <View desk={loaded} uid={uid} />;", VIEW.replace("<Inner desk", "<Inner key={desk.week} desk")), [["View > Panel", []]]);
    assert.deepEqual(findingsOf("return <div key={week}><Panel week={week} /></div>;"), [["Panel", []]]);
    assert.deepEqual(findingsOf("return <div key={uid}><Panel week={week} /></div>;"), [["Panel", ["week"]]]);
    // State kept in a part of the component's own module is the component's.
    assert.deepEqual(findingsOf("return <Cards week={week} />;"), [["Cards", ["week"]]]);
  });

  test("a listed element that is keyed since, or no longer drawn, or listed for a value its key names, is reported", () => {
    const found = new Map([["app/x/page.tsx", { items: [{ path: "Panel", labels: new Set(["week", "group"]), key: new Set(["week"]) }] }]]);
    const why = "a reason long enough to be read";
    assert.deepEqual(staleEntries("L", new Map([["app/x/page.tsx", new Map([["Panel", { outlives: ["group"], why }]])]]), found), []);
    assert.deepEqual(staleEntries("L", new Map([["app/x/page.tsx", new Map([["Panel", { outlives: ["week", "group"], why }]])]]), found), [
      "L: app/x/page.tsx <Panel> names a value its key names, or one it is not handed",
    ]);
    assert.deepEqual(staleEntries("L", new Map([["app/x/page.tsx", new Map([["Gone", { outlives: ["week"], why }]])]]), found), ["L: app/x/page.tsx <Gone> is not reported by the walk"]);
    assert.deepEqual(staleEntries("L", new Map([["app/y/page.tsx", new Map([["Panel", { outlives: "*", why: "short" }]])]]), found), [
      "L: app/y/page.tsx <Panel> has no reason",
      "L: app/y/page.tsx <Panel> is not reported by the walk",
    ]);
  });

  test("the query read every way the pages read it", () => {
    const tree = (page) => {
      const made = memoryIo({ "parts/Panel.tsx": PANEL, "app/x/page.tsx": page });
      return pageStateFindings(made, join(made.root, "app/x/page.tsx")).items.map((item) => [item.path, [...item.labels].sort()]);
    };
    const panel = 'import Panel from "@/parts/Panel";\n';
    assert.deepEqual(tree(`${panel}export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const { week } = await searchParams; return <Panel week={week} />; }`), [["Panel", ["week"]]]);
    assert.deepEqual(tree(`${panel}export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const w = (await (searchParams ?? Promise.resolve({}))).week; return <Panel week={w} />; }`), [["Panel", ["week"]]]);
    assert.deepEqual(tree(`${panel}export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const q = await searchParams; return <Panel week={load(q)} />; }`), [["Panel", ["~*"]]]);
    // A call's answer is marked as such ("~"); a plain coercion and a string's own method are followed as the value.
    assert.deepEqual(tree(`${panel}export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const { week } = await searchParams; return <Panel week={Number(String(week).trim())} />; }`), [["Panel", ["week"]]]);
    assert.deepEqual(tree(`"use client";\n${panel}export default function P() { const sp = useSearchParams(); const open = sp.get("task"); return <Panel week={open} />; }`), [["Panel", ["task"]]]);
    assert.deepEqual(tree(`${panel}export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const q = await searchParams; return <Body q={q} />; }\nfunction Body({ q }: { q: { week?: string } }) { return <Panel week={q.week} />; }`), [["Panel", ["week"]]]);
  });

  test("a key worked out from a call's answer names nothing until it is listed with why it follows the value; a key from the query itself needs no list", () => {
    const LOADED = `"use client";
import { useState } from "react";
export default function Panel({ view }: { view: { week: number; person: string } }) { const [text] = useState(""); return <p>{text}{view.week}</p>; }`;
    const found = (body) => {
      const made = memoryIo({ "parts/Panel.tsx": LOADED, "app/x/page.tsx": `import Panel from "@/parts/Panel";
export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const query = await searchParams; const week = Number(query.week ?? 1); const view = await load(week); ${body} }` });
      return new Map([["app/x/page.tsx", pageStateFindings(made, join(made.root, "app/x/page.tsx"))]]);
    };
    const none = { kept: [], followed: new Map() };
    const why = "a reason long enough to be read";
    // A key from the wrong field of the answer (it does not change with the week) and one from the right field are alike to the walk: both reported.
    for (const key of ["view.person", "view.week"]) {
      assert.deepEqual(unaccounted(found(`return <Panel key={${key}} view={view} />;`), none), [
        "app/x/page.tsx: <Panel> keeps state and is handed ?week, which its key does not name (its key is worked out from a call's answer for ?week, which the walk cannot follow)",
      ]);
    }
    // Listed with why it follows the week, it passes; listed, a key that no longer takes it from a call is reported as stale.
    const followed = new Map([["app/x/page.tsx", new Map([["Panel", { week: why }]])]]);
    assert.deepEqual(unaccounted(found("return <Panel key={view.week} view={view} />;"), { kept: [], followed }), []);
    assert.deepEqual(staleFollowed(followed, found("return <Panel key={view.week} view={view} />;")), []);
    assert.deepEqual(staleFollowed(followed, found("return <Panel key={week} view={view} />;")), [
      "KEYS_NOT_FOLLOWED: app/x/page.tsx <Panel> ?week is not a value its key follows only through a call's answer",
    ]);
    // A key worked out from the query value itself names it, with no list; so does one the walk follows through a coercion.
    assert.deepEqual(unaccounted(found("return <Panel key={week} view={view} />;"), none), []);
    assert.deepEqual(unaccounted(found("return <Panel key={String(week)} view={view} />;"), none), []);
    // No key at all: reported as before, without the note about a call.
    assert.deepEqual(unaccounted(found("return <Panel view={view} />;"), none), ["app/x/page.tsx: <Panel> keeps state and is handed ?week, which its key does not name"]);
  });

  test("a new page drawing an element that keeps state, handed a query value and keyed by none, is reported until it is keyed or listed", () => {
    const page = `import Panel from "@/parts/Panel";
export default async function P({ searchParams }: { searchParams: Promise<{ week?: string }> }) { const { week } = await searchParams; return <Panel week={week} />; }`;
    const made = memoryIo({ "parts/Panel.tsx": PANEL, "app/new/page.tsx": page });
    const found = new Map([["app/new/page.tsx", pageStateFindings(made, join(made.root, "app/new/page.tsx"))]]);
    assert.deepEqual(unaccounted(found, { kept: [], followed: new Map() }), ["app/new/page.tsx: <Panel> keeps state and is handed ?week, which its key does not name"]);
    const kept = new Map([["app/new/page.tsx", new Map([["Panel", { outlives: ["week"], why: "a reason long enough to be read" }]])]]);
    assert.deepEqual(unaccounted(found, { kept: [kept], followed: new Map() }), []);
  });
});
