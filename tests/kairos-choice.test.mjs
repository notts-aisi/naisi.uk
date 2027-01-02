/**
 * THE KAIROS CHOICE IS NO LONGER ASKED, READ OR WRITTEN (src/lib/kairos/).
 * No survey's form draws the box, no answer keeps a choice (one from a form
 * left open is dropped, and the answer kept without it), Profile has no
 * section and its route is gone. The documents written before then are kept
 * only until they are deleted: with the person's account, which still deletes
 * one, or by the script an admin runs by hand (tests/delete-kairos-choices.test.mjs).
 *
 * Callers: a fellow who kept the default, one who said no; a member who
 * holds no place; somebody signed out; a test link; and a view-as session,
 * which changes nothing.
 *
 * The world is `tests/lib/surveyWorld.mjs` (AGI Strategy on Thu 29 Oct 2026;
 * every send answers each required question plainly, `everyRequired`, as the
 * answer routes insist since 30 Oct 2026, week 1), with the profile page's
 * browser-only neighbours stubbed. Run with `npm test`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NOW, RUN, makeSurveyWorld, surveySeed } from "./lib/surveyWorld.mjs";
import { seedTerm } from "./lib/applicationsSmallTerm.mjs";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { walkSource } from "./lib/functionScan.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The profile page's neighbours that only run in a browser, drawn as nothing. */
const PROFILE_NEIGHBOURS = [
  ["@/features/profile/ProfileForm", "export default function ProfileForm() { return null; }"],
  ["@/features/pwa/PushSettings", "export function PushSettings() { return null; }"],
  ["@/features/pwa/pushDevice", "export function PushDeviceProvider({ children }) { return children; }"],
  ["@/features/admin/AdminLockUI", "export function MaintenanceNotice() { return null; }"],
];

const w = await makeSurveyWorld("__kairosChoice", PROFILE_NEIGHBOURS);
const { routes, call } = w;
const profilePage = (await w.loadTs(join("app", "(app)", "profile", "page.tsx"))).default;

