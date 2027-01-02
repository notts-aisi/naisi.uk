/**
 * "SEE IT AS" ON A COURSE'S WEEK PAGES: who reaches it, what each reader is
 * drawn, and that nothing typed, ticked, sent or finished there leaves the
 * page.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/weekBlocksPageWorld.mjs` (AGI Strategy's run in week
 * 3, Tue 17 Nov 2026 at noon: Claudia leads the programme, Zach is an admin,
 * Rahul and Sofia run Group B, Chloe is in it), with week 5 written in
 * sections and published, and the course's work due the day before a session
 * by noon.
 *
 *  1. THE GATE: an admin and the programme's lead open every page for every
 *     reader; the lead of another programme, its reviewer, the run's track
 *     lead, committee recognised and not, a facilitator, a participant and a
 *     member on nothing are sent to My programmes; signed out, to sign in; a
 *     view-as session, to the member's own page. Nothing is written by any of
 *     it. And this combined form's lead, who holds no place, still cannot open
 *     the member's own week page: "See it as" widens nothing. (A per-course
 *     term's lead opens them: tests/course-intake-lead-reads-every-week.test.mjs.)
 *  2. EACH READER, DRAWN: a participant (boxes, ticks, who reads them by the
 *     group's names, the session card locked), a facilitator (their own
 *     work's lines, no session card), a co-facilitator (a participant's page
 *     and its staff line), somebody with a place and no group yet (on this
 *     course, week 1 is not open to them before groups go out: one line).
 *  3. NOTHING LEAVES THE PAGE: each page drawn and pressed with `fetch`
 *     failing the test on any call and the browser's database writes
 *     recorded: a box typed in, a reading ticked, the written answer sent, a
 *     task finished and the sealed predictions card sealed. Each shows as it
 *     would; nothing is called, nothing is written, nothing says "Saved";
 *     drawn again from nothing, it is all gone.
 *  4. A COURSE WITH NO GROUPS YET: every reader in a group still opens, with
 *     the group's facts empty, one staff line where the session would be, and
 *     each section due in its words with no day, by the course's own time.
 *  5. START HERE AND THE GLOSSARY, for each reader, behind the same gate.
 *  6. THE WAYS IN: "See it as" on the member's own pages, for an admin and the
 *     course's lead only.
 *  7. ON A STAFF MEMBER'S OWN WEEK PAGE: the line that says what it leaves
 *     out, and "Other weeks" (for staff, every week either side there is).
 *  8. THE SEALED PREDICTIONS CARD, as a reader who has sealed nothing meets it.
 */
import { after, before, beforeEach, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { walkSource } from "./lib/functionScan.mjs";
import { makeHandRenderer, stubSource } from "./lib/handRenderer.mjs";
import { createLoader } from "./lib/tsLoader.mjs";
import { COURSE } from "./lib/hubAttendanceWorld.mjs";
import { B, NOW, RUN, makeWeekBlocksPageWorld, textOf } from "./lib/weekBlocksPageWorld.mjs";
import { sectionedWeekBlocks, syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { asAboveSections, asBesideSections, sectionListHtml } from "./lib/sectionListForms.mjs";
import { STORED_CARD } from "./lib/sealedPredictionsWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const w = await makeWeekBlocksPageWorld("__seeAsPages");
const { world, loadTs, sessionOf, everything } = w;
const page = (...parts) => loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", ...parts));
const SeeAs = {
  layout: (await page("layout.tsx")).default,
  week: (await page("weeks", "[n]", "page.tsx")).default,
  startHere: (await page("start-here", "page.tsx")).default,
  glossary: (await page("glossary", "page.tsx")).default,
};
const guideWords = await loadTs(join("lib", "courses", "guide", "words.ts"));
const words = await loadTs(join("lib", "courses", "seeItAs", "words.ts"));
const memberWords = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const predictionWords = await loadTs(join("lib", "courses", "predictions", "words.ts"));
const { WRITTEN_BEFORE_THE_BOXES_CHANGED } = await loadTs(join("lib", "courses", "writtenAnswerWords.ts"));

/** The course's sealed predictions card, filled in and sealed in week 5, opened in week 6. */
const sealedInWeekFive = () =>
  world.db.poke(`courses/${COURSE.agi}`, { predictionCard: { ...structuredClone(STORED_CARD), title: "MY LAMP CARD (sealed until week 6)", sealWeek: 5, openWeek: 6 } });

const ROLES = ["participant", "facilitator", "co-facilitator", "no-group"];

/**
 * Kit is committee the Students' Union has not recognised. Week 5 is in sections, its written answer due the day
 * before the session. The course's day-before time is noon.
 */
function seed() {
  w.reset();
  world.db.seed("users/kit", { uid: "kit", email: "kit@example.com", displayName: "Kit Moreau", role: "committee", suRecognised: false });
  const blocks = sectionedWeekBlocks().map((block) =>
    block.type === "part" ? { ...block, blocks: block.blocks.map((child) => (child.type === "writtenAnswer" ? { ...child, due: "dayBefore" } : child)) } : block,
  );
  world.db.seed(`courseRuns/${RUN.agi}/weeks/w05`, { ...syntheticWeekDoc({ weekNumber: 5 }), title: "Week five in sections", blocks, published: true });
  world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: "12:00" });
  world.db.poke(`courseRuns/${RUN.agi}`, { startHere: startHereDoc(), glossary: glossaryDoc() });
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

/** A server page or layout as `who`: the element it hands back, or where it sent them. */
async function open(who, Page, params, searchParams = {}, { viewAs = false } = {}) {
  world.user = sessionOf(who);
  world.course = true;
  world.viewAs = viewAs;
  try {
    const element = await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(searchParams), children: "[the page]" });
    return { element, to: null };
  } catch (err) {
    if (err?.message !== "NEXT_REDIRECT") throw err;
    return { element: null, to: err.to };
  } finally {
    world.course = false;
    world.viewAs = false;
  }
}

const at = (role, n, extra = {}) => ({ runId: RUN.agi, role, n: String(n), ...extra });

