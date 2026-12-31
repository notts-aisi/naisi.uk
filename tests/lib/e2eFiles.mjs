/**
 * The browser suites' files, found by walking: one walk for every guard that
 * reads them (`tests/e2e-test-ids.test.mjs`, `tests/e2e-specs-parse.test.mjs`).
 *
 * The specs of the two browser suites live in `tests/e2e/` (against a real
 * build and a project) and `tests/e2e-emulators/` (against the emulators); the
 * shared helpers and the harness they load live under `scripts/e2e/`. No spec
 * is loaded by `npm test`, and much of the harness is first loaded by a
 * browser run (a few of its modules are imported by unit suites too).
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SPECS_DIR = join(REPO_ROOT, "tests", "e2e");
export const EMULATOR_SPECS_DIR = join(REPO_ROOT, "tests", "e2e-emulators");
export const HELPERS_DIR = join(REPO_ROOT, "scripts", "e2e", "lib");
export const E2E_SCRIPTS_DIR = join(REPO_ROOT, "scripts", "e2e");

/** A path relative to the repository, with forward slashes. */
export const rel = (path) => relative(REPO_ROOT, path).split("\\").join("/");

/** Every file under `dir` whose name ends with one of `ends`, skipping packages, builds and git. */
export function walk(dir, ends, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", ".next", ".git"].includes(entry.name)) continue;
      walk(path, ends, out);
    } else if (ends.some((suffix) => entry.name.endsWith(suffix))) {
      out.push(path);
    }
  }
  return out;
}
