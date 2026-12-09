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
const { createLatestGate, createOneShotReads } = await loadTs(join("features", "admin", "latestOnly.ts"));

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

/** A list's sinks, recording its state, and reads that finish when the test says. */
function world() {
  const state = { items: [], error: null, loading: true, refreshing: false };
  const reads = createOneShotReads({
    setItems: (v) => (state.items = v),
    setError: (v) => (state.error = v),
    setLoading: (v) => (state.loading = v),
    setRefreshing: (v) => (state.refreshing = v),
  });
  const pending = () => {
    let done;
    let fail;
    const promise = new Promise((resolve, reject) => {
      done = resolve;
      fail = reject;
    });
    return { load: () => promise, done, fail };
  };
  return { state, reads, pending };
}

test("a refresh that a newer mount read overtakes does not leave Refreshing on for good", async () => {
  const { state, reads, pending } = world();
  const first = pending();
  const mountRead = reads.read(first.load);
  first.done(["a"]);
  await mountRead;
  assert.deepEqual([state.loading, state.refreshing], [false, false]);
  // Refresh pressed: read A in flight, flag on. The key changes: the old effect cancels, read B begins.
  const a = pending();
  const b = pending();
  const readA = reads.read(a.load, { refresh: true });
  assert.equal(state.refreshing, true);
  reads.cancel();
  const readB = reads.read(b.load);
  a.done(["old"]);
  await readA;
  assert.deepEqual(state.items, ["a"], "the overtaken read applied its rows");
  b.done(["new"]);
  await readB;
  assert.deepEqual(state.items, ["new"]);
  assert.equal(state.refreshing, false, "Refresh stays on Refreshing… after the newer read finished");
  assert.equal(state.loading, false);
});

test("a reload that overtakes the mount read ends the first-load state, and the older rows do not land", async () => {
  const { state, reads, pending } = world();
  const mount = pending();
  const again = pending();
  const readMount = reads.read(mount.load);
  const readAgain = reads.read(again.load, { refresh: true });
  again.done(["waiting"]);
  await readAgain;
  assert.deepEqual([state.items, state.loading, state.refreshing], [["waiting"], false, false]);
  mount.done(["approved", "waiting"]);
  await readMount;
  assert.deepEqual(state.items, ["waiting"], "the older mount read put an approved request back");
});

test("a failed newest read sets the error and still ends both states; an overtaken failure says nothing", async () => {
  const { state, reads, pending } = world();
  const older = pending();
  const newer = pending();
  const readOlder = reads.read(older.load, { refresh: true });
  const readNewer = reads.read(newer.load);
  older.fail(new Error("older"));
  await readOlder;
  assert.equal(state.error, null);
  newer.fail("plain words");
  await readNewer;
  assert.equal(state.error.message, "plain words");
  assert.deepEqual([state.loading, state.refreshing], [false, false]);
});

test("a cancelled read (unmount) applies nothing", async () => {
  const { state, reads, pending } = world();
  const one = pending();
  const read = reads.read(one.load);
  reads.cancel();
  one.done(["x"]);
  await read;
  assert.deepEqual([state.items, state.loading], [[], true]);
});

test("the hook reads through the controller and the Approvals page offers a retry", () => {
  const list = readFileSync(join(ROOT, "src/features/admin/adminList.tsx"), "utf8");
  const body = list.slice(list.indexOf("export function useOneShotList"), list.indexOf("export function AdminPage"));
  assert.match(body, /createOneShotReads/);
  assert.match(body, /\.read\(load, \{ refresh: true \}\)/);
  assert.match(body, /current\?\.cancel\(\)/);
  const page = readFileSync(join(ROOT, "src/app/(app)/admin/(admin-only)/page.tsx"), "utf8");
  const failed = page.slice(page.indexOf("{error && ("), page.indexOf("{loading && ("));
  assert.match(failed, /onClick=\{\(\) => void reload\(\)\}/, "a failed read of the join requests has no way to ask again");
});
