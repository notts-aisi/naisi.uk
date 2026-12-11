/**
 * THE APPLY SCREEN'S SAVING, ITS CHECK AND ITS WAY OUT (run via `npm test`).
 *
 * The queue behind the screen's saving (`saveQueue.ts`) has no React in it and
 * is run here for real with a stand-in for the network. Held:
 *
 *  - TYPING IS NEVER LOST: what is waiting is sent when the screen is put
 *    away (`dispose`, which every in-app way out reaches), and a screen
 *    nobody typed in saves nothing;
 *  - a refusal for good (closed, sent, signed out) stops saving and says why in
 *    the server's own sentence; a refusal of one request does not, and only
 *    that request is dropped; a lost connection and a fault are tried again;
 *  - the screen's source keeps the promises that cannot be run without a
 *    browser: Send is held while anything required is missing and says what,
 *    the order is saved on leaving its step with no button for it, and the
 *    cleanup flushes;
 *  - the dashboard's per-course read cannot take Autumn's card with it;
 *  - the way back from signing in or registering is an address the site keeps.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { CAST, INTAKE, INTAKE_TWO, TERM, SHARED_A, applySeed } from "./lib/intakeApplyWorld.mjs";
import { makeWorld } from "./lib/handoverWorld.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const loader = createLoader({ stubs: new Map([["server-only", "export {};"]]) });
const { SaveQueue, SETTLE_MS } = await loader.loadTs("features/applications/applyIntake/saveQueue.ts");

/** A queue over a network that answers what the test says, and keeps what it was sent. */
function queue({ answers = [], started = true } = {}) {
  const sent = [];
  const states = [];
  const replies = [...answers];
  const q = new SaveQueue({
    termId: TERM,
    intakeId: INTAKE,
    started,
    onState: (state) => states.push(state),
    send: async (body, leaving) => {
      sent.push({ body, leaving });
      return replies.length > 0 ? replies.shift() : { ok: true, body: { created: false } };
    },
  });
  return { q, sent, states };
}
const refusal = (status, error, retry = false) => ({ ok: false, status, error, retry });

describe("typing is never lost", () => {
  test("what is waiting is sent when the screen is put away, with keepalive, and the timer is not what carries it", async () => {
    const { q, sent } = queue();
    q.changed("set-a", "hope", "words typed a moment ago");
    assert.equal(sent.length, 0, "nothing is sent while the timer waits");
    await q.dispose();
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].body, { kind: "answers", setId: "set-a", answers: { hope: "words typed a moment ago" } });
    assert.equal(sent[0].leaving, true);
    assert.equal(q.dirty, false);
  });

  test("the week too, and the newest value of a question wins", async () => {
    const { q, sent } = queue();
    q.changed("set-a", "hope", "one");
    q.changed("set-a", "hope", "two");
    q.weekChanged(["f", "f", "f", "f", "f", "f", "f"]);
    await q.dispose();
    assert.deepEqual(sent.map((each) => each.body.kind).sort(), ["answers", "week"]);
    assert.equal(sent.find((each) => each.body.kind === "answers").body.answers.hope, "two");
  });

  test("a screen nobody typed in sends nothing, and starts no application", async () => {
    const { q, sent } = queue({ started: false });
    await q.dispose();
    assert.equal(sent.length, 0);
  });

  test("pressing on starts an application even with nothing typed, once", async () => {
    const { q, sent } = queue({ started: false });
    assert.equal(await q.flush(false, true), true);
    assert.deepEqual(sent.map((each) => each.body), [{ kind: "start" }]);
    assert.equal(await q.flush(false, true), true);
    assert.equal(sent.length, 1);
  });

  test("the timer saves after the settle time", async () => {
    const { q, sent } = queue();
    q.changed("set-a", "hope", "x");
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS + 400));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].leaving, false);
    await q.dispose();
  });
});

