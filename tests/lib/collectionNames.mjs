/**
 * Every Firestore collection and subcollection name the code under a folder
 * reads or writes, found by reading each file's syntax tree (no build, no
 * emulator, no network).
 *
 * ## What counts as naming a collection
 *
 *  - The Admin SDK: `<anything>.collection(X)` and `<anything>.collectionGroup(X)`,
 *    a subcollection on a document (`ref.collection("weeks")`) among them, and
 *    `db.doc(X)` where X is a path (`"linksPage/main"`): every even segment of a
 *    path is a collection.
 *  - The client SDK, the functions imported from `firebase/firestore` under any
 *    local name: `collection(db, "a", id, "b")`, `doc(db, "a", id)`,
 *    `doc(collection(db, "a"), id)`, `collection(docRef, "b")` and
 *    `collectionGroup(db, "b")`. Which arguments are collections follows from
 *    what the first argument is (the database, a collection or a document).
 *
 * ## How a name is read
 *
 * A literal, a template or a `+` of parts, a constant (`const X = "a"`,
 * `as const` and parentheses allowed), a property of a constant object
 * (`SITE_NOTICE_PATH.collection`), either branch of a `? :`, and each of those
 * imported from another file under `src` (`@/` or relative, through
 * `export { X } from` and `export * from`, and `import * as names`). The
 * identifier is looked up in the scopes around the call, so a parameter of the
 * same name as a constant elsewhere is a parameter.
 *
 * ## What it cannot read
 *
 * A name built at run time: a parameter, a loop variable, a value read from a
 * record. Such a call is RETURNED in `unresolved`, keyed by its file and its
 * own text with the white space taken out (no line number, so an edit above it
 * does not move the key), never skipped. A guard that uses this holds each to
 * a named list with a reason. A client call whose first argument is neither the
 * database nor a reference this file can see built is unresolved too, because
 * which of its arguments are collections depends on it.
 *
 * What it SKIPS, unreported: `.doc(x)` with `x` decided at run time on a
 * receiver that is not the database itself (`db`, `clientDb`, `adminDb`,
 * `firestore`, `get…Db()`, `getFirestore()`), because on a collection's
 * reference, which is every such call in the tree, `x` is a document's id and
 * names no collection; a path decided at run time handed to some other name
 * for the database would be missed.
 */
import ts from "typescript";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

/** The client SDK's modules whose `collection`, `doc` and `collectionGroup` are read. */
const CLIENT_MODULES = new Set(["firebase/firestore", "firebase/firestore/lite"]);
const CLIENT_FUNCTIONS = new Set(["collection", "doc", "collectionGroup"]);

/** A first argument that is the database itself: `db`, `getClientDb()`, `getFirestore()`. */
const ROOT_IDENTIFIER = /^(?:db|clientDb|adminDb|firestore)$/;
const ROOT_CALL = /^(?:get[A-Za-z]*Db|getFirestore)$/;

/** Every `.ts`, `.tsx`, `.js` and `.mjs` file under `dir`, sorted. */
function filesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules") continue;
      out.push(...filesUnder(full));
    } else if (/\.(?:tsx?|m?js)$/.test(entry) && !entry.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

function unwrap(node) {
  let n = node;
  while (
    n &&
    (ts.isParenthesizedExpression(n) ||
      ts.isAsExpression(n) ||
      ts.isNonNullExpression(n) ||
      ts.isTypeAssertionExpression(n) ||
      (ts.isSatisfiesExpression && ts.isSatisfiesExpression(n)))
  ) {
    n = n.expression;
  }
  return n;
}

function bindsName(nameNode, name) {
  if (!nameNode) return false;
  if (ts.isIdentifier(nameNode)) return nameNode.text === name;
  if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
    return nameNode.elements.some((el) => !ts.isOmittedExpression(el) && bindsName(el.name, name));
  }
  return false;
}

const isFunctionLike = (node) =>
  ts.isFunctionDeclaration(node) ||
  ts.isFunctionExpression(node) ||
  ts.isArrowFunction(node) ||
  ts.isMethodDeclaration(node) ||
  ts.isConstructorDeclaration(node) ||
  ts.isGetAccessorDeclaration(node) ||
  ts.isSetAccessorDeclaration(node);

const hasExport = (node) =>
  (ts.canHaveModifiers(node) ? ts.getModifiers(node) ?? [] : []).some(
    (m) => m.kind === ts.SyntaxKind.ExportKeyword,
  );

