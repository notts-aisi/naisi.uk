/**
 * THE GLOSSARY IN THE EDITOR: its page (`/edit/[runId]/pages/glossary`), its
 * Save through the course pages' route, and the Weeks tab's card row.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/intakeHubWorld.mjs`: Spring 2027's AGI Strategy
 * intake names the AGI course's Spring run, Tess leads it, Lloyd reviews it,
 * Nadia leads the term's other intake; Fern and Kai facilitate its groups,
 * Mo is told a place; Claudia leads an Autumn programme on a combined form.
 * The Spring run holds the made-up Glossary of `tests/lib/guideFixture.mjs`.
 *
 * Held:
 *  1. THE SAVE, as every reader: the intake's lead and an admin save it, in
 *     place, with who and when; the lead of another course, a reviewer, a
 *     facilitator, somebody with a place, a combined form's lead and anybody
 *     else are refused, and nothing is written; a view-as session is refused
 *     first; a page opened before somebody else's Save is refused, naming
 *     them.
 *  2. THE PAGE, as every reader: drawn in the frame for the lead and an admin
 *     with the Glossary as stored (its opening, its two column headings, its
 *     terms in order with a menu each, Add a term, the words after), See it
 *     as on the saved Glossary; everybody else sent where Start here's page
 *     sends them; a combined form's course forwarded for its admin.
 *  3. THE FORM's limits: the count of terms said once it is near, Add a term
 *     off at the most.
 *  4. THE CARD: the Glossary's row has Edit into its page for the lead and an
 *     admin; an admin keeps its Markdown loader, folded.
 */
import { beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { glossaryDoc } from "./lib/guideFixture.mjs";
import { INTAKE, SPRING, TERM, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { AGI, ROUND, RUN, makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const NOW = new Date("2027-02-01T12:00:00Z");
mock.timers.enable({ apis: ["Date"], now: NOW });

const w = await makeWeeksTabWorld("__glossaryEditor");
const { world, call, courseRoute, loadTs, everything, draw } = w;

const R = { save: await courseRoute("runs", "[runId]", "guide", "[doc]", "save") };
const PAGES = join("app", "(app)", "edit", "[runId]", "pages", "[page]");
const Page = (await loadTs(join(PAGES, "page.tsx"))).default;
const Layout = (await loadTs(join(PAGES, "layout.tsx"))).default;
const GlossaryEditor = (await loadTs(join("features", "courses", "weekEditor", "coursePage", "GlossaryEditor.tsx"))).default;
const TabPage = await w.tabsPage("weeks", "page.tsx");
const M = await loadTs(join("lib", "courses", "guide", "model.ts"));
const { guidePageMark } = await loadTs(join("lib", "courses", "guide", "pageSave.ts"));
const { GUIDE_LIMITS: G } = await loadTs(join("lib", "courses", "guide", "limits.ts"));
const { editCoursePagePath } = await loadTs(join("lib", "courses", "weekEditor", "pagePaths.ts"));
const { weeksPath } = await loadTs(join("lib", "courses", "weeksTab", "paths.ts"));
const { COURSE_PAGES_WORDS, COURSE_PAGE_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "coursePages.ts"));
const { GLOSSARY_EDITOR_WORDS } = await loadTs(join("lib", "courses", "weekEditor", "words", "glossary.ts"));

const RUN_PATH = `courseRuns/${SPRING}`;
const run = (text, marks = {}) => ({ text, ...marks });
const p = (...runs) => ({ type: "p", runs });

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  const seed = intakeHubSeed();
  seed[RUN_PATH] = { ...seed[RUN_PATH], glossary: glossaryDoc() };
  w.reset(seed);
  world.viewAs = false;
});

