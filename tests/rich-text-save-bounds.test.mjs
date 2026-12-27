/**
 * A save with a part longer than the site draws is refused, with a line that
 * says which part and by how much, and nothing is written.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * `cleanRichText` draws nothing for a rich text block over its bounds (its
 * length as written and once cleaned, the elements it holds open at once, its
 * images). So the editors and routes that write rich text ask first
 * (`src/lib/html/richTextSave.ts`), and this suite runs them:
 *
 *  1. THE QUESTION, pure: what it answers at the cap, one over, once cleaned,
 *     too deep and with too many images, on each list and on both; the three
 *     lines, word for word; the place of the part in its list.
 *  2. THE WRITERS IN THE BROWSER, with the browser SDK recorded: an event's
 *     description, a newsletter, a course's Introduction, a run's start-here
 *     blocks, a week's guide, a worksheet and a copy of one.
 *  2b. THE EMAIL DESIGNS SEEDED FROM THE CODE, asked as an email draws them.
 *  3. THE ROUTES, against a store: a published event's description; on the
 *     term's world (`tests/lib/weeksTabWorld.mjs`), a course page's pitch, a
 *     group's own week, a group's copy made by a fork and by a paste, a run's
 *     weeks copied from another run, saved as a template, and copied back
 *     from one, both into the run's empty weeks and over all of them.
 *
 * For each: a part one character over is refused with the line (its number
 * pinned) and nothing is written; a part exactly at the cap is saved; a part
 * nested one too deep is refused; an ordinary save is written as before. The
 * circulation of a worksheet is held in `tests/worksheet-routes.test.mjs`,
 * on its own store. That every writer asks at all is held by
 * `tests/rich-text-writers.test.mjs`.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLoader } from "./lib/tsLoader.mjs";
import { makeDb } from "./lib/applicationsStore.mjs";
import { B, COURSE, NOW, PERSONAS, RUN, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const H = "globalThis.__richTextSave";
globalThis.__richTextSave = { writes: [], db: null, actor: null };

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    // The browser SDK: every write recorded where it would have gone.
    [
      "firebase/firestore",
      "export function doc(db, ...segments) { return { path: segments.join('/') }; }\n" +
        "export function collection(db, ...segments) { return { path: segments.join('/') }; }\n" +
        `export async function setDoc(ref, data) { ${H}.writes.push({ op: 'set', path: ref.path, data }); }\n` +
        `export async function updateDoc(ref, data) { ${H}.writes.push({ op: 'update', path: ref.path, data }); }\n` +
        `export async function addDoc(ref, data) { ${H}.writes.push({ op: 'add', path: ref.path, data }); return { id: 'new' }; }\n` +
        `export async function deleteDoc(ref) { ${H}.writes.push({ op: 'delete', path: ref.path }); }\n` +
        "export async function getDocs() { return { docs: [], empty: true, size: 0 }; }\n" +
        "export async function getDoc(ref) { return { exists: () => false, data: () => undefined, id: ref.path.split('/').pop() }; }\n" +
        "export function query() { return {}; }\nexport function where() { return {}; }\n" +
        "export function writeBatch() { return { set() {}, update() {}, delete() {}, async commit() {} }; }\n" +
        "export function serverTimestamp() { return 'serverTimestamp()'; }\n" +
        "export function deleteField() { return 'deleteField()'; }\n" +
        "export class Timestamp { static fromDate(d) { return d; } }",
    ],
    [
      "@/lib/firebase/client",
      "export function getClientDb() { return { browser: true }; }\n" +
        "export function getClientAuth() { return { currentUser: { uid: 'author-1' } }; }",
    ],
    // The server, for the published event's route.
    [
      "next/server",
      "export const NextResponse = { json(body, init) { return { status: (init && init.status) || 200, body }; } };",
    ],
    [
      "firebase-admin/firestore",
      "export const FieldValue = { serverTimestamp: () => ({ __sentinel: 'now' }), delete: () => ({ __sentinel: 'delete' }) };\n" +
        "export class Timestamp { static fromDate(d) { return d; } }",
    ],
    ["@/lib/firebase/admin", `export function getAdminDb() { return ${H}.db; }`],
    ["@/lib/firebase/session", `export async function getCurrentUser() { return ${H}.actor; }`],
    ["@/lib/firebase/impersonation", "export async function assertNotImpersonating() { return null; }"],
  ]),
});

const { RICH_TEXT_BOUNDS, cleanRichText, richTextProblem } = await loadTs(join("lib", "html", "cleanRichText.ts"));
const save = await loadTs(join("lib", "html", "richTextSave.ts"));
const events = await loadTs(join("features", "events", "eventMutations.ts"));
const drafts = await loadTs(join("features", "newsletter", "draftMutations.ts"));
const courses = await loadTs(join("features", "courses", "courseMutations.ts"));
const worksheets = await loadTs(join("features", "worksheets", "worksheetMutations.ts"));
const updateRoute = await loadTs(join("app", "api", "events", "[id]", "update", "route.ts"));

const CAP = RICH_TEXT_BOUNDS.characters;
const OPEN = RICH_TEXT_BOUNDS.open;

/** A paragraph `length` characters long, as written. */
const ofLength = (length) => `<p>${"a".repeat(length - 7)}</p>`;
/** Quotes nested `depth` deep around a word. */
const nested = (depth) => `${"<blockquote>".repeat(depth)}word${"</blockquote>".repeat(depth)}`;
const text = (id, html) => ({ id, type: "richText", html });
const heading = (id) => ({ id, type: "heading", level: 2, text: "A heading" });

