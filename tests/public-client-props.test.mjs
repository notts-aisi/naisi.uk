/**
 * No Server Component an anonymous visitor can render hands a whole document
 * to a client component.
 *
 * WHY. React serialises every prop a client component receives from a Server
 * Component into the page's HTML, so the browser can hydrate from it. The
 * component may render two fields; the payload carries them all. A document
 * handed to a client component from a public page is therefore in that page's
 * HTML for anybody, whatever the Firestore rules say about reading it, so
 * `EventDetailView` (a Server Component) gives `RsvpForm` the fields it uses
 * and not the whole `EventDoc`.
 *
 * WHAT IT DOES. It walks every `page.tsx` and `layout.tsx` under `src/app`
 * that is NOT behind the authed `(app)` group (and is not an API route), then
 * transitively every Server Component those files import from `src`. In each
 * such file it finds every JSX element whose tag is imported from a
 * `"use client"` module, and every attribute on it whose value is a bare
 * identifier the file declares as a DOCUMENT: a binding annotated with a
 * `…Doc` type or a public reader's own `Public…` shape, or assigned from an
 * `await get…()` / `fetch…()` / `load…()` / `read…()` / `kept…()` call,
 * alone or at its place in an `await Promise.all([…])`. Each such site is
 * registered in `ALLOWED` with the reason the whole document is safe in the
 * public HTML, both directions.
 *
 * The fix shape when this goes red: pass the fields the component uses, as
 * `RsvpForm` does, or project the document on the server first.
 *
 * THE SCANNERS. The two scanners it relies on are exercised on synthetic
 * snippets so that a regex that stopped matching fails rather than passes.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const APP = join(SRC, "app");

/**
 * `<file> :: <Tag attr={ident}>` for every whole document a public Server
 * Component hands to a client component, with the reason it is safe.
 */
const ALLOWED = {};

const repoPath = (file) => file.slice(REPO_ROOT.length + 1).split(sep).join("/");

function codeOf(file) {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^[ \t]*\/\/.*$/gm, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
}