/** The Glossary as stored now, and the mark the editor would open on. */
const storedGlossary = () => M.readRunGlossary(world.db.read(RUN_PATH));
const markNow = () => guidePageMark(storedGlossary());
/** The Glossary as the editor sends it, with one more term typed at its foot. */
const typed = (term = "Harbour wall", definition = "The made-up stone arm that keeps the sea out.") => {
  const doc = glossaryDoc();
  return { lead: doc.lead, columns: doc.columns, terms: [...doc.terms, { term: [run(term)], definition: [run(definition)] }], after: doc.after };
};
const save = (who, body, { runId = SPRING, ...options } = {}) => call(who, R.save.PUT, { runId, doc: "glossary" }, { body, course: true, ...options });

// ---------------------------------------------------------------------------
// 1. The Save
// ---------------------------------------------------------------------------

describe("1. the Glossary's Save: the intake's lead and an admin, nobody else", () => {
  for (const who of ["tess", "zach"]) {
    test(`${who} saves it in place, with who and when, and it reads as stored`, async () => {
      const answer = await save(who, { mark: markNow(), page: typed() });
      assert.equal(answer.status, 200, JSON.stringify(answer.body));
      assert.deepEqual(Object.keys(answer.body).sort(), ["mark", "saved"]);
      assert.equal(answer.body.saved, true);
      const stored = storedGlossary();
      assert.equal(stored.terms.length, glossaryDoc().terms.length + 1);
      assert.deepEqual(stored.terms.at(-1), { term: [run("Harbour wall")], definition: [run("The made-up stone arm that keeps the sea out.")] });
      assert.equal(stored.title, glossaryDoc().title, "the title line is kept as stored");
      assert.equal(world.db.read(RUN_PATH).glossary.changedByUid, who);
      assert.equal(answer.body.mark, markNow());
    });
  }

  test("everybody else is refused with nothing but the refusal, and nothing is written", async () => {
    const before = everything();
    assert.equal((await save(null, { mark: markNow(), page: typed() })).status, 401, "signed out");
    for (const [who, whom] of [
      ["nadia", "the lead of another course"],
      ["lloyd", "the intake's reviewer"],
      ["fern", "a facilitator of the course's group"],
      ["mo", "somebody with a place"],
      ["claudia", "the lead of a programme on a combined form"],
      ["yusuf", "SU-recognised committee named on nothing here"],
      ["nobody", "a member on nothing"],
    ]) {
      const answer = await save(who, { mark: markNow(), page: typed() });
      assert.deepEqual([answer.status, answer.body], [403, { error: "Forbidden" }], whom);
    }
    const viewing = await save("zach", { mark: markNow(), page: typed() }, { viewAs: true });
    assert.equal(viewing.status, 403, "a view-as session");
    assert.notEqual(viewing.body.error, "Forbidden", "in its own sentence");
    assert.equal(everything(), before);
  });

  test("a combined form's course is refused for its admin and its lead", async () => {
    world.db.seed(`courseRuns/${RUN.agi}`, { ...world.db.read(`courseRuns/${RUN.agi}`), glossary: glossaryDoc() });
    for (const who of ["zach", "claudia"]) assert.deepEqual((await save(who, "not even JSON", { runId: RUN.agi })).status, 403, who);
  });

  test("a page opened before somebody else's Save: refused, naming them, and theirs stands", async () => {
    const opened = markNow();
    assert.equal((await save("tess", { mark: opened, page: typed() })).status, 200);
    const after = everything();
    const late = await save("zach", { mark: opened, page: typed("Breakwater", "A made-up wall out at sea.") });
    assert.equal(late.status, 409);
    assert.match(late.body.error, /^Nothing was saved: Tess changed the Glossary at /);
    assert.equal(everything(), after);
  });

  test("a row with no term, or a term with no definition, is refused in the check's own words", async () => {
    const page = { ...typed(), terms: [...glossaryDoc().terms, { term: [], definition: [run("Words with no term.")] }] };
    const answer = await save("tess", { mark: markNow(), page });
    assert.equal(answer.status, 400);
    assert.equal(answer.body.error, `Row ${glossaryDoc().terms.length + 1} of the table has no term.`);
  });
});

