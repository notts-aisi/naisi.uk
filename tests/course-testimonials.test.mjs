/**
 * COURSE TESTIMONIALS: ADMINS ONLY, CONSENT FIRST, AND A PUBLIC READER THAT
 * RETURNS ONLY WHAT IS SWITCHED ON.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## What is held
 *
 * 1. THE PREDICATE denies by default: a table of every way of not being an
 *    admin, beside the one way of being one.
 * 2. THE ROUTES, executed for real against a small in-memory store: an admin
 *    adds, edits, hides a line with a reason, reorders, publishes and deletes;
 *    each is refused for a member, SU-recognised committee, a course author,
 *    the lead of an intake, nobody signed in and a view-as session, and a
 *    refusal writes nothing.
 * 3. THE RULES OF A CHANGE: no testimonial without consent, a line switched
 *    off needs a reason and stays stored, the history names the line and
 *    never its value, an address is kept only when it can be opened.
 * 4. THE PUBLIC READER: a testimonial with every line hidden and unusual
 *    values is read, and nothing of it but the quote and the fallback words
 *    is in the output.
 * 5. THE TREE: every file that names the collection is listed with what it
 *    does, in both directions, and no component here sets HTML.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { session, userDoc } from "./lib/applicationsSmallTerm.mjs";
import { makeWorld, seedWorld } from "./lib/handoverWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const made = makeWorld("__courseTestimonials");
const { world, reset, everything, courseRoute, lib, loadTs } = made;

const COURSE = "technical-ai-safety__c0urse02";
const OTHER_COURSE = "pre-course__c0urse03";

const access = await lib("testimonials", "access.ts");
const project = await lib("testimonials", "project.ts");
const reader = await loadTs(join("features", "testimonials", "fetchPublicTestimonials.ts"));
const listRoute = await courseRoute("[courseId]", "testimonials");
const orderRoute = await courseRoute("[courseId]", "testimonials", "order");
const oneRoute = await courseRoute("[courseId]", "testimonials", "[testimonialId]");

const PERMISSIONS = {
  draftNewsletter: false, approveNewsletter: false, draftEvent: false, approveEvent: false,
  draftCourse: true, approveCourse: true, manageMembership: false, circulateWorksheet: false,
};

/** Everybody who asks, as `getCurrentUser()` would hand them back. */
const PEOPLE = {
  zach: ["an admin", session("zach", "admin", false, "Zach Levin")],
  amara: ["a member", session("amara", "member", false, "Amara Okafor")],
  yusuf: ["SU-recognised committee", session("yusuf", "committee", true, "Yusuf Demir")],
  author: ["a course author", { ...session("author", "member", false, "Aiko Reyes"), permissions: PERMISSIONS }],
  tess: ["the lead of an intake of the course", session("tess", "committee", true, "Tess Okoro")],
  nobody: ["nobody signed in", null],
};

function fresh() {
  const seed = seedWorld();
  seed[`courses/${COURSE}`] = { title: "Technical AI Safety" };
  seed[`courses/${OTHER_COURSE}`] = { title: "Pre-course" };
  seed["users/author"] = userDoc(PEOPLE.author[1]);
  reset(seed);
}

let requests = 0;
/** One request to a real handler as `who` (a key of PEOPLE). */
async function ask(who, handler, params, body, { viewAs = false } = {}) {
  requests += 1;
  world.user = PEOPLE[who][1];
  world.viewAs = viewAs;
  world.course = false;
  const init = { method: handler.name, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) init.body = JSON.stringify(body);
  try {
    const res = await handler(new Request(`https://naisi.invalid/api/${requests}`, init), { params: Promise.resolve(params) });
    return { status: res.status, body: structuredClone(res.body) };
  } catch (err) {
    return { status: 599, body: { error: String(err?.stack ?? err) } };
  } finally {
    world.viewAs = false;
  }
}

const NEW = {
  quote: "The discussion groups changed how I read papers.",
  intakeLabel: "Autumn 2026",
  published: false,
  consent: { on: "2026-11-30", how: "by email" },
  fields: {
    name: { value: "Ines Carvalho", shown: true },
    school: { value: "Computer Science", shown: true },
    linkedin: { value: "https://www.linkedin.com/in/ines-carvalho-example", shown: true },
  },
};

