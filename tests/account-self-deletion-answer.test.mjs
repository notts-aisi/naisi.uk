/**
 * WHAT A PERSON DELETING THEIR OWN ACCOUNT IS SENT BACK.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * Two routes delete the caller's own account: `/api/account/delete`, and the
 * decline branch of `/api/account/reconsent`. Each answers with the
 * deletion's summary, and the summary now counts a per-course term's
 * collections too: how many reviews were written about the person, how many
 * decisions there were on their applications. A count of those tells a person
 * what the committee wrote about them, so neither route sends them.
 *
 *  1. THE LIST. Every field of `AccountDeletionSummary` is either sent
 *     (`SELF_DELETION_ANSWER_FIELDS` in `src/lib/firestore/accountDeletion.ts`)
 *     or held back here with why, both ways, so a field added to the summary
 *     is decided about before it reaches anybody. The fields sent are exactly
 *     the ones these routes sent before, left as they were.
 *  2. THE ROUTES name what they send (`selfDeletionAnswer`) and spread no
 *     summary, and run for real, their answers carry none of the held-back
 *     fields, for a person who had applied to an intake and been reviewed.
 *  3. AN ACCOUNT ID THAT CANNOT BE A DOCUMENT'S ID is not skipped in silence:
 *     the cascade calls it residue, and keeps the registration row.
 *  4. EVERY ROUTE THAT ANSWERS WITH THE SUMMARY, and what the response
 *     registry (`tests/persona-route-gates.registry.mjs`) lists for it. The
 *     routes are found from the tree (every handler under `src/app/api` that
 *     calls `deleteAccountCascade`), and each one's answer is read from its
 *     code: the whole summary (an admin deleting somebody else's account) or
 *     the named answer (a person deleting their own). The registry's fields
 *     for each are held to exactly what it can send, both ways, read from the
 *     summary type and `SELF_DELETION_ANSWER_FIELDS`, so the next field added
 *     to the summary fails here until somebody decides, route by route,
 *     whether it is sent. Only the persona battery on a real build compared a
 *     response with the registry before, and no local run includes it.
 *
 * Real: both routes, the cascade and everything it loads. Faked: `server-only`,
 * `next/server`, the Admin SDK's sentinels and handles
 * (`tests/lib/cascadeStore.mjs`), the session, the view-as guard and Auth.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { CASCADE_FIRESTORE_STUB, makeCascadeDb } from "./lib/cascadeStore.mjs";
import { stripSource } from "./lib/stripSource.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { PERSONA_NAMES, REAL_ROUTES, ROUTES as RESPONSE_REGISTRY, expectedFor } from "./persona-route-gates.registry.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["firebase-admin/firestore", CASCADE_FIRESTORE_STUB],
    [
      "next/server",
      "export class NextResponse {\n" +
        "  constructor(body, init) { this.body = body; this.status = (init && init.status) || 200; }\n" +
        "  static json(body, init) { return new NextResponse(body, init); }\n" +
        "}",
    ],
    [
      "@/lib/firebase/admin",
      "export function getAdminDb() { return globalThis.__selfDeletion.db; }\n" +
        "export function getAdminAuth() { return globalThis.__selfDeletion.auth; }\n" +
        "export function getAdminStorage() { return null; }",
    ],
    [
      "@/lib/firebase/session",
      "export async function getSessionUid() { return { uid: globalThis.__selfDeletion.uid }; }\n" +
        "export async function getCurrentUser() { return null; }\n" +
        "export async function clearSessionCookieOnly() {}",
    ],
    ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
  ]),
});

const deletion = await loadTs(join("lib", "firestore", "accountDeletion.ts"));
const { POST: deleteOwn } = await loadTs(join("app", "api", "account", "delete", "route.ts"));
const { POST: reconsent } = await loadTs(join("app", "api", "account", "reconsent", "route.ts"));

const auth = { async deleteUser() {}, async revokeRefreshTokens() {} };

// ---------------------------------------------------------------------------
// 1. The list
// ---------------------------------------------------------------------------

/**
 * Every field of the summary that a person deleting their own account is NOT
 * sent, and why. The rest are sent, exactly as before this list existed.
 */
