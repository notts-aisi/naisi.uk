/**
 * What kind of course a course is, and its programme colour, as the rules hold
 * them (run in `scripts/rules-tests` with `npm test`, against the Firestore
 * emulator).
 *
 * `kind` (a fellowship or an incubator) and `colour` (the key of one
 * `--programme-<key>` token, which are the crest keys) on `courses/{id}` are
 * an admin's to set, through `PUT /api/courses/[courseId]/kind-and-colour`
 * (Admin SDK). The course editor saves everything else client-direct, and the
 * `courses` block admits drafters, approvers and a course's collaborators to
 * that save. So the rules hold both exactly as they hold the crest
 * (`course-crest.test.mjs` beside this file):
 *
 *  1. NOBODY BUT AN ADMIN CHANGES EITHER client-direct: a drafter who owns the
 *     course, a collaborator and an approver carry both through as they were,
 *     and their other edits still go through.
 *  2. A COURSE IS BORN WITH NEITHER, whoever creates it.
 *  3. WHATEVER IS WRITTEN IS ONE OF ITS LIST, OR NONE, admins included. The
 *     colours are read from `src/lib/crests/keys.ts`, the site's own list, so
 *     the rules' copy cannot drift without this failing.
 */
import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  asAnon,
  asUser,
  assertFails,
  assertSucceeds,
  cleanup,
  clearData,
  getTestEnv,
  seed,
  seedUser,
} from "../lib/harness.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** The programme colours, as the site's own module lists them: the crest keys. */
const COLOURS = [
  ...readFileSync(join(REPO_ROOT, "src/lib/crests/keys.ts"), "utf8")
    .match(/CREST_KEYS = \[([^\]]*)\]/)[1]
    .matchAll(/"([a-z-]+)"/g),
].map((match) => match[1]);

/** The two kinds, as the site's own module lists them. */
const KINDS = [
  ...readFileSync(join(REPO_ROOT, "src/lib/firestore/courses.ts"), "utf8")
    .match(/COURSE_KINDS: readonly CourseKind\[\] = \[([^\]]*)\]/)[1]
    .matchAll(/"([a-z-]+)"/g),
].map((match) => match[1]);

before(async () => {
  await getTestEnv("course-kind-and-colour");
});
after(cleanup);
afterEach(clearData);

async function seedCast() {
  await seedUser("admin1", { role: "admin" });
  await seedUser("drafter", { role: "member", permissions: { draftCourse: true } });
  await seedUser("approver", { role: "member", permissions: { approveCourse: true } });
  await seedUser("facil", { role: "member" });
  await seedUser("learner", { role: "member" });
}

