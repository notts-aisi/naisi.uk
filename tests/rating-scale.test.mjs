/**
 * The kit's ten-button scale (`src/components/ui/RatingScale.tsx`): ten real
 * buttons from 1 to 10, the pressed one carrying `aria-pressed`, keys 1 to 0
 * (0 is 10) only while the focus is not in a box, at least 44px on a phone,
 * and colour never the only sign of the pressed one.
 *
 * Run with `npm test` (Node's built-in runner, no browser).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const { loadTs } = createLoader({
  stubs: new Map([["./RatingScale.module.css", "export default new Proxy({}, { get: (_, name) => String(name) });"]]),
});
const scale = await loadTs(join("components", "ui", "RatingScale.tsx"));
const css = readFileSync(join(SRC, "components", "ui", "RatingScale.module.css"), "utf8");

const draw = (props) => renderToStaticMarkup(createElement(scale.default, { value: null, onChange: () => {}, label: "Rating for the written answer", ...props }));

test("ten real buttons from 1 to 10 in one labelled group, the pressed one marked for a screen reader", () => {
  const html = draw({ value: 7, describedBy: "scale-line" });
  const buttons = [...html.matchAll(/<button type="button" class="([^"]*)" aria-pressed="(true|false)"[^>]*>(\d+)<\/button>/g)];
  assert.deepEqual(buttons.map((m) => Number(m[3])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(buttons.filter((m) => m[2] === "true").map((m) => m[3]), ["7"]);
  assert.match(buttons[6][1], /\bpressed\b/);
  assert.match(html, /^<div role="group" aria-label="Rating for the written answer" aria-describedby="scale-line" class="scale lg">/);
  assert.match(draw({ size: "sm" }), /class="scale sm"/);
  assert.equal([...draw({}).matchAll(/aria-pressed="true"/g)].length, 0);
  assert.equal([...draw({ disabled: true }).matchAll(/disabled=""/g)].length, 10);
});

test("the keys: 1 to 9 are themselves, 0 is 10, nothing else rates", () => {
  for (let n = 1; n <= 9; n += 1) assert.equal(scale.ratingForKey(String(n)), n);
  assert.equal(scale.ratingForKey("0"), 10);
  for (const key of ["a", "Enter", " ", "10", "-", "J", "K"]) assert.equal(scale.ratingForKey(key), null, key);
});

test("the keys leave a box alone, and still rate from a tick box or a button", () => {
  const el = (tagName, over = {}) => ({ tagName, closest: () => null, ...over });
  for (const target of [el("TEXTAREA"), el("SELECT"), el("INPUT"), el("INPUT", { type: "text" }), el("INPUT", { type: "search" }), el("DIV", { isContentEditable: true }), el("SPAN", { closest: () => ({}) })]) {
    assert.equal(scale.typingIn(target), true, JSON.stringify(target));
  }
  for (const target of [null, {}, el("BUTTON"), el("DIV"), el("INPUT", { type: "checkbox" }), el("INPUT", { type: "radio" })]) {
    assert.equal(scale.typingIn(target), false, JSON.stringify(target));
  }
});

test("the key listener refuses Ctrl, Cmd and Alt and a box, and is taken off again", () => {
  const code = readFileSync(join(SRC, "components", "ui", "RatingScale.tsx"), "utf8");
  assert.match(code, /if \(event\.defaultPrevented \|\| event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey \|\| typingIn\(event\.target\)\) return;/);
  assert.match(code, /if \(!keys \|\| disabled\) return;/);
  assert.match(code, /return \(\) => document\.removeEventListener\("keydown", onKey\);/);
});

test("its stylesheet: 44px on a phone, a focus ring, and the pressed one more than a colour", () => {
  const mobile = css.slice(css.indexOf("@media (max-width: 48rem)"));
  assert.ok(css.trimEnd().endsWith("}") && mobile.length > 0, "the stylesheet ends with its phone block");
  assert.match(mobile, /width: 44px;\s*height: 44px;/);
  assert.match(css, /\.number:focus-visible \{\s*outline: 2px solid var\(--color-live\);/);
  const pressed = /\.pressed \{([^}]*)\}/.exec(css)?.[1] ?? "";
  assert.match(pressed, /box-shadow: inset/);
  assert.match(pressed, /font-weight: 700/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b/i, "a colour outside the tokens");
});
