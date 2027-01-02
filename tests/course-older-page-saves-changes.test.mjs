/**
 * THE OLDER COURSE PAGE SAVES ONLY WHAT ITS READER CHANGED.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The older course page (`/admin/courses/<course>`, `CourseEditor.tsx`) reads
 * the course once, writes its Course details client-direct (`updateCourse`),
 * and its kind and colour card through
 * `PUT /api/courses/[courseId]/kind-and-colour`. An intake's lead now saves
 * the tagline, the hours, the certificate line and the colour from Course
 * details (`PUT /api/courses/[courseId]/details`) while that page may stand
 * open, so a Save there that sent every field put such a change back, with
 * no word to either. So:
 *
 *  1. The details Save hands `updateCourse` only the fields whose form value
 *     differs from what the page loaded (`changedOnly`): with two people, the
 *     page opened before the other's save, the other's field survives; a
 *     field the page did change is written; nothing changed writes nothing;
 *     each field changed alone sends exactly itself. The page hands its Save
 *     to `changedOnly` and to nothing else, after its checks as before.
 *  2. The kind and colour card sends only the one its reader changed, and
 *     both when both changed: drawn and pressed by hand. It compares its
 *     picks with what it loaded or last saved, never with the course as the
 *     page reads it again: drawn again with a colour saved elsewhere (the
 *     card keeps its place through a reload), an untouched colour does not
 *     read changed and is not sent beside the kind. The route taking
 *     either alone, both, or neither (refused) is held in
 *     `tests/intakes-per-course-terms.test.mjs`.
 */
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const COURSE_ID = "a-made-up-course__c0urse01";
const PATH = `courses/${COURSE_ID}`;

/** The stored course, which the client stand-in's writes merge into as Firestore's `updateDoc` does. */
const store = { docs: new Map(), writes: [] };
globalThis.__olderPageSaves = store;

const client = createLoader({
  stubs: new Map([
    [
      "firebase/firestore",
      "const S = () => globalThis.__olderPageSaves;\n" +
        "export function doc(db, ...path) { return { path: path.join('/') }; }\n" +
        "export function collection(db, ...path) { return { path: path.join('/') }; }\n" +
        "export function serverTimestamp() { return '__now__'; }\n" +
        "export function deleteField() { return '__delete__'; }\n" +
        "export async function getDoc() { return { exists: () => false, data: () => undefined }; }\n" +
        "export async function setDoc(ref, data) { S().writes.push(['set', ref.path, data]); S().docs.set(ref.path, { ...data }); }\n" +
        "export async function updateDoc(ref, data) { S().writes.push(['update', ref.path, data]); S().docs.set(ref.path, { ...(S().docs.get(ref.path) ?? {}), ...data }); }",
    ],
    ["@/lib/firebase/client", "export function getClientDb() { return {}; }\nexport function getClientAuth() { return { currentUser: { uid: 'a-made-up-admin' } }; }"],
  ]),
});
const { updateCourse } = await client.loadTs(join("features", "courses", "courseMutations.ts"));
const { changedOnly, metaFromCourse } = await client.loadTs(join("features", "courses", "courseMeta.ts"));
const { normalizeCourse } = await client.loadTs(join("lib", "firestore", "courses.ts"));

/** A course as stored, made up. */
function storedCourse() {
  return {
    title: "A made-up course",
    tagline: "A made-up tagline as the page read it",
    track: "general",
    level: "",
    estimatedWeeklyHours: 3,
    dayBeforeDueTime: null,
    credit: "A made-up line as the page read it",
    summaryBlocks: [],
    status: "draft",
  };
}

/** What the page's Save writes for each field of its form, once its checks have passed (as `handleSave` builds it). */
function writtenOf(meta) {
  const hours = meta.weeklyHours.trim() ? Math.round(Number(meta.weeklyHours)) : null;
  return {
    title: meta.title.trim(),
    tagline: meta.tagline.trim(),
    track: meta.track,
    level: meta.level,
    estimatedWeeklyHours: hours,
    dayBeforeDueTime: meta.dayBeforeDueTime === "" ? null : meta.dayBeforeDueTime,
    credit: meta.credit.trim(),
    summaryBlocks: meta.summaryBlocks,
  };
}

/** The page opened on the stored course: its form's baseline, as the page reads it. */
const opened = () => metaFromCourse(normalizeCourse(COURSE_ID, store.docs.get(PATH)));

/** The page's Save of `meta` over `base`, through the real client writer. */
const pageSaves = (meta, base) => updateCourse(COURSE_ID, changedOnly(meta, base, writtenOf(meta)));

function fresh() {
  store.docs = new Map([[PATH, storedCourse()]]);
  store.writes = [];
}

