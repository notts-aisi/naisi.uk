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
import { makeWorld } from "./lib/handoverWorld.mjs";
import { COURSE as COURSES, termSeed } from "./lib/perCourseTermWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");

const made = makeWorld("__courseTestimonials");
const { world, reset, everything, courseRoute, lib, loadTs } = made;

// A per-course term (Spring 2027) with an intake of each course: `tess` leads the intake of
// COURSE, `nadia` leads the intake of another course, `lloyd` reviews COURSE's.
const COURSE = COURSES.agi;
const OTHER_COURSE = COURSES.tais;

const access = await lib("applications", "intakes", "access.ts");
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
  lloyd: ["a reviewer on an intake of the course", session("lloyd", "committee", true, "Lloyd Brandon")],
  nadia: ["the lead of an intake of another course", session("nadia", "committee", true, "Nadia Hassan")],
  nobody: ["nobody signed in", null],
};

function fresh() {
  const seed = termSeed();
  seed[`courses/${COURSE}`] = { ...seed[`courses/${COURSE}`], title: "Technical AI Safety" };
  seed[`courses/${OTHER_COURSE}`] = { ...seed[`courses/${OTHER_COURSE}`], title: "Pre-course" };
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

describe("canManageTestimonials (the shared check) refuses everything that is not an admin", () => {
  const admin = session("zach", "admin", false, "Zach Levin");
  const refusals = [
    ["no session", null],
    ["undefined", undefined],
    ["a string", "admin"],
    ["a number", 1],
    ["an empty object", {}],
    ["no role", { uid: "zach" }],
    ["a role that is not text", { ...admin, role: 1 }],
    ["an unknown role", { ...admin, role: "owner" }],
    ["a role in other letters", { ...admin, role: "Admin" }],
    ["a member", session("a", "member", false, "A")],
    ["committee", session("c", "committee", true, "C")],
    ["a pending account", session("p", "pending", false, "P")],
    ["a rejected account", session("r", "rejected", false, "R")],
    ["a course author with every grant", { ...session("m", "member", false, "M"), permissions: PERMISSIONS }],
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
  for (const who of ["amara", "yusuf", "author", "tess", "lloyd", "nadia", "nobody"]) {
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

  test("with every line hidden: the quote and Fellow alone, neither the course nor the term, nothing else", async () => {
    plant();
    const out = await reader.readPublishedTestimonials(COURSE);
    assert.deepEqual(out, [{ quote: "Only the quote is public.", who: "Fellow", meta: "", links: [] }]);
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
    assert.equal(one.meta, "Maths", "the term is not on: it is not shown");
    assert.deepEqual(one.links, [{ label: "LinkedIn", href: "https://www.linkedin.com/in/shown-example" }]);
    assert.equal(JSON.stringify(one).includes("not-https"), false);
  });

  test("name alone shows no term: the course and term follow their own switch", () => {
    const doc = { quote: "q", intakeLabel: "Autumn 2026", published: true, order: 0, id: "x",
      fields: { name: { value: "Ines C.", shown: true }, school: { value: "", shown: false }, year: { value: "", shown: false }, courseTerm: { value: "", shown: false }, linkedin: { value: "", shown: false }, website: { value: "", shown: false } } };
    assert.equal(project.projectTestimonial(doc, "Technical AI Safety").meta, "");
    // Switched on with no words of its own, it is the term the testimonial is labelled with.
    const on = { ...doc, fields: { ...doc.fields, courseTerm: { value: "", shown: true } } };
    assert.equal(project.projectTestimonial(on, "Technical AI Safety").meta, "Autumn 2026");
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
  "src/lib/applications/intakes/collections.ts": "names the collection once, with the other eight of a per-course term's",
  "src/lib/firestore/courseDeletion.ts": "counts a course's testimonials for the destroy dialog and deletes them in the course cascade's final batch",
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

// ---------------------------------------------------------------------------
// 6. Withdrawals, hostile bodies, the re-check inside each write
// ---------------------------------------------------------------------------

describe("the re-check inside the transaction", () => {
  for (const [what, run] of [
    ["a change", (id) => ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { published: true })],
    ["a reorder", (id) => ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [id] })],
    ["a delete", (id) => ask("zach", oneRoute.DELETE, { courseId: COURSE, testimonialId: id }, { confirm: "delete" })],
  ]) {
    test(`${what} by an account demoted after the session was read is refused and writes nothing`, async () => {
      fresh();
      const id = (await add()).body.id;
      world.db.poke("users/zach", { role: "member" });
      const before = everything();
      const res = await run(id);
      assert.equal(res.status, 403, JSON.stringify(res.body));
      assert.equal(everything(), before);
    });
  }
});

describe("what a body may carry", () => {
  test("history, order, courseId, id, __proto__ and constructor in a body change nothing", async () => {
    fresh();
    const id = (await add()).body.id;
    const first = world.db.read(`courseTestimonials/${id}`);
    const body = {
      published: true,
      history: [{ byUid: "x", at: "2020-01-01T00:00:00.000Z", what: "forged", why: "" }],
      order: 99,
      courseId: OTHER_COURSE,
      id: "other",
      ["__proto__"]: { polluted: true },
      constructor: { prototype: { polluted: true } },
    };
    const res = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, body);
    assert.equal(res.status, 200);
    const stored = world.db.read(`courseTestimonials/${id}`);
    assert.equal(stored.courseId, COURSE);
    assert.equal(stored.order, first.order);
    assert.equal(stored.history.length, 2);
    assert.equal(JSON.stringify(stored).includes("forged"), false);
    assert.equal({}.polluted, undefined);
    assert.equal(world.db.read("courseTestimonials/other"), undefined);
  });

  test("clearing a shown line's value is a switching off and needs a reason, and the same words with one are let through", async () => {
    fresh();
    const id = (await add()).body.id;
    const clear = { fields: { school: { value: "" } } };
    assert.equal((await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, clear)).status, 400);
    const ok = await ask("zach", oneRoute.PATCH, { courseId: COURSE, testimonialId: id }, { ...clear, reason: "asked by email" });
    assert.equal(ok.status, 200);
    const line = ok.body.testimonials[0].history[0];
    assert.match(line.what, /changed School; switched off School/);
    assert.equal(JSON.stringify(line).includes("Computer Science"), false);
  });
});

describe("reordering", () => {
  test("an id from another course is refused whole", async () => {
    fresh();
    const a = (await add()).body.id;
    const b = (await add("zach", { ...NEW, fields: {} }, OTHER_COURSE)).body.id;
    const before = everything();
    const res = await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [b] });
    assert.equal(res.status, 409);
    assert.equal((await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [a, b] })).status, 409);
    assert.equal(everything(), before);
  });

  test("it writes no history line into the cards it moves", async () => {
    fresh();
    const a = (await add()).body.id;
    const b = (await add("zach", { ...NEW, fields: {} })).body.id;
    const res = await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [b, a] });
    assert.equal(res.status, 200);
    for (const id of [a, b]) assert.equal(world.db.read(`courseTestimonials/${id}`).history.length, 1);
    assert.equal(world.db.read(`courseTestimonials/${b}`).order, 0);
    assert.equal(world.db.read(`courseTestimonials/${a}`).order, 1);
  });
});