const tooLongBy = (part, n) => `${part} is too long by ${n === 1 ? "1 character" : `${n.toLocaleString("en-GB")} characters`}. Shorten it, or split it into two parts.`;
const tooDeep = (part) => `${part} has lists or quotes nested too deeply to save. Flatten it.`;

// ---------------------------------------------------------------------------
// 1. The question
// ---------------------------------------------------------------------------

describe("1. the question: would the cleaner draw this block, and if not why", () => {
  test("a block exactly at the cap is drawn; one character over is too long by one", () => {
    for (const list of ["web", "email"]) {
      assert.equal(ofLength(CAP).length, CAP);
      assert.equal(richTextProblem(ofLength(CAP), list), null, list);
      assert.equal(cleanRichText(ofLength(CAP), list), ofLength(CAP), list);
      assert.deepEqual(richTextProblem(ofLength(CAP + 1), list), { kind: "too-long", over: 1 }, list);
      assert.deepEqual(richTextProblem(ofLength(CAP + 1234), list), { kind: "too-long", over: 1234 }, list);
    }
  });

  test("a block under the cap as written and over it once cleaned is too long, by its cleaned form", () => {
    // Every `&` is written back as `&amp;`.
    const html = `<p>${"&".repeat(CAP - 10)}</p>`;
    assert.ok(html.length < CAP);
    const cleaned = (CAP - 10) * 5 + 7;
    for (const list of ["web", "email"]) {
      assert.deepEqual(richTextProblem(html, list), { kind: "too-long", over: cleaned - CAP }, list);
      assert.equal(cleanRichText(html, list), "", list);
    }
  });

  test("a block nested one too deep is too deep; one nested as deep as a block may be is drawn", () => {
    for (const list of ["web", "email"]) {
      assert.equal(richTextProblem(nested(OPEN), list), null, list);
      assert.deepEqual(richTextProblem(nested(OPEN + 1), list), { kind: "too-deep" }, list);
    }
  });

  test("a block with one picture too many holds too many; one with as many as a block may is drawn", () => {
    const pictures = (n) => `<p>Look.</p>${'<img src="https://example.org/a.png" alt="">'.repeat(n)}`;
    for (const list of ["web", "email"]) {
      assert.equal(richTextProblem(pictures(RICH_TEXT_BOUNDS.images), list), null, list);
      assert.deepEqual(richTextProblem(pictures(RICH_TEXT_BOUNDS.images + 1), list), { kind: "too-many-images" }, list);
    }
  });

  test("asked of both lists, the answer is the one further over", () => {
    // A styled paragraph keeps its style in an email and loses it on a page, so
    // the same block is longer once cleaned for an email.
    const styled = `<p style="color:#71717a">${"a".repeat(CAP - 40)}</p>`;
    const web = richTextProblem(styled, "web");
    const email = richTextProblem(styled, "email");
    assert.equal(web, null);
    assert.equal(email, null);
    const over = `<p style="color:#71717a">${"&".repeat(20_000)}</p>`;
    const both = richTextProblem(over, ["web", "email"]);
    assert.equal(both.kind, "too-long");
    assert.equal(both.over, Math.max(richTextProblem(over, "web").over, richTextProblem(over, "email").over));
    assert.ok(richTextProblem(over, "email").over > richTextProblem(over, "web").over);
  });

  test("an empty block, and one the cleaner empties for what it holds, are drawn (as nothing)", () => {
    for (const html of ["", "<script>x</script>", "<p></p>"]) assert.equal(richTextProblem(html, "web"), null, html);
  });

  test("the question and the cleaner never disagree: every block it calls a problem draws nothing", () => {
    const shapes = [ofLength(CAP + 1), nested(OPEN + 1), `<p>${"&".repeat(CAP - 10)}</p>`, `${"<ul><li>".repeat(60)}x`, `<p>${"<".repeat(CAP)}</p>`];
    for (const html of shapes) {
      for (const list of ["web", "email"]) {
        assert.notEqual(richTextProblem(html, list), null, `${html.slice(0, 20)} ${list}`);
        assert.equal(cleanRichText(html, list), "", `${html.slice(0, 20)} ${list}`);
      }
    }
  });

  test("the lines, word for word, with the count's thousands marked and one character said once", () => {
    assert.equal(save.richTextProblemLine("Text block 2", { kind: "too-long", over: 1 }), "Text block 2 is too long by 1 character. Shorten it, or split it into two parts.");
    assert.equal(save.richTextProblemLine("Text block 2", { kind: "too-long", over: 12 }), "Text block 2 is too long by 12 characters. Shorten it, or split it into two parts.");
    assert.equal(save.richTextProblemLine("Text block 2", { kind: "too-long", over: 23_456 }), "Text block 2 is too long by 23,456 characters. Shorten it, or split it into two parts.");
    assert.equal(save.richTextProblemLine("Text block 2", { kind: "too-deep" }), "Text block 2 has lists or quotes nested too deeply to save. Flatten it.");
    assert.equal(save.richTextProblemLine("Text block 2", { kind: "too-many-images" }), "Text block 2 holds too many pictures to save. Split it into two parts.");
  });

  test("the first part that fails, counted among the rich text blocks from one, as its author counts them", () => {
    const blocks = [heading("h"), text("a", "<p>Fine.</p>"), { id: "i", type: "image", url: "https://example.org/a.png", alt: "" }, text("b", ofLength(CAP + 5)), text("c", nested(OPEN + 1))];
    assert.deepEqual(save.firstRichTextProblem(blocks, "web"), { index: 3, textBlock: 2, problem: { kind: "too-long", over: 5 } });
    assert.equal(save.richTextSaveRefusal(blocks, "web"), tooLongBy("Text block 2", 5));
    assert.equal(save.richTextSaveRefusal(blocks, "web", (found) => `Part ${found.index + 1}`), tooLongBy("Part 4", 5));
    assert.equal(save.firstRichTextProblem([heading("h"), text("a", "<p>Fine.</p>")], "web"), null);
    assert.equal(save.richTextSaveRefusal([], ["web", "email"]), null);
    // A block that is not rich text, or has no text to read, is passed over.
    assert.equal(save.firstRichTextProblem([{ type: "richText" }, { type: "richText", html: 7 }, null, "x"], "web"), null);
  });
});