function courseDoc(overrides = {}) {
  return {
    title: "AI Safety Fundamentals",
    tagline: "An introduction to the field.",
    summaryBlocks: [],
    track: "technical",
    level: "No prior experience needed",
    estimatedWeeklyHours: null,
    status: "draft",
    showcaseRunId: null,
    authorUid: "drafter",
    collaboratorUids: ["facil"],
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

async function seedCourse(overrides = {}) {
  await seed(async (db) => {
    await db.collection("courses").doc("course1").set(courseDoc(overrides));
  });
}

describe("a course's kind and colour", () => {
  it("reads the site's two kinds and four colours", () => {
    assert.deepEqual(KINDS, ["fellowship", "incubator"]);
    assert.deepEqual(COLOURS, ["agi-strategy", "technical-ai-safety", "governance-macrostrategy", "alignment"]);
  });

  it("an admin may set each kind and each colour, and clear both", async () => {
    await seedCast();
    await seedCourse();
    const admin = await asUser("admin1");
    for (const kind of KINDS) {
      await assertSucceeds(admin.collection("courses").doc("course1").update({ kind }));
    }
    for (const colour of COLOURS) {
      await assertSucceeds(admin.collection("courses").doc("course1").update({ colour }));
    }
    await assertSucceeds(admin.collection("courses").doc("course1").update({ kind: null, colour: null }));
  });

  it("nobody may write a value that is not one of its list, admins included", async () => {
    await seedCast();
    await seedCourse();
    const admin = await asUser("admin1");
    for (const bad of ["workshop", "Fellowship", " fellowship", "", 7, true, ["fellowship"], { kind: "fellowship" }]) {
      await assertFails(admin.collection("courses").doc("course1").update({ kind: bad }));
    }
    for (const bad of ["violet", "#ffc530", "Alignment", "", 7, true, ["alignment"], { key: "alignment" }]) {
      await assertFails(admin.collection("courses").doc("course1").update({ colour: bad }));
    }
  });

  it("the drafter who owns it, a collaborator and an approver cannot change either", async () => {
    await seedCast();
    await seedCourse({ kind: "fellowship", colour: "agi-strategy" });
    for (const uid of ["drafter", "facil", "approver"]) {
      const db = await asUser(uid);
      await assertFails(db.collection("courses").doc("course1").update({ kind: "incubator" }), uid);
      await assertFails(db.collection("courses").doc("course1").update({ kind: null }), uid);
      await assertFails(db.collection("courses").doc("course1").update({ colour: "alignment" }), uid);
      await assertFails(db.collection("courses").doc("course1").update({ colour: null }), uid);
    }
  });

  it("nor set either on a course that has none", async () => {
    await seedCast();
    await seedCourse();
    for (const uid of ["drafter", "facil", "approver"]) {
      const db = await asUser(uid);
      await assertFails(db.collection("courses").doc("course1").update({ kind: "fellowship" }), uid);
      await assertFails(db.collection("courses").doc("course1").update({ colour: "alignment" }), uid);
    }
  });

  it("their other edits carry both through and still go", async () => {
    await seedCast();
    await seedCourse({ kind: "incubator", colour: "alignment" });
    for (const uid of ["drafter", "facil", "approver"]) {
      const db = await asUser(uid);
      await assertSucceeds(db.collection("courses").doc("course1").update({ tagline: `Edited by ${uid}.` }));
    }
  });

  it("a member, an account with no role on the course and a visitor cannot touch either", async () => {
    await seedCast();
    await seedCourse({ kind: "fellowship", colour: "agi-strategy" });
    const learner = await asUser("learner");
    await assertFails(learner.collection("courses").doc("course1").update({ kind: "incubator" }));
    await assertFails(learner.collection("courses").doc("course1").update({ colour: "alignment" }));
    const anon = await asAnon();
    await assertFails(anon.collection("courses").doc("course1").update({ kind: "incubator" }));
    await assertFails(anon.collection("courses").doc("course1").update({ colour: "alignment" }));
  });

  it("a course is born with neither, whoever creates it", async () => {
    await seedCast();
    const drafter = await asUser("drafter");
    await assertFails(drafter.collection("courses").doc("c-kind").set(courseDoc({ collaboratorUids: [], kind: "fellowship" })));
    await assertFails(drafter.collection("courses").doc("c-colour").set(courseDoc({ collaboratorUids: [], colour: "alignment" })));
    await assertSucceeds(drafter.collection("courses").doc("c-plain").set(courseDoc({ collaboratorUids: [] })));
    await assertSucceeds(drafter.collection("courses").doc("c-null").set(courseDoc({ collaboratorUids: [], kind: null, colour: null })));
    await seedUser("admin1", { role: "admin", permissions: { draftCourse: true } });
    const admin = await asUser("admin1");
    await assertFails(
      admin.collection("courses").doc("c-admin").set(courseDoc({ authorUid: "admin1", collaboratorUids: [], kind: "incubator" })),
    );
    await assertFails(
      admin.collection("courses").doc("c-admin2").set(courseDoc({ authorUid: "admin1", collaboratorUids: [], colour: "alignment" })),
    );
  });
});
