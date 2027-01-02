/**
 * "SEE IT AS" ON A COURSE'S HOME: who reaches it, what each reader is drawn,
 * that nothing pressed there leaves the page, and the way in from the real
 * course home.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The world is `tests/lib/weekBlocksPageWorld.mjs` (AGI Strategy's run in week
 * 3, Tue 17 Nov 2026 at noon: Claudia leads the programme, Zach is an admin,
 * Rahul and Sofia run Group B, Chloe is in it), with a Start here and a
 * Glossary on the run.
 *
 *  1. THE GATE: an admin and the programme's lead open the home for every
 *     reader; the lead of another programme, its reviewer, the run's track
 *     lead, committee recognised and not, a facilitator, a participant and a
 *     member on nothing are sent to My programmes; signed out, to sign in; a
 *     view-as session, to the member's own course home. Nothing is written.
 *     "Back to my view" is the admin's own course home, and for the lead (whom
 *     the course home does not admit) the Weeks tab.
 *  2. EACH READER, DRAWN: a participant in Group B (the head, the session card
 *     with Add to calendar, the time question unanswered, This week, the
 *     weeks, marks with none filled in, the group's facilitators and nobody
 *     else, the way out drawn and leading nowhere); a facilitator of it (the
 *     staff line, their group's card with nobody in it, no marks); a
 *     co-facilitator (a participant's home and its staff line); somebody with
 *     a place and no group yet (the home does not open to them today: one
 *     line). Every link stays in "See it as" or leads nowhere, but "Back to my
 *     view"; and nobody's name is drawn but the group's facilitators'.
 *  3. NOTHING LEAVES THE PAGE: each reader's home drawn in a browser that is
 *     no browser, with `fetch` failing the test on any call, the browser's
 *     database recorded and My work's copy of the weeks recorded: the time
 *     question answered (the route's own words, kept in the card) and Add to
 *     calendar pressed (one staff line, no link). Nothing is called or
 *     written, and drawn again it is all gone.
 *  4. THE WAY IN: "See it as" on the real course home, for an admin; nobody
 *     else's home carries it, and never a view-as session. The week pages'
 *     own way back to the course home now stays in "See it as" too.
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
import { glossaryDoc, startHereDoc } from "./lib/guideFixture.mjs";
import { B, NOW, RUN, makeWeekBlocksPageWorld, textOf } from "./lib/weekBlocksPageWorld.mjs";

mock.timers.enable({ apis: ["Date"], now: NOW });

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const w = await makeWeekBlocksPageWorld("__seeAsHome");
const { world, loadTs, sessionOf, everything } = w;
const SeeAs = {
  layout: (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "layout.tsx"))).default,
  home: (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "page.tsx"))).default,
  week: (await loadTs(join("app", "(app)", "see-as", "[runId]", "[role]", "weeks", "[n]", "page.tsx"))).default,
};
const MemberHome = (await loadTs(join("app", "(app)", "learn", "[runId]", "page.tsx"))).default;
const words = await loadTs(join("lib", "courses", "seeItAs", "words.ts"));
const memberWords = await loadTs(join("lib", "courses", "memberPageWords.ts"));
const timeWords = await loadTs(join("lib", "courses", "timeAnswer", "words.ts"));
const { LEAVE_LINK } = await loadTs(join("lib", "courses", "leavingWords.ts"));
const { GO_TO_ANOTHER_SESSION } = await loadTs(join("lib", "courses", "visitRequest", "words.ts"));
const { CHANGE_GROUP_FOR_GOOD } = await loadTs(join("lib", "courses", "moveRequest", "words.ts"));
const { seeItAsLinkFor } = await loadTs(join("features", "courses", "seeItAs", "link.ts"));

const ROLES = ["participant", "facilitator", "co-facilitator", "no-group"];
const HOME = `/see-as/${RUN.agi}`;

/** Kit is committee the Students' Union has not recognised. The run has a Start here and a Glossary. */
function seed() {
  w.reset();
  world.db.seed("users/kit", { uid: "kit", email: "kit@example.com", displayName: "Kit Moreau", role: "committee", suRecognised: false });
  world.db.poke(`courseRuns/${RUN.agi}`, { startHere: startHereDoc(), glossary: glossaryDoc() });
}

