/**
 * WHAT STICKS ON A COURSE PAGE IN THE EDITOR STICKS JUST UNDER ITS TOP BAR,
 * AT THE BAR'S HEIGHT AS DRAWN.
 *
 * The frame of the course pages in the editor (`PageFrame`: Start here, the
 * Glossary, Course details) draws the kit's top bar, which sticks at the top
 * of the window and grows to two and three rows on a narrow window. Start
 * here's text toolbar sticks over the words while a long page is typed. At a
 * typed offset it stuck inside the bar's box once the words passed under it,
 * and was painted under the bar: on a phone, with the bar and the toolbar
 * three rows each, wholly, "Date from the course" with it. So:
 *
 *  1. `followTopBar` (the kit's, the week editor's own measure, shared) keeps
 *     `--editor-top` on the element at its own bar's height as drawn, now and
 *     on every change of the bar's size, and stops when asked: by behaviour,
 *     with stand-ins for the bar and the browser's watch of its size.
 *  2. The frame and the week editor each hand that measure the element that
 *     holds their bar, and the frame's bar is that element's own `header`
 *     child (drawn); nothing else in `src` sets the property, so the measure
 *     is not copied.
 *  3. Every sticky selector of every stylesheet class the frame's pages use
 *     (walked from every module that draws the frame, and the frame, through
 *     everything each imports, to the stylesheets they import and the classes
 *     they use) sets its `top` only through `var(--editor-top)`, in every
 *     block it is set in, and sets it at least once. The bar itself (the
 *     kit's `.top`) is the one sticky thing at the window's top.
 *
 * What it cannot see: a sticky rule written under another selector than the
 * one that makes it sticky (a media block's `.slot .tools` for `.tools`), and
 * a class named through anything but `styles.name` or `styles["name"]`. What
 * only a browser can show (the toolbar's box under the bar's, scrolled, at
 * 1,050 and 320 px) is the editor's journey's
 * (`tests/e2e-emulators/editor.spec.mjs`).
 */
import { describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SRC, importersOf, repoPath, stripComments, walkModulesFrom } from "./lib/clientGraph.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

// The weeks tab world is a dated world: its clock is pinned before it is made.
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const FRAME = join(SRC, "features", "courses", "weekEditor", "pageFrame", "PageFrame.tsx");
const WEEK_EDITOR = join(SRC, "features", "courses", "weekEditor", "WeekEditor.tsx");
/** The bar itself: sticky at the window's top, the one thing that is. */
const THE_BAR = "src/components/ui/EditorParts.module.css .top";

// ---------------------------------------------------------------------------
// 1. The measure
// ---------------------------------------------------------------------------