// ---------------------------------------------------------------------------
// 2. The writers in the browser
// ---------------------------------------------------------------------------

/** Run a client-direct save: what it threw, and what it wrote. */
async function browserSave(run) {
  globalThis.__richTextSave.writes = [];
  try {
    await run();
    return { refused: null, writes: globalThis.__richTextSave.writes };
  } catch (err) {
    return { refused: err.message, writes: globalThis.__richTextSave.writes };
  }
}

/**
 * Each client-direct writer of rich text, with how a list of blocks is handed
 * to it, where it lands, and how it names the `k`th rich text block in it.
 */
const BROWSER_WRITERS = [
  {
    name: "an event's description (updateEvent)",
    save: (blocks) => events.updateEvent("ev1", { blocks }),
    stored: (write) => write.data.blocks,
  },
  {
    name: "a newsletter (updateDraft)",
    save: (blocks) => drafts.updateDraft("nd1", { blocks }),
    stored: (write) => write.data.blocks,
  },
  {
    name: "a course's Introduction (updateCourse)",
    save: (blocks) => courses.updateCourse("course1", { summaryBlocks: blocks }),
    stored: (write) => write.data.summaryBlocks,
  },
  {
    name: "a run's start-here blocks (updateRun)",
    save: (blocks) => courses.updateRun("run1", { startHereBlocks: blocks }),
    stored: (write) => write.data.startHereBlocks,
  },
  {
    name: "a week's guide (saveWeek)",
    save: (blocks) => courses.saveWeek("run1", "w01", { guideBlocks: blocks }),
    stored: (write) => write.data.guideBlocks,
  },
  {
    name: "a worksheet's question (updateWorksheet)",
    save: (blocks) => worksheets.updateWorksheet("ws1", { items: [{ kind: "question", id: "q1", type: "longText", title: "Why", body: blocks, required: false }] }),
    stored: (write) => write.data.items[0].body,
    part: (k) => `Text block ${k} of Why`,
  },
  {
    name: "a copy of a worksheet (duplicateWorksheet)",
    save: (blocks) =>
      worksheets.duplicateWorksheet({
        id: "ws1",
        title: "Term plan",
        description: "",
        folderId: null,
        authorUid: "author-1",
        private: false,
        items: [{ kind: "section", id: "s1", heading: "Before you start", body: blocks }],
        defaultReviewConfig: null,
      }),
    stored: (write) => write.data.items[0].body,
    part: (k) => `Text block ${k} of Before you start`,
  },
];