describe("a refusal says why, and only stops what it must", () => {
  test("closed, sent, signed out and gone stop saving, in the server's own sentence", async () => {
    for (const status of [401, 403, 404, 409]) {
      const { q, sent } = queue({ answers: [refusal(status, "Applications for this course have closed.")] });
      q.changed("set-a", "hope", "x");
      assert.equal(await q.flush(), false);
      assert.deepEqual(q.failure(), { message: "Applications for this course have closed.", final: true, status });
      q.changed("set-a", "hope", "more");
      assert.equal(await q.flush(), false, "nothing more is sent once it is stopped");
      assert.equal(sent.length, 1);
    }
  });

  test("a 409 that says to retry is a try again, not a stop", async () => {
    const { q, sent } = queue({ answers: [refusal(409, "You have this application open in another tab.", true)] });
    q.changed("set-a", "hope", "x");
    assert.equal(await q.flush(), false);
    assert.equal(q.failure().final, false);
    assert.equal(await q.flush(), true, "the answer is still waiting and goes on the next try");
    assert.equal(sent.length, 2);
    assert.equal(sent[1].body.answers.hope, "x");
    assert.equal(q.failure(), null);
  });

  test("one request the server would not take is dropped, says why, and saving goes on after it", async () => {
    const { q, sent, states } = queue({ answers: [refusal(400, "That answer is too long to keep.")] });
    q.changed("set-a", "hope", "x".repeat(10));
    assert.equal(await q.flush(), false);
    assert.equal(q.failure().final, false);
    assert.equal(q.failure().message, "That answer is too long to keep.");
    assert.equal(q.dirty, false, "the refused answer is not sent again for ever");
    q.changed("set-a", "note", "next");
    assert.equal(await q.flush(), true);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[1].body.answers, { note: "next" });
    assert.equal(states.at(-1).kind, "saved");
  });

  test("one refusal loses nothing else: every later request and the rest of the refused section go on, and saved is not said before then", async () => {
    const first = queue({ answers: [{ ...refusal(400, "Pick one of the choices."), questionId: "hope" }] });
    first.q.changed("set-a", "hope", "refused");
    first.q.changed("set-a", "note", "kept from the refused section");
    first.q.changed("set-b", "why", "kept from the next section");
    assert.equal(await first.q.flush(), false);
    assert.equal(first.sent.length, 1, "the first request is the refused one");
    assert.equal(first.q.dirty, true, "the other two answers wait to be sent");
    assert.ok(!first.states.some((state) => state.kind === "saved"), "saved is not said while something typed is unsaved");
    assert.equal(first.q.failure().message, "Pick one of the choices.");
    assert.equal(await first.q.flush(), true);
    const later = first.sent.slice(1).map((each) => each.body);
    assert.deepEqual(later, [
      { kind: "answers", setId: "set-a", answers: { note: "kept from the refused section" } },
      { kind: "answers", setId: "set-b", answers: { why: "kept from the next section" } },
    ]);
    assert.equal(first.q.dirty, false);
    assert.equal(first.states.at(-1).kind, "saved");
    await first.q.dispose();
  });

  test("a refusal that does not name the question drops that section and still sends the later ones", async () => {
    const { q, sent } = queue({ answers: [refusal(400, "No.")] });
    q.changed("set-a", "hope", "x");
    q.changed("set-a", "note", "y");
    q.changed("set-b", "why", "z");
    assert.equal(await q.flush(), false);
    assert.equal(await q.flush(), true);
    assert.deepEqual(sent.slice(1).map((each) => each.body), [{ kind: "answers", setId: "set-b", answers: { why: "z" } }]);
  });

  test("a lost connection and a fault at our end keep what is waiting, to be tried again", async () => {
    for (const status of [0, 500, 429]) {
      const { q, sent } = queue({ answers: [refusal(status, "We could not reach the site.", true)] });
      q.changed("set-a", "hope", "x");
      assert.equal(await q.flush(), false);
      assert.equal(q.dirty, true);
      assert.equal(await q.flush(), true);
      assert.equal(sent.length, 2);
      await q.dispose();
    }
  });

  test("saved is said only when the last thing the screen holds is the last thing the server took", async () => {
    const { q, states } = queue({ answers: [refusal(500, "A fault.")] });
    q.changed("set-a", "hope", "x");
    await q.flush();
    assert.equal(states.at(-1).kind, "failed");
    assert.ok(!states.some((state) => state.kind === "saved"));
    await q.flush();
    assert.equal(states.at(-1).kind, "saved");
    await q.dispose();
  });
});