const add = (who = "zach", body = NEW, course = COURSE) => ask(who, listRoute.POST, { courseId: course }, body);
const list = async (course = COURSE) => (await ask("zach", listRoute.GET, { courseId: course })).body.testimonials;
const paths = () => world.db.paths().filter((p) => p.startsWith("courseTestimonials/"));

// ---------------------------------------------------------------------------
// 1. The predicate denies by default
// ---------------------------------------------------------------------------

describe("canManageTestimonials denies by default", () => {
  const admin = session("zach", "admin", false, "Zach Levin");
  const refusals = [
    ["no session", null],
    ["undefined", undefined],
    ["a string", "admin"],
    ["a number", 1],
    ["an empty object", {}],
    ["no uid", { role: "admin" }],
    ["an empty uid", { ...admin, uid: "" }],
    ["a uid that is not text", { ...admin, uid: 7 }],
    ["no role", { uid: "zach" }],
    ["a role that is not text", { ...admin, role: 1 }],
    ["an unknown role", { ...admin, role: "owner" }],
    ["a role in other letters", { ...admin, role: "Admin" }],
    ["a member", session("a", "member", false, "A")],
    ["committee", session("c", "committee", true, "C")],
    ["a pending account", session("p", "pending", false, "P")],
    ["a rejected account", session("r", "rejected", false, "R")],
    ["a course author with every grant", { ...session("m", "member", false, "M"), permissions: PERMISSIONS }],
    ["a role that throws when read", { uid: "x", get role() { throw new Error("boom"); } }],
  ];
  for (const [what, user] of refusals) {
    test(`refuses ${what}`, () => assert.equal(access.canManageTestimonials(user), false));
  }
  test("allows an admin, and only that", () => assert.equal(access.canManageTestimonials(admin), true));
});

// ---------------------------------------------------------------------------
// 2. The routes
// ---------------------------------------------------------------------------

describe("an admin runs a course's testimonials", () => {
  test("adds, edits, hides a line with a reason, publishes, reorders and deletes", async () => {
    fresh();
    const first = await add();
    assert.equal(first.status, 201);
    const second = await add("zach", { ...NEW, quote: "A second quote.", fields: {} });
    assert.equal(second.status, 201);
    let items = await list();
    assert.deepEqual(items.map((t) => t.order), [0, 1]);
    const [a, b] = items;
    assert.equal(a.history[0].what, "added it");
    assert.equal(a.history[0].by, "Zach Levin");

    // Edit and publish.
    let res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: a.id }, { quote: "Better words.", published: true });
    assert.equal(res.status, 200);
    let now = res.body.testimonials.find((t) => t.id === a.id);
    assert.equal(now.quote, "Better words.");
    assert.equal(now.published, true);
    assert.match(now.history[0].what, /changed the quote; published it/);

    // Hide a line: refused without a reason, the value stays stored with one.
    res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: a.id }, { fields: { linkedin: { shown: false } } });
    assert.equal(res.status, 400);
    res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: a.id }, { fields: { linkedin: { shown: false } }, reason: "asked by email" });
    assert.equal(res.status, 200);
    now = res.body.testimonials.find((t) => t.id === a.id);
    assert.equal(now.fields.linkedin.shown, false);
    assert.match(now.fields.linkedin.value, /ines-carvalho-example/);
    const line = now.history[0];
    assert.equal(line.what, "switched off LinkedIn");
    assert.equal(line.why, "asked by email");
    assert.equal(line.by, "Zach Levin");
    assert.ok(line.at);
    assert.ok(!JSON.stringify(line).includes("ines-carvalho"));

    // Reorder.
    res = await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [b.id, a.id] });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.testimonials.map((t) => t.id), [b.id, a.id]);
    // A stale list is refused.
    res = await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [a.id] });
    assert.equal(res.status, 409);

    // Delete needs the typed confirmation, then removes the whole document.
    res = await ask("zach", oneRoute.DELETE, { courseId: COURSE, testimonialId: a.id }, { confirm: "yes" });
    assert.equal(res.status, 400);
    assert.equal(paths().length, 2);
    res = await ask("zach", oneRoute.DELETE, { courseId: COURSE, testimonialId: a.id }, { confirm: "delete" });
    assert.equal(res.status, 200);
    assert.equal(paths().length, 1);
    assert.equal(world.db.read(`courseTestimonials/${a.id}`), undefined);
  });

  test("a testimonial of one course cannot be reached through another", async () => {
    fresh();
    const id = (await add()).body.id;
    const res = await ask("zach", oneRoute.PATCH, { courseId: OTHER_COURSE, testimonialId: id }, { published: true });
    assert.equal(res.status, 404);
    const del = await ask("zach", oneRoute.DELETE, { courseId: OTHER_COURSE, testimonialId: id }, { confirm: "delete" });
    assert.equal(del.status, 404);
    assert.equal(paths().length, 1);
  });

  test("a course holds a limited number, and must exist", async () => {
    fresh();
    assert.equal((await add("zach", NEW, "no-such-course")).status, 404);
    for (let i = 0; i < 30; i += 1) assert.equal((await add()).status, 201);
    assert.equal((await add()).status, 409);
  });
});