/** How a writer names the `k`th rich text block it is handed. */
const partOf = (writer, k) => (writer.part ? writer.part(k) : `Text block ${k}`);

describe("2. a save from the browser with a part longer than the site draws is refused, and nothing is written", () => {
  for (const writer of BROWSER_WRITERS) {
    test(`${writer.name}: one character over is refused with the line, and nothing is written`, async () => {
      const { refused, writes } = await browserSave(() => writer.save([text("a", "<p>Fine.</p>"), heading("h"), text("b", ofLength(CAP + 1))]));
      assert.equal(refused, tooLongBy(partOf(writer, 2), 1));
      assert.deepEqual(writes, []);
    });

    test(`${writer.name}: a part exactly at the cap is saved`, async () => {
      const { refused, writes } = await browserSave(() => writer.save([text("a", ofLength(CAP))]));
      assert.equal(refused, null);
      assert.equal(writes.length, 1);
      assert.equal(writer.stored(writes[0])[0].html, ofLength(CAP));
    });

    test(`${writer.name}: a part nested one too deep is refused, and nothing is written`, async () => {
      const { refused, writes } = await browserSave(() => writer.save([text("a", nested(OPEN + 1))]));
      assert.equal(refused, tooDeep(partOf(writer, 1)));
      assert.deepEqual(writes, []);
    });

    test(`${writer.name}: an ordinary save is written as before`, async () => {
      const blocks = [text("a", '<p>Read <a target="_blank" rel="noopener noreferrer" href="https://example.org/">the plan</a>.</p>'), text("b", "<ul><li><p>One</p></li></ul>")];
      const { refused, writes } = await browserSave(() => writer.save(blocks));
      assert.equal(refused, null);
      assert.equal(writes.length, 1);
      assert.deepEqual(writer.stored(writes[0]), blocks);
    });
  }

  test("a worksheet names the part by its item, as the editor's row does, counting the blocks within that item", async () => {
    const items = [
      { kind: "section", id: "s1", heading: "Before you start", body: [text("a", "<p>One.</p>")] },
      { kind: "pageBreak", id: "p1" },
      { kind: "question", id: "q1", type: "longText", title: "  Why  ", body: [heading("h"), text("b", "<p>Two.</p>"), text("c", nested(OPEN + 1))], required: false },
    ];
    const { refused, writes } = await browserSave(() => worksheets.updateWorksheet("ws1", { items }));
    assert.equal(refused, tooDeep("Text block 2 of Why"));
    assert.deepEqual(writes, []);
  });

  test("a question with no title and a section with no heading are named as the editor's row names them", async () => {
    const untitledQuestion = [{ kind: "question", id: "q1", type: "longText", title: " ", body: [text("a", ofLength(CAP + 3))], required: false }];
    const untitledSection = [{ kind: "section", id: "s1", heading: "", body: [text("a", "<p>One.</p>"), text("b", nested(OPEN + 1))] }];
    assert.equal((await browserSave(() => worksheets.updateWorksheet("ws1", { items: untitledQuestion }))).refused, tooLongBy("Text block 1 of Untitled question", 3));
    assert.equal((await browserSave(() => worksheets.updateWorksheet("ws1", { items: untitledSection }))).refused, tooDeep("Text block 2 of Untitled section"));
    // The words are the editor's own.
    const editor = readFileSync(join(REPO_ROOT, "src", "features", "worksheets", "editor", "WorksheetEditor.tsx"), "utf8");
    assert.match(editor, /\? "Untitled question"\s*:/);
    assert.match(editor, /\? "Untitled section"\s*:/);
  });

  test("a newsletter is asked as an email draws it: a style kept in an email counts", async () => {
    // Every `&` is written back as `&amp;`. Cleaned for a page, which keeps no
    // style, this is just under the cap; cleaned for an email, which keeps
    // this one, it is 19 over.
    const styled = `<p style="color:#71717a">${"&".repeat((CAP - 10) / 5)}</p>`;
    assert.equal(richTextProblem(styled, "web"), null);
    assert.deepEqual(richTextProblem(styled, "email"), { kind: "too-long", over: 19 });
    const { refused, writes } = await browserSave(() => drafts.updateDraft("nd1", { blocks: [text("a", styled)] }));
    assert.equal(refused, tooLongBy("Text block 1", 19));
    assert.deepEqual(writes, []);
  });

  test("a save that does not carry blocks is not asked", async () => {
    const { refused, writes } = await browserSave(() => events.updateEvent("ev1", { title: "Reading group" }));
    assert.equal(refused, null);
    assert.equal(writes.length, 1);
  });
});