const HELD_BACK = {
  coursePangramChecksDeleted: "how many readings of the person's coursework a checking service made: a judgement of their work",
  courseWeekReviewsCleared: "how many weekly reviews named the person (draft grades, what people found hard): a judgement of their work",
  courseBestAnswersCleared: "how many sets of best answers picked or numbered the person: a judgement of their work",
  courseWorkRatingsDeleted: "how many ratings of the person's written work there were, and ones they gave: what others judged about them",
  programmeRatingsDeleted: "how many ratings given at a programme's end the person gave or was given: what a facilitator or lead said about a fellow",
  reviewFollowUpsDeleted: "how many follow-ups asked a group's facilitators to have a word with the person: what staff decided about them",
  courseFinishingCleared: "how many records of who finished named the person (the programme lead's decisions, who last saved a course's certificate rule, how they would present and whether a lead recorded that they did): a decision about them",
  courseNoteDraftsDeleted: "how many end-of-week drafts about the person there were: what was written about them",
  courseFeedbackDeleted: "how many pieces of feedback on the person's work, and ones they wrote, went: what others wrote about them",
  courseFeedbackCleared: "how much of the feedback batches' sending record was cleared, a count that sits beside the feedback on their work",
  courseMoveReasonsCleared: "how many history rows had the reason staff gave for moving the person taken off: a note about them",
  courseSessionReportsCleared: "how many session reports picked the person (who engaged well, who might need a hand): what facilitators wrote about them",
  courseAttendanceMarksCleared: "how many registers carried an attendance mark or participant note about the person: what facilitators recorded about them",
  courseRequestsDeleted: "how many requests were made of the people running a programme, including those about the person: what staff wrote about them",
  admissionReviewsDeleted: "how many reviews staff wrote about the person on the combined form: what the committee wrote about them",
  admissionDecisionsDeleted: "how many decisions staff made on the person's combined-form applications: that there was a decision is the committee's to tell",
  admissionAssessmentsDeleted: "how many assessments were made of the person's answers: a fact about what the committee did",
  coursePlacementNotesDeleted: "how many notes staff wrote about the person's placement on a course: what the committee wrote about them",
  memberNotesDeleted: "how many notes staff kept about the person: what the committee wrote about them",
  intakeApplicationsDeleted:
    "how many applications to a per-course term's intakes went; held back with the rest of that term's counts, which " +
    "sit beside the counts of what was decided and written about the person",
  intakeDecisionsDeleted: "how many decisions there were on the person's applications: that there was a decision is the committee's to tell",
  intakeReviewsDeleted: "how many reviews were written about the person: what the committee wrote about them",
  intakeReviewsAuthoredDeleted: "how many reviews the person wrote, held back with the count of those written about them",
  savedAnswersDeleted: "whether saved answers to a term's shared questions went, a per-course term's count like the rest",
  termRankingsDeleted: "how many rankings of a term's courses went, a per-course term's count like the rest",
  availabilityDeleted: "whether the person's week went, a per-course term's count like the rest",
  intakeEmailTestsCleared: "how many tests of an intake's emails named the person as the sender: what the committee did, not what the person gave",
  intakeBatchNamesCleared: "how many review batches named the person, as a reader or as an applicant: a fact about the review",
  intakeHeldBackCleared: "how many intakes held the person back from placing, or named them as who held somebody back: what staff decided about placing them",
  intakeAsksUnnamed: "how many asks to check a week, or about another campus, named the person as the staff member who pressed: what the committee did, not what the person gave",
  intakeSetUpNamesCleared: "how many intakes' setting up named the person as the one who said a step was right or started it from another term: what the committee did, not what the person gave",
  intakeStageEmailNamesCleared: "how many emails a decider wrote to the people at a stage of an intake named the person, as one it was sent to or as its sender: a fact about what the committee wrote to applicants",
  coursePointOutsCleared: "how many other people's weeks the person had pointed out to the team (a standout, or needing a hand): what staff said about those people",
  courseAskAgainRemindersDeleted: "how many reminders of pieces the team asked the person for again were still to come: what staff asked of them, which their course's pages tell them",
};

