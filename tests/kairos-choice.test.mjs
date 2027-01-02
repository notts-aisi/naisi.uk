/**
 * THE KAIROS CHOICE, THROUGH ITS REAL ROUTES AND PAGES (src/lib/kairos/):
 * shared with Kairos by default, a way to say no at the end of every
 * programme survey's form and on the person's profile, kept on one record
 * per person that one function reads and one function writes, and gone with
 * the account.
 *
 * Callers: a fellow who keeps the default, one who said no, one who changed
 * back; a member who holds no place; somebody signed out; a test link; and a
 * view-as session, which changes nothing.
 *
 * The world is `tests/lib/surveyWorld.mjs` (AGI Strategy on Thu 29 Oct 2026;
 * every send answers each required question plainly, `everyRequired`, as the
 * answer routes insist since 30 Oct 2026,
 * week 1), with the profile page's browser-only neighbours stubbed. Run with
 * `npm test`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const kairosRoute = await w.loadTs(join("app", "api", "account", "kairos", "route.ts"));
const profilePage = (await w.loadTs(join("app", "(app)", "profile", "page.tsx"))).default;
const { KAIROS_SETTING_WORDS, KAIROS_REFUSAL } = await w.loadTs(join("lib", "kairos", "words.ts"));
const { normalizeKairosChoice, sharesWithKairos } = await w.loadTs(join("lib", "kairos", "model.ts"));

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
// The record: shared until the person says no
// ---------------------------------------------------------------------------

describe("the record is shared until the person says no", () => {
  test("no document, a document that is not whole and a yes all read as shared; only a stored no does not", () => {
    assert.equal(sharesWithKairos(null), true);
    assert.equal(sharesWithKairos(undefined), true);
    assert.equal(sharesWithKairos(normalizeKairosChoice("amara", { uid: "bea", shared: false })), true, "a document whose uid is not its own id says nothing");
    assert.equal(sharesWithKairos(normalizeKairosChoice("amara", { uid: "amara", shared: "no" })), true, "a no that is not a no says nothing");
    assert.equal(sharesWithKairos(normalizeKairosChoice("amara", { uid: "amara", shared: true })), true);
    assert.equal(sharesWithKairos(normalizeKairosChoice("amara", { uid: "amara", shared: false })), false);
  });

});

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

  test("an answer that carries a choice, from a form left open since the box came out, is refused whole and stores nothing", async (t) => {
    clock(t);
    w.reset(surveySeed({ "kairosChoices/amara": said("amara", false) }));
    const id = await sentSurvey();
    const stored = choiceOf("amara");
    for (const kairos of [false, true]) {
      const byLink = await changedBy(() => call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(id, "amara"), answers: w.everyRequired(id), kairos } }));
      assert.deepEqual(short(byLink.result), [400, KAIROS_REFUSAL.notOnSurvey], `by a link, ${kairos}`);
      assert.deepEqual(byLink.changed, {}, `by a link, ${kairos}: something was stored`);
      const signedIn = await changedBy(() => call("bea", routes.answerSignedIn.POST, { surveyId: id }, { body: { answers: w.everyRequired(id), kairos } }));
      assert.deepEqual(short(signedIn.result), [400, KAIROS_REFUSAL.notOnSurvey], `signed in, ${kairos}`);
      assert.deepEqual(signedIn.changed, {}, `signed in, ${kairos}: something was stored`);
    }
    // A choice that is not a yes or a no is refused as before, in the words for a body it cannot read.
    const odd = await changedBy(() => call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(id, "amara"), answers: w.everyRequired(id), kairos: "no" } }));
    assert.equal(odd.result.status, 400);
    assert.deepEqual(odd.changed, {});
    assert.deepEqual(choiceOf("amara"), stored, "a stored choice was changed by an answer");
    // The same person, sending again without the old box, is answered as anybody is.
    assert.equal((await call(null, routes.answerByLink.POST, {}, { body: { token: w.tokenOf(id, "amara"), answers: w.everyRequired(id) } })).status, 200);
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

describe("the profile shows the same choice and changes it", () => {
  test("the section says where it stands for a fellow who kept the default, one who said no and one who changed back", async (t) => {
    clock(t);
    w.reset(
      surveySeed({
        "kairosChoices/bea": said("bea", false),
        "kairosChoices/dev": said("dev", true),
      }),
    );
    const amara = await w.page(profilePage, {}, "amara");
    assert.ok(amara.text.includes(KAIROS_SETTING_WORDS.heading));
    assert.ok(amara.text.includes(KAIROS_SETTING_WORDS.shared));
    assert.ok(amara.text.includes(KAIROS_SETTING_WORDS.note));
    assert.match(amara.html, new RegExp(`<button type="button"[^>]*disabled=""[^>]*>${KAIROS_SETTING_WORDS.stop}</button>`), "the button waits for the page's script");
    const bea = await w.page(profilePage, {}, "bea");
    assert.ok(bea.text.includes(KAIROS_SETTING_WORDS.notShared));
    assert.ok(bea.text.includes(KAIROS_SETTING_WORDS.start));
    const dev = await w.page(profilePage, {}, "dev");
    assert.ok(dev.text.includes(KAIROS_SETTING_WORDS.shared), "a fellow who changed back reads as shared");
    const nobody = await w.page(profilePage, {}, "nobody");
    assert.ok(nobody.text.includes(KAIROS_SETTING_WORDS.shared), "a member with no place sees the default too");
  });

  test("the route changes the caller's own record, either way, and nothing else", async (t) => {
    clock(t);
    w.reset(surveySeed());
    const no = await call("amara", kairosRoute.POST, {}, { body: { shared: false } });
    assert.deepEqual(no.body, { ok: true, shared: false });
    assert.deepEqual({ ...choiceOf("amara"), at: null }, { uid: "amara", shared: false, at: null, via: "settings" });
    const yes = await call("amara", kairosRoute.POST, {}, { body: { shared: true } });
    assert.deepEqual(yes.body, { ok: true, shared: true });
    assert.equal(choiceOf("amara").shared, true);
    const nobody = await call("nobody", kairosRoute.POST, {}, { body: { shared: false } });
    assert.equal(nobody.status, 200, "a member with no place may say no before they take part");
    assert.equal(choiceOf("bea"), undefined);
  });

  test("signed out, a body that is not a yes or no, and a view-as session are refused and change nothing", async (t) => {
    clock(t);
    w.reset(surveySeed());
    const before = w.everything();
    assert.deepEqual(short(await call(null, kairosRoute.POST, {}, { body: { shared: false } })), [401, KAIROS_REFUSAL.notSignedIn]);
    assert.deepEqual(short(await call("amara", kairosRoute.POST, {}, { body: { shared: "no" } })), [400, KAIROS_REFUSAL.body]);
    assert.deepEqual(short(await call("amara", kairosRoute.POST, {}, { body: {} })), [400, KAIROS_REFUSAL.body]);
    assert.equal((await call("amara", kairosRoute.POST, {}, { body: { shared: false }, viewAs: true })).status, 403);
    assert.equal(w.everything(), before);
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
// One record, one reader, one writer
// ---------------------------------------------------------------------------

describe("one record per person, read by one function and written by one", () => {
  const files = [...walkSource(join(REPO_ROOT, "src"))].map((file) => file.slice(REPO_ROOT.length + 1));
  const code = (file) =>
    readFileSync(join(REPO_ROOT, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const naming = (pattern) => files.filter((file) => pattern.test(code(file))).sort();

  test("only the record's own module and its reader name the collection", () => {
    assert.deepEqual(naming(/\bKAIROS_CHOICES_COLLECTION\b|["'`]kairosChoices["'`]/), [
      "src/lib/kairos/choice.ts",
      "src/lib/kairos/model.ts",
    ]);
  });

  test("every caller of the reader and the writer is named, with why it may ask", () => {
    const READERS = new Map([
      ["src/lib/kairos/choice.ts", "the reader itself, and one person's answer built on it"],
      ["src/app/(app)/profile/page.tsx", "the person's own profile, read for the person signed in"],
    ]);
    const WRITERS = new Map([
      ["src/lib/kairos/choice.ts", "the writer itself"],
      ["src/app/api/account/kairos/route.ts", "the choice changed on the profile, on the caller's own record"],
    ]);
    const DELETERS = new Map([["src/lib/kairos/choice.ts", "the deleter itself"], ["src/lib/firestore/accountDeletion.ts", "the account's deletion"]]);
    for (const [pattern, expected, what] of [
      [/\bkairosChoicesOf\(/, READERS, "reading"],
      [/\bwriteKairosChoice\(/, WRITERS, "writing"],
      [/\bdeleteKairosChoice\(/, DELETERS, "deleting"],
    ]) {
      const found = naming(pattern);
      const missing = [...expected.keys()].filter((file) => !found.includes(file));
      const extra = found.filter((file) => !expected.has(file));
      assert.deepEqual(missing, [], `${what} the Kairos choice: these no longer do, so take them off the list`);
      assert.deepEqual(extra, [], `${what} the Kairos choice: add each with why it may to this list, or stop it`);
    }
  });

  test("the profile's route writes the caller's own record and calls the view-as guard first", () => {
    const route = code("src/app/api/account/kairos/route.ts");
    assert.match(route, /export async function POST\(req: Request\) \{\s*const blocked = await assertNotImpersonating\(\);\s*if \(blocked\) return blocked;/);
    assert.match(route, /await writeKairosChoice\(db, \{ uid: actor\.uid, shared, via: "settings" \}\);/);
  });
});