// ---------------------------------------------------------------------------
// 2b. The email designs seeded from the code
// ---------------------------------------------------------------------------

const applicationEmails = await loadTs(join("lib", "firestore", "applicationEmails.ts"));
const courseEmails = await loadTs(join("lib", "firestore", "courseEmails.ts"));

/** The seeder, with the designs in the code set by each test. */
const { loadTs: loadSeeder } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["firebase-admin/firestore", "export const FieldValue = { serverTimestamp: () => 'serverTimestamp()' };"],
    [
      "@/lib/firestore/applicationEmails",
      'export const TEMPLATE_IDS = ["first", "second"];\n' +
        'export const TEMPLATE_TRIGGER = { first: "submitted", second: "approved" };\n' +
        `export const templateDefaults = new Proxy({}, { get: (_, id) => ${H}.designs[id] });`,
    ],
  ]),
});
const { ensureTemplatesSeeded } = await loadSeeder(join("features", "admin", "emailDesigns", "seedTemplates.ts"));

/** A store holding no designs yet, whose batch keeps what it would write until it is committed. */
function emptyDesignStore() {
  const pending = [];
  const written = [];
  return {
    written,
    collection: () => ({ get: async () => ({ docs: [] }), doc: (id) => ({ id }) }),
    batch: () => ({
      set: (ref, data) => pending.push({ id: ref.id, blocks: data.blocks }),
      commit: async () => written.push(...pending),
    }),
  };
}

/** Two designs, the second holding `blocks`. */
const designs = (blocks) => ({
  first: { label: "First design", subject: "A subject", blocks: [text("a", "<p>Fine.</p>")], recipients: "both" },
  second: { label: "Second design", subject: "A subject", blocks, recipients: "both" },
});