describe("every other kind of caller is refused, and nothing is written", () => {
  for (const who of ["amara", "yusuf", "author", "tess", "nobody"]) {
    test(`${PEOPLE[who][0]}`, async () => {
      fresh();
      const id = (await add()).body.id;
      const before = everything();
      const calls = [
        ask(who, listRoute.GET, { courseId: COURSE }),
        ask(who, listRoute.POST, { courseId: COURSE }, NEW),
        ask(who, oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { published: true }),
        ask(who, orderRoute.PUT, { courseId: COURSE }, { ids: [id] }),
        ask(who, oneRoute.DELETE, { courseId: COURSE, testimonialId: id }, { confirm: "delete" }),
      ];
      for (const res of await Promise.all(calls.map((c) => c))) {
        assert.equal(res.status, who === "nobody" ? 401 : 403, JSON.stringify(res.body));
        assert.equal(JSON.stringify(res.body).includes("discussion groups"), false);
      }
      assert.equal(everything(), before);
    });
  }

  test("a view-as session, even one started by an admin", async () => {
    fresh();
    const id = (await add()).body.id;
    const before = everything();
    const results = [
      await ask("zach", listRoute.GET, { courseId: COURSE }, undefined, { viewAs: true }),
      await ask("zach", listRoute.POST, { courseId: COURSE }, NEW, { viewAs: true }),
      await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { published: true }, { viewAs: true }),
      await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [id] }, { viewAs: true }),
      await ask("zach", oneRoute.DELETE, { courseId: COURSE, testimonialId: id }, { confirm: "delete" }, { viewAs: true }),
    ];
    for (const res of results) assert.equal(res.status, 403);
    assert.equal(everything(), before);
  });

  test("an account that stopped being an admin after the session was read is refused inside the write", async () => {
    fresh();
    world.db.poke("users/zach", { role: "member" });
    const res = await add();
    assert.equal(res.status, 403);
    assert.equal(paths().length, 0);
  });
});

// ---------------------------------------------------------------------------
// 3. The rules of a change
// ---------------------------------------------------------------------------