function isClientModule(file) {
  const head = readFileSync(file, "utf8").slice(0, 400);
  return /^\s*(?:import[^;]*;\s*)*["']use client["']/.test(head) || /^\s*["']use client["']/.test(head);
}

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

/** Resolve an `@/` or relative specifier to a file under src, or null. */
function resolveSpecifier(spec, fromFile) {
  let base;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
  else return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const IMPORT = /import\s+(?:type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']/g;

/** `{ localName: resolvedFile }` for every value import that resolves under src. */
function importsOf(file, code) {
  const out = {};
  for (const m of code.matchAll(IMPORT)) {
    const [whole, clause, spec] = m;
    if (/^import\s+type\s/.test(whole)) continue;
    const target = resolveSpecifier(spec, file);
    if (!target) continue;
    const def = clause.match(/^\s*([A-Za-z_$][\w$]*)/);
    if (def && !clause.trim().startsWith("{")) out[def[1]] = target;
    const named = clause.match(/\{([^}]*)\}/);
    if (named) {
      for (const part of named[1].split(",")) {
        const piece = part.trim().replace(/^type\s+/, "");
        if (!piece) continue;
        const alias = piece.split(/\s+as\s+/);
        out[(alias[1] ?? alias[0]).trim()] = target;
      }
    }
  }
  return out;
}

/**
 * Identifiers this file declares as documents: a binding typed as a `…Doc`, or
 * as one of the public readers' own shapes (`PublicCoursePage`, `PublicIntake`:
 * a `Public…` type, which still carries every field its reader kept, a uid
 * among them), but not a single field of one (`PublicTerm["label"]`).
 */
const DOC_TYPED = /\b([A-Za-z_$][\w$]*)\s*\??:\s*(?:[A-Z][A-Za-z]*Doc|Public[A-Z][A-Za-z]*(?!\s*\[\s*["']))\b/g;
/** A read: `get…()`, `fetch…()`, `load…()`, `read…()`, or a kept read (`kept…()`, `keptReads.ts`). */
const READ_CALL = /^(?:await\s+)?(?:get|fetch|load|read|kept)[A-Za-z]*\(/;
const DOC_FETCHED = /\b(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*await\s+(?:get|fetch|load|read|kept)[A-Za-z]*\(/g;
/** `const [a, b] = await Promise.all([readA(…), readB(…)])`: each name is bound to the call at its place. */
const DOC_FETCHED_ALL = /\b(?:const|let)\s+\[([^\]]*)\]\s*(?::[^=]+)?=\s*await\s+Promise\.all\(\s*\[/g;

/** The top-level elements of the array literal that starts at `from` (just after its `[`), as text. */
function arrayElements(code, from) {
  const out = [];
  let depth = 0;
  let start = from;
  for (let i = from; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") {
      if (depth === 0) {
        out.push(code.slice(start, i));
        break;
      }
      depth -= 1;
    } else if (ch === "," && depth === 0) {
      out.push(code.slice(start, i));
      start = i + 1;
    }
  }
  return out.map((each) => each.trim());
}

function documentIdentifiers(code) {
  const names = new Set();
  for (const m of code.matchAll(DOC_TYPED)) names.add(m[1]);
  for (const m of code.matchAll(DOC_FETCHED)) names.add(m[1]);
  for (const m of code.matchAll(DOC_FETCHED_ALL)) {
    const bound = m[1].split(",").map((each) => each.trim().match(/^([A-Za-z_$][\w$]*)/)?.[1] ?? null);
    const calls = arrayElements(code, m.index + m[0].length);
    for (const [i, name] of bound.entries()) if (name && READ_CALL.test(calls[i] ?? "")) names.add(name);
  }
  return names;
}

/**
 * Every `<Tag …>` element whose tag is one of `tags`, with its attribute text.
 * Braces are balanced so a `>` inside an arrow function does not end the
 * element early.
 */
function* elements(code, tags) {
  const open = /<([A-Z][\w.]*)\b/g;
  for (const m of code.matchAll(open)) {
    if (!tags.has(m[1])) continue;
    let i = m.index + m[0].length;
    let depth = 0;
    while (i < code.length) {
      const ch = code[i];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      else if (ch === ">" && depth === 0) break;
      i += 1;
    }
    yield { tag: m[1], attrs: code.slice(m.index + m[0].length, i) };
  }
}

const BARE_ATTR = /\b([A-Za-z_$][\w$]*)\s*=\s*\{\s*([A-Za-z_$][\w$]*)\s*!?\s*\}/g;

/** The public roots: every page and layout not behind `(app)` and not an API route. */
function publicRoots() {
  const roots = [];
  for (const file of walk(APP)) {
    const rel = repoPath(file);
    if (rel.startsWith("src/app/(app)/") || rel.startsWith("src/app/api/")) continue;
    if (/\/(page|layout)\.tsx$/.test(rel)) roots.push(file);
  }
  return roots;
}

/** The public roots plus every Server Component they reach under src. */
function publicServerComponents() {
  const seen = new Set();
  const queue = publicRoots();
  const out = [];
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.tsx$/.test(file) || isClientModule(file)) continue;
    out.push(file);
    const code = codeOf(file);
    for (const target of Object.values(importsOf(file, code))) {
      if (!seen.has(target)) queue.push(target);
    }
  }
  return out.sort();
}

/** The tags this file imports from a `"use client"` module under src. */
function clientTagsOf(file, code) {
  return new Set(
    Object.entries(importsOf(file, code))
      .filter(([, target]) => /\.tsx$/.test(target) && isClientModule(target))
      .map(([name]) => name),
  );
}

/** `<Tag attr={ident}>` for every element of a client tag in `code` handed a document the code declares. */
function sitesIn(code, clientTags) {
  const docs = documentIdentifiers(code);
  const out = [];
  if (docs.size === 0) return out;
  for (const { tag, attrs } of elements(code, clientTags)) {
    for (const m of attrs.matchAll(BARE_ATTR)) {
      const [, attr, ident] = m;
      if (docs.has(ident)) out.push(`<${tag} ${attr}={${ident}}>`);
    }
  }
  return out;
}

function findings() {
  const found = {};
  for (const file of publicServerComponents()) {
    const code = codeOf(file);
    const clientTags = clientTagsOf(file, code);
    if (clientTags.size === 0) continue;
    for (const site of sitesIn(code, clientTags)) found[`${repoPath(file)} :: ${site}`] = true;
  }
  return Object.keys(found).sort();
}

describe("public Server Components hand client components fields, not documents", () => {
  test("the scanners see what they are for", () => {
    assert.deepEqual([...documentIdentifiers("export default function View({ event }: { event: EventDoc }) {}")], ["event"]);
    assert.deepEqual([...documentIdentifiers("const event = await getPublishedEvent(id);")], ["event"]);
    assert.deepEqual([...documentIdentifiers("let application: ApplicantApplication | null = null;")], []);
    assert.deepEqual([...documentIdentifiers("const { week: weekDoc } = data;")], []);
    const els = [...elements("<RsvpForm\n  event={event}\n  onDone={() => x > 1}\n  previewMode\n/>", new Set(["RsvpForm"]))];
    assert.equal(els.length, 1);
    assert.deepEqual([...els[0].attrs.matchAll(BARE_ATTR)].map((m) => [m[1], m[2]]), [["event", "event"]]);
    assert.equal(
      [...elements("<Other event={event} />", new Set(["RsvpForm"]))].length,
      0,
      "a tag that is not a client import is not an element of interest",
    );
    assert.ok(isClientModule(join(SRC, "features", "events", "RsvpForm.tsx")));
    assert.ok(!isClientModule(join(SRC, "features", "events", "EventDetailView.tsx")));
  });

  test("the scanners see a public reader's own shapes and a kept read, alone or among others, but not one field of a shape", () => {
    assert.deepEqual([...documentIdentifiers("type Props = { intake: PublicIntake; page: PublicCoursePage; now: Date };")], ["intake", "page"]);
    assert.deepEqual([...documentIdentifiers("function f(kind: PublicTermProgramme[\"kind\"]) {}")], [], "one field of a shape is no document");
    assert.deepEqual([...documentIdentifiers("const page = await keptCoursePage(courseId);")], ["page"]);
    assert.deepEqual(
      [...documentIdentifiers("const [runSet, page, count] = await Promise.all([\n  keptCourseRunSet(id),\n  keptCoursePage(id),\n  Promise.resolve(f(1, [2])),\n]);")],
      ["runSet", "page"],
      "each name bound to a read at its own place, and nothing else",
    );
    const code = "const [made, page] = await Promise.all([makeIt(), keptCoursePage(id)]);\nreturn <Island page={page} drawing={page.timelineStyle} count={made} />;";
    assert.deepEqual(sitesIn(code, new Set(["Island"])), ["<Island page={page}>"], "a whole document handed to a client component is a site; one field of it is not");
  });

  test("the walk reaches the public event page and its detail view", () => {
    const files = publicServerComponents().map(repoPath);
    assert.ok(files.includes("src/app/(public)/events/[id]/page.tsx"), "the public event page is not in the walk");
    assert.ok(files.includes("src/features/events/EventDetailView.tsx"), "the detail view is not reached from the public page");
    assert.ok(!files.some((f) => f.startsWith("src/app/(app)/")), "an authed page leaked into the public walk");
  });

  test("the walk reaches a course's public page and the page of a course in a term of its own, and sees their documents", () => {
    const files = publicServerComponents().map(repoPath);
    const PAGE = "src/app/(public)/courses/[courseId]/page.tsx";
    const INTAKE_PAGE = "src/features/courses/perCourse/PerCoursePage.tsx";
    assert.ok(files.includes(PAGE) && files.includes(INTAKE_PAGE), "both are in the walk");
    const page = join(REPO_ROOT, PAGE);
    const intakePage = join(REPO_ROOT, INTAKE_PAGE);
    assert.ok(documentIdentifiers(codeOf(page)).has("page"), "the kept course page, read among the page's other reads");
    for (const name of ["page", "intake"]) assert.ok(documentIdentifiers(codeOf(intakePage)).has(name), `${name}: a public reader's own shape`);
    // RED CASES on the real files: the course's page handed whole to the client component each draws fails the guard.
    const intakeCode = codeOf(intakePage);
    const intakeTags = clientTagsOf(intakePage, intakeCode);
    assert.ok(intakeTags.has("Timeline"), "the circles are a client component");
    assert.deepEqual(sitesIn(intakeCode.replace("<Timeline", "<Timeline page={page}"), intakeTags), ["<Timeline page={page}>"]);
    assert.deepEqual(sitesIn(intakeCode.replace("<Timeline", "<Timeline intake={intake}"), intakeTags), ["<Timeline intake={intake}>"]);
    const pageCode = codeOf(page);
    const pageTags = clientTagsOf(page, pageCode);
    const island = [...pageTags].find((tag) => pageCode.includes(`<${tag}`));
    assert.ok(island, "the course's public page draws a client component");
    assert.deepEqual(sitesIn(pageCode.replace(`<${island}`, `<${island} page={page}`), pageTags), [`<${island} page={page}>`]);
    // As they are: neither hands one over.
    assert.deepEqual(sitesIn(intakeCode, intakeTags), []);
    assert.deepEqual(sitesIn(pageCode, pageTags), []);
  });

  test("every whole document handed to a client component is registered, both directions", () => {
    const found = findings();
    const unregistered = found.filter((site) => !(site in ALLOWED));
    assert.deepEqual(
      unregistered,
      [],
      "A public Server Component hands a whole document to a client component, so every field of it is in the page's HTML for anybody. Pass the fields the component uses, or register the site with the reason the whole document is public.",
    );
    const stale = Object.keys(ALLOWED).filter((site) => !found.includes(site));
    assert.deepEqual(stale, [], "These registered sites no longer exist: remove them.");
    for (const [site, reason] of Object.entries(ALLOWED)) {
      assert.ok(String(reason).trim().length >= 40, `${site}: the reason is a placeholder.`);
    }
  });

  test("the RSVP form takes facts, never the event", () => {
    const form = codeOf(join(SRC, "features", "events", "RsvpForm.tsx"));
    assert.doesNotMatch(form, /\bevent\s*:\s*EventDoc\b/, "RsvpForm must take the facts it uses, not the whole EventDoc.");
    const view = codeOf(join(SRC, "features", "events", "EventDetailView.tsx"));
    assert.doesNotMatch(view, /<RsvpForm[^>]*\bevent=\{event\}/, "EventDetailView must not hand RsvpForm the whole event.");
  });
});