/** The page drawn as the server sends it. */
async function drawn(who, role, n, query = {}) {
  const opened = await open(who, SeeAs.week, at(role, n), query);
  assert.equal(opened.to, null, `${who} as ${role}: sent to ${opened.to}`);
  const html = renderToStaticMarkup(opened.element);
  return { html, text: textOf(html), element: opened.element };
}

// ---------------------------------------------------------------------------
// 1. The gate
// ---------------------------------------------------------------------------

describe("1. who reaches See it as", () => {
  test("an admin and the programme's lead open every reader's page, and nothing is written", async () => {
    const before = everything();
    for (const who of ["zach", "claudia"]) {
      for (const role of ROLES) {
        const layout = await open(who, SeeAs.layout, at(role, 3));
        assert.equal(layout.to, null, `${who}: the layout sends them away as ${role}`);
        const opened = await open(who, SeeAs.week, at(role, 3));
        assert.equal(opened.to, null, `${who}: the week sends them away as ${role}`);
      }
    }
    assert.equal(everything(), before, "opening See it as wrote something");
  });

  test("everybody else is sent where the learning space sends them, the layout and the page alike", async () => {
    const away = [
      ["tess", "the lead of another programme"],
      ["lloyd", "the programme's reviewer"],
      ["yusuf", "the run's track lead, SU-recognised committee"],
      ["kit", "committee not recognised by the SU"],
      ["rahul", "a facilitator of Group B"],
      ["sofia", "a facilitator of two groups"],
      ["chloe", "a participant in Group B"],
      ["nobody", "a member on nothing"],
    ];
    for (const [who, what] of away) {
      for (const Page of [SeeAs.layout, SeeAs.week]) assert.equal((await open(who, Page, at("participant", 3))).to, "/learn", what);
    }
    for (const Page of [SeeAs.layout, SeeAs.week]) assert.match((await open(null, Page, at("participant", 3))).to, /^\/login\?next=%2Fsee-as%2F/);
  });

  test("in a view-as session the admin is the member: sent to the member's own page", async () => {
    // Zach viewing the site as Chloe: the session is Chloe's, the marker Zach's.
    assert.equal((await open("chloe", SeeAs.week, at("participant", 3), {}, { viewAs: true })).to, `/learn/${RUN.agi}/weeks/3`);
    assert.equal((await open("chloe", SeeAs.layout, at("participant", 3), {}, { viewAs: true })).to, `/learn/${RUN.agi}`);
    // A marker naming the session's own uid is stale, not a session: the admin is themselves again.
    assert.equal((await open("zach", SeeAs.week, at("participant", 3), {}, { viewAs: true })).to, null);
  });

  test("an address that is no reader, or no week, goes to a participant's week, or week 1", async () => {
    assert.equal((await open("zach", SeeAs.week, at("somebody", 3))).to, `/see-as/${RUN.agi}/participant/weeks/3`);
    assert.equal((await open("zach", SeeAs.week, at("facilitator", "03"))).to, `/see-as/${RUN.agi}/facilitator/weeks/1`);
  });

  // CHANGED ON PURPOSE: the course's lead on a per-course term now opens every week of their own course, Start
  // here and the Glossary, and See it as's way back leads them to the member's own page
  // (tests/course-intake-lead-reads-every-week.test.mjs). This world is Autumn's combined form, whose lead
  // keeps today's access exactly: this test now holds that, and that See it as still widens nothing.
  test("a combined form's lead who holds no place still cannot open the member's own week page, Start here or the Glossary: See it as widens nothing", async () => {
    const shell = await w.weekShell("claudia", 3);
    assert.notEqual(shell.to, null, "the lead opened the member's own week page");
    assert.equal(shell.component, null);
    for (const kind of ["start-here", "glossary"]) {
      const Page = (await loadTs(join("app", "(app)", "learn", "[runId]", kind, "page.tsx"))).default;
      assert.notEqual((await open("claudia", Page, { runId: RUN.agi })).to, null, `the lead opened the member's own ${kind}`);
    }
  });

  test("Back to my view: the member's own page for an admin; for a lead who cannot open it, the Weeks tab's week", async () => {
    const admin = await drawn("zach", "participant", 3);
    assert.match(admin.html, new RegExp(`href="/learn/${RUN.agi}/weeks/3"[^>]*>${words.BACK_TO_MY_VIEW}<`));
    const lead = await drawn("claudia", "participant", 3);
    assert.match(lead.html, /href="\/admin\/admissions\/forms\/[^"]+\/programmes\/[^"]+\/weeks\/w03"[^>]*>Back to my view</);
  });
});

// ---------------------------------------------------------------------------
// 2. Each reader, drawn
// ---------------------------------------------------------------------------

