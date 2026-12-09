/**
 * Overlapping reads of an admin one-shot list, and a failed read of the join
 * requests (run via `npm test`, Node's built-in test runner, no dependencies).
 *
 * WHY. The join requests queue is read on mount and read again after each
 * Approve, Not now, Delete or Refresh. Two reads in flight come back in any
 * order, and the older one arriving last used to put rows back that the newer
 * one had dropped: a request somebody had just approved standing on the queue
 * again with a live Approve button. Only the newest read may apply its result.
 * And a read that failed left the page with an error and no way to ask again
 * (the footer with Refresh is drawn only when there is no error).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { loadTs } = createLoader();
const { createLatestGate } = await loadTs(join("features", "admin", "latestOnly.ts"));

test("a read that began last is the only one that is the newest", () => {
  const gate = createLatestGate();
  const first = gate.begin();
  assert.equal(first(), true, "the only read begun is the newest");
  const second = gate.begin();
  assert.equal(first(), false, "an older read is superseded the moment a newer one begins");
  assert.equal(second(), true);
});

test("a slow older read that lands after a newer one is refused, in either order of arrival", async () => {
  const gate = createLatestGate();
  const applied = [];
  const read = (rows, ms) => {
    const isNewest = gate.begin();
    return new Promise((resolve) => setTimeout(resolve, ms, rows)).then((got) => {
      if (isNewest()) applied.push(got);
    });
  };
  // The initial read is slow and still carries the approved request; the re-read is quick and does not.
  await Promise.all([read(["approved", "waiting"], 30), read(["waiting"], 1)]);
  assert.deepEqual(applied, [["waiting"]], "the older read put the approved request back");
});

test("the hook and the Approvals page use the gate and offer a way to ask again", () => {
  const list = readFileSync(join(ROOT, "src/features/admin/adminList.tsx"), "utf8");
  const body = list.slice(list.indexOf("export function useOneShotList"), list.indexOf("export function AdminPage"));
  assert.match(body, /createLatestGate\(\)/);
  assert.equal(body.match(/gate\.current\.begin\(\)/g)?.length, 2, "both the mount read and reload() begin through the gate");
  const page = readFileSync(join(ROOT, "src/app/(app)/admin/(admin-only)/page.tsx"), "utf8");
  const failed = page.slice(page.indexOf("{error && ("), page.indexOf("{loading && ("));
  assert.match(failed, /onClick=\{\(\) => void reload\(\)\}/, "a failed read of the join requests has no way to ask again");
});