/** Every source file under src, by its path from the repository's root. */
const files = [...walkSource(join(REPO_ROOT, "src"))].map((file) => file.slice(REPO_ROOT.length + 1));
/** A file's code, its comments taken out. */
const code = (file) =>
  readFileSync(join(REPO_ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
/** The source files whose code matches `pattern`, sorted. */
const naming = (pattern) => files.filter((file) => pattern.test(code(file))).sort();

/** The clock, set to `at` for one test: Date only. */
function clock(t, at = NOW) {
  t.mock.timers.enable({ apis: ["Date"], now: at });
}

const short = (response) => [response.status, response.body?.error ?? null];
const choiceOf = (uid) => w.world.db.read(`kairosChoices/${uid}`);
const said = (uid, shared, via = "settings") => ({ uid, shared, at: NOW, via });

/** The before survey, made and sent to the four holding a place, after a test. */
async function sentSurvey(stage = "before", emails = 4) {
  const made = await w.make("zach", { stage, closesOn: stage === "before" ? "2026-11-04" : "2026-12-20" });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const id = made.body.survey.id;
  const sent = await w.sendFirst(id, "zach", { emails });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  return id;
}

const linkPage = (id, uid) => w.page(w.pages.link, { params: Promise.resolve({ token: w.tokenOf(id, uid) }) });

// ---------------------------------------------------------------------------
// No survey asks it
// ---------------------------------------------------------------------------

/** What a whole answer to AGI Strategy's before survey stored before the survey's box came out, less the choice it kept. */
const STORED_ANSWER = {
  surveyId: "auto-1",
  roundId: "autumn-2026__sm4llt3rm",
  respondent: { kind: "account", uid: "amara" },
  answers: {
    q_p3_level: { type: "choice", optionId: "o_ug1" },
    q_p3_subject: { type: "choice", optionId: "o_cs" },
    q_p4: { type: "choices", optionIds: ["o_course"] },
    q_p5: { type: "choices", optionIds: ["o_fair"] },
    q_c1: { type: "choice", optionId: "o_stage0" },
    q_c2: { type: "percent", value: 0 },
    q_c3: { type: "choices", optionIds: ["o_research"] },
    q_c4: { type: "scale", value: 1 },
    q_c5: { type: "scale", value: 1 },
    q_c6: { type: "number", value: 0 },
    q_c7: { type: "lines", values: { l_next: 1, l_contribute: 1 } },
    q_c8: { type: "choices", optionIds: ["o_risk"] },
    q_c9: { type: "choices", optionIds: ["o_applied"] },
    q_p6: { type: "text", text: "Nothing to add." },
  },
  sentAt: "2026-10-29T09:00:00.000Z",
  via: "link",
  afterFirstSession: false,
};
/** The person's row after that answer, less its secret and the press that sent it. */
const STORED_ROW = {
  surveyId: "auto-1",
  roundId: "autumn-2026__sm4llt3rm",
  respondent: { kind: "account", uid: "amara" },
  sentAt: "2026-10-29T09:00:00.000Z",
  delivery: "sent",
  remindedAt: null,
  reminders: 0,
  answered: true,
  consents: { followUps: true },
  consentsAt: "2026-10-29T09:00:00.000Z",
};

/** Every record a call changed, by path, as plain data. */
async function changedBy(run) {
  const before = new Map(w.world.db.paths().map((path) => [path, JSON.stringify(w.world.db.read(path))]));
  const result = await run();
  const changed = {};
  for (const path of w.world.db.paths()) {
    const now = JSON.stringify(w.world.db.read(path));
    if (before.get(path) !== now) changed[path.startsWith("surveyAnswers/") ? "surveyAnswers/(new)" : path] = JSON.parse(now);
  }
  for (const path of before.keys()) if (!w.world.db.paths().includes(path)) changed[path] = "(deleted)";
  return { result, changed };
}

describe("no survey draws the Kairos box, and no answer keeps a Kairos choice", () => {
  test("a combined form's before survey, at the end and six months on: no box, by a personal link, signed in and on a test link, for somebody whose record says no as for anybody", async (t) => {
    clock(t);
    w.reset(surveySeed({ "kairosChoices/bea": said("bea", false) }));
    const before = await sentSurvey();
    const answered = await call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(before, "amara"), answers: w.everyRequired(before), consents: { followUps: true } } });
    assert.equal(answered.status, 200, JSON.stringify(answered.body));
    const after = await sentSurvey("after", 4);
    const six = await sentSurvey("followUp6", 1);
    const drawn = [
      await linkPage(before, "bea"),
      await linkPage(before, "dev"),
      await linkPage(after, "bea"),
      await linkPage(six, "amara"),
      await w.page(w.pages.signedIn, { params: Promise.resolve({ runId: RUN.agi, surveyId: after }) }, "bea"),
      await w.page(w.pages.link, { params: Promise.resolve({ token: w.survey(after).testToken }) }),
    ];
    for (const page of drawn) {
      assert.ok(page.html.includes("Send my answers") || page.text.includes("test"), page.text.slice(0, 200));
      for (const gone of ["Sharing with Kairos", "Don’t share my details with Kairos", "Sharing helps us make our case", "kairos.no", "kairos.was"]) {
        assert.ok(!page.html.includes(gone), `a survey's form still draws: ${gone}`);
      }
    }
  });

  test("the line under the intro speaks of the boxes only where a box or a tick is drawn", async (t) => {
    clock(t);
    w.reset(surveySeed());
    const id = await sentSurvey();
    const page = await linkPage(id, "amara");
    // The before survey has its follow-ups box, so the line still says the boxes are up to the person.
    assert.ok(page.text.includes(w.lib.words.ANSWER_WORDS.permission));
    // The same survey with its consent box and its long answers (each drawn
    // with the quote tick) taken out asks nobody's permission: the line says
    // only that every question needs an answer.
    const all = w.survey(id).items;
    const bare = all.filter((item) => item.kind !== "consent" && !(item.kind === "question" && item.type === "longText"));
    assert.ok(bare.length < all.length && bare.some((item) => item.kind === "question"), "the before survey has no box or long answer to take out, or nothing is left");
    await w.world.db.collection("surveys").doc(id).update({ items: bare });
    const without = await linkPage(id, "dev");
    assert.ok(without.html.includes("Send my answers"), without.text.slice(0, 200));
    assert.ok(without.text.includes(w.lib.words.ANSWER_WORDS.required), "the line under the intro is gone");
    assert.ok(!without.text.includes(w.lib.words.ANSWER_WORDS.permission), "a survey with no box and no tick still says the boxes are up to the person");
  });

  test("a whole answer to a combined form's programme survey stores exactly what it stored before, less the choice", async (t) => {
    clock(t);
    w.reset(surveySeed());
    const id = await sentSurvey();
    assert.equal(id, STORED_ANSWER.surveyId, "the world's first survey has another id, so the recorded answer no longer describes it");
    const { result, changed } = await changedBy(() =>
      call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(id, "amara"), answers: w.everyRequired(id), consents: { followUps: true } } }),
    );
    assert.deepEqual([result.status, result.body], [200, { ok: true }]);
    assert.deepEqual(Object.keys(changed).sort(), ["surveyAnswers/(new)", `surveyPeople/${id}__amara`]);
    assert.deepEqual(changed["surveyAnswers/(new)"], STORED_ANSWER);
    const { token, pressId, ...row } = changed[`surveyPeople/${id}__amara`];
    assert.ok(token && pressId, "the row lost its secret or its press");
    assert.deepEqual(row, STORED_ROW);
    assert.equal(choiceOf("amara"), undefined, "an answer kept a Kairos choice");
  });

  /**
   * One answer, sent in a world of its own (the before survey, sent to the
   * four holding a place, with `seed` laid over), and what it changed: the
   * records as data, and as the exact text each now holds, less the row's
   * secret and its press, which every world draws afresh.
   */
  async function answerAlone(send, seed = {}) {
    w.reset(surveySeed(seed));
    const id = await sentSurvey();
    const choices = Object.keys(seed).map((path) => {
      assert.ok(w.world.db.read(path), `the world lost ${path}`);
      return [path, JSON.stringify(w.world.db.read(path))];
    });
    const { result, changed } = await changedBy(() => send(id));
    const bytes = JSON.stringify(
      Object.entries(changed).map(([path, record]) => {
        if (!path.startsWith("surveyPeople/")) return [path, record];
        const { token, pressId, ...row } = record;
        assert.ok(token && pressId, `${path} lost its secret or its press`);
        return [path.replace(id, "(survey)"), row];
      }),
    );
    // A choice stored before is just as it was: nothing of the one sent reached it.
    for (const [path, was] of choices) assert.equal(JSON.stringify(w.world.db.read(path)), was, `${path} was changed by an answer`);
    return { id, result, changed, bytes };
  }

  const byLink = (over) => (id) =>
    call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(id, "amara"), answers: w.everyRequired(id), consents: { followUps: true }, ...over } });
  const signedIn = (over) => (id) => call("bea", routes.answerSignedIn.POST, { surveyId: id }, { body: { answers: w.everyRequired(id), ...over } });

  test("an answer that carries a yes or a no, from a form left open since the box came out, is kept exactly as the same answer without it, and nothing of the choice is stored", async (t) => {
    clock(t);
    const plainLink = await answerAlone(byLink({}));
    const plainSignedIn = await answerAlone(signedIn({}));
    for (const kairos of [false, true]) {
      // Each person once said the other way, so a choice kept from this answer would show.
      const seed = { "kairosChoices/amara": said("amara", !kairos), "kairosChoices/bea": said("bea", !kairos) };
      const link = await answerAlone(byLink({ kairos }), seed);
      assert.deepEqual([link.result.status, link.result.body], [200, { ok: true }], `by a link, ${kairos}`);
      assert.deepEqual(Object.keys(link.changed).sort(), ["surveyAnswers/(new)", `surveyPeople/${link.id}__amara`], `by a link, ${kairos}: wrote somewhere else`);
      assert.deepEqual(link.changed["surveyAnswers/(new)"], STORED_ANSWER, `by a link, ${kairos}: not the recorded answer`);
      const { token, pressId, ...row } = link.changed[`surveyPeople/${link.id}__amara`];
      assert.ok(token && pressId, `by a link, ${kairos}: the row lost its secret or its press`);
      assert.deepEqual(row, STORED_ROW, `by a link, ${kairos}: not the recorded row`);
      assert.equal(link.bytes, plainLink.bytes, `by a link, ${kairos}: stored other than the same answer without it`);
      const signed = await answerAlone(signedIn({ kairos }), seed);
      assert.deepEqual([signed.result.status, signed.result.body], [200, { ok: true }], `signed in, ${kairos}`);
      assert.deepEqual(Object.keys(signed.changed).sort(), ["surveyAnswers/(new)", `surveyPeople/${signed.id}__bea`], `signed in, ${kairos}: wrote somewhere else`);
      assert.equal(signed.bytes, plainSignedIn.bytes, `signed in, ${kairos}: stored other than the same answer without it`);
    }
  });

  test("a Kairos value that is neither a yes nor a no is refused, as a body the route cannot read, and nothing is written", async (t) => {
    clock(t);
    w.reset(surveySeed({ "kairosChoices/amara": said("amara", false) }));
    const id = await sentSurvey();
    const before = w.everything();
    for (const kairos of ["no", 0, null, {}, []]) {
      const link = await changedBy(() => byLink({ kairos })(id));
      assert.deepEqual(short(link.result), [400, w.lib.words.REFUSAL.body], `by a link, ${JSON.stringify(kairos)}`);
      assert.deepEqual(link.changed, {}, `by a link, ${JSON.stringify(kairos)}: something was stored`);
      const signed = await changedBy(() => signedIn({ kairos })(id));
      assert.deepEqual(short(signed.result), [400, w.lib.words.REFUSAL.body], `signed in, ${JSON.stringify(kairos)}`);
      assert.deepEqual(signed.changed, {}, `signed in, ${JSON.stringify(kairos)}: something was stored`);
    }
    assert.equal(w.everything(), before, "a refused answer wrote something");
    // The same person, sending again without it, is answered as anybody is, and the stored choice stays as it was.
    const stored = choiceOf("amara");
    assert.equal((await byLink({})(id)).status, 200);
    assert.deepEqual(choiceOf("amara"), stored);
  });

  test("a view-as session and a test link keep nothing", async (t) => {
    clock(t);
    w.reset(surveySeed());
    const id = await sentSurvey();
    const viewAs = await call("amara", routes.answerSignedIn.POST, { surveyId: id }, { body: { answers: w.everyRequired(id), kairos: false }, viewAs: true });
    assert.equal(viewAs.status, 403);
    const test = await call(null, routes.answerByLink.POST, {}, { body: { token: w.survey(id).testToken, answers: w.everyRequired(id), kairos: false } });
    assert.equal(test.status, 409);
    assert.equal(choiceOf("amara"), undefined);
  });
});