describe("a full history never blocks a withdrawal", () => {
  function fill(id) {
    const doc = world.db.read(`courseTestimonials/${id}`);
    const lines = Array.from({ length: 500 }, (_, i) => ({ byUid: "zach", at: "2026-12-01T00:00:00.000Z", what: `line ${i}`, why: "" }));
    world.db.seed(`courseTestimonials/${id}`, { ...doc, history: lines, published: true });
  }

  test("switching a line off and unpublishing are let through, anything else is refused", async () => {
    fresh();
    const id = (await add()).body.id;
    fill(id);
    const params = { courseId: COURSE, testimonialId: id };
    assert.equal((await ask("zach", oneRoute.PATCH, params, { quote: "New words." })).status, 409);
    assert.equal((await ask("zach", oneRoute.PATCH, params, { fields: { year: { value: "Year 2", shown: true } } })).status, 409);
    let res = await ask("zach", oneRoute.PATCH, params, { fields: { linkedin: { shown: false } } });
    assert.equal(res.status, 400, "still needs a reason");
    res = await ask("zach", oneRoute.PATCH, params, { fields: { linkedin: { shown: false } }, reason: "asked" });
    assert.equal(res.status, 200);
    res = await ask("zach", oneRoute.PATCH, params, { published: false });
    assert.equal(res.status, 200);
    assert.equal(world.db.read(`courseTestimonials/${id}`).published, false);
    assert.equal(world.db.read(`courseTestimonials/${id}`).history.length, 502);
  });

  test("a reorder is let through, because it writes no line", async () => {
    fresh();
    const a = (await add()).body.id;
    const b = (await add("zach", { ...NEW, fields: {} })).body.id;
    fill(a);
    assert.equal((await ask("zach", orderRoute.PUT, { courseId: COURSE }, { ids: [b, a] })).status, 200);
  });
});