/** The keys of `export type AccountDeletionSummary = { ... };`, read from the source. */
function summaryKeys() {
  const source = readFileSync(join(SRC, "lib", "firestore", "accountDeletion.ts"), "utf8");
  const match = /export type AccountDeletionSummary = \{([\s\S]*?)\n\};/.exec(stripSource(source));
  assert.ok(match, "AccountDeletionSummary is no longer a type literal this test can read");
  return [...match[1].matchAll(/^ {2}(\w+)\??:/gm)].map((m) => m[1]);
}

describe("1. every field of the summary is sent or held back, with why", () => {
  test("the two lists are the summary, both ways, and never overlap", () => {
    const keys = summaryKeys();
    assert.ok(keys.length > 60, `only ${keys.length} fields were read`);
    const sent = [...deletion.SELF_DELETION_ANSWER_FIELDS];
    assert.deepEqual(
      [...sent, ...Object.keys(HELD_BACK)].sort(),
      [...keys].sort(),
      "a field of AccountDeletionSummary is neither sent to a person deleting their own account nor held back with " +
        "a reason, or a listed field is no longer in the summary. Decide which, and write it down.",
    );
    for (const key of Object.keys(HELD_BACK)) assert.ok(!sent.includes(key), `${key} is both sent and held back`);
    for (const [key, why] of Object.entries(HELD_BACK)) assert.ok(why.length > 40, `${key} needs its reason`);
  });

  test("the answer carries what was sent before and nothing held back", () => {
    const summary = Object.fromEntries(summaryKeys().map((key) => [key, key === "warning" ? "A sentence." : 1]));
    const answer = deletion.selfDeletionAnswer(summary);
    assert.deepEqual(Object.keys(answer).sort(), [...deletion.SELF_DELETION_ANSWER_FIELDS].sort());
    for (const key of Object.keys(HELD_BACK)) assert.ok(!(key in answer), `${key} is sent`);
    const noWarning = deletion.selfDeletionAnswer({ ...summary, warning: undefined });
    assert.equal("warning" in noWarning, false, "a warning that is not there is not sent as one");
  });
});

// ---------------------------------------------------------------------------
// 2. The routes
// ---------------------------------------------------------------------------

const ROUTES = [
  ["src/app/api/account/delete/route.ts", (request) => deleteOwn(request)],
  ["src/app/api/account/reconsent/route.ts", (request) => reconsent(request)],
];

const UID = "Qh3v8Lk2Ws9pRt4zXc7nMb1dFg6y";
const TERM = "spring-2027__t3rm0001";
const INTAKE = "agi-strategy-sp27";

/** An unfinished account (no users document) that applied to an intake and was reviewed and decided on. */
function world() {
  return {
    [`intakeApplications/${TERM}__${INTAKE}__${UID}`]: { termId: TERM, intakeId: INTAKE, uid: UID, stage: "sent", sentAt: new Date() },
    [`intakeDecisions/${TERM}__${INTAKE}__${UID}`]: { termId: TERM, intakeId: INTAKE, uid: UID, outcome: "not-this-time" },
    [`intakeReviews/${TERM}__${INTAKE}__${UID}__lloyd`]: { termId: TERM, intakeId: INTAKE, applicantUid: UID, reviewerUid: "lloyd" },
    [`savedAnswers/${UID}`]: { uid: UID },
    [`availability/${UID}`]: { uid: UID },
    [`termRankings/${TERM}__${UID}`]: { termId: TERM, uid: UID },
  };
}

function install() {
  const db = makeCascadeDb(world());
  db.recursiveDelete = async (ref) => ref.delete();
  globalThis.__selfDeletion = { db, auth, uid: UID };
  return db;
}

const request = (body) => ({ url: "https://example.invalid/", json: async () => body });

