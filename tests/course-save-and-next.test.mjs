/**
 * "Save and next" (`src/features/courses/coursework/saveAndNext.ts`): one
 * press, the existing routes in order (feedback, the rating for the team,
 * the read marks), each only when it has something to say, stopping at the
 * first refusal with that route's own sentence and calling nothing after it,
 * and saying what was saved so a second press never saves it again.
 *
 * Run with `npm test` (Node's built-in runner, no browser, no network: the
 * requests go to a recorder handed in place of `fetch`).
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createLoader } from "./lib/tsLoader.mjs";

const { loadTs } = createLoader({ stubs: new Map() });
const { saveAndNext, leftToSave } = await loadTs(join("features", "courses", "coursework", "saveAndNext.ts"));
const feedbackWords = await loadTs(join("lib", "courses", "feedback", "words.ts"));
const ratingWords = await loadTs(join("lib", "courses", "workRatings", "words.ts"));
const stateWords = await loadTs(join("lib", "courses", "coursework", "pieceStateWords.ts"));

/** A stand-in for `fetch` that records each request and answers from `answers`, by route, in turn. */
function recorder(answers = {}) {
  const calls = [];
  const send = async (url, init) => {
    const route = url.split("/").pop();
    calls.push({ route, url, method: init.method, body: JSON.parse(init.body) });
    const answer = answers[route] ?? { status: 200, body: route === "feedback" ? { ok: true, piece: { id: "f-new", text: "As saved." } } : { ok: true, read: [], notSaved: [], pointedOut: {} } };
    if (answer === "offline") throw new TypeError("Failed to fetch");
    return { ok: answer.status < 300, json: async () => answer.body };
  };
  return { calls, send };
}

const V1 = "2026-04-01T10:00:00.000Z";
const V2 = "2026-04-02T11:30:00.000Z";
const BASE = { runId: "a-run", uid: "a-person", weekId: "w04", read: [{ id: "k4-wa", version: V1 }, { id: "k4-rp1", version: V2 }] };
const NOTHING_SAVED = { feedback: null, rating: null, read: false };

describe("the order, and only what changed", () => {
  test("all three, in order, each with what its route takes", async () => {
    const notSaved = [{ id: "k4-tk", why: "not-finished", error: "The task isn’t finished yet, so it isn’t marked as read." }];
    const { calls, send } = recorder({ "work-read": { status: 200, body: { ok: true, read: ["k4-rp1", "k4-wa"], notSaved, pointedOut: { "k4-wa": "standout" } } } });
    const rating = { kind: "save", itemId: "k4-wa", rating: 8, comment: "" };
    const out = await saveAndNext(
      {
        ...BASE,
        feedback: { kind: "create", on: "writtenAnswer", itemId: "k4-wa", text: "A clear way to put it." },
        rating,
        pointedOut: { "k4-wa": "standout" },
      },
      send,
    );
    assert.deepEqual(out, {
      ok: true,
      saved: { feedback: { kind: "create", piece: { id: "f-new", text: "As saved." } }, rating, read: true },
      read: ["k4-rp1", "k4-wa"],
      notSaved,
      pointedOut: { "k4-wa": "standout" },
    });
    assert.deepEqual(calls.map((call) => `${call.method} ${call.route}`), ["POST feedback", "PUT work-ratings", "POST work-read"]);
    assert.equal(calls[0].url, "/api/courses/runs/a-run/feedback");
    assert.deepEqual(calls[0].body, { uid: "a-person", weekId: "w04", on: "writtenAnswer", itemId: "k4-wa", text: "A clear way to put it." });
    assert.deepEqual(calls[1].body, { uid: "a-person", weekId: "w04", itemId: "k4-wa", rating: 8, comment: "" });
    assert.deepEqual(calls[2].body, { uid: "a-person", weekId: "w04", read: [{ id: "k4-wa", version: V1 }, { id: "k4-rp1", version: V2 }], pointedOut: { "k4-wa": "standout" } });
  });

  test("nothing changed in the boxes: the read marks alone, and the point-out left as it is", async () => {
    const { calls, send } = recorder();
    assert.equal((await saveAndNext({ ...BASE, feedback: null, rating: null }, send)).ok, true);
    assert.deepEqual(calls.map((call) => call.route), ["work-read"]);
    assert.ok(!("pointedOut" in calls[0].body));
    // Taking a point-out off sends null for that piece.
    const again = recorder();
    await saveAndNext({ ...BASE, feedback: null, rating: null, pointedOut: { "k4-wa": null } }, again.send);
    assert.deepEqual(again.calls[0].body.pointedOut, { "k4-wa": null });
  });

  test("the other kinds of change: feedback changed, on the week, or emptied; a rating cleared", async () => {
    for (const [feedback, method, body] of [
      [{ kind: "change", id: "f-1", text: "Changed words." }, "PATCH", { id: "f-1", text: "Changed words." }],
      [{ kind: "delete", id: "f-1" }, "DELETE", { id: "f-1" }],
      [{ kind: "create", on: "week", text: "On the whole week." }, "POST", { uid: "a-person", weekId: "w04", on: "week", text: "On the whole week." }],
    ]) {
      const { calls, send } = recorder();
      await saveAndNext({ ...BASE, feedback, rating: { kind: "clear" } }, send);
      assert.deepEqual([calls[0].method, calls[0].body], [method, body]);
      assert.deepEqual([calls[1].method, calls[1].route, calls[1].body], ["DELETE", "work-ratings", { uid: "a-person", weekId: "w04" }]);
    }
  });
});