beforeEach(() => {
  mock.timers.setTime(NOW.getTime());
  seed();
});

/** A server page or layout as `who`: the element it hands back, or where it sent them. */
async function open(who, Page, params, searchParams = {}, { viewAs = false } = {}) {
  world.user = who ? sessionOf(who) : null;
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

const at = (role) => ({ runId: RUN.agi, role });

/** The home as the server sends it, for `role` in Group B (or none for a place with no group). */
async function drawn(role, who = "zach") {
  const opened = await open(who, SeeAs.home, at(role), role === "no-group" ? {} : { group: B });
  assert.equal(opened.to, null, `${who} as ${role}: sent to ${opened.to}`);
  const html = renderToStaticMarkup(opened.element);
  return { html, text: textOf(html), element: opened.element };
}

/** Every address a link on the page goes to. */
const hrefsOf = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

// ---------------------------------------------------------------------------
// 1. The gate
// ---------------------------------------------------------------------------

describe("1. who reaches the course home in See it as", () => {
  test("an admin and the programme's lead open it for every reader, and nothing is written", async () => {
    const before = everything();
    for (const who of ["zach", "claudia"]) {
      for (const role of ROLES) {
        assert.equal((await open(who, SeeAs.layout, at(role))).to, null, `${who}: the layout sends them away as ${role}`);
        assert.equal((await open(who, SeeAs.home, at(role))).to, null, `${who}: the home sends them away as ${role}`);
      }
    }
    assert.equal(everything(), before, "opening See it as wrote something");
  });

  test("everybody else is sent where the learning space sends them; signed out, to sign in", async () => {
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
    for (const [who, what] of away) assert.equal((await open(who, SeeAs.home, at("participant"))).to, "/learn", what);
    assert.match((await open(null, SeeAs.home, at("participant"))).to, /^\/login\?next=%2Fsee-as%2F/);
  });

  test("in a view-as session the admin is the member: sent to the member's own course home", async () => {
    assert.equal((await open("chloe", SeeAs.home, at("participant"), {}, { viewAs: true })).to, `/learn/${RUN.agi}`);
    // A marker naming the session's own uid is stale, not a session.
    assert.equal((await open("zach", SeeAs.home, at("participant"), {}, { viewAs: true })).to, null);
  });

  test("an address that is no reader goes to a participant's home", async () => {
    assert.equal((await open("zach", SeeAs.home, at("somebody"))).to, `${HOME}/participant`);
  });

  test("Back to my view: the admin's own course home; for the lead, whom the course home does not admit, the Weeks tab", async () => {
    const admin = await drawn("participant");
    assert.match(admin.html, new RegExp(`href="/learn/${RUN.agi}"[^>]*>${words.BACK_TO_MY_VIEW}<`));
    const lead = await drawn("participant", "claudia");
    assert.match(lead.html, /href="\/admin\/admissions\/forms\/[^"]+\/programmes\/[^"]+\/weeks"[^>]*>Back to my view</);
    // See it as widens nothing: the lead still cannot open the member's own course home.
    assert.equal((await open("claudia", MemberHome, { runId: RUN.agi })).to, "/learn");
  });
});

// ---------------------------------------------------------------------------
// 2. Each reader, drawn
// ---------------------------------------------------------------------------

/** The people taking part in Group B, every one a real person: none is named on any reader's course home. */
const GROUP_B_PEOPLE = ["Chloe", "Farah", "Kofi"];

/** The page below the bar (whose choice of group names each group's facilitators, as the bar's choice of group does on every See it as page). */
const bodyOf = (text) => text.slice(text.indexOf("My programmes"));

describe("2. each reader, as the member's own course home draws them", () => {
  test("a participant: the head, the session card, the time question unanswered, This week, the weeks and marks with none filled in", async () => {
    const { text, html } = await drawn("participant");
    assert.ok(text.includes(words.seeingAsWords("participant")), text.slice(0, 200));
    assert.match(html, /aria-current="page"[^>]*>Course home</, "the bar does not say the course home is the page");
    for (const expected of ["Group B · Tuesdays 6pm · Hallward B12 · with Rahul and Sofia", "Tonight", "Add to calendar", "Can you make this time most weeks?", "This week", "The 6 weeks"]) {
      assert.ok(text.includes(expected), `no ${expected}: ${text}`);
    }
    // Marks: one "Not yet" per session, never the card for somebody still to be placed.
    assert.ok(text.includes(memberWords.YOUR_MARKS) && text.includes(memberWords.MARKS_LINE), text);
    assert.ok(!text.includes(memberWords.MARKS_BEFORE_GROUP), "a participant in a group is told they will be placed");
    // Nothing said: the card offers every answer, and says nothing was saved.
    for (const said of [timeWords.savedWords("yes"), timeWords.savedWords("mostWeeks"), timeWords.savedWords("cant")]) assert.ok(!text.includes(said), said);
  });

  test("a participant's session card: everything somebody who has said nothing is offered, each a button and none a way to another page", async () => {
    const { html } = await drawn("participant");
    for (const label of ["Can’t make it", "I’m joining online", GO_TO_ANOTHER_SESSION, CHANGE_GROUP_FOR_GOOD]) {
      const button = [...html.matchAll(/<button\b[^>]*>((?:(?!<\/button>).)*)<\/button>/gs)].find((m) => textOf(m[1]) === label);
      assert.ok(button, `the card does not offer ${label}, as a button`);
    }
    // Buttons, never links: no way to another page, the request pages included. (Pressing each: section 3.)
    for (const page of ["another-session", "change-group"]) assert.ok(!html.includes(`/${page}`), `${page} is linked`);
  });

  test("a participant's group: its facilitators by name, and nobody else in it", async () => {
    const { text } = await drawn("participant");
    assert.ok(text.includes("Your group Group B") && text.includes("Facilitators: Rahul and Sofia"), text);
    for (const name of GROUP_B_PEOPLE) assert.ok(!bodyOf(text).includes(name), `${name} is named`);
  });

  test("every link stays in See it as or leads nowhere, but Back to my view; the way out is drawn and leads nowhere", async () => {
    for (const role of ["participant", "facilitator", "co-facilitator"]) {
      const { html, text } = await drawn(role);
      const out = hrefsOf(html).filter((href) => !href.startsWith(`${HOME}/`) && !href.startsWith("mailto:"));
      assert.deepEqual(out, [`/learn/${RUN.agi}`], `${role}: a link leaves See it as`);
      // Start here and the Glossary, within See it as, for the same reader and group.
      for (const page of ["start-here", "glossary"]) assert.ok(hrefsOf(html).includes(`${HOME}/${role}/${page}?group=${B}`), `${role}: no ${page}`);
      if (role !== "facilitator") assert.ok(text.includes(LEAVE_LINK), `${role}: the way out is not drawn`);
    }
  });

  test("a facilitator: the staff line, their group's card with nobody in it, and no marks", async () => {
    const { text } = await drawn("facilitator");
    assert.equal(text.split(words.FACILITATOR_HOME_LINE).length - 1, 1, text);
    assert.ok(text.includes("You facilitate Group B"), text);
    // No people part at all: not even the line for a group nobody is placed in, which would be false.
    assert.ok(!/No one is placed|names come when/i.test(text), text);
    assert.ok(!text.includes(memberWords.YOUR_MARKS), "a facilitator has marks");
    for (const name of GROUP_B_PEOPLE) assert.ok(!bodyOf(text).includes(name), `${name} is named`);
    // The staff line is the facilitator's, and the course home's alone.
    assert.ok(!(await drawn("participant")).text.includes(words.FACILITATOR_HOME_LINE));
    const week = await open("zach", SeeAs.week, { runId: RUN.agi, role: "facilitator", n: "3" }, { group: B });
    assert.ok(!textOf(renderToStaticMarkup(week.element)).includes(words.FACILITATOR_HOME_LINE));
  });

  test("a co-facilitator: a participant's home, with the co-facilitator's staff line", async () => {
    const co = await drawn("co-facilitator");
    const participant = await drawn("participant");
    assert.ok(co.text.includes(words.CO_FACILITATOR_LINE), co.text);
    assert.equal(bodyOf(co.text), bodyOf(participant.text));
  });

  // CHANGED ON PURPOSE: the staff line that said this reader followed today's rules is gone, with those rules. On
  // this combined form the home still does not open to them (week 1 alone does, through its door); on a course of a
  // per-course term it does (tests/course-intake-place-no-group.test.mjs).
  test("somebody with a place and no group yet: on a combined form the home does not open to them, in one line, with no staff line", async () => {
    const { text } = await drawn("no-group");
    assert.ok(text.includes(words.cannotOpenWords("no-group")), text);
    assert.equal("NO_GROUP_YET_LINE" in words, false, "the staff line is gone");
    assert.ok(!text.includes("The 6 weeks"), text);
  });

  test("the group chosen is the one asked for", async () => {
    const opened = await open("zach", SeeAs.home, at("participant"), { group: "agi-autumn-2026-thursday__grp00002" });
    const text = textOf(renderToStaticMarkup(opened.element));
    assert.ok(text.includes("Group A · Thursdays 6pm"), text.slice(0, 900));
  });
});

// ---------------------------------------------------------------------------
// 3. Nothing leaves the page
// ---------------------------------------------------------------------------

const HAND = "__seeAsHomeHand";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const sheets = new Set();
for (const file of walkSource(SRC)) for (const [, specifier] of readFileSync(file, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) sheets.add(specifier);
const browser = { writes: [], synced: [], h: createElement };
globalThis.__seeAsHomeBrowser = browser;
const SYNC_STUB = "export function useSyncTasks(...args) { globalThis.__seeAsHomeBrowser.synced.push(args); }\nexport function SyncTasksTrigger() { return null; }";
const hand = createLoader({
  stubs: new Map([
    ["react", stubSource(HAND)],
    ["next/link", "export default function Link({ href, children, prefetch, scroll, ...rest }) { return globalThis.__seeAsHomeBrowser.h('a', { href, ...rest }, children); }"],
    [
      "next/navigation",
      "export function useRouter() { return { push() {}, replace() {}, refresh() {}, back() {} }; }\n" +
        "export function usePathname() { return '/see-as'; }\nexport function useSearchParams() { return new URLSearchParams(); }",
    ],
    ["@/components/motion/PageEnter", "export default function PageEnter({ className, children }) { return globalThis.__seeAsHomeBrowser.h('div', { className }, children); }"],
    [
      "@/components/ui/Modal",
      "export default function Modal({ open, onClose, ariaLabel, children }) {\n" +
        "  return open ? globalThis.__seeAsHomeBrowser.h('div', { role: 'dialog', 'aria-label': ariaLabel }, typeof children === 'function' ? children(onClose) : children) : null;\n}",
    ],
    ["@/lib/firebase/client", "export function getClientDb() { globalThis.__seeAsHomeBrowser.writes.push('getClientDb'); return {}; }"],
    [
      "firebase/firestore",
      ["doc", "getDoc", "setDoc", "updateDoc", "addDoc", "deleteDoc", "writeBatch", "runTransaction", "onSnapshot", "collection", "query", "where"]
        .map((name) => `export function ${name}() { globalThis.__seeAsHomeBrowser.writes.push(${JSON.stringify(name)}); return {}; }`)
        .join("\n") + "\nexport function serverTimestamp() { return null; }",
    ],
    // My work's copy of the course weeks, which the real course home's shell makes: recorded, never expected.
    ["./useSyncTasks", SYNC_STUB],
    ["@/features/courses/useSyncTasks", SYNC_STUB],
    ...[...sheets].map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});
const Hand = {
  SeeAsHome: (await hand.loadTs(join("features", "courses", "seeItAs", "SeeAsHome.tsx"))).default,
  SeeAsBar: (await hand.loadTs(join("features", "courses", "seeItAs", "SeeAsBar.tsx"))).default,
};

/** The props the server page hands its two client parts, by their names. */
function partsOf(element) {
  const found = {};
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node.type === "function" && ["SeeAsHome", "SeeAsBar"].includes(node.type.name)) found[node.type.name] = node.props;
    walk(node.props?.children);
  };
  walk(element);
  return found;
}

/** The home, drawn in a browser that is no browser. */
async function handDrawn(role) {
  const opened = await open("zach", SeeAs.home, at(role), { group: B });
  const parts = partsOf(opened.element);
  assert.ok(parts.SeeAsHome && parts.SeeAsBar, `${role}: the page did not draw the home`);
  const renderer = makeHandRenderer(HAND);
  await renderer.mount(createElement("div", null, createElement(Hand.SeeAsBar, parts.SeeAsBar), createElement(Hand.SeeAsHome, parts.SeeAsHome)));
  return renderer;
}

const buttonSaying = (page, said) => page.elements().find((el) => el.type === "button" && JSON.stringify(el.children).includes(said));

describe("3. nothing answered or pressed on the course home in See it as leaves the page", () => {
  let fetched;
  const kept = {};
  before(() => {
    for (const name of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame", "navigator"]) kept[name] = Object.getOwnPropertyDescriptor(globalThis, name);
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
    for (const name of ["window", "document", "requestAnimationFrame", "cancelAnimationFrame", "navigator"]) {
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
    browser.synced.length = 0;
  });

  for (const role of ["participant", "co-facilitator"]) {
    test(`as ${role}: the time question answered and Add to calendar pressed, all in the page`, async () => {
      const before = everything();
      const page = await handDrawn(role);

      const yes = buttonSaying(page, "Yes");
      assert.ok(yes && !yes.props.disabled, "no Yes to press");
      yes.props.onClick();
      await page.settle();
      assert.ok(page.text().includes(timeWords.savedWords("yes")), `the answer is not shown: ${page.text().slice(0, 600)}`);

      const calendar = buttonSaying(page, "Add to calendar");
      assert.ok(calendar && !calendar.props.disabled, "no Add to calendar to press");
      calendar.props.onClick();
      await page.settle();
      assert.ok(page.text().includes(words.SEE_AS_NO_CALENDAR_LINK), `no staff line in place of a link: ${page.text().slice(0, 600)}`);

      // The card's own answers are drawn locked, as a view-as session draws them: the three that would send or
      // leave the page cannot be pressed; Can't make it opens its form, in which nothing can be sent.
      for (const label of ["I’m joining online", GO_TO_ANOTHER_SESSION, CHANGE_GROUP_FOR_GOOD]) {
        const button = buttonSaying(page, label);
        assert.ok(button, `no ${label} drawn`);
        assert.equal(button.props.disabled, true, `${label} can be pressed`);
      }
      const cant = buttonSaying(page, "Can’t make it");
      assert.ok(cant && !cant.props.disabled, "no Can’t make it to open");
      cant.props.onClick();
      await page.settle();
      const send = page.elements().find((el) => el.type === "button" && el.props["data-testid"] === "excuse-send");
      assert.ok(send, "Can’t make it opened no form");
      assert.equal(send.props.disabled, true, "the form to be excused can be sent");
      // The only boxes on the page now are the form's own: none takes words.
      const boxes = page.elements().filter((el) => el.type === "textarea");
      assert.ok(boxes.length > 0, "the form to be excused has no box for why");
      for (const box of boxes) assert.equal(box.props.disabled, true, "a box of the form takes words");

      assert.deepEqual(fetched, [], "a request was made");
      assert.deepEqual(browser.writes, [], "the browser's database was reached");
      assert.deepEqual(browser.synced, [], "My work was asked to copy the weeks");
      assert.equal(everything(), before, "the database changed");

      // Drawn again from nothing, as on reload: the answer is gone.
      const again = await handDrawn(role);
      assert.ok(!again.text().includes(timeWords.savedWords("yes")), "the answer survived a reload");
    });
  }

  test("as a facilitator: Add to calendar pressed, nothing called, nothing written, My work untouched", async () => {
    const before = everything();
    const page = await handDrawn("facilitator");
    const calendar = buttonSaying(page, "Add to calendar");
    assert.ok(calendar && !calendar.props.disabled, "no Add to calendar to press");
    calendar.props.onClick();
    await page.settle();
    assert.ok(page.text().includes(words.SEE_AS_NO_CALENDAR_LINK));
    assert.deepEqual(fetched, []);
    assert.deepEqual(browser.writes, []);
    assert.deepEqual(browser.synced, []);
    assert.equal(everything(), before);
  });

  /**
   * The group is in the query, and the router keeps a page's components across
   * a change of query alone: the page keys the home by the group, so what was
   * answered for one group is gone for another, as the bar says. Drawn by hand
   * in a holder the test hands the page's next element to, as the router does.
   */
  test("another group chosen from the bar draws the home afresh: an answer given for one group is not shown for the other", async () => {
    const homeOf = async (query) => {
      const opened = await open("zach", SeeAs.home, at("participant"), query);
      let found = null;
      const walk = (node) => {
        if (found || !node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(walk);
        if (typeof node.type === "function" && node.type.name === "SeeAsHome") found = { key: node.key, props: node.props };
        walk(node.props?.children);
      };
      walk(opened.element);
      assert.ok(found, "the page did not draw the home");
      return found;
    };
    const chosen = await homeOf({ group: B });
    const other = await homeOf({});
    assert.notEqual(other.props.groupId, B, "the page opened on the same group");
    const live = { set: null };
    function Holder() {
      const [now, setNow] = globalThis[HAND].useState(chosen);
      live.set = setNow;
      return createElement(Hand.SeeAsHome, { key: now.key, ...now.props });
    }
    const page = makeHandRenderer(HAND);
    await page.mount(createElement(Holder));
    const handed = async (next) => {
      live.set(next);
      await page.settle();
    };
    buttonSaying(page, "Yes").props.onClick();
    await page.settle();
    assert.ok(page.text().includes(timeWords.savedWords("yes")), "the answer is not shown");

    // The same group drawn again: the answer stays, so it is the group's key that lets it go below.
    await handed({ key: chosen.key, props: { ...chosen.props } });
    assert.ok(page.text().includes(timeWords.savedWords("yes")), "a drawing for the same group lost the answer");

    await handed(other);
    assert.ok(!page.text().includes(timeWords.savedWords("yes")), "the answer given for one group is drawn for another");
    assert.deepEqual(fetched, []);
    assert.deepEqual(browser.writes, []);
  });
});

// ---------------------------------------------------------------------------
// 4. The way in, and the week pages' way back
// ---------------------------------------------------------------------------

/** The real course home's server page as `who`: the props it hands its shell, or where it sent them. */
async function memberHome(who, { viewAs = false } = {}) {
  const opened = await open(who, MemberHome, { runId: RUN.agi }, {}, { viewAs });
  return opened.element ? { props: opened.element.props, to: null } : { props: null, to: opened.to };
}

describe("4. See it as on the real course home, for whoever See it as admits", () => {
  test("an admin's own course home carries it, to the home for a participant, and draws it", async () => {
    const { props } = await memberHome("zach");
    assert.equal(props.seeItAsHref, `${HOME}/participant`);
    await w.asBrowser("zach", 3);
    const html = renderToStaticMarkup(createElement(w.components.RunHome, props));
    assert.equal(html.split(`href="${HOME}/participant"`).length - 1, 1, "the course home does not draw See it as once");
    assert.ok(textOf(html).includes(words.SEE_IT_AS));
  });

  test("nobody else's course home carries it: a participant's, a facilitator's, and their pages handed nothing new", async () => {
    for (const who of ["chloe", "rahul", "sofia"]) {
      const { props } = await memberHome(who);
      assert.ok(props, `${who} cannot open the course home`);
      assert.equal("seeItAsHref" in props, false, who);
      await w.asBrowser(who, 3);
      assert.ok(!renderToStaticMarkup(createElement(w.components.RunHome, props)).includes("/see-as/"), `${who} is offered See it as`);
    }
  });

  test("the lead is offered it wherever the course home opens to them, and never in a view-as session", async () => {
    const asked = async (who, viewAs = false) => {
      world.course = true;
      world.viewAs = viewAs;
      try {
        return await seeItAsLinkFor({ user: sessionOf(who), run: { id: RUN.agi } }, { kind: "home" });
      } finally {
        world.course = false;
        world.viewAs = false;
      }
    };
    assert.equal(await asked("claudia"), `${HOME}/participant`);
    assert.equal(await asked("claudia", true), null);
    for (const who of ["tess", "rahul", "chloe"]) assert.equal(await asked(who), null, who);
    // Today the course home does not open to the lead, so their page never asks.
    assert.equal((await memberHome("claudia")).to, "/learn");
  });

  test("a week page's way back to the course home stays in See it as, for the same reader and group", async () => {
    const week = await open("zach", SeeAs.week, { runId: RUN.agi, role: "participant", n: "5" }, { group: B });
    const html = renderToStaticMarkup(week.element);
    assert.ok(hrefsOf(html).includes(`${HOME}/participant?group=${B}`), "the course's name does not lead to the course home in See it as");
  });
});