// ---------------------------------------------------------------------------
// 2. The page
// ---------------------------------------------------------------------------

describe("2. the Glossary's page: the intake's lead and an admin", () => {
  const AT = { runId: SPRING, page: "glossary" };
  const open = async (who, params = AT, { viewAs = false } = {}) => {
    world.viewAs = viewAs;
    try {
      return await draw(who, Page, params);
    } finally {
      world.viewAs = false;
    }
  };

  for (const who of ["tess", "zach"]) {
    test(`${who}: the Glossary in the frame, as stored, each term with its menu, and nothing written`, async () => {
      const before = everything();
      const page = await open(who);
      assert.equal(page.to, null);
      assert.equal(page.element.type, GlossaryEditor);
      const data = page.element.props.data;
      assert.deepEqual(Object.keys(data).sort(), ["courseName", "eyebrow", "runId", "seeItAsHref", "shownCrest", "stored", "termLabel", "weeksHref"]);
      assert.equal(data.weeksHref, weeksPath(TERM, INTAKE));
      assert.equal(data.seeItAsHref, `/see-as/${SPRING}/participant/glossary`);
      assert.equal(data.stored.mark, markNow());
      const doc = glossaryDoc();
      assert.deepEqual([data.stored.lead, data.stored.columns, data.stored.terms, data.stored.after], [doc.lead, doc.columns, doc.terms, doc.after]);
      for (const said of ["Weeks", COURSE_PAGES_WORDS.title, "Glossary", "See it as", "Save", COURSE_PAGE_WORDS.liveAtOnce, GLOSSARY_EDITOR_WORDS.addTerm, ...doc.terms.map((t) => t.term[0].text)]) {
        assert.ok(page.text.includes(said), `missing ${JSON.stringify(said)}`);
      }
      // The terms in their stored order, each with its menu, and the two column headings typed in place.
      let from = 0;
      for (const entry of doc.terms) {
        const at = page.text.indexOf(entry.term[0].text, from);
        assert.ok(at >= from, entry.term[0].text);
        from = at;
      }
      for (let n = 1; n <= doc.terms.length; n += 1) assert.match(page.html, new RegExp(`aria-label="${GLOSSARY_EDITOR_WORDS.rowMenu(n)}"`));
      assert.match(page.html, /<input[^>]*aria-label="The first column’s heading"[^>]*value="Term"/);
      assert.match(page.html, /<input[^>]*aria-label="The second column’s heading"[^>]*value="In plain words"/);
      assert.equal(everything(), before);
    });
  }

  test("everybody else is sent where Start here's page sends them, by the layout and by the page", async () => {
    for (const who of ["nadia", "lloyd", "fern", "mo", "claudia", "nobody"]) {
      assert.equal((await draw(who, Layout, AT, { children: "the page" })).to, "/learn", `${who}: layout`);
      assert.equal((await open(who)).to, "/learn", `${who}: page`);
    }
    assert.equal((await open(null)).to, `/login?next=${encodeURIComponent(editCoursePagePath(SPRING, "glossary"))}`);
    assert.equal((await open("tess", AT, { viewAs: true })).to, `/learn/${SPRING}`);
  });

  test("a course of the older combined form: its admin is forwarded to its Weeks tab; its lead is refused", async () => {
    assert.equal((await open("zach", { runId: RUN.agi, page: "glossary" })).to, weeksPath(ROUND, AGI));
    assert.equal((await open("claudia", { runId: RUN.agi, page: "glossary" })).to, "/learn");
  });

  test("a course with no Glossary yet: an empty table to write in, its mark the mark of none", async () => {
    const { glossary, ...rest } = world.db.read(RUN_PATH);
    assert.ok(glossary);
    world.db.seed(RUN_PATH, rest);
    const data = (await open("tess")).element.props.data;
    assert.deepEqual(data.stored, { title: "", lead: [], columns: ["", ""], terms: [], after: [], mark: guidePageMark(null) });
  });
});