describe("consent, reasons and addresses", () => {
  test("no testimonial is saved without a consent date and how", async () => {
    fresh();
    for (const consent of [undefined, {}, { on: "2026-11-30" }, { how: "by email" }, { on: "", how: "by email" }, { on: "30/11/2026", how: "by email" }, { on: "2999-01-01", how: "by email" }]) {
      const res = await add("zach", { ...NEW, consent });
      assert.equal(res.status, 400, JSON.stringify(consent));
    }
    assert.equal(paths().length, 0);
  });

  test("a quote is required and limited", async () => {
    fresh();
    assert.equal((await add("zach", { ...NEW, quote: "  " })).status, 400);
    assert.equal((await add("zach", { ...NEW, quote: "x".repeat(601) })).status, 400);
    assert.equal(paths().length, 0);
  });

  test("an address is kept only when it is a plain https address that can be opened", async () => {
    fresh();
    for (const bad of ["http://example.org/me", "javascript:alert(1)", "https://localhost/x", "https://a.example@b.example.org", "linkedin.com/in/me", "https://127.0.0.1/"]) {
      const res = await add("zach", { ...NEW, fields: { website: { value: bad, shown: true } } });
      assert.equal(res.status, 400, bad);
    }
    const ok = await add("zach", { ...NEW, fields: { website: { value: "https://example.org/me", shown: true } } });
    assert.equal(ok.status, 201);
  });

  test("a change that changes nothing is refused, and nothing is appended", async () => {
    fresh();
    const id = (await add()).body.id;
    const before = everything();
    const res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { quote: NEW.quote });
    assert.equal(res.status, 400);
    assert.equal(everything(), before);
  });

  test("consent can be changed but never removed", async () => {
    fresh();
    const id = (await add()).body.id;
    assert.equal((await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { consent: { on: "" } })).status, 400);
    const res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { consent: { how: "in person" } });
    assert.equal(res.status, 200);
    assert.equal(res.body.testimonials[0].consent.how, "in person");
  });
});

// ---------------------------------------------------------------------------
// 4. The public reader
// ---------------------------------------------------------------------------

describe("the public reader returns only what is switched on", () => {
  const SECRETS = [
    "Mx Hidden Surname", "Hidden College", "Year 99", "Hidden Course, Hidden Term",
    "https://www.linkedin.com/in/hidden-person-example", "https://hidden-site.example.org/me",
    "consent given in the car park", "2026-11-29", "wp5-planted-uid", "planted history line", "planted reason",
  ];
  function plant(over = {}) {
    fresh();
    world.db.seed("courseTestimonials/planted-id-1", {
      courseId: COURSE,
      quote: "Only the quote is public.",
      intakeLabel: "Autumn 2026",
      published: true,
      order: 0,
      consent: { on: "2026-11-29", how: "consent given in the car park" },
      fields: {
        name: { value: "Mx Hidden Surname", shown: false },
        school: { value: "Hidden College", shown: false },
        year: { value: "Year 99", shown: false },
        courseTerm: { value: "Hidden Course, Hidden Term", shown: false },
        linkedin: { value: "https://www.linkedin.com/in/hidden-person-example", shown: false },
        website: { value: "https://hidden-site.example.org/me", shown: false },
      },
      history: [{ byUid: "wp5-planted-uid", at: "2026-11-30T10:00:00.000Z", what: "planted history line", why: "planted reason" }],
      ...over,
    });
  }

  test("with every line hidden: the quote and Fellow, course and term, nothing else", async () => {
    plant();
    const out = await reader.readPublishedTestimonials(COURSE);
    assert.deepEqual(out, [{ quote: "Only the quote is public.", who: "Fellow", meta: "Technical AI Safety · Autumn 2026", links: [] }]);
    const text = JSON.stringify(out);
    for (const secret of SECRETS.concat(["planted-id-1", "courseId", "consent", "history", "byUid"])) {
      assert.equal(text.includes(secret), false, secret);
    }
  });

  test("an unpublished one, and another course's, are not returned", async () => {
    plant({ published: false });
    assert.deepEqual(await reader.readPublishedTestimonials(COURSE), []);
    plant();
    assert.deepEqual(await reader.readPublishedTestimonials(OTHER_COURSE), []);
  });

  test("a shown line is the only thing that joins the attribution, in the stored order", async () => {
    plant();
    world.db.poke("courseTestimonials/planted-id-1", {
      "fields.name": { value: "Ines C.", shown: true },
      "fields.school": { value: "Maths", shown: true },
      "fields.linkedin": { value: "https://www.linkedin.com/in/shown-example", shown: true },
      "fields.website": { value: "http://not-https.example.org", shown: true },
    });
    const [one] = await reader.readPublishedTestimonials(COURSE);
    assert.equal(one.who, "Ines C.");
    assert.equal(one.meta, "Maths");
    assert.deepEqual(one.links, [{ label: "LinkedIn", href: "https://www.linkedin.com/in/shown-example" }]);
    assert.equal(JSON.stringify(one).includes("not-https"), false);
  });

  test("name alone is followed by the term", () => {
    const doc = { quote: "q", intakeLabel: "Autumn 2026", published: true, order: 0, id: "x",
      fields: { name: { value: "Ines C.", shown: true }, school: { value: "", shown: false }, year: { value: "", shown: false }, courseTerm: { value: "", shown: false }, linkedin: { value: "", shown: false }, website: { value: "", shown: false } } };
    assert.equal(project.projectTestimonial(doc, "Technical AI Safety").meta, "Autumn 2026");
  });

  test("in order, and an unreadable store answers nothing", async () => {
    plant();
    world.db.seed("courseTestimonials/planted-id-0", { courseId: COURSE, quote: "First.", intakeLabel: "Autumn 2026", published: true, order: -1, fields: {} });
    const out = await reader.readPublishedTestimonials(COURSE);
    assert.deepEqual(out.map((t) => t.quote), ["First.", "Only the quote is public."]);
    assert.deepEqual(await reader.readPublishedTestimonials("a/b"), []);
  });
});

