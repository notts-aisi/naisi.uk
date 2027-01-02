/**
 * A person's own application to a run reaches them through their own route,
 * which sends what is theirs and nothing else of the row.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *   GET /api/courses/runs/[runId]/applications/mine
 *   projectCourseApplicationForOwner (src/lib/firestore/courseApplications.ts)
 *
 * ## What this holds
 *
 * An application row carries, beside what the applicant wrote, what staff
 * write about them (reviewer notes, a suggested group and facilitator, who
 * decided, when, and why) and what the review queue keeps (the stored address,
 * the name, the membership snapshot). The apply form draws five things of it:
 * the status, the answers, the times the person can make, and when it was
 * made and last written. So:
 *
 *  - THE PROJECTION. Fed a row holding EVERY field the normaliser reads (the
 *    list is read out of the normaliser's own source, so a field added there
 *    is seeded here the same day) plus one it does not, the answer's keys are
 *    exactly the five, and no staff value appears anywhere in it.
 *  - THE ROUTE. Signed out is refused before anything is read; the one
 *    document read is the caller's own, at the id built from their uid; a row
 *    there whose stored uid is somebody else's answers as none; no row answers
 *    `{ application: null }`; an id that addresses nothing is refused before a
 *    read; every answer is `no-store`; the body's only key is `application`.
 *
 * Real: the route and the collection's module. Faked: `next/server`, the
 * session and the Admin SDK handle, which is a store of addressed documents
 * that records every path it is asked for.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

/** The whole of what a person is sent about their own application. */
const ALLOWLIST = ["answers", "availability", "createdAt", "status", "updatedAt"];

globalThis.__ownApplication = { user: null, docs: new Map(), reads: [] };

const STUBS = new Map([
  // A build-time guard with no build here.
  ["server-only", "export {};"],
  [
    "next/server",
    "export class NextResponse {\n" +
      "  constructor(body, init) {\n" +
      "    this.body = body;\n" +
      "    this.status = (init && init.status) || 200;\n" +
      "    this.headers = (init && init.headers) || {};\n" +
      "  }\n" +
      "  static json(body, init) { return new NextResponse(body, init); }\n" +
      "}",
  ],
  // The session cookie needs a request scope; the test says who is calling.
  ["@/lib/firebase/session", "export async function getCurrentUser() { return globalThis.__ownApplication.user; }"],
  // A store of addressed documents that records what it is asked for.
  [
    "@/lib/firebase/admin",
    "export function getAdminDb() {\n" +
      "  const state = globalThis.__ownApplication;\n" +
      "  return {\n" +
      "    collection(name) {\n" +
      "      return {\n" +
      "        doc(id) {\n" +
      "          const path = `${name}/${id}`;\n" +
      "          return {\n" +
      "            async get() {\n" +
      "              state.reads.push(path);\n" +
      "              const data = state.docs.get(path);\n" +
      "              return { id, exists: data !== undefined, data: () => (data === undefined ? undefined : structuredClone(data)) };\n" +
      "            },\n" +
      "          };\n" +
      "        },\n" +
      "      };\n" +
      "    },\n" +
      "  };\n" +
      "}",
  ],
]);

const { loadTs } = createLoader({ stubs: STUBS });
const { GET } = await loadTs("app/api/courses/runs/[runId]/applications/mine/route.ts");
const { normalizeCourseApplication, projectCourseApplicationForOwner, COURSE_APPLICATION_STATUSES } = await loadTs(
  "lib/firestore/courseApplications.ts",
);

const MODULE_SOURCE = stripSource(readFileSync(join(SRC, "lib", "firestore", "courseApplications.ts"), "utf8"), {
  keepStrings: true,
});

/** Every field `normalizeCourseApplication` reads off the stored document, from its own body. */
function fieldsTheNormaliserReads() {
  const start = MODULE_SOURCE.indexOf("export function normalizeCourseApplication(");
  assert.ok(start >= 0, "normalizeCourseApplication is not in the collection's module");
  const end = MODULE_SOURCE.indexOf("\n}\n", start);
  const body = MODULE_SOURCE.slice(start, end);
  return [...new Set([...body.matchAll(/\bdata\.(\w+)/g)].map((m) => m[1]))].sort();
}

const RUN = "run-own-app";
const ME = "uid-applicant";
const SOMEONE_ELSE = "uid-someone-else";
const MADE = new Date("2026-11-03T10:15:00Z");
const EDITED = new Date("2026-11-05T16:40:00Z");