describe("the LinkedIn line is LinkedIn", () => {
  const ln = (value) => add("zach", { ...NEW, fields: { linkedin: { value, shown: true } } });

  test("linkedin.com and its subdomains are kept; look-alikes are refused in a sentence naming the field", async () => {
    fresh();
    assert.equal((await ln("https://linkedin.com/in/ines-example")).status, 201);
    assert.equal((await ln("https://uk.linkedin.com/in/ines-example")).status, 201);
    for (const bad of ["https://linkedln.com/in/x", "https://www.linkedin.com.evil.co/in/x", "https://notlinkedin.com/in/x", "https://example.org/in/x"]) {
      const res = await ln(bad);
      assert.equal(res.status, 400, bad);
      assert.match(res.body.error, /LinkedIn/);
    }
  });

  test("a stored look-alike is never published under the word LinkedIn", async () => {
    fresh();
    world.db.seed("courseTestimonials/look-alike", {
      courseId: COURSE, quote: "Words.", intakeLabel: "Autumn 2026", published: true, order: 0,
      fields: { linkedin: { value: "https://www.linkedin.com.evil.co/in/x", shown: true }, website: { value: "https://example.org/me", shown: true } },
    });
    const [one] = await reader.readPublishedTestimonials(COURSE);
    assert.deepEqual(one.links, [{ label: "Personal website", href: "https://example.org/me" }]);
    const listed = (await ask("zach", listRoute.GET, { courseId: COURSE })).body.testimonials[0];
    assert.equal(listed.fields.linkedin.value, "");
  });
});

describe("a link's limit is on what is stored", () => {
  test("a short typed address that is long once written out is refused, and no stored address is ever cut", async () => {
    fresh();
    const typed = "https://example.org/" + "é".repeat(100);
    assert.ok(typed.length < 300);
    const res = await add("zach", { ...NEW, fields: { website: { value: typed, shown: true } } });
    assert.equal(res.status, 400);
    assert.match(res.body.error, /Personal website is longer than 300 characters/);
    const near = "https://example.org/" + "a".repeat(250);
    assert.equal((await add("zach", { ...NEW, fields: { website: { value: near, shown: true } } })).status, 201);
  });
});

describe("the public reader does not throw", () => {
  test("a store that fails to read gives an empty list", async () => {
    fresh();
    const real = world.db;
    world.db = { collection() { throw new Error("the store is down"); } };
    try {
      assert.deepEqual(await reader.readPublishedTestimonials(COURSE), []);
    } finally {
      world.db = real;
    }
  });
});

// ---------------------------------------------------------------------------
// 7. The attribution line and the row's loop
// ---------------------------------------------------------------------------

describe("the attribution line follows its switches", () => {
  const base = (shownKeys, over = {}) => {
    const fields = {};
    for (const key of ["name", "school", "year", "courseTerm", "linkedin", "website"]) fields[key] = { value: `${key}-value`, shown: shownKeys.includes(key) };
    return { id: "x", quote: "q", intakeLabel: "Autumn 2026", published: true, order: 0, fields, ...over };
  };
  const meta = (doc) => project.projectTestimonial(doc, "Technical AI Safety").meta;

  test("each part only when its own switch is on; with the course and term off, neither the course nor the term is shown", () => {
    assert.equal(meta(base(["name", "school", "year"])), "school-value · year-value");
    assert.equal(meta(base(["name", "school"])), "school-value");
    assert.equal(meta(base(["name"])), "");
    assert.equal(meta(base([])), "");
    assert.ok(!/Autumn|Technical/.test(meta(base(["school", "year", "name", "linkedin", "website"]))));
  });

  test("a shown course-and-term line is its own words; shown with none, the term the testimonial is labelled with", () => {
    assert.equal(meta(base(["name", "school", "courseTerm"])), "school-value · courseTerm-value");
    const empty = base(["courseTerm"]);
    empty.fields.courseTerm.value = "";
    assert.equal(meta(empty), "Autumn 2026");
  });

  test("the admin screen's note says the same: with every line off it says just Fellow", () => {
    const words = readFileSync(join(SRC, "lib", "testimonials", "words.ts"), "utf8");
    assert.match(words, /with all off it says just “Fellow”\./);
    assert.equal(/Fellow, \$\{course\}/.test(words), false);
    const tab = readFileSync(join(SRC, "features", "testimonials", "TestimonialsTab.tsx"), "utf8");
    assert.match(tab, /SCREEN\.showsNote\(\)/);
  });
});

