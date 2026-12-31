/**
 * Every outside host the code under a folder writes an address for, found by
 * reading each file's syntax tree (no build, no network), and every address
 * the code takes from its settings instead.
 *
 * ## What counts as an address
 *
 * A scheme the code can call or link with (`https://`, `http://`, `wss://`,
 * `ws://`) and the host after it, written anywhere a string is: a literal, a
 * template's written parts, a JSX attribute, JSX text. So an address a server
 * calls (`fetch("https://…")`, a constant handed to a client), an address a
 * page loads (a script, an image, an embed) and an address a page links to
 * are all read, and so is an address the policy's own pages name. Comments are
 * not read: they are not code.
 *
 * ## What it cannot read
 *
 * An address that is not written in the code: one taken from the process's
 * settings at run time (`process.env.SMTP_HOST`, `process.env[name]`), or
 * built from a value read from a record. Each setting whose name says it holds
 * an address (it names a URL, host, domain, endpoint, origin, bucket or
 * webhook), and each setting read by a name decided at run time, is RETURNED
 * in `settings`, never skipped: a guard holds each to a named list with what
 * it holds. An address whose written part is only a scheme, its host decided
 * at run time (`` `https://${host}/v1` ``, `"https://" + url.host`), is
 * RETURNED in `schemeOnly`, keyed by its file and its own text with the white
 * space taken out, for a guard to hold to a named list with why. An address
 * written with no scheme at all (a bare `smtp.example.com`) is not read; that
 * is said here rather than left to be found.
 */
import ts from "typescript";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ADDRESS = /\b(?:https?|wss?):\/\/([a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)/gi;
const ADDRESS_SETTING = /(?:URL|URI|HOST|DOMAIN|ENDPOINT|ORIGIN|BUCKET|WEBHOOK)/;
/** A written part that ends in a scheme, so what follows it is decided at run time. */
const ENDS_IN_SCHEME = /\b(?:https?|wss?):\/\/$/i;

/**
 * The address a written part ending in a scheme starts, or null: a template
 * whose head or middle part ends in one (the host is a substitution), or a
 * string that ends in one and is the left of a `+` (the host is what is added).
 */
function schemeOnlyAddress(node) {
  if ((ts.isTemplateHead(node) || ts.isTemplateMiddle(node)) && ENDS_IN_SCHEME.test(node.text)) {
    let at = node.parent;
    while (at && !ts.isTemplateExpression(at)) at = at.parent;
    return at ?? null;
  }
  if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && ENDS_IN_SCHEME.test(node.text)) {
    const plus = node.parent;
    if (plus && ts.isBinaryExpression(plus) && plus.operatorToken.kind === ts.SyntaxKind.PlusToken && plus.left === node) return plus;
  }
  return null;
}

/** Every `.ts`, `.tsx`, `.js` and `.mjs` file under `dir`, sorted. */
function filesUnder(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== "node_modules") out.push(...filesUnder(full));
    } else if (/\.(?:tsx?|m?js)$/.test(entry) && !entry.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

function kindOf(path) {
  if (path.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (path.endsWith(".ts")) return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
}

/** The hosts one file writes an address for, the settings it takes an address from, and the addresses it writes only a scheme of. */
export function hostsInSource(path, source) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, kindOf(path));
  const hosts = new Set();
  const settings = new Set();
  const schemeOnly = new Set();
  const visit = (node) => {
    const built = schemeOnlyAddress(node);
    if (built) schemeOnly.add(`${path} :: ${built.getText(file).replace(/\s+/g, "")}`);
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      for (const match of node.text.matchAll(ADDRESS)) hosts.add(match[1].toLowerCase());
    }
    const env = ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) ? node.expression : null;
    if (env && ts.isPropertyAccessExpression(env) && env.getText(file) === "process.env") {
      if (ts.isPropertyAccessExpression(node)) {
        if (ADDRESS_SETTING.test(node.name.text)) settings.add(`process.env.${node.name.text}`);
      } else {
        const name = node.argumentExpression;
        if (ts.isStringLiteral(name)) {
          if (ADDRESS_SETTING.test(name.text)) settings.add(`process.env.${name.text}`);
        } else {
          settings.add(`process.env[${name.getText(file)}] in ${path}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { hosts: [...hosts].sort(), settings: [...settings].sort(), schemeOnly: [...schemeOnly].sort() };
}

/**
 * Every host the code under `root/src` writes an address for, with the files,
 * every setting it takes one from, and every address it writes only a scheme of.
 */
export function outsideHostsUnder(root) {
  const byHost = new Map();
  const settings = new Set();
  const schemeOnly = new Set();
  const files = filesUnder(join(root, "src"));
  for (const full of files) {
    const path = relative(root, full).split(sep).join("/");
    const found = hostsInSource(path, readFileSync(full, "utf8"));
    for (const host of found.hosts) byHost.set(host, [...(byHost.get(host) ?? []), path]);
    for (const setting of found.settings) settings.add(setting);
    for (const address of found.schemeOnly) schemeOnly.add(address);
  }
  return { files: files.length, hosts: [...byHost.keys()].sort(), byHost, settings: [...settings].sort(), schemeOnly: [...schemeOnly].sort() };
}

/** The packages the site runs on: the `dependencies` of `package.json` (never the tools that only build or test it). */
export function runtimePackagesOf(packageJson) {
  return Object.keys(JSON.parse(packageJson).dependencies ?? {}).sort();
}