describe("2. each reader, as the member's own page draws them", () => {
  test("a participant: the line across the top, boxes and ticks, who reads them by the group's names, the session card", async () => {
    // Week 5 is in sections, where the session card sits on the right; Group B's facilitators are Rahul and Sofia.
    const { text, html } = await drawn("zach", "participant", 5, { group: B });
    assert.ok(text.includes("You’re seeing this as a participant. Nothing you type here is saved."), text);
    assert.ok(text.includes(memberWords.reflectionsReadByWords(["Rahul", "Sofia"], "Claudia")), text);
    assert.ok(/<textarea/.test(html) && /type="checkbox"/.test(html), "no boxes or ticks");
    // Group B meets tonight: Home's card for it, on the right.
    assert.ok(/Tonight/.test(text), "no session card");
    // Locked: nothing on the card can be pressed, and the joining link is never handed over.
    assert.ok(!text.includes("Can’t make it") && !text.includes("Add to calendar") && !text.includes("Join online"), text);
    // Nothing says anything was saved.
    for (const saved of ["Saved as you go", "They save as you type.", "Saves as you type."]) assert.ok(!text.includes(saved), saved);
  });

  test("a facilitator: their own work's lines, read by the lead and admins, and no session card", async () => {
    const { text, html } = await drawn("zach", "facilitator", 5, { group: B });
    assert.ok(text.includes("You’re seeing this as a facilitator."), text);
    assert.ok(text.includes(memberWords.facilitatorReflectionsReadByWords("Claudia")), text);
    assert.ok(/<textarea/.test(html), "a facilitator takes part as themselves, and has boxes");
    assert.ok(!/Tonight/.test(text), "a facilitator has no session card");
  });

  test("a co-facilitator: a participant's page and lines, with the staff line", async () => {
    const { text } = await drawn("zach", "co-facilitator", 3, { group: B });
    assert.ok(text.includes("You’re seeing this as a co-facilitator."), text);
    assert.ok(text.includes(words.CO_FACILITATOR_LINE), text);
    assert.ok(text.includes(memberWords.reflectionsReadByWords(["Rahul", "Sofia"], "Claudia")), text);
  });

  // CHANGED ON PURPOSE: the staff line that said this reader followed today's rules is gone, with the rules it
  // described: the reader is drawn by the doors the member's pages ask (here week 1's, shut on this combined form).
  test("somebody with a place and no group yet: the member's pages' own doors, with no staff line; here week 1 is not open to them", async () => {
    for (const n of [1, 3]) {
      const { text } = await drawn("zach", "no-group", n);
      assert.ok(!text.includes("This follows today’s rules"), text);
      assert.equal("NO_GROUP_YET_LINE" in words, false, "the staff line is gone");
      assert.ok(text.includes("Somebody with a place and no group yet can’t open this page today."), text);
    }
  });

  test("the group chosen is the one asked for, and the first to start when none is", async () => {
    const asked = await drawn("zach", "participant", 3, { group: B });
    assert.ok(asked.text.includes(memberWords.reflectionsReadByWords(["Rahul", "Sofia"], "Claudia")));
    // Group A met first this term (Thursdays, Sofia alone); an id that is no live group of the run is the same.
    for (const query of [{}, { group: "no-such-group" }]) {
      const first = await drawn("zach", "participant", 3, query);
      assert.ok(first.text.includes(memberWords.reflectionsReadByWords(["Sofia"], "Claudia")), first.text);
    }
  });

  test("a week nobody taking part can open yet is drawn for staff under one line; a facilitator reads it as on their own page", async () => {
    world.db.poke(`courseRuns/${RUN.agi}/weeks/w05`, { published: false });
    const participant = await drawn("zach", "participant", 5);
    assert.ok(participant.text.includes(words.NOT_OPEN_YET_LINE) && participant.text.includes("Week five in sections"), participant.text);
    const facilitator = await drawn("zach", "facilitator", 5);
    assert.ok(!facilitator.text.includes(words.NOT_OPEN_YET_LINE) && facilitator.text.includes("Week five in sections"));
    // An open week carries no such line.
    assert.ok(!(await drawn("zach", "participant", 3)).text.includes(words.NOT_OPEN_YET_LINE));
  });

  test("a week written before blocks is not drawn here, and says so", async () => {
    assert.ok((await drawn("zach", "participant", 4)).text.includes(words.olderWeekWords(4)));
  });

  test("the session card, and a notice over it, are the member's own as drawn, but for what can be pressed: ordinary, moved to another room, and cancelled", async () => {
    // The card in "See it as" is drawn apart from the member's (whose parts send their own requests); this holds the
    // two to one drawing, so a change to the member's card that "See it as" does not follow fails here.
    const drawing = (html) => {
      const card = html.match(/<section class="ticket[^"]*" aria-label="Your next session">[\s\S]*?<\/section>/);
      assert.ok(card, "no session card");
      const notice = html.match(/<section style="[^"]*" role="status">[\s\S]*?<\/section>/);
      return {
        card: card[0].replace(/<div class="ticketActions">[\s\S]*?<\/div>/, "").replace(/<div class="ticketFoot">[\s\S]*?<\/div>/, ""),
        notice: notice ? notice[0] : null,
      };
    };
    const compare = async (label, { notice = false } = {}) => {
      const own = drawing((await w.weekPage("chloe", 5)).html);
      const seen = drawing((await drawn("zach", "participant", 5, { group: B })).html);
      assert.equal(seen.card, own.card, label);
      assert.equal(seen.notice, own.notice, `${label}: the notice`);
      assert.equal(seen.notice !== null, notice, `${label}: a notice ${notice ? "is not" : "is"} drawn`);
      assert.ok(!/<button|<a /.test(seen.card), `${label}: something on the card in See it as can be pressed`);
      return seen;
    };
    for (const at of [NOW, new Date("2026-11-18T09:00:00Z")]) {
      mock.timers.setTime(at.getTime());
      await compare(at.toISOString());
    }
    mock.timers.setTime(NOW.getTime());
    // Tonight's session moved to another room, with what the group was told.
    world.db.poke(`courseGroups/${B}`, {
      sessionOverrides: { w03: { location: "Room C21" } },
      sessionChanges: { w03: { kind: "moved", reason: "The usual room is being painted.", dateKey: "2026-11-17", byUid: "rahul", at: NOW } },
    });
    const moved = await compare("moved to another room");
    assert.ok(moved.card.includes("Room C21"), moved.card);
    // Tonight's session cancelled: the notice over the card, and the card for the next one.
    world.db.poke(`courseGroups/${B}`, {
      sessionOverrides: {},
      sessionChanges: { w03: { kind: "cancelled", reason: "Rahul and Sofia are both away.", dateKey: "2026-11-17", byUid: "rahul", at: NOW } },
    });
    const cancelled = await compare("cancelled", { notice: true });
    assert.ok(cancelled.notice.includes("Rahul and Sofia are both away."), cancelled.notice);
  });

  test("a group with its own copy of the week is drawn its copy; another group, the run's week", async () => {
    const copy = { ...world.db.read(`courseRuns/${RUN.agi}/weeks/w05`), title: "Group B's own week five", forkedAt: NOW, forkedByUid: "rahul" };
    world.db.seed(`courseGroups/${B}/weeks/w05`, copy);
    for (const role of ["participant", "facilitator"]) {
      const own = await drawn("zach", role, 5, { group: B });
      assert.ok(own.text.includes("Group B's own week five"), `${role}: ${own.text.slice(0, 400)}`);
    }
    const other = await drawn("zach", "participant", 5);
    assert.ok(other.text.includes("Week five in sections") && !other.text.includes("Group B's own week five"), other.text.slice(0, 400));
  });

  test("the way to progress is drawn and leads nowhere, having no See it as; the course's name at the top leads to the course home in See it as", async () => {
    const { text, html } = await drawn("zach", "participant", 5, { group: B });
    assert.ok(text.includes("See your progress week by week"), "the way to progress is not drawn");
    for (const href of [`href="/learn/${RUN.agi}"`, `href="/learn/${RUN.agi}/progress"`, 'href="/learn"']) assert.ok(!html.includes(href), `${href} leaves See it as`);
    // CHANGED ON PURPOSE: the course home has a See it as of its own now, for the same reader and group.
    assert.ok(html.includes(`href="/see-as/${RUN.agi}/participant?group=${B}"`), "the course's name does not lead to the course home in See it as");
    // The member's own page keeps both links.
    const own = await w.weekPage("chloe", 5);
    assert.ok(own.html.includes(`href="/learn/${RUN.agi}"`) && own.html.includes(`href="/learn/${RUN.agi}/progress"`));
  });
});