describe("2. the two routes send the named answer and nothing held back", () => {
  test("each names what it sends and spreads no summary", () => {
    for (const [file] of ROUTES) {
      const code = stripSource(readFileSync(join(REPO_ROOT, file), "utf8"));
      assert.match(code, /\.\.\.selfDeletionAnswer\(summary\)/, `${file} does not send the named answer`);
      assert.doesNotMatch(code, /\.\.\.summary\b/, `${file} spreads the whole summary`);
    }
  });

  for (const [file, call] of ROUTES) {
    test(`${file}: the answer carries none of the held-back fields, and the fields it always sent`, async () => {
      const db = install();
      const response = await call(request({ action: "delete" }));
      assert.ok([200, 207].includes(response.status), `${file} answered ${response.status}: ${JSON.stringify(response.body)}`);
      const keys = Object.keys(response.body);
      for (const key of Object.keys(HELD_BACK)) assert.ok(!keys.includes(key), `${file} sends ${key}`);
      for (const key of keys) {
        assert.ok(key === "ok" || deletion.SELF_DELETION_ANSWER_FIELDS.includes(key), `${file} sends ${key}, which is on no list`);
      }
      assert.equal(response.body.ok, true);
      assert.equal(response.body.authDeleted, true, "a field it always sent is still sent");
      assert.equal(response.body.admissionApplicationsDeleted, 0);
      // The cascade did its work all the same: the counts are the server's, not the person's.
      assert.equal(db.has(`intakeApplications/${TERM}__${INTAKE}__${UID}`), false);
      assert.equal(db.has(`intakeReviews/${TERM}__${INTAKE}__${UID}__lloyd`), false);
    });
  }
});

// ---------------------------------------------------------------------------
// 3. An account id that cannot be a document's id
// ---------------------------------------------------------------------------

describe("3. an account id that is not an id part is residue, never a silent skip", () => {
  test("the cascade warns and keeps the registration row, and the summary says nothing was looked for", async (t) => {
    const logged = t.mock.method(console, "error", () => {});
    for (const uid of ["has__two", "_leading"]) {
      const db = makeCascadeDb({ [`registrations/${uid}`]: { uid }, [`savedAnswers/${uid}`]: { uid } });
      db.recursiveDelete = async (ref) => ref.delete();
      const summary = await deletion.deleteAccountCascade(auth, db, uid);
      assert.match(summary.warning ?? "", /registration row was kept/, uid);
      assert.equal(summary.registrationDeleted, false, uid);
      assert.equal(summary.savedAnswersDeleted, false, uid);
      assert.equal(db.has(`registrations/${uid}`), true, `${uid}: the row stays so somebody looks`);
    }
    const lines = logged.mock.calls.map((call) => String(call.arguments[0]));
    assert.equal(
      lines.filter((line) => line.includes("saved answers / week not looked for")).length,
      2,
      "each is logged as the step it is, so the residue has a name",
    );
    assert.deepEqual(
      lines.filter((line) => !line.includes("saved answers / week not looked for")),
      [],
      "and nothing else in the cascade failed: the warning is this step's",
    );
  });

  test("the control: an id-shaped account is no residue", async () => {
    const db = makeCascadeDb({ [`registrations/${UID}`]: { uid: UID }, [`savedAnswers/${UID}`]: { uid: UID } });
    db.recursiveDelete = async (ref) => ref.delete();
    const summary = await deletion.deleteAccountCascade(auth, db, UID);
    assert.equal(summary.warning, undefined);
    assert.equal(summary.savedAnswersDeleted, true);
    assert.equal(db.has(`registrations/${UID}`), false);
  });
});

// ---------------------------------------------------------------------------
// 4. Every route that answers with the summary, and the registry
// ---------------------------------------------------------------------------

const API = join(SRC, "app", "api");

function routeFiles(dir = API, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) routeFiles(path, found);
    else if (/^route\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

/** A route file's exported handlers, each with its own code (comments and string bodies out). */
function handlersOf(code) {
  const starts = [...code.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g)];
  return starts.map((match, i) => ({
    method: match[1],
    body: code.slice(match.index, i + 1 < starts.length ? starts[i + 1].index : code.length),
  }));
}

/** How a handler answers with the summary it was handed: the whole of it, the named answer, or something unread. */
function answerOf(body) {
  if (/\.\.\.selfDeletionAnswer\(\s*summary\s*\)/.test(body) && !/\.\.\.summary\b/.test(body)) return "named";
  if (/\.\.\.summary\b/.test(body) && !/selfDeletionAnswer/.test(body)) return "whole";
  return "unread";
}