// ---------------------------------------------------------------------------
// On the profile
// ---------------------------------------------------------------------------

describe("Profile has no Kairos section, and its route is gone", () => {
  test("Profile draws no Kairos section for a fellow who kept the default, one who said no and a member with no place", async (t) => {
    clock(t);
    w.reset(surveySeed({ "kairosChoices/bea": said("bea", false) }));
    const before = w.everything();
    for (const who of ["amara", "bea", "nobody"]) {
      const page = await w.page(profilePage, {}, who);
      assert.ok(page.text.includes("Profile"), `${who}: the profile page did not draw`);
      assert.ok(page.text.includes("Change when you’re free"), `${who}: the profile lost a section that stays`);
      for (const gone of ["Sharing with Kairos", "Don’t share my details with Kairos", "Share my details with Kairos", "kairos-heading"]) {
        assert.ok(!page.html.includes(gone), `${who}'s profile still draws: ${gone}`);
      }
    }
    assert.equal(w.everything(), before, "drawing the profile wrote something");
  });

  test("the profile's route for the choice is gone, and nothing under src asks for it", () => {
    assert.equal(existsSync(join(REPO_ROOT, "src", "app", "api", "account", "kairos")), false, "the profile's Kairos route is back");
    assert.equal(existsSync(join(REPO_ROOT, "src", "features", "kairos", "KairosSetting.tsx")), false, "the profile's Kairos section is back");
    assert.deepEqual(naming(/\/api\/account\/kairos|KairosSetting|KAIROS_SETTING_WORDS/), []);
  });
});