describe("stopping at the first refusal, and calling nothing after it", () => {
  const all = { ...BASE, feedback: { kind: "create", on: "week", text: "Words." }, rating: { kind: "save", itemId: "k4-wa", rating: 3, comment: "" }, pointedOut: { "k4-wa": "needs-a-hand" } };

  test("feedback refused: neither the rating nor the marks are sent", async () => {
    const { calls, send } = recorder({ feedback: { status: 409, body: { error: "That answer can’t be read yet." } } });
    assert.deepEqual(await saveAndNext(all, send), { ok: false, step: "feedback", error: "That answer can’t be read yet.", saved: NOTHING_SAVED });
    assert.deepEqual(calls.map((call) => call.route), ["feedback"]);
  });

  test("the rating refused after the feedback saved: the marks are not sent, and the outcome says the feedback was saved", async () => {
    const { calls, send } = recorder({ "work-ratings": { status: 403, body: { error: "Forbidden" } } });
    const out = await saveAndNext(all, send);
    assert.deepEqual(out, { ok: false, step: "rating", error: "Forbidden", saved: { feedback: { kind: "create", piece: { id: "f-new", text: "As saved." } }, rating: null, read: false } });
    assert.deepEqual(calls.map((call) => call.route), ["feedback", "work-ratings"]);

    // The second press sends only what was not saved: no second piece of the same feedback.
    const second = recorder();
    const next = leftToSave(all, out.saved);
    const again = await saveAndNext(next, second.send);
    assert.equal(again.ok, true);
    assert.deepEqual(second.calls.map((call) => `${call.method} ${call.route}`), ["PUT work-ratings", "POST work-read"]);
    assert.equal(again.saved.feedback, null);
  });

  test("the marks refused after the feedback and the rating saved: a second press sends the marks alone", async () => {
    const { send } = recorder({ "work-read": "offline" });
    const out = await saveAndNext(all, send);
    assert.deepEqual([out.ok, out.step, out.saved.rating, out.saved.read, out.saved.feedback?.piece?.id], [false, "read", all.rating, false, "f-new"]);
    const second = recorder();
    await saveAndNext(leftToSave(all, out.saved), second.send);
    assert.deepEqual(second.calls.map((call) => call.route), ["work-read"]);
    // A deleted piece is said by its id; nothing refused is nothing saved.
    const deleted = await saveAndNext({ ...all, feedback: { kind: "delete", id: "f-1" }, rating: null }, recorder({ "work-read": "offline" }).send);
    assert.deepEqual(deleted.saved.feedback, { kind: "delete", id: "f-1" });
    assert.deepEqual(leftToSave(all, NOTHING_SAVED), all);
  });

  test("the marks refused: their own sentence", async () => {
    const { send } = recorder({ "work-read": { status: 409, body: { error: stateWords.READ_MARK_STALE } } });
    const out = await saveAndNext(all, send);
    assert.deepEqual([out.ok, out.step, out.error], [false, "read", stateWords.READ_MARK_STALE]);
    // The feedback and the rating went before the marks refused, and the outcome says so.
    assert.deepEqual(out.saved, { feedback: { kind: "create", piece: { id: "f-new", text: "As saved." } }, rating: all.rating, read: false });
  });

  test("three presses: each press after a refusal is the press before it less what that press saved, never the first press's input", async () => {
    const first = recorder({ "work-ratings": { status: 500, body: { error: "Not now." } } });
    const one = await saveAndNext(all, first.send);
    const pressTwo = leftToSave(all, one.saved);
    const second = recorder({ "work-read": "offline" });
    const two = await saveAndNext(pressTwo, second.send);
    assert.deepEqual(second.calls.map((call) => call.route), ["work-ratings", "work-read"]);
    // The second press saved the rating and nothing of the feedback, which the first press had saved.
    assert.deepEqual([two.saved.feedback, two.saved.rating], [null, all.rating]);
    const third = recorder();
    await saveAndNext(leftToSave(pressTwo, two.saved), third.send);
    assert.deepEqual(third.calls.map((call) => call.route), ["work-read"]);
    // Red: chaining from the first press's input would save the same feedback a second time.
    assert.notEqual(leftToSave(all, two.saved).feedback, null);
  });

  test("a piece drawn with no version on record is marked through Save and next with that version, null", async () => {
    const { calls, send } = recorder();
    await saveAndNext({ ...BASE, read: [{ id: "k4-lb", version: null }], feedback: null, rating: null }, send);
    assert.deepEqual(calls.map((call) => call.body.read), [[{ id: "k4-lb", version: null }]]);
  });

  test("no answer at all, or one that is not ok: the line for what was being done, never the browser's own words", async () => {
    for (const [route, step, words] of [
      ["feedback", "feedback", feedbackWords.FEEDBACK_NOT_SAVED],
      ["work-ratings", "rating", ratingWords.RATING_NOT_SAVED],
      ["work-read", "read", stateWords.READ_MARKS_NOT_SAVED],
    ]) {
      const { calls, send } = recorder({ [route]: "offline" });
      const out = await saveAndNext(all, send);
      assert.deepEqual([out.ok, out.step, out.error], [false, step, words]);
      assert.equal(calls.at(-1).route, route);
      // What went before the refusal is saved, and nothing after it.
      const savedBefore = {
        feedback: step === "feedback" ? null : { kind: "create", piece: { id: "f-new", text: "As saved." } },
        rating: step === "read" ? all.rating : null,
        read: false,
      };
      assert.deepEqual(out.saved, savedBefore);
      const odd = recorder({ [route]: { status: 200, body: { nothing: true } } });
      const oddOut = await saveAndNext(all, odd.send);
      assert.deepEqual([oddOut.ok, oddOut.step, oddOut.error], [false, step, words]);
      assert.deepEqual(oddOut.saved, savedBefore);
    }
    const emptied = recorder({ feedback: "offline" });
    assert.equal((await saveAndNext({ ...all, feedback: { kind: "delete", id: "f-1" } }, emptied.send)).error, feedbackWords.FEEDBACK_NOT_DELETED);
    const cleared = recorder({ "work-ratings": "offline" });
    assert.equal((await saveAndNext({ ...all, rating: { kind: "clear" } }, cleared.send)).error, ratingWords.RATING_NOT_CLEARED);
  });
});