describe("the screen keeps the promises a browser would test", () => {
  const screen = read("src/features/applications/applyIntake/IntakeApply.tsx");
  const hook = read("src/features/applications/applyIntake/useApplySaver.ts");
  const words = read("src/features/applications/applyIntake/words.ts");

  test("leaving by any route in the app, and leaving the site, put what is waiting away", () => {
    assert.match(hook, /current\.dispose\(\)/, "the cleanup that runs on every way out of the screen");
    assert.match(hook, /addEventListener\("beforeunload"/);
    assert.match(hook, /addEventListener\("pagehide"/);
  });

  test("Send is held while anything required is missing, and the screen says what, each a way to its step", () => {
    assert.match(screen, /disabled=\{!hydrated \|\| sending \|\| progress\.blockers\.length > 0\}/);
    assert.match(screen, /aria-describedby=\{progress\.blockers\.length > 0 \? "still-needed" : undefined\}/);
    assert.match(screen, /id="still-needed"/);
    assert.match(screen, /goTo\(stepOfProblem\(problem\) \?\? each\.id\)/);
  });

  test("Send waits for the access-requirements box after the answers are saved, and says Autumn's sentence when it cannot", () => {
    assert.match(screen, /await access\.settle\(\)/);
    assert.match(screen, /setSendError\(ACCESS_NOT_SAVED_SO_NOT_SENT\)/);
    const send = screen.slice(screen.indexOf("async function send()"));
    assert.ok(send.indexOf("saver.flush") < send.indexOf("access.settle()"), "after the answers' flush");
    assert.ok(send.indexOf("access.settle()") < send.indexOf("sendRequest("), "before the send request");
    const hookSource = read("src/features/applications/apply/useAccessRequirements.ts");
    assert.match(hookSource, /export const ACCESS_NOT_SAVED_SO_NOT_SENT\s*=\s*"We could not save what you wrote under Access requirements, so nothing has been sent\. Try again in a moment\."/);
    const autumn = read("src/features/applications/apply/ApplicationForm.tsx");
    assert.match(autumn, /setSendError\(ACCESS_NOT_SAVED_SO_NOT_SENT\)/);
    assert.doesNotMatch(screen, /We could not save what you wrote under Access/, "one copy of the sentence");
  });

  test("the box is saved when the screen is put away with a change waiting", () => {
    const hookSource = read("src/features/applications/apply/useAccessRequirements.ts");
    assert.match(hookSource, /flushOnLeave/);
    assert.match(hookSource, /void flush\(true\)/);
  });

  test("the order is saved on leaving its step, and no button asks for it", () => {
    assert.doesNotMatch(screen + words, /Keep this order/);
    assert.match(screen, /if \(leavingRank && id !== "rank"\) void reorder\(order\)/);
  });

  test("a send after a refusal for good says the server's sentence and that what was written is kept", () => {
    assert.match(screen, /refused\?\.final/);
    assert.match(words, /What you wrote is kept on this screen\./);
  });

  test("the phone's footer is the board's, and its list of sections is a small dialog of its own", () => {
    assert.match(screen, /W\.BACK/);
    assert.match(screen, /aria-controls="intake-sections"/);
    assert.match(screen, /event\.key === "Escape"/);
    assert.match(screen, /sectionsButton\.current\?\.focus\(\)/);
  });
});

describe("the dashboard's per-course read cannot take Autumn's card with it", () => {
  const made = makeWorld("__intakeApplyScreen");
  test("a member with only an Autumn application sees exactly what they saw before when it throws", async () => {
    made.reset(applySeed());
    const mine = await made.lib("applications", "intakes", "apply", "mine.ts");
    const failing = {
      collection: () => ({
        where: () => ({
          get: async () => {
            throw new Error("the query failed");
          },
        }),
      }),
    };
    const warned = [];
    const was = console.warn;
    console.warn = (...args) => warned.push(args.join(" "));
    try {
      assert.deepEqual(await mine.listOwnIntakeApplicationsOrNone(failing, "bea", new Date()), []);
    } finally {
      console.warn = was;
    }
    assert.equal(warned.length, 1, "the failure is said once, in the log");
    // Nobody with no per-course application sees a line from this read either.
    assert.deepEqual(await mine.listOwnIntakeApplicationsOrNone(made.world.db, "bea", new Date()), []);
  });

  test("the card is built from Autumn's rows as it was, with the per-course lines in front only when there are some", () => {
    const page = read("src/app/(app)/dashboard/page.tsx");
    assert.ok(page.includes("return rows.map((row) => ({ roundId: row.round.id, label: row.round.label }));"));
    assert.match(page, /listOwnIntakeApplicationsOrNone\(db, uid, new Date\(\)\)/);
    assert.doesNotMatch(page, /await listOwnIntakeApplications\(/, "the raw read, which can throw, is not in the card's try");
    assert.match(page, /\.\.\.courseLines\.map/);
    assert.match(page, /\.\.\.autumnRows\(rows\)/);
  });
});

describe("the way back from signing in or making an account", () => {
  test("the apply address the page sends people away with is one the site returns to", async () => {
    const authReturn = await loader.loadTs("lib/authReturn.ts");
    for (const here of [`/apply/${TERM}/${INTAKE}`, `/apply/${TERM}/${INTAKE_TWO}`]) {
      assert.equal(authReturn.safeFunnelReturn(here), here);
      assert.equal(authReturn.safeFunnelReturn(decodeURIComponent(encodeURIComponent(here))), here);
    }
    assert.equal(authReturn.safeFunnelReturn(`/apply/${TERM}/..`), null, "a traversal is refused");
  });

  test("the page builds both links from the address it was asked for, encoded, with the return in them", () => {
    const page = read("src/app/(public)/apply/[roundId]/[intakeId]/page.tsx");
    assert.match(page, /const here = `\/apply\/\$\{encodeURIComponent\(roundId\)\}\/\$\{encodeURIComponent\(intakeId\)\}`;/);
    assert.match(page, /\/login\?next=\$\{next\}/);
    assert.match(page, /\/register\?next=\$\{next\}/);
    assert.ok(CAST.bea, "the world has the member the journey walks");
    void SHARED_A;
  });
});