// ---------------------------------------------------------------------------
// Gone with the account
// ---------------------------------------------------------------------------

describe("the choice goes with the account", () => {
  const { loadTs } = createLoader({
    stubs: new Map([
      ["server-only", "export {};"],
      ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
      ["next/server", "export class NextResponse { static json(body, init) { return { body, status: (init && init.status) || 200 }; } }"],
      ["@/lib/firebase/admin", "export function getAdminDb() { throw new Error('not used here'); }\nexport function getAdminStorage() { return null; }"],
      ["@/lib/firebase/session", "export async function getCurrentUser() { return null; }"],
      ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
    ]),
  });
  const auth = { async deleteUser() {}, async revokeRefreshTokens() {} };

  test("deleting an account deletes its choice, counts it, and leaves everybody else's", async () => {
    const { deleteAccountCascade } = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
    const db = makeCascadeDb(
      seedTerm({ over: { "kairosChoices/amara": said("amara", false), "kairosChoices/dev": said("dev", false) } }),
    );
    const summary = await deleteAccountCascade(auth, db, "amara");
    assert.equal(summary.kairosChoiceDeleted, true);
    assert.equal(db.read("kairosChoices/amara"), undefined);
    assert.deepEqual(db.read("kairosChoices/dev").uid, "dev", "somebody else's choice was touched");
    const none = await deleteAccountCascade(auth, makeCascadeDb(seedTerm({ over: {} })), "amara");
    assert.equal(none.kairosChoiceDeleted, false, "an account with no choice counts none");
  });
});

