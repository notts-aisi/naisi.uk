/**
 * WHAT AN EMULATOR BROWSER SPEC REQUESTS, read from its source.
 *
 * The spec files cannot be imported to read a declaration (importing one runs
 * its tests), so what a spec drives is read as text: every string and template
 * literal in the spec and in the helper modules it imports from
 * `scripts/e2e/emulators/`, comments left out (`stripSource`), with the
 * constants it builds addresses from written back in. `const READ = ...`,
 * `const BASE = ...` and the small arrow functions that build an address
 * (`const apiOf = (intake) => ...`) are substituted wherever `${NAME}` or
 * `${NAME(...)}` appears, repeatedly, so `${BASE}/review` becomes the whole
 * path. What cannot be resolved (an id, a uid) becomes a one-segment WILDCARD.
 *
 * What this proves, and what it does not: a path the spec (or its helper) really
 * writes down and passes on. It does not prove the request is made on every
 * run, and a constant written and never used would still be read. It is the
 * check on a `covers` list against a claim made from memory, not a trace.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stripSource } from "./stripSource.mjs";

export const WILDCARD = "\u0001";

/** The files whose literals count as this spec's: itself, and the emulator helpers it imports directly. */
export function filesOf(specPath) {
  const out = [specPath];
  const source = readFileSync(specPath, "utf8");
  for (const [, specifier] of source.matchAll(/from\s+"(\.\.\/\.\.\/scripts\/e2e\/emulators\/[^"]+\.mjs)"/g)) {
    out.push(join(dirname(specPath), specifier));
  }
  return [...new Set(out)];
}

function bindingsOf(text) {
  const bindings = new Map();
  const pattern = /(?:const|let)\s+(\w+)\s*=\s*(?:(?:async\s*)?\(([^)]*)\)\s*=>\s*)?(?:`([^`]*)`|"([^"\n]*)"|'([^'\n]*)')/g;
  for (const match of text.matchAll(pattern)) {
    const body = match[3] ?? match[4] ?? match[5];
    if (!bindings.has(match[1])) bindings.set(match[1], body);
  }
  return bindings;
}

function resolve(body, bindings) {
  let text = body;
  for (let round = 0; round < 8; round += 1) {
    const next = text.replace(/\$\{\s*(\w+)\s*(?:\([^)}]*\))?\s*\}/g, (whole, name) => {
      if (name === "origin") return "";
      return bindings.has(name) ? bindings.get(name) : whole;
    });
    if (next === text) break;
    text = next;
  }
  return text.replace(/\$\{[^}]*\}/g, WILDCARD);
}

/** Every path (query and fragment cut off) the spec's files write down, wildcards in place of ids. */
export function requestedPaths(specPath) {
  const bodies = [];
  let bindings = new Map();
  for (const file of filesOf(specPath)) {
    const source = readFileSync(file, "utf8");
    const code = stripSource(source, { keepStrings: true });
    bindings = new Map([...bindingsOf(code), ...bindings]);
    stripSource(source, { literals: bodies });
  }
  const paths = new Set();
  for (const body of bodies) {
    const text = resolve(body, bindings);
    const path = text.split(/[?#]/)[0];
    if (/^\/[A-Za-z(]/.test(path) && !/\s/.test(path)) paths.add(path.replace(/\/+$/, "") || "/");
  }
  return [...paths].sort();
}

const segmentsOf = (path) => path.split("/").filter(Boolean);

/** A src/app key with route groups taken out, as a list of segments. */
export const keySegments = (key) => segmentsOf(key.replace(/\/\([^)/]+\)/g, ""));

/** Whether a written path is a request for the route or page with this key. */
export function pathMatchesKey(path, key) {
  const want = keySegments(key);
  const got = segmentsOf(path);
  if (want.length !== got.length) return false;
  return want.every((segment, at) => {
    const seen = got[at];
    if (/^\[.+\]$/.test(segment)) return seen.length > 0;
    return seen === segment;
  });
}

const staticCount = (key) => keySegments(key).filter((segment) => !/^\[.+\]$/.test(segment)).length;

/**
 * Which of the keys the spec's written paths are requests for. A path that fits
 * a static route and a dynamic one of the same shape (`/api/x/terms` against
 * `/api/x/[id]`) is a request for the static one only, as Next resolves it.
 */
export function keysRequestedBy(specPath, keys) {
  const paths = requestedPaths(specPath);
  const found = new Set();
  for (const path of paths) {
    const fits = [...keys].filter((key) => pathMatchesKey(path, key));
    const best = Math.max(0, ...fits.map(staticCount));
    for (const key of fits) if (staticCount(key) === best) found.add(key);
  }
  return [...found].sort();
}