describe("1. the kit's measure of the top bar", () => {
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  const { loadTs } = createLoader({
    stubs: new Map([
      ["next/link", "export default () => null;"],
      ["./EditorParts.module.css", CLASS_NAMES],
    ]),
  });

  /** An element holding a bar of `height`, a stand-in for the browser's watch of a size, and what each was asked. */
  function standIns(height) {
    const said = { set: [], watched: [], stopped: 0, asked: [] };
    const bar = { getBoundingClientRect: () => ({ height: bar.height }), height };
    const root = {
      style: { setProperty: (name, value) => said.set.push([name, value]) },
      querySelector: (selector) => {
        said.asked.push(selector);
        return selector === ":scope > header" ? bar : null;
      },
    };
    let onResize = null;
    class Watch {
      constructor(fn) {
        onResize = fn;
      }
      observe(el) {
        said.watched.push(el);
      }
      disconnect() {
        said.stopped += 1;
      }
    }
    return { said, bar, root, Watch, resize: (to) => ((bar.height = to), onResize()) };
  }

  test("it sets --editor-top at the bar's height now and at each new height, and stops when asked", async () => {
    const { followTopBar } = await loadTs(join("components", "ui", "EditorParts.tsx"));
    const { said, bar, root, Watch, resize } = standIns(57.5);
    const before = globalThis.ResizeObserver;
    globalThis.ResizeObserver = Watch;
    try {
      const stop = followTopBar(root);
      assert.deepEqual(said.asked, [":scope > header"], "the element's own bar, never one further down");
      assert.deepEqual(said.set, [["--editor-top", "57.5px"]], "set at once, at the bar's height as drawn");
      assert.deepEqual(said.watched, [bar], "the bar's size is watched");
      resize(161);
      assert.deepEqual(said.set.at(-1), ["--editor-top", "161px"], "a bar grown to three rows moves what sticks under it");
      stop();
      assert.equal(said.stopped, 1, "the watch stops when the page is left");
    } finally {
      globalThis.ResizeObserver = before;
    }
  });

  test("with no element, no bar, or no way to watch a size, it sets nothing and leaves the stylesheet's own height", async () => {
    const { followTopBar } = await loadTs(join("components", "ui", "EditorParts.tsx"));
    const before = globalThis.ResizeObserver;
    try {
      const { said, root, Watch } = standIns(60);
      globalThis.ResizeObserver = Watch;
      assert.equal(followTopBar(null), undefined);
      assert.equal(followTopBar({ ...root, querySelector: () => null }), undefined);
      delete globalThis.ResizeObserver;
      assert.equal(followTopBar(root), undefined);
      assert.deepEqual(said.set, []);
    } finally {
      globalThis.ResizeObserver = before;
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Who measures
// ---------------------------------------------------------------------------

describe("2. the frame and the week editor measure their own bar, through the one measure", () => {
  test("the frame's bar is the first child of the element it measures", async () => {
    const w = await makeWeeksTabWorld("__coursePageTopBar");
    const PageFrame = (await w.loadTs(FRAME)).default;
    const data = { runId: "a-made-up-run", courseName: "A made-up course", termLabel: "A made-up term", shownCrest: null, weeksHref: "/a-made-up/weeks" };
    const html = renderToStaticMarkup(createElement(PageFrame, { data, pageName: "A made-up page", unsaved: false, saving: false, savedAt: null, onSave: () => {}, seeItAsHref: null, menu: [] }, "Words."));
    assert.match(html, /^<div class="frame"><header class="top">/, "the frame's root holds the bar as its own header child, which the measure reads");
  });

  test("each hands the measure the element that holds its bar", () => {
    const frame = stripComments(readFileSync(FRAME, "utf8"));
    assert.match(frame, /const frame = useRef<HTMLDivElement>\(null\);\s*useTopBarHeight\(frame\);/);
    assert.match(frame, /<div ref=\{frame\} className=\{styles\.frame\}>\s*<EditorTopBar/);
    const week = stripComments(readFileSync(WEEK_EDITOR, "utf8"));
    assert.match(week, /const frame = useRef<HTMLDivElement>\(null\);\s*useTopBarHeight\(frame\);/);
    assert.match(week, /ref=\{frame\}\s*className=\{styles\.editor\}/);
  });

  test("nothing else in src sets the bar's height, so the measure is never copied", () => {
    const setters = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && stripComments(readFileSync(full, "utf8")).includes('"--editor-top"')) setters.push(repoPath(full));
      }
    };
    walk(SRC);
    assert.deepEqual(setters, ["src/components/ui/EditorParts.tsx"]);
  });
});

// ---------------------------------------------------------------------------
// 3. What sticks on the frame's pages
// ---------------------------------------------------------------------------

/** Every (selector, property, value) of a stylesheet, comments out, a media block's rules read like any other. */
function declarations(css) {
  const out = [];
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, " ").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = rule[1].split(",").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
    for (const declaration of rule[2].split(";")) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      const property = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).replace(/\s+/g, " ").trim();
      for (const selector of selectors) out.push({ selector, property, value });
    }
  }
  return out;
}

/**
 * Each sticky selector of a stylesheet that names a class in `used`, as `{ selector, problem }` when one of its `top`
 * values does not read the bar's height, or it sets no `top` at all.
 */