// ---------------------------------------------------------------------------
// Nothing reads or writes it: only the account's deletion touches it
// ---------------------------------------------------------------------------

describe("nothing reads or writes the choice, and the account's deletion is the one thing that touches it", () => {
  test("only the record's own module and its deleter name the collection", () => {
    assert.deepEqual(naming(/\bKAIROS_CHOICES_COLLECTION\b|["'`]kairosChoices["'`]/), [
      "src/lib/kairos/choice.ts",
      "src/lib/kairos/model.ts",
    ]);
  });

  test("the choice's module holds a deleter and nothing that reads or writes a choice", () => {
    const deleter = code("src/lib/kairos/choice.ts");
    assert.deepEqual([...deleter.matchAll(/export (?:async )?function (\w+)/g)].map((m) => m[1]), ["deleteKairosChoice"]);
    assert.doesNotMatch(deleter, /\.(?:set|update|create|add|getAll|where)\(/, "the choice's module reads many or writes a choice");
    assert.doesNotMatch(code("src/lib/kairos/model.ts"), /export (?:async )?function/, "the record's module defines a reader again");
  });

  test("nothing under src reads, writes or weighs a choice, and the deleter's one caller is the account's deletion", () => {
    assert.deepEqual(naming(/\bkairosChoicesOf\b|\bwriteKairosChoice\b|\bsharesWithKairos(?:Now)?\b|\bnormalizeKairosChoice\b/), []);
    assert.deepEqual(naming(/\bdeleteKairosChoice\(/), ["src/lib/firestore/accountDeletion.ts", "src/lib/kairos/choice.ts"]);
  });
});