/** Every handler under `src/app/api` that calls the cascade, keyed as the registry keys a route. */
function summaryAnswerers() {
  const out = [];
  for (const file of routeFiles()) {
    const code = stripSource(readFileSync(file, "utf8"));
    const key = `/${relative(SRC, dirname(file)).split(sep).join("/")}`.replace(/^\/app/, "");
    for (const { method, body } of handlersOf(code)) {
      if (!/\bdeleteAccountCascade\s*\(/.test(body)) continue;
      out.push({ key, method, answer: answerOf(body) });
    }
  }
  return out.sort((a, b) => `${a.key}#${a.method}`.localeCompare(`${b.key}#${b.method}`));
}

describe("4. every route that answers with the summary is listed in the response registry as what it can send", () => {
  const found = summaryAnswerers();
  const whole = ["ok", ...summaryKeys()].sort();
  const named = ["ok", ...deletion.SELF_DELETION_ANSWER_FIELDS].sort();

  test("the routes, found from the tree: two send the named answer, the admin ones the whole summary", () => {
    assert.deepEqual(
      found.map(({ key, method, answer }) => `${key}#${method} ${answer}`),
      [
        "/api/account/delete#POST named",
        "/api/account/reconsent#POST named",
        "/api/admin/registrations/[uid]#DELETE whole",
        "/api/admin/users/[uid]#DELETE whole",
        "/api/collaborators/[id]#DELETE whole",
      ],
      "a handler that calls deleteAccountCascade answers with it in a way this list does not know. Send the whole " +
        "summary (an admin's route) or selfDeletionAnswer (a person deleting their own account), list it here and " +
        "in the response registry.",
    );
  });

  test("where the registry lists fields, they are exactly what the route can send, both ways", () => {
    for (const { key, method, answer } of found) {
      const entry = RESPONSE_REGISTRY[key]?.[method];
      assert.ok(entry, `${key}#${method} is not in the response registry`);
      if (!entry.fields) continue;
      assert.deepEqual(
        [...entry.fields].sort(),
        answer === "whole" ? whole : named,
        `${key}#${method}: the registry's fields are not exactly what the route can send. A field of the deletion ` +
          "summary is decided route by route: listed for a route that sends the whole summary, and for one that sends " +
          "the named answer only once it is in SELF_DELETION_ANSWER_FIELDS.",
      );
    }
  });

  test("where it lists none, no persona reaches a 2xx in the battery, so there is nothing it may list yet", () => {
    for (const { key, method } of found) {
      const entry = RESPONSE_REGISTRY[key][method];
      if (entry.fields) continue;
      assert.equal(REAL_ROUTES[key]?.[method], undefined, `${key}#${method} is asked about records too: read its 2xx there`);
      const twoxx = PERSONA_NAMES.filter((persona) => {
        const status = expectedFor(entry.expect, persona);
        return typeof status === "number" && status >= 200 && status < 300;
      });
      assert.deepEqual(twoxx, [], `${key}#${method} answers a 2xx and lists no fields`);
    }
    // Which those are, written out, so a change to either is seen.
    assert.deepEqual(
      found.filter(({ key, method }) => !RESPONSE_REGISTRY[key][method].fields).map(({ key, method }) => `${key}#${method}`),
      ["/api/account/delete#POST", "/api/account/reconsent#POST", "/api/collaborators/[id]#DELETE"],
    );
  });

  test("the admin routes that list fields list the whole summary, the eight counts of a per-course term among them", () => {
    for (const key of ["/api/admin/registrations/[uid]", "/api/admin/users/[uid]"]) {
      for (const field of Object.keys(HELD_BACK)) assert.ok(RESPONSE_REGISTRY[key].DELETE.fields.includes(field), `${key} lists ${field}`);
    }
  });

  test("the reading of an answer, both ways", () => {
    assert.equal(answerOf("return NextResponse.json({ ok: true, ...summary });"), "whole");
    assert.equal(answerOf("return NextResponse.json({ ok: true, ...selfDeletionAnswer(summary) });"), "named");
    assert.equal(answerOf("return NextResponse.json({ ok: true, deleted: summary.authDeleted });"), "unread");
    assert.equal(answerOf("const a = selfDeletionAnswer(summary); return NextResponse.json({ ...summary });"), "unread");
  });
});
