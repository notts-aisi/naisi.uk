/**
 * EVERY PRESSABLE BUTTON ON THE APPLICATION, COURSE AND TESTIMONIAL SCREENS IS GATED UNTIL THE PAGE IS LIVE
 * (run via `npm test`).
 *
 * A page drawn on the server puts its buttons on screen before React has taken it over, and a press in that window
 * reaches no handler: no request, no message. A button that does something is therefore either
 * `HydratedButton` / `HydratedUiButton` (`src/components/ui/Hydrated.tsx`, disabled until hydration) or sits in a
 * component that reads `useHydrated()` itself, as `IntakeApply.tsx` does.
 *
 * This walks every `"use client"` component under `src/features/applications`, `src/features/courses` and
 * `src/features/testimonials`. One that draws a raw `<button>` or the plain `<Button>` that does something (an
 * `onClick`, a submit, or no `type`), or owns a form, and neither uses the wrappers throughout nor reads
 * `useHydrated`, must be listed in `tests/hydrated-buttons.registry.mjs` with a reason. The registry is held both
 * ways: a listed file that is now gated, or gone, or not pressable, fails, so an entry cannot outlive its cause.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { NOT_GATED } from "./hydrated-buttons.registry.mjs";

const ROOT = process.cwd();
const TREES = ["src/features/applications", "src/features/courses", "src/features/testimonials"];

function files(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...files(path));
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

/** The raw tags of a source that do something: an onClick, a submit, or no type at all. Brace-aware, so `=>` is not a tag end. */
function rawPressables(source) {
  const found = [];
  const pattern = /<(button|Button)(?=[\s>/])/g;
  let m;
  while ((m = pattern.exec(source))) {
    let depth = 0;
    let end = m.index + m[0].length;
    for (; end < source.length; end += 1) {
      const c = source[end];
      if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) break;
    }
    const tag = source.slice(m.index, end + 1);
    const inert = /type="(?:button|reset)"/.test(tag) && !tag.includes("onClick");
    if (!inert && (tag.includes("onClick") || tag.includes('type="submit"') || !/\btype=/.test(tag))) found.push(tag.replace(/\s+/g, " "));
  }
  return found;
}

const state = TREES.flatMap((tree) => files(join(ROOT, tree)))
  .map((path) => ({ file: relative(ROOT, path), source: readFileSync(path, "utf8") }))
  .filter(({ source }) => /^"use client"/.test(source))
  .map(({ file, source }) => ({
    file,
    pressable: rawPressables(source).length > 0 || /<form\b|onSubmit=/.test(source),
    gated: /useHydrated\(/.test(source),
    // A raw pressable tag that does not itself read the hydrated flag (the wrappers are not raw tags).
    bare: rawPressables(source).filter((tag) => !/hydrated/i.test(tag)).map((tag) => tag.slice(0, 80)),
  }));

test("the walk found the trees' client components", () => {
  assert.ok(state.length > 150, `only ${state.length} client components were found`);
  assert.ok(state.some((each) => each.file.endsWith("IntakeApply.tsx") && each.gated), "IntakeApply is not read as gated");
});

test("every client component with a pressable button is gated, or listed with its reason", () => {
  const loose = state.filter((each) => each.pressable && !each.gated).map((each) => each.file);
  const unlisted = loose.filter((file) => !(file in NOT_GATED));
  assert.deepEqual(unlisted, [], "a screen draws a button that can be pressed before the page is live: use HydratedButton / HydratedUiButton from src/components/ui/Hydrated.tsx, or useHydrated, or list it with a reason");
});

/** The screens the Spring work wrote or edited: in these, EVERY pressable button goes through the wrappers (no raw one is left). */
const SPRING = [
  "ConfirmEmailButton", "AllApplications", "OneApplication", "DecidePanel", "ReadyToSendScreen", "StageEmails", "AssessmentBlock",
  "ReviewersAndBatches", "IntakeReviewScreen", "IntakeTab", "AvailabilityStep", "WhenYoureFreePage", "TestimonialsTab", "FormBuilder",
  "AddToTermDialog", "MakeTermButton", "KindAndColourCard", "Timeline", "TimelineEditor", "CourseEditor", "CoursePageEditor",
];

test("in a Spring screen EVERY pressable button is a gated one, not just one of them", () => {
  // A text check cannot judge an older file that gates through a flag it derived from `useHydrated` (a `live` or an `idle`):
  // run over every unlisted file, this finds the ones below, which are older than the Spring work and are not asked for here.
  const offenders = state
    .filter((each) => SPRING.some((name) => each.file.endsWith(`/${name}.tsx`)) && each.bare.length > 0)
    .map((each) => `${each.file}: ${each.bare.length} (${each.bare[0]})`);
  assert.deepEqual(offenders, [], "a Spring screen keeps a raw pressable button: use the wrappers from src/components/ui/Hydrated.tsx");
});

test("the registry is held both ways, with a reason per entry", () => {
  const loose = new Set(state.filter((each) => each.pressable && !each.gated).map((each) => each.file));
  for (const [file, reason] of Object.entries(NOT_GATED)) {
    assert.ok(typeof reason === "string" && reason.length > 20, `${file} needs a real reason`);
    assert.ok(state.some((each) => each.file === file), `${file} is listed and is not a client component of the trees any more`);
    assert.ok(loose.has(file), `${file} is listed and is gated (or has nothing pressable) now: take it out`);
  }
});

test("the Spring work's screens are not in the registry", () => {
  for (const name of SPRING) {
    const hit = state.find((each) => each.file.endsWith(`/${name}.tsx`));
    assert.ok(hit, `${name} was not found`);
    assert.ok(!(hit.file in NOT_GATED), `${name} is in the registry`);
  }
});