function stickyProblems(css, used) {
  const all = declarations(css);
  const sticky = new Set(all.filter((d) => d.property === "position" && /^sticky\b/.test(d.value)).map((d) => d.selector));
  const found = [];
  for (const selector of sticky) {
    const classes = [...selector.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
    if (!classes.some((name) => used.has(name))) continue;
    const tops = all.filter((d) => d.selector === selector && d.property === "top").map((d) => d.value);
    if (tops.length === 0) found.push({ selector, problem: "sets no top" });
    for (const value of tops) if (!value.includes("var(--editor-top)")) found.push({ selector, problem: `top: ${value}` });
  }
  return found;
}

/** Every stylesheet a module of `modules` imports, with the classes those modules use from it. */
function sheetsUsedBy(modules, sources) {
  const sheets = new Map();
  for (const file of modules) {
    const code = stripComments(sources.get(file) ?? "");
    for (const [, name, specifier] of code.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from\s+["']([^"']+\.module\.css)["']/g)) {
      const sheet = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : resolve(dirname(file), specifier);
      if (!sheets.has(sheet)) sheets.set(sheet, new Set());
      for (const [, dotted, bracketed] of code.matchAll(new RegExp(`\\b${name}(?:\\.([A-Za-z_$][\\w$]*)|\\[["']([^"']+)["']\\])`, "g"))) sheets.get(sheet).add(dotted ?? bracketed);
    }
  }
  return sheets;
}

describe("3. every sticky part of the frame's pages sticks at the bar's height", () => {
  const drawers = [...importersOf([FRAME]).reached].filter(([, chain]) => chain.length === 2).map(([file]) => file);
  const { reached, sources, unresolved } = walkModulesFrom([FRAME, ...drawers]);
  const sheets = sheetsUsedBy([...reached.keys()], sources);
  const stuck = [];
  const problems = [];
  for (const [sheet, used] of sheets) {
    const css = readFileSync(sheet, "utf8");
    for (const d of declarations(css)) {
      if (d.property === "position" && /^sticky\b/.test(d.value) && [...d.selector.matchAll(/\.([A-Za-z_][\w-]*)/g)].some((m) => used.has(m[1]))) stuck.push(`${repoPath(sheet)} ${d.selector}`);
    }
    for (const { selector, problem } of stickyProblems(css, used)) {
      if (`${repoPath(sheet)} ${selector}` !== THE_BAR) problems.push(`${repoPath(sheet)} ${selector} { ${problem} }`);
    }
  }

  test("the walk finds the pages that draw the frame, their stylesheets, the bar and Start here's toolbar", () => {
    assert.deepEqual(unresolved, [], "a module the walk cannot place");
    assert.ok(drawers.length >= 3, `${drawers.length} modules draw the frame`);
    for (const page of ["StartHereEditor.tsx", "GlossaryEditor.tsx", "CourseDetailsEditor.tsx"]) assert.ok(drawers.some((file) => file.endsWith(page)), `${page} is not found drawing the frame`);
    assert.ok(sheets.size >= 10, `${sheets.size} stylesheets`);
    assert.ok(stuck.includes(THE_BAR), "the bar itself is not found sticky");
    assert.ok(stuck.includes("src/features/courses/weekEditor/coursePage/startHereWords.module.css .tools"), "Start here's toolbar is not found sticky");
  });

  test("nothing sticky on them sits at a typed offset under the bar", () => {
    assert.deepEqual(problems, [], "a sticky part of a course page sets its top through var(--editor-top), the bar's height as drawn, in every block");
  });

  test("red: a typed offset, one in a phone's block, and no top at all are each found; a used class only; a comment is no rule", () => {
    const css = [
      ".typed { position: sticky; top: var(--space-2); }",
      ".phone { position: sticky; top: calc(var(--editor-top) + var(--space-2)); }",
      "@media (max-width: 48rem) { .phone { top: 0; } }",
      ".none { position: sticky; }",
      ".fine { position: sticky; top: var(--editor-top); }",
      ".unused { position: sticky; top: 0; }",
      "/* .comment { position: sticky; top: 0; } */",
    ].join("\n");
    assert.deepEqual(stickyProblems(css, new Set(["typed", "phone", "none", "fine", "comment"])), [
      { selector: ".typed", problem: "top: var(--space-2)" },
      { selector: ".phone", problem: "top: 0" },
      { selector: ".none", problem: "sets no top" },
    ]);
  });
});
