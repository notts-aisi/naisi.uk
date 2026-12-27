/**
 * ON A COMBINED FORM'S RUN, TAKING SOMEBODY OFF IS EXACTLY WHAT IT WAS.
 *
 *   POST /api/courses/runs/[runId]/enrolments/[uid]/remove
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The same route takes somebody off an intake's course with more to say
 * (which it is, the team's reason, the leaving survey and an admin's flag:
 * `tests/intake-take-off.test.mjs`). None of that reaches a run a combined
 * form's programme names, or a run no programme names: the question answers
 * the keys it always answered, and a press carrying any of an intake's four
 * fields is refused as any unknown field is, with nothing written or sent.
 * `tests/course-take-off.test.mjs` holds today's words and emails, unchanged.
 *
 * The world is week 3 of AGI Strategy's run on Autumn's combined form
 * (`tests/lib/leavingWorld.mjs`): Chloe is in Group B and told, Zach is an
 * admin, Claudia leads the programme and Yusuf is the run's track lead.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { NOW, OPEN_RUN, RUN, makeLeavingWorld } from "./lib/leavingWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeLeavingWorld("__takeOffCombined");
const { world, call } = w;
const removeRoute = await w.courseRoute("runs", "[runId]", "enrolments", "[uid]", "remove");

const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const ask = (who, uid, runId = RUN.agi) => call(who, removeRoute.POST, { runId, uid }, { body: { preview: true }, course: true });
const press = (who, uid, body, runId = RUN.agi) => call(who, removeRoute.POST, { runId, uid }, { body, course: true });

/** Today's answer to a malformed body: the one an unknown field has always had. */
const MALFORMED = { error: "Expected no body, or a JSON object." };

/** Each of an intake's fields, as an intake's sheet sends it. */
const INTAKE_FIELDS = {
  how: "taken-off",
  reason: "Missed weeks one to three.",
  survey: false,
  flag: { kind: "record", lookAgainOn: "2027-05-01" },
};

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  w.reset();
});

describe("a combined form's run: the question and the press as they always were", () => {
  test("the question answers today's keys alone, for the programme's lead and an admin", async () => {
    for (const who of ["zach", "claudia"]) {
      const shown = await ask(who, "chloe");
      assert.equal(shown.status, 200, `${who}: ${JSON.stringify(shown.body)}`);
      assert.deepEqual(Object.keys(shown.body).sort(), ["ok", "preview"]);
      assert.deepEqual(Object.keys(shown.body.preview).sort(), ["emails", "limit", "sheet", "visits"], who);
      assert.deepEqual(Object.keys(shown.body.preview.sheet).sort(), ["box", "emailed", "go", "keep", "seat", "title"], who);
      // None of an intake's words: its choices, its reason, its survey, its flag.
      assert.doesNotMatch(JSON.stringify(shown.body), /’s choice|Our choice|Reason, for the team|leaving survey|For next time|Take off the course/);
    }
  });

  test("a press carrying any of an intake's fields is today's 400, from anybody admitted, with nothing written or sent", async () => {
    const before = everything();
    for (const who of ["zach", "claudia"]) {
      for (const [field, value] of Object.entries(INTAKE_FIELDS)) {
        for (const body of [{ emails: 3, [field]: value }, { preview: true, [field]: value }]) {
          const refused = await press(who, "chloe", body);
          assert.deepEqual([refused.status, refused.body], [400, MALFORMED], `${who}, ${field}, ${JSON.stringify(body)}`);
        }
      }
    }
    assert.equal(everything(), before);
    assert.equal(world.mail.length, 0);
  });

  test("a run no programme names is answered the same way", async () => {
    const before = everything();
    for (const [field, value] of Object.entries(INTAKE_FIELDS)) {
      const refused = await press("zach", "chloe", { emails: 0, [field]: value }, OPEN_RUN);
      assert.equal(refused.status, 400, field);
      assert.deepEqual(refused.body, MALFORMED, field);
    }
    assert.equal(everything(), before);
  });

  test("a press without which it is or why still goes through, as it always did", async () => {
    const shown = await ask("claudia", "chloe");
    const done = await press("claudia", "chloe", { emails: shown.body.preview.emails });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual(Object.keys(done.body).sort(), ["emails", "ok", "said"]);
    const history = world.db
      .paths()
      .filter((path) => path.startsWith("courseAudit/"))
      .map((path) => world.db.read(path))
      .filter((row) => row.kind === "member-taken-off");
    assert.equal(history.length, 1);
    // No reason, no survey, no one who pressed: the row is today's.
    for (const key of ["reason", "leavingSurvey", "byAdmin"]) assert.equal(key in history[0], false, key);
  });

  test("the run's track lead is admitted as before: the intake's rule that refuses a track lead is an intake's alone", async () => {
    const shown = await ask("yusuf", "chloe");
    assert.notEqual(shown.status, 403, JSON.stringify(shown.body));
  });
});