// ---------------------------------------------------------------------------
// 3. Nothing leaves the page
// ---------------------------------------------------------------------------

const HAND = "__seeAsHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { writes: [], pushed: [], h: createElement };
globalThis.__seeAsBrowser = browser;
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    [
      "next/link",
      "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__seeAsBrowser.h('a', { href, ...rest }, children); }",
    ],
    [
      "next/navigation",
      "export function useRouter() { return { push(to) { globalThis.__seeAsBrowser.pushed.push(to); }, replace() {}, refresh() {}, back() {} }; }\n" +
        "export function usePathname() { return '/see-as'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    ["@/components/motion/PageEnter", "export default function PageEnter({ className, children }) { return globalThis.__seeAsBrowser.h('div', { className }, children); }"],
    ["@/lib/firebase/client", "export function getClientDb() { globalThis.__seeAsBrowser.writes.push('getClientDb'); return {}; }"],
    [
      "firebase/firestore",
      ["doc", "getDoc", "setDoc", "updateDoc", "addDoc", "deleteDoc", "writeBatch", "runTransaction", "onSnapshot", "collection", "query", "where"]
        .map((name) => `export function ${name}() { globalThis.__seeAsBrowser.writes.push(${JSON.stringify(name)}); return {}; }`)
        .join("\n") + "\nexport function serverTimestamp() { return null; }",
    ],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const Hand = {
  SeeAsWeek: (await hand.loadTs(join("features", "courses", "seeItAs", "SeeAsWeek.tsx"))).default,
  SeeAsBar: (await hand.loadTs(join("features", "courses", "seeItAs", "SeeAsBar.tsx"))).default,
};

/** The props the server page hands its two client parts, by their names. */
function partsOf(element) {
  const found = {};
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node.type === "function" && ["SeeAsWeek", "SeeAsBar"].includes(node.type.name)) found[node.type.name] = node.props;
    walk(node.props?.children);
  };
  walk(element);
  return found;
}

/** The page, drawn in a browser that is no browser, with every request failing the test. */
async function handDrawn(role, n) {
  const opened = await open("zach", SeeAs.week, at(role, n));
  const parts = partsOf(opened.element);
  assert.ok(parts.SeeAsWeek && parts.SeeAsBar, `${role}: the page did not draw the week`);
  const renderer = makeHandRenderer(HAND);
  await renderer.mount(
    createElement("div", null, createElement(Hand.SeeAsBar, parts.SeeAsBar), createElement(Hand.SeeAsWeek, parts.SeeAsWeek)),
  );
  return renderer;
}

/** The innermost `tag` whose words hold `words`. */
function holding(renderer, tag, words) {
  const textOfNode = (node) => (typeof node === "string" ? node : node.children.map(textOfNode).join(" "));
  const matches = renderer.elements().filter((el) => el.type === tag && textOfNode(el).replace(/\s+/g, " ").includes(words));
  return matches[matches.length - 1] ?? null;
}

/** The box a label names. */
function boxLabelled(renderer, label) {
  const tag = holding(renderer, "label", label);
  assert.ok(tag, `no label ${label}`);
  const box = renderer.elements().find((el) => el.type === "textarea" && el.props.id === tag.props.htmlFor);
  assert.ok(box, `no box for ${label}`);
  return box;
}

const type = (box, value) => box.props.onChange({ currentTarget: { value }, target: { value } });