/** What staff write about the person, and what the review queue keeps: none of it is theirs to be sent. */
const NOT_SENT = {
  runId: RUN,
  courseId: "course-own-app",
  uid: ME,
  fromForm: { roundId: "round-own-app", programmeId: "programme-own-app" },
  email: "applicant.own@example.com",
  displayName: "Applicant Own",
  facilitatorPreferenceUids: ["uid-facilitator-pick"],
  paidMembershipAtApply: true,
  reviewerNotes: "STAFF NOTE about the applicant",
  reviewerPreferredGroupId: "group-staff-pick",
  reviewerPreferredFacilitatorUid: "uid-staff-facilitator-pick",
  decidedByUid: "uid-decider",
  decidedAt: new Date("2026-11-06T09:00:00Z"),
  decidedReason: "STAFF REASON for the decision",
  // A field the normaliser does not know, as a later writer might add.
  somethingNewStaffWrote: "STAFF FIELD the normaliser has never heard of",
};

/** What the person wrote, where it stands and its own dates. */
const THEIRS = {
  status: "waitlisted",
  answers: { q_why: "Because I want to learn how to evaluate models.", q_year: "Second year" },
  availability: "Tuesdays 18:00, Thursdays 17:00",
  createdAt: MADE,
  updatedAt: EDITED,
};

const everyField = () => ({ ...NOT_SENT, ...THEIRS });

function expectedFor(data) {
  return {
    status: data.status,
    answers: data.answers,
    availability: data.availability,
    createdAt: data.createdAt ? data.createdAt.toISOString() : null,
    updatedAt: data.updatedAt ? data.updatedAt.toISOString() : null,
  };
}

/** No staff value, and nothing of the review queue's, anywhere in what was sent. */
function assertNothingNotTheirs(sent) {
  const text = JSON.stringify(sent);
  for (const [field, value] of Object.entries(NOT_SENT)) {
    if (field === "runId" || field === "uid") continue; // ids the caller already holds, and asserted absent as keys
    const values = typeof value === "object" && value !== null && !(value instanceof Date) ? Object.values(value).flat() : [value];
    for (const v of values) {
      const needle = v instanceof Date ? v.toISOString() : String(v);
      if (typeof v === "boolean") continue;
      assert.ok(!text.includes(needle), `\`${field}\` (${needle}) reached the answer`);
    }
  }
}

// ---------------------------------------------------------------------------
// The projection
// ---------------------------------------------------------------------------

describe("the projection sends what is the person's own and nothing else", () => {
  test("the seeded row holds every field the normaliser reads, and one it does not", () => {
    const read = fieldsTheNormaliserReads();
    assert.ok(read.length >= 15, `only ${read.length} fields were read out of the normaliser: the scan has stopped reading`);
    const seeded = Object.keys(everyField());
    assert.deepEqual(read.filter((field) => !seeded.includes(field)), [], "the normaliser reads a field this test does not seed");
    assert.ok(!read.includes("somethingNewStaffWrote"));
  });

  test("its keys are exactly the allowlist, built from a normalised row", () => {
    const sent = projectCourseApplicationForOwner(normalizeCourseApplication(`${RUN}__${ME}`, everyField()));
    assert.deepEqual(Object.keys(sent).sort(), ALLOWLIST);
    assert.deepEqual(sent, expectedFor(THEIRS));
    assertNothingNotTheirs(sent);
  });

  test("its keys are exactly the allowlist whatever object it is handed", () => {
    // A row handed over with every field on it, the unknown one included, as
    // if a later normaliser let one through: the answer is still the five.
    const row = { ...normalizeCourseApplication(`${RUN}__${ME}`, everyField()), ...NOT_SENT };
    const sent = projectCourseApplicationForOwner(row);
    assert.deepEqual(Object.keys(sent).sort(), ALLOWLIST);
    assertNothingNotTheirs(sent);
  });

  test("every status passes through as it stands, and a row with no dates sends null for each", () => {
    for (const status of COURSE_APPLICATION_STATUSES) {
      const sent = projectCourseApplicationForOwner(normalizeCourseApplication("x", { uid: ME, status }));
      assert.equal(sent.status, status);
      assert.equal(sent.createdAt, null);
      assert.equal(sent.updatedAt, null);
      assert.deepEqual(sent.answers, {});
      assert.equal(sent.availability, "");
      assert.deepEqual(Object.keys(sent).sort(), ALLOWLIST);
    }
  });
});

// ---------------------------------------------------------------------------
// The route
// ---------------------------------------------------------------------------