// ---------------------------------------------------------------------------
// 3. The form's limits
// ---------------------------------------------------------------------------

describe("3. the form says the limit on terms once it is near", () => {
  const data = (n) => ({
    runId: SPRING,
    courseName: "A made-up course",
    termLabel: "A made-up term",
    shownCrest: null,
    weeksHref: weeksPath(TERM, INTAKE),
    eyebrow: "A made-up eyebrow",
    seeItAsHref: `/see-as/${SPRING}/participant/glossary`,
    stored: {
      title: "",
      lead: [p(run("Made-up words before the terms."))],
      columns: ["Word", "Meaning"],
      terms: Array.from({ length: n }, (_, i) => ({ term: [run(`Made-up term ${i + 1}`)], definition: [run("A made-up meaning.")] })),
      after: [],
      mark: "a made-up mark",
    },
  });
  const drawn = (n) => renderToStaticMarkup(createElement(GlossaryEditor, { data: data(n) }));

  test("a few terms: no count; near the most: the count", () => {
    assert.ok(!drawn(3).includes(" of 250 terms"));
    const near = Math.ceil(G.maxTerms * 0.9);
    assert.ok(drawn(near).includes(GLOSSARY_EDITOR_WORDS.termsNear(near, G.maxTerms)), "said once near");
  });

  test("Add a term cannot be pressed before the page is live, and is off at the most", () => {
    // Drawn on the server, the kit's hydrated button is off until the page is live.
    assert.match(drawn(3), new RegExp(`<button[^>]*disabled=""[^>]*><span>${GLOSSARY_EDITOR_WORDS.addTerm}</span>`));
    const source = readFileSync(join(SRC, "features", "courses", "weekEditor", "coursePage", "GlossaryEditor.tsx"), "utf8");
    assert.match(source, /<HydratedUiButton type="button" variant="secondary" size="sm" onClick=\{addTerm\} disabled=\{saving \|\| rows\.length >= G\.maxTerms\}>/);
    assert.match(source, /now\.length >= G\.maxTerms \? now :/, "and a row past the most is never added");
  });
});

// ---------------------------------------------------------------------------
// 4. The card
// ---------------------------------------------------------------------------

describe("4. the Course pages card's Glossary row", () => {
  const TAB = { roundId: TERM, programmeId: INTAKE };
  const glossaryEdit = new RegExp(`<a[^>]*href="${editCoursePagePath(SPRING, "glossary").replace(/[/.]/g, "\\$&")}"[^>]*aria-label="Edit Glossary"`);

  test("the intake's lead: Edit into the Glossary's page, and no loader", async () => {
    const page = await draw("tess", TabPage, TAB);
    assert.match(page.html, glossaryEdit);
    assert.ok(page.text.includes(`Glossary ${COURSE_PAGES_WORDS.written} ${COURSE_PAGES_WORDS.edit}`), page.text.slice(0, 900));
    assert.ok(!page.text.includes("Paste the Glossary’s Markdown") && !page.text.includes(COURSE_PAGES_WORDS.loadFromMarkdown));
  });

  test("an admin: Edit too, and the Glossary's Markdown loader folded with Start here's", async () => {
    const page = await draw("zach", TabPage, TAB);
    assert.match(page.html, glossaryEdit);
    const folded = page.html.slice(page.html.indexOf(`<summary>${COURSE_PAGES_WORDS.loadFromMarkdown}</summary>`));
    assert.ok(folded.length > 0 && folded.includes("Glossary"), "the Glossary's loader under Load from Markdown");
  });

  test("after a Save from the editor, the row says when and by whom", async () => {
    assert.equal((await save("tess", { mark: markNow(), page: typed() })).status, 200);
    assert.match((await draw("zach", TabPage, TAB)).text, /Glossary Changed \w{3} \d{1,2} \w{3} by Tess Okoro Edit/);
  });
});