describe("2b. an email design seeded from the code is asked as an email draws it", () => {
  test("every design in the code, for application and course emails, is drawn in full", () => {
    const all = [...Object.values(applicationEmails.templateDefaults), ...Object.values(courseEmails.courseTemplateDefaults)];
    assert.ok(all.length > 5);
    for (const design of all) assert.equal(save.richTextSaveRefusal(design.blocks, "email"), null, design.label);
  });

  test("a design with a part one character over is not seeded, nor is any other, and the line names it", async () => {
    globalThis.__richTextSave.designs = designs([text("a", "<p>Fine.</p>"), text("b", ofLength(CAP + 1))]);
    const store = emptyDesignStore();
    await assert.rejects(ensureTemplatesSeeded(store), { message: `Second design: ${tooLongBy("Text block 2", 1)}` });
    assert.deepEqual(store.written, []);
  });

  test("designs inside the bounds are seeded as written", async () => {
    globalThis.__richTextSave.designs = designs([text("b", ofLength(CAP))]);
    const store = emptyDesignStore();
    await ensureTemplatesSeeded(store);
    assert.deepEqual(store.written.map(({ id, blocks }) => [id, blocks.at(-1).html]), [
      ["first", "<p>Fine.</p>"],
      ["second", ofLength(CAP)],
    ]);
  });
});

// ---------------------------------------------------------------------------
// 3. The routes
// ---------------------------------------------------------------------------

describe("3a. a published event's description, through its route", () => {
  const APPROVER = { uid: "approver-1", role: "member", permissions: { approveEvent: true } };
  const EVENT = { title: "Reading group", status: "published", visibility: "public", location: "Room 1", blocks: [text("old", "<p>As it was.</p>")], signupForm: [] };
  const post = async (blocks) => {
    globalThis.__richTextSave.db = makeDb({ "events/ev1": EVENT });
    globalThis.__richTextSave.actor = APPROVER;
    const body = { title: "Reading group", startAt: "2026-12-01T18:00:00.000Z", location: "Room 1", visibility: "public", blocks, signupForm: [] };
    const answer = await updateRoute.POST({ json: async () => body }, { params: Promise.resolve({ id: "ev1" }) });
    return { ...answer, stored: globalThis.__richTextSave.db.read("events/ev1") };
  };

  test("one character over is refused with 400 and the line, and nothing is written", async () => {
    const answer = await post([text("a", "<p>Fine.</p>"), text("b", ofLength(CAP + 1))]);
    assert.deepEqual([answer.status, answer.body], [400, { error: tooLongBy("Text block 2", 1) }]);
    assert.deepEqual(answer.stored, EVENT);
  });

  test("a part nested one too deep is refused, and nothing is written", async () => {
    const answer = await post([text("a", nested(OPEN + 1))]);
    assert.deepEqual([answer.status, answer.body], [400, { error: tooDeep("Text block 1") }]);
    assert.deepEqual(answer.stored, EVENT);
  });

  test("a part exactly at the cap is saved, and an ordinary save as before", async () => {
    for (const blocks of [[text("a", ofLength(CAP))], [heading("h"), text("a", "<p>New words.</p>")]]) {
      const answer = await post(blocks);
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(answer.stored.blocks, blocks);
    }
  });
});

mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__richTextSaveWeeks");
const { world, call, courseRoute } = w;
const pageRoute = await courseRoute("[courseId]", "page");
const groupWeekRoute = await courseRoute("groups", "[groupId]", "weeks", "[weekId]");
const forkRoute = await courseRoute("groups", "[groupId]", "weeks", "[weekId]", "fork");
const groupBlocksRoute = await courseRoute("groups", "[groupId]", "weeks", "[weekId]", "blocks");
const cloneRoute = await courseRoute("runs", "[runId]", "clone-weeks");
const templatesRoute = await courseRoute("[courseId]", "templates");
const applyRoute = await courseRoute("runs", "[runId]", "apply-template");

const TEMPLATE = "a-reading-course-six-weeks__tpl00009";
/** Who calls the routes: the world's admin, and the lead of the programme that names the run. */
const [ADMIN] = PERSONAS.find(([, who]) => who === "an admin");
const [LEAD] = PERSONAS.find(([, who]) => who === "the lead of the programme that names the run");
const runWeek = (runId, n) => `courseRuns/${runId}/weeks/w0${n}`;
const groupWeek = (n) => `courseGroups/${B}/weeks/w0${n}`;
const everything = () => JSON.stringify(world.db.paths().sort().map((path) => [path, world.db.read(path)]));
const said = (answer) => [answer.status, answer.body?.error ?? null];
const inWeek = (part, n) => `${part} of week ${n}`;