/**
 * Read every file under `srcDir` (relative to `repoRoot`) for the collections
 * it names.
 *
 * Returns `sites` (each call that names collections: file, line, the names),
 * `unresolved` (each call whose name this cannot read: file, line, key, why)
 * and `files` (how many files were read), all paths relative to `repoRoot`
 * with forward slashes.
 */
export function collectionNamesUnder(repoRoot, srcDir = "src") {
  const SRC = join(repoRoot, srcDir);
  const toRel = (abs) => relative(repoRoot, abs).split(sep).join("/");
  const modules = new Map();

  function moduleAt(abs) {
    if (modules.has(abs)) return modules.get(abs);
    const text = readFileSync(abs, "utf8");
    const kind = abs.endsWith(".tsx") ? ts.ScriptKind.TSX : abs.endsWith("x") ? ts.ScriptKind.JSX : abs.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.Latest, true, kind);
    const mod = { abs, rel: toRel(abs), sf };
    modules.set(abs, mod);
    return mod;
  }

  function resolveModule(specifier, mod) {
    let base;
    if (specifier.startsWith("@/")) base = join(SRC, specifier.slice(2));
    else if (specifier.startsWith(".")) base = join(dirname(mod.abs), specifier);
    else return null;
    for (const candidate of [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      `${base}.mjs`,
      `${base}.js`,
      join(base, "index.ts"),
      join(base, "index.tsx"),
    ]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return moduleAt(candidate);
    }
    return null;
  }

  /** What `name` is bound to among these statements, or null when they do not bind it. */
  function declaredIn(statements, name, mod) {
    for (const st of statements) {
      if (ts.isVariableStatement(st)) {
        const isConst = (st.declarationList.flags & ts.NodeFlags.Const) !== 0;
        for (const decl of st.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === name) {
            if (!isConst || !decl.initializer) return { kind: "runtime", why: "a variable, not a constant" };
            return { kind: "decl", node: decl.initializer, mod };
          }
          if (bindsName(decl.name, name)) return { kind: "runtime", why: "taken apart from a value" };
        }
      } else if (
        (ts.isFunctionDeclaration(st) || ts.isClassDeclaration(st) || ts.isEnumDeclaration(st)) &&
        st.name?.text === name
      ) {
        return { kind: "runtime", why: "a function, class or enum" };
      } else if (ts.isImportDeclaration(st) && st.importClause && ts.isStringLiteral(st.moduleSpecifier)) {
        const specifier = st.moduleSpecifier.text;
        const clause = st.importClause;
        if (clause.name?.text === name) return { kind: "runtime", why: "a default import" };
        const bindings = clause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings) && bindings.name.text === name) {
          return { kind: "namespace", target: resolveModule(specifier, mod) };
        }
        if (bindings && ts.isNamedImports(bindings)) {
          for (const el of bindings.elements) {
            if (el.name.text === name) {
              const target = resolveModule(specifier, mod);
              if (!target) return { kind: "runtime", why: `imported from ${specifier}, outside the tree` };
              return exportOf(target, (el.propertyName ?? el.name).text, new Set());
            }
          }
        }
      }
    }
    return null;
  }

  /** What a module exports under `name`, following re-exports. */
  function exportOf(mod, name, seen) {
    const key = `${mod.abs}::${name}`;
    if (seen.has(key)) return { kind: "runtime", why: "a cycle of re-exports" };
    seen.add(key);
    for (const st of mod.sf.statements) {
      if (ts.isVariableStatement(st) && hasExport(st)) {
        const isConst = (st.declarationList.flags & ts.NodeFlags.Const) !== 0;
        for (const decl of st.declarationList.declarations) {
          if (ts.isIdentifier(decl.name) && decl.name.text === name) {
            if (!isConst || !decl.initializer) return { kind: "runtime", why: "an exported variable, not a constant" };
            return { kind: "decl", node: decl.initializer, mod };
          }
        }
      }
      if (ts.isExportDeclaration(st)) {
        const from = st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier) ? st.moduleSpecifier.text : null;
        if (st.exportClause && ts.isNamedExports(st.exportClause)) {
          for (const el of st.exportClause.elements) {
            if (el.name.text !== name) continue;
            const local = (el.propertyName ?? el.name).text;
            if (from) {
              const target = resolveModule(from, mod);
              return target ? exportOf(target, local, seen) : { kind: "runtime", why: `re-exported from ${from}` };
            }
            return declaredIn(mod.sf.statements, local, mod) ?? { kind: "runtime", why: "not declared in the file" };
          }
        } else if (!st.exportClause && from) {
          const target = resolveModule(from, mod);
          const found = target ? exportOf(target, name, seen) : null;
          if (found && found.kind !== "missing") return found;
        }
      }
    }
    return { kind: "missing", why: `${mod.rel} does not export ${name}` };
  }

  /** What an identifier is bound to at `node`, by the scopes around it. */
  function lookup(name, node, mod) {
    let at = node.parent;
    while (at) {
      if (isFunctionLike(at) && at.parameters.some((p) => bindsName(p.name, name))) {
        return { kind: "runtime", why: "a parameter" };
      }
      if (ts.isBlock(at) || ts.isSourceFile(at) || ts.isModuleBlock(at) || ts.isCaseClause(at) || ts.isDefaultClause(at)) {
        const found = declaredIn(at.statements, name, mod);
        if (found) return found;
      }
      if ((ts.isForOfStatement(at) || ts.isForInStatement(at) || ts.isForStatement(at)) && at.initializer && ts.isVariableDeclarationList(at.initializer)) {
        if (at.initializer.declarations.some((d) => bindsName(d.name, name))) return { kind: "runtime", why: "a loop variable" };
      }
      if (ts.isCatchClause(at) && at.variableDeclaration && bindsName(at.variableDeclaration.name, name)) {
        return { kind: "runtime", why: "a caught error" };
      }
      at = at.parent;
    }
    return { kind: "runtime", why: "not declared in the file" };
  }

  /** The object literal or module a property is read from, or null. */
  function objectOf(expr, mod, depth) {
    const n = unwrap(expr);
    if (depth > 20 || !n) return null;
    if (ts.isObjectLiteralExpression(n)) return { kind: "object", node: n, mod };
    if (ts.isIdentifier(n)) {
      const bound = lookup(n.text, n, mod);
      if (bound.kind === "namespace") return bound.target ? { kind: "module", mod: bound.target } : null;
      if (bound.kind === "decl") return objectOf(bound.node, bound.mod, depth + 1);
    }
    return null;
  }

  /** Every string an expression can be, or null when one of them is decided at run time. */
  function strings(expr, mod, depth = 0) {
    const n = unwrap(expr);
    if (!n || depth > 20) return null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return [n.text];
    if (ts.isTemplateExpression(n)) {
      let out = [n.head.text];
      for (const span of n.templateSpans) {
        const values = strings(span.expression, mod, depth + 1);
        if (!values) return null;
        out = out.flatMap((prefix) => values.map((v) => prefix + v + span.literal.text));
      }
      return out;
    }
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken) {
      const left = strings(n.left, mod, depth + 1);
      const right = left && strings(n.right, mod, depth + 1);
      return right ? left.flatMap((l) => right.map((r) => l + r)) : null;
    }
    if (ts.isConditionalExpression(n)) {
      const a = strings(n.whenTrue, mod, depth + 1);
      const b = a && strings(n.whenFalse, mod, depth + 1);
      return b ? [...new Set([...a, ...b])] : null;
    }
    if (ts.isIdentifier(n)) {
      const bound = lookup(n.text, n, mod);
      return bound.kind === "decl" ? strings(bound.node, bound.mod, depth + 1) : null;
    }
    if (ts.isPropertyAccessExpression(n)) {
      const owner = objectOf(n.expression, mod, depth + 1);
      if (!owner) return null;
      if (owner.kind === "module") {
        const bound = exportOf(owner.mod, n.name.text, new Set());
        return bound.kind === "decl" ? strings(bound.node, bound.mod, depth + 1) : null;
      }
      for (const prop of owner.node.properties) {
        if (ts.isPropertyAssignment(prop) && prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) && prop.name.text === n.name.text) {
          return strings(prop.initializer, owner.mod, depth + 1);
        }
      }
      return null;
    }
    return null;
  }

  /**
   * The parts of a path as written across arguments: each argument one part,
   * or several where its value holds slashes. A part the file cannot read is
   * `null`.
   */
  function pathParts(args, mod) {
    const parts = [];
    for (const arg of args) {
      const values = strings(arg, mod);
      if (values && values.length === 1) parts.push(...values[0].split("/"));
      else if (values) {
        // Two possible values (a `? :`): each must split the same way.
        const split = values.map((v) => v.split("/"));
        if (split.some((s) => s.length !== split[0].length)) return null;
        for (let i = 0; i < split[0].length; i += 1) parts.push(split.map((s) => s[i]));
      } else parts.push(null);
    }
    return parts;
  }

  const sites = [];
  const unresolved = [];
  const files = filesUnder(SRC);

  for (const abs of files) {
    const mod = moduleAt(abs);
    const { sf } = mod;
    const keyText = (node) => node.getText(sf).replace(/\s+/g, "");
    const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

    /** The local names of the client SDK's three functions in this file. */
    const clientNames = new Map();
    for (const st of sf.statements) {
      if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier)) continue;
      if (!CLIENT_MODULES.has(st.moduleSpecifier.text)) continue;
      const bindings = st.importClause?.namedBindings;
      if (!bindings || !ts.isNamedImports(bindings)) continue;
      for (const el of bindings.elements) {
        const imported = (el.propertyName ?? el.name).text;
        if (CLIENT_FUNCTIONS.has(imported)) clientNames.set(el.name.text, imported);
      }
    }

    const note = (node, names) => sites.push({ file: mod.rel, line: lineOf(node), names: [...new Set(names)].sort() });
    const cannot = (node, why) => unresolved.push({ file: mod.rel, line: lineOf(node), key: `${mod.rel} :: ${keyText(node)}`, why });

    /** Names at every `parity` position of `parts` (0: the first part is a collection). */
    const collectionsAt = (node, parts, parity) => {
      const names = [];
      for (let i = parity; i < parts.length; i += 2) {
        const part = parts[i];
        if (part === null) return cannot(node, "a collection in the path is decided at run time");
        names.push(...(Array.isArray(part) ? part : [part]));
      }
      if (names.length > 0) note(node, names);
    };

    const isClientCall = (node, which) =>
      ts.isCallExpression(node) && ts.isIdentifier(node.expression) && clientNames.get(node.expression.text) === which;

    const isRoot = (node) => {
      const n = unwrap(node);
      if (ts.isIdentifier(n)) return ROOT_IDENTIFIER.test(n.text);
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) return ROOT_CALL.test(n.expression.text);
      return false;
    };

    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression;
        if (ts.isPropertyAccessExpression(callee)) {
          const method = callee.name.text;
          if ((method === "collection" || method === "collectionGroup") && node.arguments.length > 0) {
            const parts = pathParts([node.arguments[0]], mod);
            if (method === "collectionGroup") {
              if (parts.length !== 1 || parts[0] === null) cannot(node, "the group's name is decided at run time");
              else note(node, Array.isArray(parts[0]) ? parts[0] : [parts[0]]);
            } else {
              collectionsAt(node, parts, 0);
            }
          } else if (method === "doc" && node.arguments.length === 1) {
            const values = strings(node.arguments[0], mod);
            if (values && values.some((v) => v.includes("/"))) {
              collectionsAt(node, pathParts([node.arguments[0]], mod), 0);
            } else if (!values && isRoot(callee.expression)) {
              cannot(node, "a path handed to the database is decided at run time");
            }
          }
        } else if (ts.isIdentifier(callee) && clientNames.has(callee.text)) {
          const which = clientNames.get(callee.text);
          const [parent, ...rest] = node.arguments;
          if (which === "collectionGroup") {
            const parts = pathParts(rest.slice(0, 1), mod);
            if (parts.length !== 1 || parts[0] === null) cannot(node, "the group's name is decided at run time");
            else note(node, Array.isArray(parts[0]) ? parts[0] : [parts[0]]);
          } else if (rest.length > 0) {
            const parts = pathParts(rest, mod);
            // After the database or a document, the first part is a
            // collection; after a collection, it is a document's id.
            if (isRoot(parent) || isClientCall(unwrap(parent), "doc")) collectionsAt(node, parts, 0);
            else if (isClientCall(unwrap(parent), "collection")) collectionsAt(node, parts, 1);
            else cannot(node, "what the first argument is (the database, a collection or a document) is decided at run time");
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  return { sites, unresolved, files: files.length };
}

/** Every name `collectionNamesUnder` read, sorted. */
export function namesOf(result) {
  return [...new Set(result.sites.flatMap((site) => site.names))].sort();
}
