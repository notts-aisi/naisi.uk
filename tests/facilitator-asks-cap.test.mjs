/**
 * THE CAP ON ASKS COUNTS ASKS (run via `npm test`).
 *
 *   src/lib/courses/facilitatorAsks/act.ts (`askToFacilitate`, the claim's transaction)
 *
 * A run keeps at most `maxAsksPerRun` asks to facilitate. The collection the
 * asks live in also holds the run's other records: a person's application to
 * facilitate, sent or still a draft, a standing, a test of the email. None of
 * those is an ask, so none of them counts against the cap: a link to apply
 * shared widely must never stop a lead asking somebody. A document whose kind
 * is an ask still counts, even one too damaged to read.
 *
 * The world is the asking suite's own (`tests/lib/facilitatorAskWorld.mjs`),
 * on the combined form's run, at its own clock. Nothing here changes that
 * suite or its world.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { makeWorld } from "./lib/handoverWorld.mjs";
import { AGI_PARAMS, B, NOW, REPLY_BY, RUN, askSeed, loadAskRoutes } from "./lib/facilitatorAskWorld.mjs";

const made = makeWorld("__facilitatorAsksCap");
const { reset, call } = made;
const routes = await loadAskRoutes(made);
const words = await made.lib("courses", "facilitatorAsks", "words.ts");
const model = await made.lib("courses", "facilitatorAsks", "model.ts");

const CAP = model.FACILITATING_LIMITS.maxAsksPerRun;
const OMAR_B = { uid: "omar", groupId: B, replyBy: REPLY_BY };

function begin(t, seed) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  reset({ ...askSeed(), ...seed }, { now: () => new Date() });
}

async function testThenAsk(who) {
  const tested = await call(who, routes.test.POST, AGI_PARAMS, { body: OMAR_B });
  assert.equal(tested.status, 200, JSON.stringify(tested.body));
  return call(who, routes.ask.POST, AGI_PARAMS, { body: { ...OMAR_B, emails: 1 } });
}

/** `n` documents on the run's collection, each `data` with its own id. */
function many(n, prefix, data) {
  const out = {};
  for (let at = 0; at < n; at += 1) out[`courseFacilitating/${prefix}${String(at).padStart(4, "0")}`] = { runId: RUN.agi, ...data(at) };
  return out;
}

describe("the cap on asks", () => {
  test("a run's applications to facilitate, sent and drafts, and its standings never count against it", async (t) => {
    const records = {
      ...many(CAP, "app", (at) => ({ kind: "application", uid: `applicant${at}`, sentAt: at % 2 === 0 ? NOW : null })),
      ...many(5, "standing", (at) => ({ kind: "standing", uid: `standing${at}` })),
    };
    begin(t, records);
    const asked = await testThenAsk("claudia");
    assert.equal(asked.status, 200, JSON.stringify(asked.body));
  });

  test("asks do: a run holding as many as it keeps refuses another, even when they cannot be read", async (t) => {
    begin(t, many(CAP, "ask", (at) => ({ kind: "ask", uid: `asked${at}` })));
    const tested = await call("claudia", routes.test.POST, AGI_PARAMS, { body: OMAR_B });
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    const refused = await call("claudia", routes.ask.POST, AGI_PARAMS, { body: { ...OMAR_B, emails: 1 } });
    assert.deepEqual([refused.status, refused.body.error], [409, words.TOO_MANY_ASKS]);
  });
});