/** A week's page holding nothing but its number and the guide given. */
const weekWithGuide = (n, guideBlocks) => ({
  weekNumber: n,
  title: `Week ${n}`,
  summary: "",
  guideBlocks,
  materials: [],
  exercises: [],
  checklist: [],
  questions: [],
  estimatedMinutes: null,
  published: true,
});

/** A saved template of the course whose week 6 holds the guide given. */
function seedTemplate(guideBlocks) {
  world.db.seed(`courseTemplates/${TEMPLATE}`, {
    courseId: COURSE.agi,
    courseTitle: "A reading course",
    label: "A reading course, six weeks",
    sourceRunId: RUN.agiSpring,
    sourceGroupId: null,
    savedAt: new Date("2026-10-19T10:00:00Z"),
    savedByUid: "template-saver",
    savedByName: "Template saver",
    weekCount: 1,
    retrospective: null,
  });
  world.db.seed(`courseTemplates/${TEMPLATE}/weeks/w06`, weekWithGuide(6, guideBlocks));
}

/**
 * Every route that writes a week's guide, as somebody it admits: what it is
 * handed, how it is made to write `guide` (seeding what it copies, when it is
 * a copy), and where the guide lands.
 */
const WEEK_ROUTES = [
  {
    name: "a group's own week, changed (PATCH)",
    part: (k) => `Text block ${k}`,
    // The group's copy is there before the change, with an empty guide.
    before: [],
    async ask(guide) {
      world.db.seed(groupWeek(3), { ...weekWithGuide(3, []), forkedAt: NOW, forkedByUid: ADMIN });
      return call(ADMIN, groupWeekRoute.PATCH, { groupId: B, weekId: "w03" }, { body: { guideBlocks: guide }, course: true });
    },
    stored: () => world.db.read(groupWeek(3))?.guideBlocks,
  },
  {
    name: "a group's own copy of a run's week, made by a fork",
    part: (k) => inWeek(`Text block ${k}`, 3),
    async ask(guide) {
      world.db.poke(runWeek(RUN.agi, 3), { guideBlocks: guide });
      return call(ADMIN, forkRoute.POST, { groupId: B, weekId: "w03" }, { course: true });
    },
    stored: () => world.db.read(groupWeek(3))?.guideBlocks,
  },
  {
    name: "a group's first copy of a run's week, made by a paste",
    part: (k) => inWeek(`Text block ${k}`, 3),
    async ask(guide) {
      world.db.poke(runWeek(RUN.agi, 3), { guideBlocks: guide });
      const copied = await call(LEAD, groupBlocksRoute.GET, { groupId: B, weekId: "w03" }, { course: true });
      assert.equal(copied.status, 200, JSON.stringify(copied.body));
      return call(LEAD, groupBlocksRoute.PUT, { groupId: B, weekId: "w03" }, { body: { markdown: copied.body.markdown }, course: true });
    },
    stored: () => world.db.read(groupWeek(3))?.guideBlocks,
  },
  {
    name: "a run's weeks copied from another run",
    part: (k) => inWeek(`Text block ${k}`, 2),
    async ask(guide) {
      world.db.poke(runWeek(RUN.agi, 2), { guideBlocks: guide });
      return call(ADMIN, cloneRoute.POST, { runId: RUN.agiSpring }, { body: { fromRunId: RUN.agi }, course: true });
    },
    stored: () => world.db.read(runWeek(RUN.agiSpring, 2))?.guideBlocks,
  },
  {
    name: "a run's weeks saved as a template",
    part: (k) => inWeek(`Text block ${k}`, 2),
    async ask(guide) {
      world.db.poke(runWeek(RUN.agi, 2), { guideBlocks: guide });
      return call(ADMIN, templatesRoute.POST, { courseId: COURSE.agi }, { body: { sourceRunId: RUN.agi, label: "Autumn, as taught" }, course: true });
    },
    stored: (answer) => (answer.body?.templateId ? world.db.read(`courseTemplates/${answer.body.templateId}/weeks/w02`)?.guideBlocks : undefined),
  },
  {
    name: "a template copied over a run's weeks",
    part: (k) => inWeek(`Text block ${k}`, 6),
    async ask(guide) {
      seedTemplate(guide);
      return call(ADMIN, applyRoute.POST, { runId: RUN.agiSpring }, { body: { templateId: TEMPLATE }, course: true });
    },
    stored: () => world.db.read(runWeek(RUN.agiSpring, 6))?.guideBlocks,
  },
  {
    name: "a template copied into a run's empty weeks",
    part: (k) => inWeek(`Text block ${k}`, 6),
    async ask(guide) {
      seedTemplate(guide);
      await world.db.collection(`courseRuns/${RUN.agi}/weeks`).doc("w06").delete();
      return call(LEAD, applyRoute.POST, { runId: RUN.agi }, { body: { templateId: TEMPLATE, fill: true }, course: true });
    },
    stored: () => world.db.read(runWeek(RUN.agi, 6))?.guideBlocks,
  },
];

