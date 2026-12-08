/**
 * "FROM PAST FELLOWS" ON A COURSE'S PAGE (`PastFellows.tsx`).
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 *  - With one published testimonial the section is drawn: the heading and the
 *    quote. With none it is nothing at all (an empty string of markup).
 *  - A hidden value planted on a testimonial is nowhere in what is drawn.
 *  - The read is kept like the page's others: an empty answer is an answer and
 *    is kept; a failed read draws no section and is not kept.
 *  - The row is a client component handed fields, never a document; it is
 *    drawn on a course people apply to and not on one joined by invitation.
 *
 * Real: the page's section, the kept read and its wrapper, the testimonials
 * reader and projection, and the row itself. Faked: the Admin SDK handle, the
 * data cache (a stand-in that stores only what returned), `next/navigation`
 * and the stylesheets.
 */
import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { makeWorld } from "./lib/handoverWorld.mjs";
import { COURSE as COURSES, termSeed } from "./lib/perCourseTermWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = (...parts) => readFileSync(join(REPO_ROOT, ...parts), "utf8");

const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const COURSE = COURSES.agi;

globalThis.__pastFellows = { store: new Map() };
const CACHE = `
export function unstable_cache(cb, keys) {
  return async (...args) => {
    const store = globalThis.__pastFellows.store;
    const key = JSON.stringify([keys, args]);
    if (store.has(key)) return store.get(key);
    const value = await cb(...args);
    store.set(key, value);
    return value;
  };
}`;

const made = makeWorld("__pastFellowsWorld", [
  ["next/cache", CACHE],
  ["next/navigation", "export function unstable_rethrow() {} export function notFound() { throw new Error('NEXT_NOT_FOUND'); }"],
  ["./perCourse.module.css", CLASS_NAMES],
  ["@/features/programmes/programme.module.css", CLASS_NAMES],
  ["./TestimonialDrift.module.css", CLASS_NAMES],
]);
const { world, reset, loadTs } = made;
const { default: PastFellows } = await loadTs(join("features", "courses", "perCourse", "PastFellows.tsx"));

async function draw() {
  return renderToStaticMarkup(await PastFellows({ courseId: COURSE }));
}

function plant(over = {}) {
  world.db.seed("courseTestimonials/planted-id-1", {
    courseId: COURSE,
    quote: "Writing the threat model made me decide what I think.",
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

beforeEach(() => {
  reset(termSeed());
  globalThis.__pastFellows.store.clear();
});

describe("the section", () => {
  test("with one published testimonial: the heading and the quote", async () => {
    plant();
    const html = await draw();
    assert.match(html, /<section[^>]*aria-labelledby="past-fellows-heading"/);
    assert.match(html, /<h2 id="past-fellows-heading"[^>]*>From past fellows<\/h2>/);
    assert.ok(html.includes("Writing the threat model made me decide what I think."));
    assert.ok(html.includes("Fellow"), "every line hidden: the name is the plain word");
  });

  test("with none, or none published, it draws nothing at all: no heading, no band, no spacing", async () => {
    assert.equal(await draw(), "");
    plant({ published: false });
    assert.equal(await draw(), "");
  });

  test("a hidden value planted on a testimonial is nowhere in the page", async () => {
    plant();
    const html = await draw();
    for (const secret of [
      "Mx Hidden Surname", "Hidden College", "Year 99", "Hidden Course, Hidden Term",
      "hidden-person-example", "hidden-site.example.org", "consent given in the car park", "2026-11-29",
      "wp5-planted-uid", "planted history line", "planted reason", "planted-id-1", "consent", "history",
    ]) {
      assert.ok(!html.includes(secret), `the page carries ${secret}`);
    }
  });
});

describe("the kept read", () => {
  test("an answer of none is kept, and a later publication shows within the minute's end, not before", async () => {
    assert.equal(await draw(), "");
    assert.equal(globalThis.__pastFellows.store.size, 1, "an empty answer is an answer");
    plant();
    assert.equal(await draw(), "", "kept: the second request did not ask");
  });

  test("a failed read draws no section, is not kept, and the next request asks again", async () => {
    const real = world.db;
    reset(termSeed());
    const broken = { collection: () => ({ where: () => ({ get: async () => Promise.reject(new Error("the database did not answer")) }), doc: () => ({ get: async () => Promise.reject(new Error("down")) }) }) };
    world.db = broken;
    assert.equal(await draw(), "");
    assert.equal(globalThis.__pastFellows.store.size, 0, "nothing was kept for a read that failed");
    assert.notEqual(world.db, real);
    // The database answers on the next request: the row is there at once.
    reset(termSeed());
    plant();
    assert.ok((await draw()).includes("From past fellows"));
    assert.equal(globalThis.__pastFellows.store.size, 1);
  });

  test("it is asked by course id, in the module that owns the read, with a throwing form", () => {
    const reader = source("src", "features", "testimonials", "fetchPublicTestimonials.ts");
    assert.match(reader, /export async function readPublishedTestimonialsOrThrow\(db: Firestore, courseId: string\)/);
    assert.match(reader, /return await readPublishedTestimonialsOrThrow\(db, courseId\);\s*\} catch \{\s*return \[\];/);
    const kept = source("src", "features", "courses", "perCourse", "keptReads.ts");
    assert.match(kept, /keptForAMinute\(\s*"testimonials",[\s\S]*readPublishedTestimonialsOrThrow\(db, courseId\)/);
  });
});

describe("where it is drawn", () => {
  test("after the cards and before the questions, on a course people apply to, and not on an invitation-only one", () => {
    const page = source("src", "features", "courses", "perCourse", "PerCoursePage.tsx");
    assert.match(page, /\{invited \? null : <PastFellows courseId=\{intake\.courseId\} \/>\}/);
    assert.ok(page.indexOf("styles.cards") < page.indexOf("<PastFellows"));
    assert.ok(page.indexOf("<PastFellows") < page.indexOf("page.faq.length > 0"));
  });

  test("the row is handed fields, never a document", () => {
    const row = source("src", "features", "courses", "perCourse", "PastFellows.tsx");
    assert.match(row, /<TestimonialDrift items=\{items\} \/>/);
    assert.match(row, /const items = found\.map\(/);
    assert.match(source("src", "features", "testimonials", "TestimonialDrift.tsx"), /^"use client";/);
  });

  test("the row's own list is in the markup", async () => {
    plant();
    assert.ok((await draw()).includes("<ul"));
  });
});