const state = globalThis.__ownApplication;
const signedInAs = (uid, role = "member") => ({ uid, email: `${uid}@example.com`, role, suRecognised: false, permissions: {} });
const ask = (runId = RUN) => GET(new Request(`http://localhost/api/courses/runs/${runId}/applications/mine`), {
  params: Promise.resolve({ runId }),
});

describe("GET /api/courses/runs/[runId]/applications/mine", () => {
  beforeEach(() => {
    state.user = null;
    state.docs = new Map();
    state.reads = [];
  });

  test("signed out: 401, and nothing is read", async () => {
    state.docs.set(`courseApplications/${RUN}__${ME}`, everyField());
    const res = await ask();
    assert.equal(res.status, 401);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.deepEqual(state.reads, []);
  });

  test("the caller's own row: the projection, and the one document read is theirs", async () => {
    state.user = signedInAs(ME);
    state.docs.set(`courseApplications/${RUN}__${ME}`, everyField());
    // Somebody else's row on the same run, which nothing here may reach.
    state.docs.set(`courseApplications/${RUN}__${SOMEONE_ELSE}`, { ...everyField(), uid: SOMEONE_ELSE });
    const res = await ask();
    assert.equal(res.status, 200);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.deepEqual(Object.keys(res.body), ["application"]);
    assert.deepEqual(Object.keys(res.body.application).sort(), ALLOWLIST);
    assert.deepEqual(res.body.application, expectedFor(THEIRS));
    assertNothingNotTheirs(res.body);
    assert.deepEqual(state.reads, [`courseApplications/${RUN}__${ME}`]);
  });

  test("every kind of account with a session reads its own row the same way", async () => {
    for (const role of ["pending", "rejected", "member", "committee", "admin"]) {
      state.reads = [];
      state.user = signedInAs(ME, role);
      state.docs.set(`courseApplications/${RUN}__${ME}`, everyField());
      const res = await ask();
      assert.equal(res.status, 200, role);
      assert.deepEqual(Object.keys(res.body.application).sort(), ALLOWLIST, role);
      assert.deepEqual(state.reads, [`courseApplications/${RUN}__${ME}`], role);
    }
  });

  test("no row: { application: null }", async () => {
    state.user = signedInAs(ME);
    const res = await ask();
    assert.equal(res.status, 200);
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.deepEqual(res.body, { application: null });
  });

  test("a row at the caller's id whose stored uid is somebody else's answers as none", async () => {
    state.user = signedInAs(ME);
    state.docs.set(`courseApplications/${RUN}__${ME}`, { ...everyField(), uid: SOMEONE_ELSE });
    const res = await ask();
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { application: null });
  });

  test("a row the application form placed is sent as the same five keys", async () => {
    state.user = signedInAs(ME);
    state.docs.set(`courseApplications/${RUN}__${ME}`, {
      runId: RUN,
      courseId: "course-own-app",
      uid: ME,
      displayName: "Applicant Own",
      status: "accepted",
      fromForm: { roundId: "round-own-app", programmeId: "programme-own-app" },
      createdAt: MADE,
      updatedAt: MADE,
    });
    const res = await ask();
    assert.deepEqual(res.body.application, {
      status: "accepted",
      answers: {},
      availability: "",
      createdAt: MADE.toISOString(),
      updatedAt: MADE.toISOString(),
    });
  });

  test("an id that addresses nothing: 404 before anything is read", async () => {
    state.user = signedInAs(ME);
    for (const runId of ["", "a/b", ".."]) {
      state.reads = [];
      const res = await ask(runId);
      assert.equal(res.status, 404, JSON.stringify(runId));
      assert.equal(res.headers["Cache-Control"], "no-store");
      assert.deepEqual(state.reads, []);
    }
  });

  test("the route builds its answer with the projection and asks nothing else of the row", () => {
    const code = stripSource(
      readFileSync(join(SRC, "app", "api", "courses", "runs", "[runId]", "applications", "mine", "route.ts"), "utf8"),
      { keepStrings: true },
    );
    assert.equal([...code.matchAll(/projectCourseApplicationForOwner\(/g)].length, 1);
    assert.match(code, /\.doc\(courseApplicationId\(runId, user\.uid\)\)/);
    assert.match(code, /row\.uid === user\.uid/);
    // It reads; it never writes, and it is not a write a view-as session has to be kept from.
    assert.doesNotMatch(code, /\.(set|update|create|delete)\(|runTransaction|batch\(/);
    assert.doesNotMatch(code, /export async function (POST|PUT|PATCH|DELETE)/);
  });
});