// ---------------------------------------------------------------------------
// 5. The tree
// ---------------------------------------------------------------------------

const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");
function sources(dir = SRC, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sources(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}
const codeOf = (file) =>
  readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Every file that reads or writes the collection, and what it does with it. */
const READERS = {
  "src/lib/testimonials/store.ts": "the admin-side reads and every write, each write one transaction that asks again who may",
  "src/features/testimonials/fetchPublicTestimonials.ts": "the one public read, which projects to what is switched on and returns nothing else",
  "src/lib/testimonials/collection.ts": "names the collection, and nothing else does",
};

describe("every file that names the collection is listed, in both directions", () => {
  const naming = sources().filter((file) => /TESTIMONIALS_COLLECTION|courseTestimonials/.test(codeOf(file))).map(rel).sort();
  test("nothing reads or writes it that is not listed", () => {
    assert.deepEqual(naming, Object.keys(READERS).sort());
  });
  test("every listed file exists and says why", () => {
    for (const [file, why] of Object.entries(READERS)) {
      assert.ok(existsSync(join(REPO_ROOT, file)), file);
      assert.ok(why.length > 20, file);
    }
  });
  test("the admin screen's files never name it, and the browser never reads Firestore for it", () => {
    for (const file of sources(join(SRC, "features", "testimonials"))) {
      const code = codeOf(file);
      if (rel(file) === "src/features/testimonials/fetchPublicTestimonials.ts") continue;
      assert.equal(/firebase\/firestore|firebase\/client|@\/lib\/firebase\/client/.test(code), false, rel(file));
    }
  });
  test("no component or reader here sets HTML from a quote", () => {
    for (const dir of [join(SRC, "features", "testimonials"), join(SRC, "lib", "testimonials")]) {
      for (const file of sources(dir)) assert.equal(/dangerouslySetInnerHTML|innerHTML/.test(codeOf(file)), false, rel(file));
    }
  });
});

describe("the drifting row", () => {
  const tsx = readFileSync(join(SRC, "features", "testimonials", "TestimonialDrift.tsx"), "utf8");
  const css = readFileSync(join(SRC, "features", "testimonials", "TestimonialDrift.module.css"), "utf8");
  test("links open in a new tab and are not followed", () => {
    assert.match(tsx, /target="_blank"/);
    assert.match(tsx, /rel="noopener noreferrer nofollow"/);
  });
  test("the copies a loop needs are hidden from assistive technology and from Tab", () => {
    assert.match(tsx, /aria-hidden="true" inert/);
  });
  test("it pauses on hover and focus, and under reduced motion nothing moves", () => {
    assert.match(css, /:hover \.track[\s\S]*?:focus-within \.track[\s\S]*?animation-play-state: paused/);
    assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none/);
  });
  test("it takes fields, never a document, and renders nothing when empty", () => {
    assert.match(tsx, /items\.length === 0\) return null/);
    assert.equal(/TestimonialDoc|AdminTestimonial/.test(tsx), false);
  });
});
