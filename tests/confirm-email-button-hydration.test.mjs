/**
 * "Confirm it now" AND ITS ADDRESS FORM CANNOT BE PRESSED BEFORE THE PAGE IS LIVE (run via `npm test`).
 *
 * The page that draws these buttons is server-rendered, so they are on screen before React has taken it over. A press
 * in that window reaches no handler: no request and no message, and the person is left to wonder. Every button in
 * `ConfirmEmailButton.tsx` therefore reads `useHydrated()` and is disabled until it is true, which puts `disabled` in
 * the server markup. The box beside them is uncontrolled and read when the button is pressed, so what was typed
 * before the page was live is not lost (a controlled box would be written over, and a button disabled on its state
 * would never come on).
 *
 * Held by reading the source: every `<button` of the file has `!hydrated` in its own `disabled`, the hook is the
 * site's own, and the field is read from its ref.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(process.cwd(), "src/features/applications/applyIntake/ConfirmEmailButton.tsx"), "utf8");

test("every button is disabled until the page is hydrated", () => {
  assert.match(source, /import \{ useHydrated \} from "@\/hooks\/useHydrated";/);
  assert.match(source, /const hydrated = useHydrated\(\);/);
  const buttons = [...source.matchAll(/<button\b[\s\S]*?>/g)].map((m) => m[0]);
  assert.ok(buttons.length >= 4, `only ${buttons.length} buttons were found`);
  for (const tag of buttons) assert.match(tag, /disabled=\{!hydrated \|\| busy\}/, `a button can be pressed before hydration: ${tag.replace(/\s+/g, " ")}`);
});

test("what was typed before the page was live is read when the button is pressed", () => {
  assert.match(source, /ref=\{box\}/);
  assert.match(source, /box\.current\?\.value/);
  assert.ok(!/disabled=\{[^}]*typed/.test(source), "a button is disabled on the typed state, which stays empty if the box was filled before hydration");
});

test("the specs that press these buttons wait for them to be enabled", () => {
  for (const name of ["waiting", "waitingtwo"]) {
    const spec = readFileSync(join(process.cwd(), `tests/e2e-emulators/${name}.spec.mjs`), "utf8");
    assert.match(spec, /button:not\(\[disabled\]\)/);
    assert.ok(!/getByRole\("button", \{ name: (?:W\.CONFIRM_NOW|A\.USE_DIFFERENT_ADDRESS) \}\)\.click\(\)/.test(spec), `${name}.spec.mjs presses one without waiting for it to be enabled`);
  }
});