describe("the drifting row's loop", () => {
  const tsx = readFileSync(join(SRC, "features", "testimonials", "TestimonialDrift.tsx"), "utf8");
  const css = readFileSync(join(SRC, "features", "testimonials", "TestimonialDrift.module.css"), "utf8");
  test("the gap rides on each card and the side padding is on the viewport, so half the track is exact", () => {
    assert.match(css, /\.card \{[^}]*margin-inline-end: var\(--drift-gap\)/);
    assert.match(css, /\.track \{[^}]*padding: 0;/);
    assert.match(css, /\.viewport \{[\s\S]*?padding: var\(--space-2\) var\(--drift-side\)/);
  });
  test("a row that fits is drawn once and still; only an overflowing row loops", () => {
    assert.match(tsx, /setCopies\(0\)/);
    assert.match(css, /\.drifting \.track \{\s*animation: drift/);
    assert.equal(/animation: drift[^;]*;[\s\S]*\.still[^{]*\{[^}]*animation/.test(css), false);
  });
  test("it does not scroll sideways while it drifts, and is a list", () => {
    assert.match(css, /\.drifting \{\s*overflow-x: hidden/);
    assert.match(tsx, /role="list"/);
    assert.match(tsx, /useLayoutEffect/);
    assert.match(tsx, /scrollLeft = 0/);
  });
  test("the row scrolls sideways only and shows no bar in either direction, in every state", () => {
    const viewport = css.match(/\.viewport \{[^}]*\}/)[0];
    assert.match(viewport, /overflow-y: hidden/);
    assert.match(viewport, /scrollbar-width: none/);
    assert.match(css, /\.viewport::-webkit-scrollbar \{\s*display: none/);
    // Reduced motion keeps the row scrollable and does not bring a bar back.
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/)[0];
    assert.match(reduced, /\.drifting \{\s*overflow-x: auto/);
    assert.equal(/scrollbar-width: thin|display: block/.test(reduced), false);
    // Room for a card's focus ring (2px plus a 2px offset) above and below.
    assert.match(css, /\.card:focus-visible \{\s*outline: 2px solid[^}]*outline-offset: 2px/);
    assert.match(viewport, /padding: var\(--space-2\)/);
  });
  test("a still row starts at the content column and a drifting one stays edge to edge", () => {
    const still = css.match(/\n\.still \{[^}]*\}/)[0];
    assert.match(still, /padding-inline: calc\(max\(0px, \(100% - var\(--content-max-width\)\) \/ 2\) \+ var\(--column-inset\)\)/);
    assert.match(still, /--column-inset: max\(var\(--page-gutter\), env\(safe-area-inset-left, 0px\)\)/);
    const globals = readFileSync(join(SRC, "app", "globals.css"), "utf8");
    assert.match(globals, /\.container \{[^}]*max-width: var\(--content-max-width\)[^}]*padding-left: max\(var\(--page-gutter\)/);
    // Only the still state carries the column; the drifting row keeps the viewport's own side padding.
    assert.equal(/\.drifting \{[^}]*padding-inline/.test(css), false);
    assert.match(tsx, /drifting \? styles\.drifting : styles\.still/);
    // Whether the cards fit is measured against the column in both states.
    assert.match(tsx, /styles\.probe/);
    assert.match(tsx, /vp\.clientWidth - 2 \* column/);
  });
  test("a shown link is 44px tall on a phone", () => {
    assert.match(css, /@media \(max-width: 36rem\)[\s\S]*?\.link \{[^}]*min-height: 44px/);
  });
});

describe("a destroyed course takes its testimonials", () => {
  test("they are counted for the dialog and deleted with the course", () => {
    const engine = readFileSync(join(SRC, "lib", "firestore", "courseDeletion.ts"), "utf8");
    assert.match(engine, /testimonials: number;/);
    assert.match(engine, /for \(const ref of testimonialRefs\) finalBatch\.delete\(ref\)/);
    const dialog = readFileSync(join(SRC, "features", "courses", "useDestroy.ts"), "utf8");
    assert.match(dialog, /testimonials: \{\s*label: "Testimonials",\s*fate: "destroyed"/);
  });
});