describe("3. nothing typed, ticked, sent or finished in See it as leaves the page", () => {
  let fetched;
  const kept = {};
  before(() => {
    for (const name of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    globalThis.window = {
      setTimeout,
      clearTimeout,
      addEventListener() {},
      removeEventListener() {},
      requestAnimationFrame: (fn) => setTimeout(fn, 0),
      cancelAnimationFrame: clearTimeout,
      sessionStorage: { getItem: () => null, setItem() {} },
      localStorage: { getItem: () => null, setItem() {} },
    };
    globalThis.requestAnimationFrame = (fn) => setTimeout(fn, 0);
    globalThis.cancelAnimationFrame = clearTimeout;
    globalThis.document = { visibilityState: "visible", addEventListener() {}, removeEventListener() {}, getElementById: () => null };
  });
  after(() => {
    for (const name of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame"]) {
      if (kept[name]) Object.defineProperty(globalThis, name, kept[name]);
      else delete globalThis[name];
    }
  });
  beforeEach(() => {
    fetched = [];
    mock.method(globalThis, "fetch", async (url) => {
      fetched.push(String(url));
      throw new Error(`See it as asked for ${url}`);
    });
    browser.writes.length = 0;
  });

  for (const role of ["participant", "facilitator", "co-facilitator"]) {
    test(`as ${role}: a box typed in, a reading ticked, the written answer sent and a task finished, all in the page`, async () => {
      const before = everything();
      const page = await handDrawn(role, 5);

      // A box typed in, and left: what the box writes goes to the page, which holds it.
      const box = boxLabelled(page, "What would change your mind?");
      type(box, "A clear result from a made-up trial.");
      box.props.onBlur();
      await page.settle();
      assert.equal(boxLabelled(page, "What would change your mind?").props.value, "A clear result from a made-up trial.");

      // A reading ticked.
      const tick = page.elements().find((el) => el.type === "input" && el.props.type === "checkbox" && el.props["aria-label"]?.includes("A first made-up piece"));
      assert.ok(tick && !tick.props.disabled, "no tick to press");
      tick.props.onChange({ currentTarget: { checked: true }, target: { checked: true } });
      await page.settle();
      assert.equal(page.elements().find((el) => el.type === "input" && el.props["aria-label"] === tick.props["aria-label"]).props.checked, true);

      // The written answer, typed and sent.
      const answer = page.elements().find((el) => el.type === "textarea" && el.props.id && holding(page, "section", "Your written answer"));
      const answerBox = page.elements().filter((el) => el.type === "textarea").find((el) => !el.props.readOnly && el !== box && el.props.id !== box.props.id && /answer/i.test(JSON.stringify(el.props["aria-describedby"] ?? el.props.id)));
      assert.ok(answer, "no written answer");
      const target = answerBox ?? answer;
      type(target, "Calibration is how often you are right when you say you are sure. ".repeat(3));
      await page.settle();
      const send = page.elements().find((el) => el.type === "button" && /Send my answer/.test(JSON.stringify(el.children)));
      assert.ok(send && !send.props.disabled, "no Send to press");
      send.props.onClick();
      await page.settle();
      assert.ok(page.text().includes("Sent"), "the answer is not shown as sent");
      // Nobody's rows and a week that cannot change under it: no words are ever kept from before a box changed, so none are drawn.
      assert.ok(!page.text().includes(WRITTEN_BEFORE_THE_BOXES_CHANGED), `${role}: words kept from before the boxes changed are drawn in See it as`);

      // A task finished: its short answer, then Finish.
      const finishes = page.elements().filter((el) => el.type === "button" && /Finish the task/.test(JSON.stringify(el.children)));
      assert.ok(finishes.length > 0, "no Finish to press");
      for (const card of page.elements().filter((el) => el.type === "textarea")) {
        if (card.props.id === box.props.id || card === target || card.props.readOnly) continue;
        type(card, "One made-up line about the tool.");
      }
      await page.settle();
      const ready = page.elements().filter((el) => el.type === "button" && /Finish the task/.test(JSON.stringify(el.children)) && !el.props.disabled);
      assert.ok(ready.length > 0, "no Finish could be pressed once its answer was written");
      ready[ready.length - 1].props.onClick();
      await page.settle();
      assert.ok(/Finished/.test(page.text()), "the task is not shown as finished");

      // Nothing left the page, nothing was written, and nothing says it was saved.
      assert.deepEqual(fetched, [], "a request was made");
      assert.deepEqual(browser.writes, [], "the browser's database was reached");
      assert.equal(everything(), before, "the database changed");
      for (const saved of [memberWords.SAVED, "Saved as you go", "They save as you type."]) {
        assert.ok(!page.text().split(/\s+/).includes(saved) || saved !== memberWords.SAVED, `${role}: says ${saved}`);
        if (saved !== memberWords.SAVED) assert.ok(!page.text().includes(saved), `${role}: says ${saved}`);
      }

      // Drawn again from nothing, as on reload: none of it is there.
      const again = await handDrawn(role, 5);
      assert.equal(boxLabelled(again, "What would change your mind?").props.value, "");
      assert.equal(again.elements().find((el) => el.type === "input" && el.props["aria-label"] === tick.props["aria-label"]).props.checked, false);
      assert.ok(!again.text().includes("Calibration is how often"), "the answer survived a reload");
    });
  }

  test("the sealed predictions card: an answer typed and the card sealed, all in the page", async () => {
    sealedInWeekFive();
    const before = everything();
    const page = await handDrawn("participant", 5);
    const number = page.elements().find((el) => el.type === "input" && el.props.type === "number");
    assert.ok(number, "no number box on the card");
    number.props.onChange({ currentTarget: { value: "35" }, target: { value: "35" } });
    await page.settle();
    page.elements().find((el) => el.type === "input" && el.props.type === "number").props.onBlur();
    await page.settle();
    const press = (words) => {
      const button = page.elements().find((el) => el.type === "button" && JSON.stringify(el.children).includes(words));
      assert.ok(button && !button.props.disabled, `no ${words} to press`);
      button.props.onClick();
    };
    press(predictionWords.SEAL_BUTTON);
    await page.settle();
    press(predictionWords.SEAL_YES);
    await page.settle();
    assert.ok(page.text().includes("Sealed on") && !page.text().includes(predictionWords.SEAL_BUTTON), page.text());
    assert.ok(!page.text().includes("35%"), "a sealed card hands its answers back");
    assert.deepEqual(fetched, [], "a request was made");
    assert.deepEqual(browser.writes, [], "the browser's database was reached");
    assert.equal(everything(), before, "the database changed");
    // Drawn again from nothing: unsealed, and empty.
    const again = await handDrawn("participant", 5);
    assert.ok(again.text().includes(predictionWords.SEAL_BUTTON), "the seal survived a reload");
    assert.equal(again.elements().find((el) => el.type === "input" && el.props.type === "number").props.value, "");
  });

  test("the bar's choices are links, and the group is chosen by going to its address; nothing is fetched", async () => {
    const page = await handDrawn("participant", 3);
    const select = page.elements().find((el) => el.type === "select");
    assert.ok(select && !select.props.disabled, "no group to choose");
    select.props.onChange({ currentTarget: { value: B }, target: { value: B } });
    assert.deepEqual(browser.pushed.slice(-1), [`/see-as/${RUN.agi}/participant/weeks/3?group=${B}`]);
    assert.deepEqual(fetched, []);
  });

  /**
   * The group is in the query, and the router keeps a page's components across
   * a change of query alone: the page keys the week by the group, so what was
   * typed for one group is gone for another, as the bar says. Drawn by hand in
   * a holder the test hands the page's next element to, as the router does.
   */
  test("another group chosen from the bar draws the week afresh: nothing typed for one group is shown for the other", async () => {
    const weekOf = async (query) => {
      const opened = await open("zach", SeeAs.week, at("participant", 5), query);
      let found = null;
      const walk = (node) => {
        if (found || !node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(walk);
        if (typeof node.type === "function" && node.type.name === "SeeAsWeek") found = { key: node.key, props: node.props };
        walk(node.props?.children);
      };
      walk(opened.element);
      assert.ok(found, "the page did not draw the week");
      return found;
    };
    const first = await weekOf({});
    const other = await weekOf({ group: B });
    assert.notEqual(first.props.groupId, B, "the page opened on the other group");
    assert.equal(other.props.groupId, B);
    const live = { set: null };
    function Holder() {
      const [now, setNow] = globalThis[HAND].useState(first);
      live.set = setNow;
      return createElement(Hand.SeeAsWeek, { key: now.key, ...now.props });
    }
    const page = makeHandRenderer(HAND);
    await page.mount(createElement(Holder));
    const handed = async (next) => {
      live.set(next);
      await page.settle();
    };
    const label = "What would change your mind?";
    type(boxLabelled(page, label), "A made-up answer for the first group.");
    await page.settle();
    assert.equal(boxLabelled(page, label).props.value, "A made-up answer for the first group.");

    // The same group drawn again: what was typed stays, so it is the group's key that lets it go below.
    await handed({ key: first.key, props: { ...first.props } });
    assert.equal(boxLabelled(page, label).props.value, "A made-up answer for the first group.");

    await handed(other);
    assert.equal(boxLabelled(page, label).props.value, "", "what was typed for one group is drawn for another");
    assert.deepEqual(fetched, []);
    assert.deepEqual(browser.writes, []);
  });
});

// ---------------------------------------------------------------------------
// 4. A course with no groups yet
// ---------------------------------------------------------------------------

describe("4. a course with no groups yet", () => {
  const noGroups = () => {
    for (const path of world.db.paths()) if (path.startsWith("courseGroups/") && path.split("/").length === 2) world.db.poke(path, { archived: true });
  };

  test("participant, facilitator and co-facilitator still open: no group named, no session, one staff line, no chooser", async () => {
    noGroups();
    for (const role of ["participant", "facilitator", "co-facilitator"]) {
      const { text, html } = await drawn("zach", role, 5);
      assert.ok(text.includes(words.NO_GROUPS_YET_LINE), `${role}: ${text}`);
      assert.ok(!/Tonight|Hallward B12|Your next session/.test(text), `${role}: a session card`);
      assert.ok(!/<select/.test(html), `${role}: a group to choose`);
      assert.ok(/<textarea/.test(html), `${role}: no boxes`);
      for (const name of ["Group A", "Group B", "Group C", "Group D", "Rahul", "Sofia"]) assert.ok(!text.includes(name), `${role} names ${name}`);
    }
  });

  test("each section is due in its words with no day, by the course's own day-before time", async () => {
    noGroups();
    const { text, html } = await drawn("zach", "participant", 5);
    // CHANGED ON PURPOSE: each section of the list says its time and when it is due on one line, the due words
    // starting lower case after the dot, and a time written as one number of minutes is said short ("40 min").
    // CHANGED ON PURPOSE again: one markup carries the list's two forms, so each is read alone. Above the
    // sections (a tablet, a phone) as before; beside them (a laptop) the row to do next says so first.
    const above = textOf(asAboveSections(sectionListHtml(html)));
    const beside = textOf(asBesideSections(sectionListHtml(html)));
    assert.ok(above.includes("30 min · by noon the day before your session"), above);
    assert.ok(above.includes("40 min · before your session Next"), above);
    assert.ok(beside.includes("30 min · by noon the day before your session"), beside);
    assert.ok(beside.includes("Next · 40 min · before your session"), beside);
    assert.ok(!beside.includes("before your session Next"), beside);
    assert.ok(!/(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Nov|Dec)/.test(text.slice(text.indexOf("This week"))), "a due line names a day");
    // With the course's time unset, the same line says the end of the day, in both forms.
    world.db.poke(`courses/${COURSE.agi}`, { dayBeforeDueTime: null });
    const unset = sectionListHtml((await drawn("zach", "participant", 5)).html);
    assert.ok(textOf(asAboveSections(unset)).includes("30 min · by the end of the day before your session"));
    assert.ok(textOf(asBesideSections(unset)).includes("30 min · by the end of the day before your session"));
  });
});

// ---------------------------------------------------------------------------
// 5. Start here and the Glossary
// ---------------------------------------------------------------------------

describe("5. Start here and the Glossary, for each reader", () => {
  const guide = async (Page, role, query = {}) => {
    const opened = await open("zach", Page, { runId: RUN.agi, role }, query);
    assert.equal(opened.to, null, `${role}: sent to ${opened.to}`);
    return textOf(renderToStaticMarkup(opened.element));
  };

  test("Start here's On this site names who reads each reader's reflections, as their own Start here does", async () => {
    const participant = await guide(SeeAs.startHere, "participant", { group: B });
    assert.ok(participant.includes(guideWords.onThisSiteWords({ facilitatorFirstNames: ["Rahul", "Sofia"], leadFirstName: "Claudia", asFacilitator: false })), participant);
    const coFacilitator = await guide(SeeAs.startHere, "co-facilitator", { group: B });
    assert.ok(coFacilitator.includes(guideWords.onThisSiteWords({ facilitatorFirstNames: ["Rahul", "Sofia"], leadFirstName: "Claudia", asFacilitator: false })));
    assert.ok(coFacilitator.includes(words.CO_FACILITATOR_LINE));
    const facilitator = await guide(SeeAs.startHere, "facilitator", { group: B });
    assert.ok(facilitator.includes(guideWords.onThisSiteWords({ facilitatorFirstNames: [], leadFirstName: "Claudia", asFacilitator: true })), facilitator);
  });

  test("the Glossary reads the same to every reader it opens to", async () => {
    const texts = await Promise.all(["participant", "facilitator", "co-facilitator"].map((role) => guide(SeeAs.glossary, role, { group: B })));
    const page = (text) => text.slice(text.indexOf("Glossary", text.indexOf("Week 6")));
    assert.ok(page(texts[0]).length > 50, texts[0]);
    for (const text of texts) assert.equal(page(text), page(texts[0]));
  });

  test("somebody with a place and no group yet: the same door as week 1, here shut, in one line", async () => {
    for (const Page of [SeeAs.startHere, SeeAs.glossary]) {
      const text = await guide(Page, "no-group");
      // CHANGED ON PURPOSE: no staff line any more, only the page's one line.
      assert.ok(!text.includes("This follows today’s rules") && text.includes("Somebody with a place and no group yet can’t open this page today."), text);
    }
  });

  test("on a course with no groups yet, Start here names the facilitators by the line's general form", async () => {
    for (const path of world.db.paths()) if (path.startsWith("courseGroups/") && path.split("/").length === 2) world.db.poke(path, { archived: true });
    const text = await guide(SeeAs.startHere, "participant");
    assert.ok(text.includes(guideWords.onThisSiteWords({ facilitatorFirstNames: [], leadFirstName: "Claudia", asFacilitator: false })), text);
    assert.ok(text.includes("Your facilitators"), text);
  });

  test("the same gate as the week pages, and nothing written", async () => {
    const before = everything();
    for (const Page of [SeeAs.startHere, SeeAs.glossary]) {
      for (const who of ["chloe", "rahul", "tess", "lloyd", "nobody"]) assert.equal((await open(who, Page, { runId: RUN.agi, role: "participant" })).to, "/learn", who);
      assert.match((await open(null, Page, { runId: RUN.agi, role: "participant" })).to, /^\/login\?next=/);
      assert.equal((await open("claudia", Page, { runId: RUN.agi, role: "participant" })).to, null);
    }
    assert.equal(everything(), before);
  });

  test("the bar moves between the week pages, Start here and the Glossary, keeping the reader and the group", async () => {
    const opened = await open("zach", SeeAs.startHere, { runId: RUN.agi, role: "facilitator" }, { group: B });
    const html = renderToStaticMarkup(opened.element);
    for (const href of [`/see-as/${RUN.agi}/facilitator/weeks/3?group=${B}`, `/see-as/${RUN.agi}/facilitator/glossary?group=${B}`, `/see-as/${RUN.agi}/facilitator/start-here?group=${B}`]) {
      assert.ok(html.includes(`href="${href.replace(/&/g, "&amp;")}"`), href);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. The ways in
// ---------------------------------------------------------------------------

const { seeItAsLinkFor } = await loadTs(join("features", "courses", "seeItAs", "link.ts"));
const learn = (...parts) => loadTs(join("app", "(app)", "learn", "[runId]", ...parts, "page.tsx"));
const Member = { startHere: (await learn("start-here")).default, glossary: (await learn("glossary")).default };

describe("6. See it as on the member's own pages, for whoever See it as admits", () => {

  test("an admin's own week page carries it, to the same week for a participant; nobody else's does", async () => {
    const admin = await w.weekShell("zach", 3);
    assert.equal(admin.props.seeItAsHref, `/see-as/${RUN.agi}/participant/weeks/3`);
    const page = await w.weekPage("zach", 3);
    assert.ok(page.html.includes(`href="/see-as/${RUN.agi}/participant/weeks/3"`), "the week page draws no See it as");
    for (const who of ["chloe", "rahul", "sofia"]) {
      const shell = await w.weekShell(who, 3);
      assert.equal(shell.props?.seeItAsHref, undefined, who);
      assert.ok(!(await w.weekPage(who, 3)).html.includes("/see-as/"), `${who} is offered See it as`);
    }
  });

  test("Start here and the Glossary carry it for an admin, and for nobody else", async () => {
    for (const [Page, kind] of [[Member.startHere, "start-here"], [Member.glossary, "glossary"]]) {
      const admin = await open("zach", Page, { runId: RUN.agi });
      assert.equal(admin.element.props.seeItAsHref, `/see-as/${RUN.agi}/participant/${kind}`, kind);
      assert.ok(renderToStaticMarkup(admin.element).includes(`href="/see-as/${RUN.agi}/participant/${kind}"`), kind);
      for (const who of ["chloe", "rahul"]) assert.equal((await open(who, Page, { runId: RUN.agi })).element.props.seeItAsHref, undefined, `${who}: ${kind}`);
    }
  });

  test("the lead is offered it wherever the member's pages open to them, and never in a view-as session", async () => {
    const asked = async (who, viewAs = false) => {
      world.course = true;
      world.viewAs = viewAs;
      try {
        return await seeItAsLinkFor({ user: sessionOf(who), run: { id: RUN.agi } }, { kind: "week", weekNumber: 2 });
      } finally {
        world.course = false;
        world.viewAs = false;
      }
    };
    assert.equal(await asked("claudia"), `/see-as/${RUN.agi}/participant/weeks/2`);
    assert.equal(await asked("zach"), `/see-as/${RUN.agi}/participant/weeks/2`);
    for (const who of ["tess", "lloyd", "rahul", "chloe"]) assert.equal(await asked(who), null, who);
    // An admin viewing the site as the lead: the session is the lead's, and the marker shuts it.
    assert.equal(await asked("claudia", true), null);
  });
});

// ---------------------------------------------------------------------------
// 7. What staff are told on their own view, and "Other weeks"
// ---------------------------------------------------------------------------

describe("7. on the member's own week page: one line for staff who do not take part, and Other weeks", () => {
  const count = (text, words) => text.split(words).length - 1;

  test("an admin with no place: one line saying what the page leaves out, carrying See it as; Other weeks beside a week in sections", async () => {
    for (const n of [3, 5]) {
      const { text, html } = await w.weekPage("zach", n);
      assert.equal(count(text, words.STAFF_NO_PLACE_LINE), 1, `week ${n}: ${text}`);
      assert.equal(count(html, `href="/see-as/${RUN.agi}/participant/weeks/${n}"`), 1, `week ${n}: See it as is not drawn once`);
      assert.ok(!text.includes(words.STAFF_NO_GROUP_LINE));
    }
    const sections = await w.weekPage("zach", 5);
    // Week 4 is published; week 6 is not, and staff open it: both are listed, by title and number, week 6 marked.
    assert.ok(sections.text.includes(`${words.OTHER_WEEKS} Week 4 readings Week 4 Week 6 readings Week 6 Unpublished`), sections.text);
    // A week with its own This week keeps its old layout: no column on the right.
    assert.ok(!(await w.weekPage("zach", 3)).text.includes(words.OTHER_WEEKS));
  });

  test("a facilitator of the run whose group is not made yet: the other line, and no See it as", async () => {
    world.db.seed("users/ivo", { uid: "ivo", email: "ivo@example.com", displayName: "Ivo Marsh", role: "member", suRecognised: false });
    world.db.poke(`courseRuns/${RUN.agi}`, { runFacilitatorUids: ["ivo"] });
    const { text, html } = await w.weekPage("ivo", 5);
    assert.equal(count(text, words.STAFF_NO_GROUP_LINE), 1, text);
    assert.ok(!text.includes(words.STAFF_NO_PLACE_LINE));
    assert.ok(!html.includes("/see-as/"), "a facilitator is offered See it as");
    assert.ok(text.includes(words.OTHER_WEEKS));
  });

  test("somebody taking part: no line, and Other weeks under their session card", async () => {
    const { text } = await w.weekPage("chloe", 5);
    for (const line of [words.STAFF_NO_PLACE_LINE, words.STAFF_NO_GROUP_LINE]) assert.ok(!text.includes(line));
    assert.ok(/Tonight/.test(text), "no session card");
    assert.ok(text.indexOf(words.OTHER_WEEKS) > text.search(/Tonight/), "Other weeks is not under the session card");
    // A facilitator taking part as themselves is somebody taking part too.
    const rahul = await w.weekPage("rahul", 5);
    for (const line of [words.STAFF_NO_PLACE_LINE, words.STAFF_NO_GROUP_LINE]) assert.ok(!rahul.text.includes(line));
  });

  test("Other weeks: for somebody taking part, only a week open to them; for staff, every week either side there is, marked when unpublished", async () => {
    // CHANGED ON PURPOSE: staff open every week there is, so a week not published yet is listed for them, marked as
    // the page's own head marks it, rather than left out and the column left blank.
    world.db.poke(`courseRuns/${RUN.agi}/weeks/w04`, { published: false });
    const chloe = await w.weekPage("chloe", 5);
    assert.ok(!chloe.text.includes(words.OTHER_WEEKS), chloe.text.slice(chloe.text.indexOf("Other"), chloe.text.indexOf("Other") + 60));
    const zach = await w.weekPage("zach", 5);
    assert.ok(zach.text.includes(`${words.OTHER_WEEKS} Week 4 readings Week 4 Unpublished Week 6 readings Week 6 Unpublished`), zach.text);
    assert.ok(zach.html.includes(`href="/learn/${RUN.agi}/weeks/4"`), "the unpublished week is not a way to it");
  });

  test("staff with no week either side and no session card: no right-hand column at all, rather than a blank one", async () => {
    // Weeks 4 and 6 taken away: week 5 has no week either side.
    for (const id of ["w04", "w06"]) {
      await world.db.collection("courseRuns").doc(RUN.agi).collection("weeks").doc(id).delete();
      assert.equal(world.db.read(`courseRuns/${RUN.agi}/weeks/${id}`), undefined);
    }
    const zach = await w.weekPage("zach", 5);
    assert.ok(!zach.text.includes(words.OTHER_WEEKS), zach.text);
    assert.match(zach.html, /class="sectioned noSide"/, "a blank right-hand column");
    // Somebody taking part keeps the page as it was.
    assert.doesNotMatch((await w.weekPage("chloe", 5)).html, /noSide/);
  });

  test("an admin who is also named a facilitator of the run, with no group: the facilitator's line, carrying See it as", async () => {
    world.db.poke(`courseRuns/${RUN.agi}`, { runFacilitatorUids: ["zach"] });
    const { text, html } = await w.weekPage("zach", 5);
    assert.equal(count(text, words.STAFF_NO_GROUP_LINE), 1, text);
    assert.ok(!text.includes(words.STAFF_NO_PLACE_LINE), text);
    assert.equal(count(html, `href="/see-as/${RUN.agi}/participant/weeks/5"`), 1);
  });
});

// ---------------------------------------------------------------------------
// 8. The sealed predictions card
// ---------------------------------------------------------------------------

describe("8. the sealed predictions card, as a reader who has sealed nothing meets it", () => {
  test("on the week it is sealed in: drawn open to fill in for a participant, a co-facilitator and a facilitator of the group", async () => {
    sealedInWeekFive();
    for (const role of ["participant", "co-facilitator", "facilitator"]) {
      const { text } = await drawn("zach", role, 5, { group: B });
      for (const words of [predictionWords.PREDICTIONS_HEADING, "MY LAMP CARD", predictionWords.SEAL_BUTTON]) assert.ok(text.includes(words), `${role}: no ${words}`);
    }
  });

  test("not on a week that holds no card, not for a place with no group yet, and not on a course with none", async () => {
    sealedInWeekFive();
    assert.ok(!(await drawn("zach", "participant", 3, { group: B })).text.includes(predictionWords.PREDICTIONS_HEADING));
    world.db.poke(`courseRuns/${RUN.agi}`, { groupsGoOutOn: "2026-12-31" });
    const none = await drawn("zach", "no-group", 5);
    assert.ok(!none.text.includes(predictionWords.PREDICTIONS_HEADING), none.text);
    world.db.poke(`courses/${COURSE.agi}`, { predictionCard: null });
    assert.ok(!(await drawn("zach", "participant", 5, { group: B })).text.includes(predictionWords.PREDICTIONS_HEADING));
  });

  test("on a course with no groups: a participant meets it by the run's own calendar; a facilitator with no group runs none and has none", async () => {
    sealedInWeekFive();
    for (const path of world.db.paths()) if (path.startsWith("courseGroups/") && path.split("/").length === 2) world.db.poke(path, { archived: true });
    assert.ok((await drawn("zach", "participant", 5)).text.includes(predictionWords.SEAL_BUTTON));
    assert.ok(!(await drawn("zach", "facilitator", 5)).text.includes(predictionWords.PREDICTIONS_HEADING));
  });
});