describe("3b. a week's guide, through every route that writes one or copies one", () => {
  beforeEach(() => {
    mock.timers.setTime(NOW.getTime());
    w.reset();
  });

  for (const route of WEEK_ROUTES) {
    test(`${route.name}: one character over is refused with 400 and the line, and nothing is written`, async () => {
      const answer = await route.ask([text("a", "<p>Fine.</p>"), text("b", ofLength(CAP + 1))]);
      assert.deepEqual(said(answer), [400, tooLongBy(route.part(2), 1)], JSON.stringify(answer.body).slice(0, 300));
      assert.deepEqual(route.stored(answer), route.before, "the guide was written");
    });

    test(`${route.name}: a part exactly at the cap is saved`, async () => {
      const guide = [text("a", ofLength(CAP))];
      const answer = await route.ask(guide);
      assert.ok(answer.status === 200 || answer.status === 201, JSON.stringify(answer.body).slice(0, 300));
      assert.deepEqual(route.stored(answer), guide);
    });

    test(`${route.name}: a part nested one too deep is refused, and nothing is written`, async () => {
      const answer = await route.ask([text("a", nested(OPEN + 1))]);
      assert.deepEqual(said(answer), [400, tooDeep(route.part(1))]);
      assert.deepEqual(route.stored(answer), route.before);
    });

    test(`${route.name}: an ordinary guide is written as before`, async () => {
      const guide = [heading("h"), text("a", "<p>Read this before the session.</p>")];
      const answer = await route.ask(guide);
      assert.ok(answer.status === 200 || answer.status === 201, JSON.stringify(answer.body).slice(0, 300));
      assert.deepEqual(route.stored(answer), guide);
    });
  }

  test("a refused copy writes nothing anywhere", async () => {
    world.db.poke(runWeek(RUN.agi, 2), { guideBlocks: [text("a", ofLength(CAP + 1))] });
    const before = everything();
    const answer = await call(ADMIN, cloneRoute.POST, { runId: RUN.agiSpring }, { body: { fromRunId: RUN.agi }, course: true });
    assert.equal(answer.status, 400);
    assert.equal(everything(), before);
  });
});

describe("3c. a course page's pitch, through its route", () => {
  beforeEach(() => {
    mock.timers.setTime(NOW.getTime());
    w.reset();
  });
  const put = (pitchBlocks) => call(ADMIN, pageRoute.PUT, { courseId: COURSE.agi }, { body: { pitchBlocks }, course: true });
  const stored = () => world.db.read(`coursePages/${COURSE.agi}`);

  test("one character over is refused with 400 and the line, and nothing is written", async () => {
    const answer = await put([heading("h"), text("a", "<p>Fine.</p>"), text("b", ofLength(CAP + 1))]);
    assert.deepEqual(said(answer), [400, tooLongBy("Text block 2", 1)]);
    assert.equal(stored(), undefined);
  });

  test("a part nested one too deep is refused, and nothing is written", async () => {
    const answer = await put([text("a", nested(OPEN + 1))]);
    assert.deepEqual(said(answer), [400, tooDeep("Text block 1")]);
    assert.equal(stored(), undefined);
  });

  test("a part exactly at the cap is saved, and an ordinary pitch as before", async () => {
    for (const pitch of [[text("a", ofLength(CAP))], [heading("h"), text("a", "<p>Six weeks of reading and discussion.</p>")]]) {
      const answer = await put(pitch);
      assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300));
      assert.deepEqual(stored().pitchBlocks, pitch);
    }
  });
});