describe("1. the older page's Course details save sends only what its reader changed", () => {
  test("two people, the page opened before the other's save: the other's tagline, hours and line survive the page's save", async () => {
    fresh();
    const base = opened();
    // The intake's lead saves from Course details after the page was opened (the details route's own write is
    // held by its own suite; here, what it leaves on the course).
    const leads = { tagline: "A made-up tagline the lead saved", estimatedWeeklyHours: 5, credit: "A made-up line the lead saved" };
    store.docs.set(PATH, { ...store.docs.get(PATH), ...leads });
    // The page's reader, who changed only the level, saves.
    await pageSaves({ ...base, level: "A made-up level" }, base);
    const after = store.docs.get(PATH);
    assert.deepEqual([after.tagline, after.estimatedWeeklyHours, after.credit], [leads.tagline, leads.estimatedWeeklyHours, leads.credit], "the lead's three fields are kept");
    assert.equal(after.level, "A made-up level", "the field the page changed is written");
    assert.deepEqual(
      store.writes.map(([kind, path, data]) => [kind, path, Object.keys(data).sort()]),
      [["update", PATH, ["level", "updatedAt"]]],
      "one write, of that field alone",
    );
  });

  test("a field the page did change is written, as the Save writes it, even over the other's save", async () => {
    fresh();
    const base = opened();
    store.docs.set(PATH, { ...store.docs.get(PATH), tagline: "A made-up tagline the lead saved" });
    await pageSaves({ ...base, tagline: "  A made-up tagline the page's reader typed  ", weeklyHours: "4.4" }, base);
    const after = store.docs.get(PATH);
    assert.equal(after.tagline, "A made-up tagline the page's reader typed", "trimmed, as before");
    assert.equal(after.estimatedWeeklyHours, 4, "rounded, as before");
    assert.equal(after.credit, storedCourse().credit, "the line the reader did not change is not sent");
    assert.deepEqual(Object.keys(store.writes[0][2]).sort(), ["estimatedWeeklyHours", "tagline", "updatedAt"]);
  });

  test("nothing changed writes nothing", async () => {
    fresh();
    const base = opened();
    assert.deepEqual(changedOnly(base, base, writtenOf(base)), {});
    await pageSaves(base, base);
    assert.deepEqual(store.writes, []);
    assert.deepEqual(store.docs.get(PATH), storedCourse());
  });

  test("each field changed alone sends exactly that field", () => {
    fresh();
    const base = opened();
    const changes = [
      [{ title: "A made-up course, renamed" }, ["title"]],
      [{ tagline: "Another made-up tagline" }, ["tagline"]],
      [{ track: "technical" }, ["track"]],
      [{ level: "A made-up level" }, ["level"]],
      [{ weeklyHours: "6" }, ["estimatedWeeklyHours"]],
      [{ dayBeforeDueTime: "12:00" }, ["dayBeforeDueTime"]],
      [{ credit: "Another made-up line" }, ["credit"]],
      [{ summaryBlocks: [{ id: "b1", type: "richText", html: "<p>Made-up words.</p>" }] }, ["summaryBlocks"]],
    ];
    for (const [change, sent] of changes) {
      const meta = { ...base, ...change };
      assert.deepEqual(Object.keys(changedOnly(meta, base, writtenOf(meta))), sent, JSON.stringify(change));
    }
    // A field cleared is a change: the hours left blank are sent as none.
    assert.deepEqual(changedOnly({ ...base, weeklyHours: "" }, base, writtenOf({ ...base, weeklyHours: "" })), { estimatedWeeklyHours: null });
  });

  test("the page checks its form as before and hands its Save to changedOnly, and nothing else", () => {
    const code = readFileSync(join(SRC, "features", "courses", "CourseEditor.tsx"), "utf8");
    const save = code.slice(code.indexOf("async function handleSave()"), code.indexOf("async function handlePublish()"));
    assert.ok(save.length > 0, "the Save is not found");
    assert.equal([...code.matchAll(/\bupdateCourse\(/g)].length, 1, "one call of the client writer on the page");
    assert.match(save, /await updateCourse\(\s*courseId,\s*changedOnly\(meta, base, \{/);
    // The checks, in their order, before the write.
    const checks = ['setMetaError("A course needs a title.")', 'setMetaError("Weekly hours must be a positive number (or left blank).")', "setMetaError(\"Give the time written work is due", "setMetaError(tooLong)", "await updateCourse("];
    const at = checks.map((words) => save.indexOf(words));
    assert.ok(at.every((place) => place >= 0), JSON.stringify(at));
    assert.deepEqual([...at].sort((a, b) => a - b), at, "the checks come in their order, before the write");
  });
});

// ---------------------------------------------------------------------------
// 2. The kind and colour card
// ---------------------------------------------------------------------------

describe("2. the kind and colour card sends only the one its reader changed", () => {
  const HAND = "__olderPageSavesHand";
  const sent = [];
  globalThis.__olderPageSavesCard = { sent, h: createElement };
  const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
  const hand = createLoader({
    stubs: new Map([
      ["react", stubSource(HAND)],
      ["./intakeMutations", "export async function saveKindAndColour(courseId, body) { globalThis.__olderPageSavesCard.sent.push([courseId, body]); return body; }"],
      [
        "@/components/ui/ResponsiveSelect",
        "export default function ResponsiveSelect(p) { return globalThis.__olderPageSavesCard.h('select', { id: p.id, value: p.value, 'data-pick': p.onChange, disabled: p.disabled }); }",
      ],
      ["@/components/ui/Hydrated", "export function HydratedUiButton(p) { return globalThis.__olderPageSavesCard.h('button', { onClick: p.onClick, disabled: p.disabled }, p.children); }"],
      ["./adminCourses.module.css", CLASS_NAMES],
      ["./courseAdmin.module.css", CLASS_NAMES],
      ["./Card.module.css", CLASS_NAMES],
      ["./Input.module.css", CLASS_NAMES],
    ]),
  });

  async function drawCard(kind, colour) {
    const { default: KindAndColourCard } = await hand.loadTs(join("features", "courses", "KindAndColourCard.tsx"));
    const r = makeHandRenderer(HAND);
    // The course as the page last read it. The card is drawn inside a host, as the page draws it, so drawing it again
    // with the course read again keeps its place and its state, as a reload of the page's one-shot list does.
    const course = { kind, colour };
    const Host = () => createElement(KindAndColourCard, { courseId: COURSE_ID, kind: course.kind, colour: course.colour, onSaved: () => {} });
    await r.mount(createElement(Host));
    const pick = async (id, value) => {
      r.elements().find((el) => el.type === "select" && el.props.id === id).props["data-pick"](value);
      await r.settle();
    };
    const button = () => r.elements().find((el) => el.type === "button");
    const save = async () => {
      await button().props.onClick();
      await r.settle();
    };
    /** The page reads the course again (after its own save, or any other), and draws the card with it. */
    const reload = async (stored) => {
      Object.assign(course, stored);
      await r.settle();
    };
    const shown = (id) => r.elements().find((el) => el.type === "select" && el.props.id === id).props.value;
    return { pick, save, reload, button, shown, text: () => r.text() };
  }

  test("a colour changed alone is sent alone, so a kind saved elsewhere is not put back", async () => {
    sent.length = 0;
    const card = await drawCard("fellowship", "alignment");
    await card.pick("course-colour", "agi-strategy");
    await card.save();
    assert.deepEqual(sent, [[COURSE_ID, { colour: "agi-strategy" }]]);
  });

  test("a kind changed alone is sent alone, and none is sent as none", async () => {
    sent.length = 0;
    const card = await drawCard("fellowship", "alignment");
    await card.pick("course-kind", "");
    await card.save();
    assert.deepEqual(sent, [[COURSE_ID, { kind: null }]]);
  });

  test("both changed are sent together, as before", async () => {
    sent.length = 0;
    const card = await drawCard(null, null);
    await card.pick("course-kind", "incubator");
    await card.pick("course-colour", "alignment");
    await card.save();
    assert.deepEqual(sent, [[COURSE_ID, { kind: "incubator", colour: "alignment" }]]);
  });

  test("after a reload brings a colour saved elsewhere, an untouched colour is not changed and is not sent: only the kind changed is", async () => {
    sent.length = 0;
    const card = await drawCard("fellowship", "alignment");
    // The intake's lead saves another colour from Course details, and the page reads the course again.
    await card.reload({ colour: "agi-strategy" });
    assert.equal(card.button().props.disabled, true, "a colour nobody here touched reads as changed");
    await card.pick("course-kind", "incubator");
    await card.save();
    assert.deepEqual(sent, [[COURSE_ID, { kind: "incubator" }]], "the colour the card loaded went with the kind");
    // The save's own reload: nothing reads changed, Saved shows, and nothing more can be sent.
    await card.reload({ kind: "incubator" });
    assert.equal(card.button().props.disabled, true);
    assert.match(card.text(), /\bSaved\b/);
    // A colour the reader does pick after all that is sent, alone, and the card compares with it from then on.
    await card.pick("course-colour", "governance-macrostrategy");
    assert.equal(card.shown("course-colour"), "governance-macrostrategy");
    await card.save();
    await card.reload({ colour: "governance-macrostrategy" });
    assert.equal(card.button().props.disabled, true);
    assert.deepEqual(sent, [
      [COURSE_ID, { kind: "incubator" }],
      [COURSE_ID, { colour: "governance-macrostrategy" }],
    ]);
  });
});
