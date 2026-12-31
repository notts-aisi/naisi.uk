/**
 * EVERY WAY BETWEEN AN INTAKE'S PAGES LEADS TO A PAGE THAT OPENS FOR IT.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * The course hub's pages opened to an intake of a per-course term a family at
 * a time, and each family drew its links to the others while those were
 * still shut. This walks the hub as an intake's staff read it: every page the
 * one list says opens for an intake (`INTAKE_HUB_PAGES`,
 * `src/lib/applications/intakes/hubPages.ts`), the head and tab bar over
 * them, and every link each draws to another page of the hub, page after
 * page, until nothing new is found. A redirect is followed like a link. A
 * link to a page of the intake's term outside the intake is reported against
 * a short written list (`TERM_PAGES`), never skipped.
 *
 * The world is `tests/lib/intakeHubWorld.mjs` (Spring 2027's AGI Strategy
 * intake beside Autumn's programme: Tess leads it, Lloyd reviews it, its run
 * has Spring Tuesdays and Spring Thursdays, people told their group) with,
 * on top: the run's groups gone out and its first two weeks written as
 * blocks, a place sent to each of the run's people, a group with no day or
 * time yet, and the clock on Wed 17 Feb 2027, the run's second week. The walk
 * is held at a second moment too: the same intake on Fri 29 Jan 2027, its run
 * a draft, every seat placed and nobody told their group.
 *
 * Held:
 *
 *  1. AS THE INTAKE'S LEAD, AND AS AN ADMIN: every page the list names
 *     answers something other than "There is no programme here"; every link
 *     it draws into the hub leads to a page on the list (or to a forward
 *     that lands on one), and that page answers them, never saying the
 *     group or the person it was opened for is not there; and a link that
 *     matches no page of the hub fails by name. A link to the term's own
 *     pages is one `TERM_PAGES` says serves the reader.
 *  2. AS THE INTAKE'S REVIEWER: each page that is not theirs sends them to
 *     the intake's Review tab, in the same words on every page, and no page
 *     offers them a way anywhere else in the hub; every page counted as
 *     turning them away draws that way back. Review opens for them; Ready to
 *     send, the deciders' alone, turns them away as the rest do, and nothing
 *     drawn for them leads there. A combined form's Ready to send answers
 *     everybody as no programme, as it always has.
 *  3. Link by link: the Weeks list's Review and Notes, a group's page's way
 *     back and its Set the time, All groups' Publish and room pages, and the
 *     tabs, each drawn for an intake exactly where its page opens, and a
 *     combined form's as before. An intake's own Settings is its last tab
 *     from the day it exists; the guided page that sets it up (`set-up`)
 *     opens for it, sits outside the tabs and is never one.
 */
import { after, describe, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { FIELD_VALUE_STUB } from "./lib/applicationsStore.mjs";
import { groupDoc } from "./lib/handoverWorld.mjs";
import { AGI, INTAKE, INTAKE_PATH, PROGRAMME_PATH, ROUND, RUN, SPRING, SPRING_PEOPLE, TERM, TOLD_ON, TUESDAYS, intakeHubSeed } from "./lib/intakeHubWorld.mjs";
import { syntheticWeekDoc } from "./lib/weekBlocksFixture.mjs";
import { makeWeeksTabWorld } from "./lib/weeksTabWorld.mjs";
import { KEPT_STAND_IN, keptStandIn } from "./lib/keptStandIn.mjs";

/** Wed 17 Feb 2027, 10am in London: both groups met for week 1 and Spring Tuesdays for week 2. */
const WHEN = new Date("2027-02-17T10:00:00Z");
mock.timers.enable({ apis: ["Date"], now: WHEN });
after(() => mock.timers.reset());

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HUB = ["app", "(app)", "admin", "admissions", "forms", "[roundId]", "programmes", "[programmeId]"];
const HUB_DIR = join(REPO_ROOT, "src", ...HUB);

/** The Admin SDK's sentinels, with the `FieldPath` a register's notes ask for. */
const FIRESTORE = FIELD_VALUE_STUB.replace(
  "export class Timestamp {}",
  "export class Timestamp {" +
    " static now() { return new Date(); }" +
    " static fromDate(date) { return date; }" +
    " static fromMillis(ms) { return new Date(ms); }" +
    " }" +
    " export class FieldPath { static documentId() { return '__name__'; } }",
);
const w = await makeWeeksTabWorld("__intakeHubLinks", [
  ["firebase-admin/firestore", FIRESTORE],
  // An explainer's page reaches the task emails' push mirror, which no drawing here may call.
  ["@/lib/push/taskNotifications", "export async function mirrorTaskEmailToPush() { throw new Error('no push while a page is drawn'); }"],
  // The placing board reads its data in the browser: nothing, before its script arrives.
  ["@/features/courses/useAllocation", "export function useAllocation() { return { data: null, loading: true, error: null, reload() {}, place: async () => ({ ok: true }), previewPlace: async () => ({ ok: true }), placeTogether: async () => ({ ok: true }) }; }"],
  // The menu's Review N, which an intake's head and its Applications tab draw, is a kept read: the minute cache stood in.
  KEPT_STAND_IN,
]);
const { world, draw, loadTs } = w;
const { INTAKE_HUB_PAGES } = await loadTs(join("lib", "applications", "intakes", "hubPages.ts"));
const DECIDE_WORDS = await loadTs(join("lib", "courses", "facilitating", "decideWords.ts"));

/** A group of the Spring run with no day or time yet. */
const NO_TIME = "agi-spring-2027-no-time__grp00012";
/** A group of Autumn's run with no day or time, for the page Autumn draws it. */
const AUTUMN_NO_TIME = "agi-strategy-autumn-no-time__grp00013";
const NO_PROGRAMME = "There is no programme here";
/** The calm answers of a page about one group or one person who is not there: no link may lead to one. */
const NOT_THERE = ["That group isn’t here", "Nobody to show here", "There’s no coursework to show here", "This person doesn’t hold a place on this course."];

/** One application to the intake with a place sent and taken up, as the send and the reply leave it. */
function placeSent(uid, name) {
  const sent = new Date("2027-01-20T10:00:00Z");
  return {
    termId: TERM,
    intakeId: INTAKE,
    courseId: null,
    uid,
    email: `${uid}@example.com`,
    displayName: name,
    via: "form",
    stage: "sent",
    answers: {},
    sharedSnapshot: null,
    sentAt: sent,
    afterDeadline: false,
    createdAt: sent,
    updatedAt: sent,
    result: { outcome: "accept", sentAt: new Date("2027-01-25T10:00:00Z"), message: "", bookingLink: null, suggestedIntake: null },
    reply: { answer: "coming", at: new Date("2027-01-27T10:00:00Z"), reason: "" },
  };
}

/**
 * A seed with two sent applications to the intake that nobody has read or decided, every one of them its reviewer's
 * to read, and the intake's own entry on its term laid over with `entry` (its switch, say): what the head's number
 * counts.
 */
const withApplicants = (seedOf, entry = {}) => () => {
  const s = seedOf();
  s[`intakeSettings/${TERM}__${INTAKE}`] = { termId: TERM, intakeId: INTAKE, reviewMode: "everyone", reviewsNeeded: 1, batches: [], emailTests: {}, outcomeWording: {}, questionsLockedAt: null };
  for (const [uid, name] of [["bea", "Bea Lindqvist"], ["dina", "Dina Ward"]]) {
    s[`intakeApplications/${TERM}__${INTAKE}__${uid}`] = { ...placeSent(uid, name), result: null, reply: null };
  }
  const term = s[`admissionRounds/${TERM}`];
  s[`admissionRounds/${TERM}`] = { ...term, programmes: { ...term.programmes, [INTAKE]: { ...term.programmes[INTAKE], ...entry } } };
  return s;
};

/** The number drawn beside a link's words (null for none), in a stretch of HTML; undefined when there is no such link. */
function numberBeside(html, label) {
  const link = new RegExp(`<a[^>]*>${label}(?:<span[^>]*>(\\d+)</span>)?</a>`).exec(html ?? "");
  return link ? (link[1] === undefined ? null : Number(link[1])) : undefined;
}
/** The number beside the head's Applications tab. */
const applicationsNumber = (html) => numberBeside(/<nav[^>]*aria-label="Sections"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1], "Applications");

/** The collections that hold an intake's applications and what is kept about them. */
const WHOLE_INTAKE = new Set(["intakeApplications", "intakeReviews", "intakeDecisions", "termRankings", "savedAnswers"]);

/**
 * Every query a database is asked from now on: its collection, whether it ran inside a kept read, whether it only
 * counted, and its limit. `stop` hands the database back as it was.
 */
function spyOnQueries(db) {
  const log = [];
  const original = db.collection;
  // ADDED (December 2026): each query's equality and range clauses too (`wheres`), so a read can be named by them.
  const wrap = (query, path, limit, wheres = []) =>
    new Proxy(query, {
      get(target, key) {
        const value = target[key];
        if (typeof value !== "function") return value;
        if (key === "get") {
          return (...args) => {
            log.push({ path, inside: keptStandIn.inside(), aggregate: target.isAggregate === true, limit, wheres });
            return value.apply(target, args);
          };
        }
        if (key === "limit") return (n) => wrap(value.call(target, n), path, n, wheres);
        if (key === "where") return (...args) => wrap(value.apply(target, args), path, limit, [...wheres, args.slice(0, 2)]);
        if (["select", "orderBy", "count"].includes(key)) return (...args) => wrap(value.apply(target, args), path, limit, wheres);
        return value.bind(target);
      },
    });
  db.collection = (path) => wrap(original(path), path, null);
  return {
    log,
    stop: () => {
      db.collection = original;
    },
  };
}

/** Fri 29 Jan 2027, 10am in London: places sent and taken up, the groups made and filled, nobody told yet. */
const BEFORE = new Date("2027-01-29T10:00:00Z");

function seed() {
  const s = intakeHubSeed();
  s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], status: "running", allocationPublishedAt: TOLD_ON };
  for (const [weekNumber, weekId] of [[1, "w01"], [2, "w02"]]) {
    s[`courseRuns/${SPRING}/weeks/${weekId}`] = syntheticWeekDoc({ weekNumber, title: `Spring week ${weekNumber}` });
  }
  for (const [uid, [name]] of Object.entries(SPRING_PEOPLE)) s[`intakeApplications/${TERM}__${INTAKE}__${uid}`] = placeSent(uid, name);
  s[`courseGroups/${NO_TIME}`] = { ...groupDoc({ runId: SPRING, name: "Spring Fridays", facilitatorUids: [] }), session: null };
  // ADDED (December 2026): an application to facilitate the course, sent, so its page is drawn for what it is (as the
  // reviewer reads it too) and the Facilitators view lists it.
  const sentAt = new Date("2027-01-20T10:00:00Z");
  s[`courseFacilitating/${SPRING}__facapply__mo`] = {
    kind: "application", runId: SPRING, termId: TERM, intakeId: INTAKE, uid: "mo", startedAt: sentAt, answers: {}, questions: [], sentAt,
    decision: null, byUid: "", decidedAt: null, toldAt: null, message: "",
  };
  return s;
}

/** The same intake before its groups have gone out: the run a draft, every seat placed and nobody told. */
function beforeSeed() {
  const s = seed();
  s[`courseRuns/${SPRING}`] = { ...s[`courseRuns/${SPRING}`], status: "draft", allocationPublishedAt: null };
  for (const uid of Object.keys(SPRING_PEOPLE)) {
    const path = `courseEnrolments/${SPRING}__${uid}`;
    s[path] = { ...s[path], allocatedEmailAt: null };
  }
  return s;
}

/** The two moments the walk is held at: each a seed and the clock it is read at. */
const MOMENTS = [
  ["in week 2, the groups gone out", seed, WHEN],
  ["before the groups go out", beforeSeed, BEFORE],
];

// ---------------------------------------------------------------------------
// The hub's pages, as the file system has them
// ---------------------------------------------------------------------------

function* pageFiles(dir) {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* pageFiles(full);
    else if (entry === "page.tsx") yield full;
  }
}

/** Every page under an intake's address: its path with route groups left out ("" for the address itself), and its file. */
const PAGES = [...pageFiles(HUB_DIR)].map((file) => {
  const parts = relative(HUB_DIR, dirname(file)).split(sep).filter((part) => part !== "" && !/^\(.+\)$/.test(part));
  return { path: parts.join("/"), segments: parts, file: relative(join(REPO_ROOT, "src"), file) };
});
const LAYOUT = join(...HUB, "(tabs)", "layout.tsx");

const components = new Map();
async function componentOf(page) {
  if (!components.has(page.file)) {
    try {
      components.set(page.file, (await loadTs(page.file)).default);
    } catch (err) {
      throw new Error(`${page.file} could not be loaded: ${err.message}`);
    }
  }
  return components.get(page.file);
}

/** The page of the hub an address under the intake's own leads to, with its params and query; null when it is not under it. */
function resolve(href) {
  if (!href.startsWith(INTAKE_PATH)) return null;
  const rest = href.slice(INTAKE_PATH.length);
  if (rest !== "" && !/^[/?#]/.test(rest)) return null;
  const [pathPart, queryPart = ""] = rest.replace(/#.*$/, "").split("?");
  const segments = pathPart.split("/").filter(Boolean).map(decodeURIComponent);
  let best = null;
  for (const page of PAGES) {
    if (page.segments.length !== segments.length) continue;
    let literal = 0;
    const params = {};
    const fits = page.segments.every((part, at) => {
      const param = /^\[(.+)\]$/.exec(part);
      if (param) {
        params[param[1]] = segments[at];
        return true;
      }
      if (part === segments[at]) literal += 1;
      return part === segments[at];
    });
    if (fits && (!best || literal > best.literal)) best = { page, params, literal };
  }
  const query = Object.fromEntries(new URLSearchParams(queryPart));
  return { href, matched: best?.page ?? null, params: best?.params ?? {}, query };
}

/**
 * THE TERM'S OWN PAGES an intake's pages may link to, outside the intake's
 * own address, by their path under the term's, with who is drawn the link and
 * why that page serves them. Any other link under the term fails the walk.
 */
const TERM_PAGES = {
  "": {
    readers: ["zach"],
    why:
      "the term's own page, where an admin edits the sections every course of the term shares: the Application form tab " +
      "links an admin there, and names it to anybody else with no link, because it tells them there is no form here",
  },
};

/** The intake's term's own address: a link under it and outside the intake is reported, never skipped. */
const TERM_PATH = `/admin/admissions/forms/${TERM}`;
const underTerm = (href) => href.startsWith(TERM_PATH) && /^($|[/?#])/.test(href.slice(TERM_PATH.length)) && !resolve(href);

/** Start again from `over` (the suite's seed by default). Nadia is named on the term, so the admissions pages' gate admits her. */
function fresh(over = seed()) {
  w.reset(over);
  world.db.poke("users/nadia", { admissionsReviewer: true });
}

/** Every address a drawn page links to, in the order drawn. */
const linksIn = (html) => [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href.replace(/&amp;/g, "&"));

const PARAMS = { roundId: TERM, programmeId: INTAKE };
/** Ids a page on the list is first drawn with, before any link names one. */
const FIRST = { weekId: "w01", groupId: TUESDAYS, uid: "mo", surveyId: "no-such-survey" };

/** The list's pages, each as an address with the first ids put in. */
const startAddresses = () =>
  [...INTAKE_HUB_PAGES].sort().map((path) => `${INTAKE_PATH}/${path.replace(/\[(\w+)\]/g, (_, name) => FIRST[name])}`);

/** Draw the page an address leads to as `who`. */
async function drawAt(who, resolved) {
  const Component = await componentOf(resolved.matched);
  return draw(who, Component, { ...PARAMS, ...resolved.params }, { searchParams: resolved.query });
}

/**
 * Walk the hub as `who` from every page on the list and the head over them:
 * every page reached, what it answered, and every link to a page of the hub.
 */
async function walk(who, over = seed()) {
  fresh(over);
  const seen = new Map();
  const queue = [...startAddresses()];
  const links = [];
  const unmatched = [];
  // Links and forwards to the term's own pages outside the intake, by the page that drew them.
  const termLinks = [];
  const head = await draw(who, (await loadTs(LAYOUT)).default, PARAMS, { segment: "home", children: null });
  for (const href of linksIn(head.html)) {
    if (underTerm(href)) termLinks.push({ from: "the head and tabs", href });
    const resolved = resolve(href);
    if (!resolved) continue;
    links.push({ from: "the head and tabs", href });
    queue.push(href);
  }
  while (queue.length > 0) {
    const href = queue.shift();
    const key = href.replace(/#.*$/, "");
    if (seen.has(key)) continue;
    const resolved = resolve(key);
    if (!resolved.matched) {
      unmatched.push(href);
      seen.set(key, null);
      continue;
    }
    const drawn = await drawAt(who, resolved);
    seen.set(key, { resolved, drawn });
    if (drawn.to) {
      if (underTerm(drawn.to)) termLinks.push({ from: key, href: drawn.to });
      const next = resolve(drawn.to);
      if (next) {
        links.push({ from: key, href: drawn.to, redirect: true });
        queue.push(drawn.to);
      }
      continue;
    }
    for (const link of linksIn(drawn.html)) {
      if (underTerm(link)) termLinks.push({ from: key, href: link });
      if (!resolve(link)) continue;
      links.push({ from: key, href: link });
      queue.push(link);
    }
  }
  return { seen, links, unmatched, head, termLinks };
}

const pathOf = (key) => resolve(key)?.matched?.path ?? null;

// ---------------------------------------------------------------------------
// 1. The intake's staff
// ---------------------------------------------------------------------------

describe("1. every page and every link, as the intake's staff", () => {
  for (const [moment, seedOf, clock] of MOMENTS)
  for (const [who, label] of [["tess", "the intake's lead"], ["zach", "an admin"]]) {
    test(`${moment}, ${label}: every page on the list opens, and every link into the hub leads to one that does`, async (t) => {
      mock.timers.setTime(clock.getTime());
      t.after(() => mock.timers.setTime(WHEN.getTime()));
      const { seen, links, unmatched, termLinks } = await walk(who, seedOf());
      assert.deepEqual(unmatched, [], "a link matches no page of the hub");
      // Every page on the list, and every page a link leads to, answers them; a failure names the link that led there.
      const shut = [];
      for (const [key, entry] of seen) {
        if (!entry || entry.drawn.to || !entry.drawn.text.includes(NO_PROGRAMME)) continue;
        const from = links.filter((link) => link.href.replace(/#.*$/, "") === key).map((link) => link.from);
        shut.push(`${key.slice(INTAKE_PATH.length)} (from ${from.map((at) => at.slice(INTAKE_PATH.length) || at).join(", ") || "the list"})`);
      }
      assert.deepEqual(shut, [], `${label} is told there is no programme here`);
      const offList = [];
      for (const link of links) {
        const entry = seen.get(link.href.replace(/#.*$/, ""));
        if (!entry) continue;
        // A forward is followed: what matters is where it lands.
        if (entry.drawn.to) continue;
        if (!INTAKE_HUB_PAGES.has(entry.resolved.matched.path)) offList.push(`${link.from} -> ${link.href}`);
      }
      assert.deepEqual(offList, [], "a link leads to a page that does not open for an intake");
      // Nor does a link lead to somebody or a group the page it opens says is not there.
      const notThere = [];
      for (const link of links) {
        const entry = seen.get(link.href.replace(/#.*$/, ""));
        if (entry && !entry.drawn.to && NOT_THERE.some((words) => entry.drawn.text.includes(words))) notThere.push(`${link.from} -> ${link.href}`);
      }
      assert.deepEqual(notThere, [], "a link leads to a page that says what it names is not there");
      // A link to the term's own pages is one the term's list says serves this reader.
      const unlisted = termLinks
        .filter((link) => !TERM_PAGES[link.href.slice(TERM_PATH.length).split(/[?#]/)[0].replace(/^\//, "")]?.readers.includes(who))
        .map((link) => `${link.from} -> ${link.href}`);
      assert.deepEqual(unlisted, [], "a link to a page of the term outside the intake that the walk does not know serves them");
      // The walk reaches every page the list names, and the pages it was written for.
      const reached = new Set([...seen.keys()].map(pathOf).filter((path) => path !== null));
      for (const path of INTAKE_HUB_PAGES) assert.ok(reached.has(path), `${path} was not drawn`);
      assert.ok(links.length > 50, `only ${links.length} links were found`);
    });
  }
});

// ---------------------------------------------------------------------------
// 2. The intake's reviewer
// ---------------------------------------------------------------------------

describe("2. the intake's reviewer", () => {
  for (const [moment, seedOf, clock] of MOMENTS)
  test(`${moment}: every page that is not theirs sends them to Review, in the same words, and nothing else of the hub is offered`, async (t) => {
    mock.timers.setTime(clock.getTime());
    t.after(() => mock.timers.setTime(WHEN.getTime()));
    const { seen, links, termLinks } = await walk("lloyd", seedOf());
    const noProgramme = [];
    const refused = [];
    const elsewhere = [];
    let facilitate = 0;
    for (const [key, entry] of seen) {
      if (!entry || entry.drawn.to) continue;
      const path = entry.resolved.matched.path;
      assert.ok(!entry.drawn.text.includes("Go to applications"), `${key}: the reviewer is sent to Applications, which shows an intake's reviewer nothing`);
      if (entry.drawn.text.includes(NO_PROGRAMME)) {
        noProgramme.push(path);
        continue;
      }
      // Their own: the Review tab and an application on it.
      if (path === "review" || path === "review/applications/[uid]") continue;
      // An application to facilitate the course is theirs to read too (the owner, 26 Dec 2026; only the decision panel is
      // not), so it is checked, never skipped: its way back is Review, and its only other way into the hub is the next
      // application to facilitate.
      if (path === "people/facilitate/[uid]") {
        facilitate += 1;
        assert.ok(entry.drawn.text.includes(DECIDE_WORDS.THEIR_ANSWERS), `${key} is not drawn as the application`);
        assert.match(entry.drawn.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>${DECIDE_WORDS.BACK_TO_REVIEW}<`), `${key}: the way back is not Review`);
        assert.ok(!entry.drawn.text.includes(DECIDE_WORDS.BACK_TO_FACILITATORS), `${key}: a reviewer is sent back to a tab that turns them away`);
        for (const href of linksIn(entry.drawn.html).filter((link) => resolve(link))) {
          if (href !== `${INTAKE_PATH}/review` && pathOf(href) !== "people/facilitate/[uid]") elsewhere.push(`${key} -> ${href}`);
        }
        continue;
      }
      refused.push(path);
      const hub = linksIn(entry.drawn.html).filter((href) => resolve(href));
      for (const href of hub) if (href !== `${INTAKE_PATH}/review`) elsewhere.push(`${key} -> ${href}`);
      // Each turns them away with the one way back, whatever else it draws.
      assert.match(entry.drawn.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>Go to Review<`), `${key} does not send the reviewer to Review`);
    }
    // CHANGED ON PURPOSE: Ready to send, the deciders' alone, was the one page that answered the reviewer as no
    // programme, with a way on to the term's page, which refuses them too. It now turns them away as every other page
    // does. No page says there is no programme here, nothing drawn for them leads to Ready to send, and nothing leads
    // them under the term outside the intake.
    assert.deepEqual([...new Set(noProgramme)], []);
    assert.deepEqual(links.filter((link) => pathOf(link.href) === "ready").map((link) => link.from), []);
    assert.deepEqual([...new Set(termLinks.map((link) => `${pathOf(link.from)} -> ${link.href}`))], []);
    assert.deepEqual(elsewhere, [], "a reviewer is offered a way into the hub other than Review");
    assert.ok(facilitate > 0, "no application to facilitate was drawn for the reviewer");
    // Every other page on the list turns them away: Home by sending them to Review, the rest with the one refusal.
    const turnedAway = [...INTAKE_HUB_PAGES].filter((path) => !["home", "review", "review/applications/[uid]", "people/facilitate/[uid]"].includes(path)).sort();
    assert.ok(turnedAway.includes("ready"));
    assert.deepEqual([...new Set(refused)].sort(), turnedAway);
  });

  test("Ready to send: the intake's reviewer is sent to Review in the one refusal's words; a combined form's page answers as before", async () => {
    fresh();
    const Ready = await page("(tabs)", "ready", "page.tsx");
    const reviewer = await draw("lloyd", Ready, PARAMS);
    assert.equal(reviewer.to, null);
    assert.ok(reviewer.text.includes("Ready to send is for the lead and admins"), reviewer.text);
    assert.match(reviewer.html, new RegExp(`href="${INTAKE_PATH}/review"[^>]*>Go to Review<`));
    assert.ok(!reviewer.text.includes(NO_PROGRAMME), reviewer.text);
    assert.ok(!reviewer.html.includes(`href="${TERM_PATH}"`), "the reviewer is sent to the term's page, which refuses them");
    // Nobody else's answer moved: the lead of the term's other intake, and every reader of a combined form's programme,
    // is told there is no programme here, as before.
    assert.ok((await draw("nadia", Ready, PARAMS)).text.includes(NO_PROGRAMME));
    for (const who of ["lloyd", "zach"]) {
      const autumn = await draw(who, Ready, { roundId: ROUND, programmeId: AGI });
      assert.ok(autumn.text.includes(NO_PROGRAMME), `${who} on a combined form: ${autumn.text.slice(0, 200)}`);
      assert.ok(!autumn.text.includes("Go to Review"), who);
    }
  });
});

// ---------------------------------------------------------------------------
// 3. The links this walk found shut, one by one
// ---------------------------------------------------------------------------

const page = async (...parts) => componentOf({ file: join(...HUB, ...parts) });
const hrefsIn = (html) => linksIn(html);

describe("3. each link a page draws to another of an intake's pages", () => {
  test("the Weeks list: a week whose first session has started offers its Notes to the lead and its Review to an admin; the reviewer is turned away first", async () => {
    fresh();
    const WeeksTab = await page("(tabs)", "weeks", "page.tsx");
    const lead = await draw("tess", WeeksTab, PARAMS);
    assert.ok(hrefsIn(lead.html).includes(`${INTAKE_PATH}/weeks/w01/notes`), lead.text);
    assert.ok(lead.text.includes("Review: admins only"), lead.text);
    assert.ok(!hrefsIn(lead.html).includes(`${INTAKE_PATH}/weeks/w01/review`), "the lead is given an admin's review");
    const admin = await draw("zach", WeeksTab, PARAMS);
    for (const href of [`${INTAKE_PATH}/weeks/w01/review`, `${INTAKE_PATH}/weeks/w01/notes`]) assert.ok(hrefsIn(admin.html).includes(href), href);
    for (const [who, words] of [["lloyd", "Go to Review"], ["nadia", NO_PROGRAMME]]) {
      const drawn = await draw(who, WeeksTab, PARAMS);
      assert.ok(drawn.text.includes(words), `${who}: ${drawn.text}`);
      assert.ok(!hrefsIn(drawn.html).some((href) => href.includes("/weeks/w01")), who);
    }
  });

  test("a group's page leads back to an intake's home, and draws no way to Times, which does not open for one; Autumn's as before", async () => {
    fresh({ ...seed(), [`courseGroups/${AUTUMN_NO_TIME}`]: { ...groupDoc({ runId: RUN.agi, name: "Autumn Fridays", facilitatorUids: [] }), session: null } });
    const GroupPage = await page("groups", "[groupId]", "page.tsx");
    for (const who of ["tess", "zach"]) {
      const timed = await draw(who, GroupPage, { ...PARAMS, groupId: TUESDAYS });
      assert.equal(hrefsIn(timed.html)[0], `${INTAKE_PATH}/home`, `${who}: the crumb`);
      assert.ok(!hrefsIn(timed.html).includes(`${INTAKE_PATH}/overview`), who);
      const untimed = await draw(who, GroupPage, { ...PARAMS, groupId: NO_TIME });
      assert.ok(!untimed.text.includes(NO_PROGRAMME), who);
      assert.ok(!hrefsIn(untimed.html).some((href) => href.startsWith(`${INTAKE_PATH}/groups/times`)), `${who}: a way to Times`);
      assert.ok(!untimed.text.includes("Set the time"), who);
    }
    const autumn = await draw("claudia", GroupPage, { roundId: ROUND, programmeId: AGI, groupId: AUTUMN_NO_TIME });
    assert.equal(hrefsIn(autumn.html)[0], `${PROGRAMME_PATH}/overview`);
    assert.ok(hrefsIn(autumn.html).includes(`${PROGRAMME_PATH}/groups/times`), "Autumn's Set the time");
  });

  test("All groups draws no way to Publish or to the term's room pages for an intake, none of which opens for one; Autumn's keeps all three", async () => {
    fresh();
    const AllGroups = await page("(tabs)", "groups", "sessions", "page.tsx");
    const ROOMS = `/admin/admissions/forms/${TERM}/rooms`;
    for (const who of ["tess", "zach"]) {
      const drawn = await draw(who, AllGroups, PARAMS);
      assert.ok(!hrefsIn(drawn.html).some((href) => href.includes("/groups/publish")), who);
      assert.ok(!hrefsIn(drawn.html).some((href) => href.startsWith(ROOMS)), `${who}: a way to the room pages`);
      // Why: both room pages read the combined form alone.
      for (const parts of [["rooms", "page.tsx"], ["rooms", "term", "page.tsx"]]) {
        const Rooms = await componentOf({ file: join("app", "(app)", "admin", "admissions", "forms", "[roundId]", ...parts) });
        const rooms = await draw(who, Rooms, { roundId: TERM }, { searchParams: { programme: INTAKE } });
        assert.ok(rooms.text.includes(NO_PROGRAMME), `${who}: ${parts.join("/")} opens for an intake now: draw its link again`);
      }
    }
    const autumn = await draw("claudia", AllGroups, { roundId: ROUND, programmeId: AGI });
    assert.ok(hrefsIn(autumn.html).includes(`${PROGRAMME_PATH}/groups/publish`));
    assert.equal(hrefsIn(autumn.html).filter((href) => href.startsWith(`/admin/admissions/forms/${ROUND}/rooms`)).length, 2, "Autumn's two room links");
  });

  test("the tabs: Sessions, Coursework, Messages and Feedback from the day groups go out, Surveys forwarding to Feedback; none of them before; Settings last throughout", async () => {
    const Layout = (await loadTs(LAYOUT)).default;
    const tabs = async (who) =>
      hrefsIn((await draw(who, Layout, PARAMS, { segment: "home", children: null })).html)
        .filter((href) => href.startsWith(`${INTAKE_PATH}/`))
        .map((href) => href.slice(INTAKE_PATH.length + 1));
    fresh();
    // CHANGED ON PURPOSE: an intake's own Settings tab is last from the day the intake exists.
    // CHANGED ON PURPOSE (December 2026): Review, Ready to send and Application form are one tab, Applications, which
    // opens Review; its pages draw the rest as a row of views (held in the test below).
    // CHANGED ON PURPOSE (December 2026): an intake's Sessions tab takes Attendance's place, and Attendance's address
    // forwards an intake there.
    // CHANGED ON PURPOSE (Thu 31 Dec 2026): Feedback is in Surveys' place, and the Surveys tab's own address forwards to it.
    for (const who of ["tess", "zach"]) {
      assert.deepEqual(await tabs(who), ["home", "review", "people", "groups", "weeks", "sessions", "coursework", "messages", "feedback", "settings"], who);
      const attendance = await draw(who, await page("(tabs)", "attendance", "page.tsx"), PARAMS);
      assert.equal(attendance.to, `${INTAKE_PATH}/sessions`, who);
      const surveys = await draw(who, await page("(tabs)", "surveys", "page.tsx"), PARAMS);
      assert.equal(surveys.to, `${INTAKE_PATH}/feedback`, who);
    }
    assert.deepEqual(await tabs("lloyd"), ["review"], "the reviewer's bar");
    // Before the groups go out.
    const before = seed();
    before[`courseRuns/${SPRING}`] = { ...before[`courseRuns/${SPRING}`], status: "draft", allocationPublishedAt: null };
    fresh(before);
    assert.deepEqual(await tabs("tess"), ["home", "review", "people", "groups", "weeks", "settings"]);
    // The guided page that sets an intake up opens for one, and is never a tab.
    assert.ok(INTAKE_HUB_PAGES.has("set-up"));
    assert.ok(!(await tabs("zach")).includes("set-up"));
  });
  test("the Applications tab's row of views: on each of its four pages, its six links in their order, each opening for its deciders; a reviewer is drawn no row", async () => {
    fresh();
    const ROW = [
      ["To review", "review?view=mine"],
      ["All applications", "review?view=all"],
      ["Ready to send", "ready"],
      ["Offers", "offers"],
      ["Email by stage", "review?view=emails"],
      ["Questions", "form"],
    ];
    const rowOf = (html) => {
      const nav = /<nav[^>]*aria-label="Views"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
      return nav ? [...nav[1].matchAll(/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, href, inner]) => [inner.replace(/<[^>]*>[^<]*<\/span>/g, "").replace(/<[^>]*>/g, "").trim(), href.replace(/&amp;/g, "&")]) : null;
    };
    const current = (html) => /<a[^>]*aria-current="page"[^>]*>([^<]*)/.exec(/<nav[^>]*aria-label="Views"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "")?.[1]?.trim() ?? null;
    const pages = [
      ["review", {}, "All applications"],
      ["review", { view: "mine" }, "To review"],
      ["review", { view: "emails" }, "Email by stage"],
      ["review", { view: "batches" }, "All applications"],
      ["ready", {}, "Ready to send"],
      ["offers", {}, "Offers"],
      ["form", {}, "Questions"],
    ];
    for (const who of ["tess", "zach"]) {
      for (const [segment, query, on] of pages) {
        const drawn = await draw(who, await page("(tabs)", segment, "page.tsx"), PARAMS, { searchParams: query });
        const row = rowOf(drawn.html);
        assert.deepEqual(row?.map(([label, href]) => [label, href.slice(INTAKE_PATH.length + 1)]), ROW, `${who} on ${segment} ${JSON.stringify(query)}`);
        assert.equal(current(drawn.html), on, `${who} on ${segment} ${JSON.stringify(query)}`);
        // Every link of the row opens for them.
        for (const [, href] of row) {
          const resolved = resolve(href);
          assert.ok(resolved?.matched && INTAKE_HUB_PAGES.has(resolved.matched.path), href);
          const opened = await drawAt(who, resolved);
          assert.ok(!opened.text.includes(NO_PROGRAMME), `${who}: ${href}`);
        }
      }
    }
    // The reviewer: their queue, with no row of views and no way to another view, whatever the address asks.
    for (const view of [undefined, "all", "emails", "batches"]) {
      const drawn = await draw("lloyd", await page("(tabs)", "review", "page.tsx"), PARAMS, { searchParams: view ? { view } : {} });
      assert.equal(rowOf(drawn.html), null, String(view));
      assert.ok(!/\?view=/.test(drawn.html), String(view));
      assert.ok(drawn.text.includes("My queue"), String(view));
    }
    // A combined form's Review answers as before: no row.
    assert.equal(rowOf((await draw("zach", await page("(tabs)", "review", "page.tsx"), { roundId: ROUND, programmeId: AGI })).html), null);
  });

  // ADDED (December 2026): the head's number beside Applications, by reader and by stage, beside the row's.
  test("the head's Applications number, by reader and by stage: the menu's kept read, the row's To review, and none while the intake takes no applications", async (t) => {
    const Layout = (await loadTs(LAYOUT)).default;
    const { readIntakeWaiting } = await loadTs(join("lib", "applications", "intakes", "review", "read.ts"));
    const Review = await page("(tabs)", "review", "page.tsx");
    const STAGES = [
      ["applications open", withApplicants(beforeSeed), BEFORE, true],
      ["past the day to apply by, applications still switched on", withApplicants(seed), WHEN, true],
      ["applications switched off", withApplicants(seed, { applications: "closed" }), WHEN, false],
      ["applications never switched on", withApplicants(beforeSeed, { applications: "draft" }), BEFORE, false],
    ];
    t.after(() => mock.timers.setTime(WHEN.getTime()));
    for (const [stage, seedOf, clock, counted] of STAGES) {
      mock.timers.setTime(clock.getTime());
      fresh(seedOf());
      for (const who of ["tess", "zach", "lloyd"]) {
        keptStandIn.clear();
        const drawn = applicationsNumber((await draw(who, Layout, PARAMS, { segment: "review", children: null })).html);
        assert.notEqual(drawn, undefined, `${stage}, ${who}: no Applications tab`);
        const row = /<nav[^>]*aria-label="Views"[^>]*>([\s\S]*?)<\/nav>/.exec((await draw(who, Review, PARAMS)).html)?.[1] ?? null;
        if (who === "lloyd") assert.equal(row, null, `${stage}: the reviewer is drawn a row`);
        if (!counted) {
          assert.equal(drawn, null, `${stage}, ${who}: a number while the intake takes no applications`);
          if (row !== null) assert.equal(numberBeside(row, "To review"), null, `${stage}, ${who}: the row's number`);
          assert.deepEqual(keptStandIn.asked, [], `${stage}, ${who}: the count was asked`);
          continue;
        }
        const waiting = await readIntakeWaiting(world.db, w.sessionFor(who), TERM, INTAKE);
        assert.ok(waiting > 0, `${stage}, ${who}: nothing to count, so this proves nothing`);
        assert.equal(drawn, waiting, `${stage}, ${who}: the head`);
        // Asked of the menu's own kept read, for this reader on this intake, and of nothing else.
        const session = w.sessionFor(who);
        const reader = { uid: who, role: session.role, suRecognised: session.suRecognised === true };
        assert.ok(keptStandIn.asked.length > 0, `${stage}, ${who}: the kept read was not asked`);
        for (const asked of keptStandIn.asked) assert.deepEqual(asked, { name: "intake-waiting-for-reader", args: [reader, TERM, INTAKE] }, `${stage}, ${who}`);
        // The row of views says the same number, for the intake's deciders.
        if (row !== null) assert.equal(numberBeside(row, "To review"), drawn, `${stage}, ${who}: the row and the tab`);
      }
    }
  });

  // ADDED (December 2026): the head at the rolling stage, past the day to apply by with applications still taken and no
  // early decisions out yet, where it also says how many places are held.
  test("at the rolling stage the head reads, outside the kept reading, only the intake's place holders, for the places it says are held", async (t) => {
    const Layout = (await loadTs(LAYOUT)).default;
    // Sat 6 Feb 2027: past the day to apply by (31 Jan), on the day early decisions are due (6 Feb), so not yet out;
    // the groups not made.
    const ROLLING = new Date("2027-02-06T10:00:00Z");
    mock.timers.setTime(ROLLING.getTime());
    t.after(() => mock.timers.setTime(WHEN.getTime()));
    keptStandIn.keep(true);
    t.after(() => keptStandIn.keep(false));
    fresh(withApplicants(beforeSeed)());
    const reads = spyOnQueries(world.courseDb);
    t.after(reads.stop);
    const whole = (read) => WHOLE_INTAKE.has(read.path) && !(read.path === "intakeApplications" && (read.aggregate || read.limit === 1));
    // The one read named for this stage: the applications of the intake that hold a place, by their result.
    const placeHolders = (read) => read.path === "intakeApplications" && read.wheres.some(([field, op]) => field === "result.outcome" && op === "in");
    for (const who of ["tess", "zach"]) {
      reads.log.length = 0;
      await draw(who, Layout, PARAMS, { segment: "home", children: null });
      const outside = reads.log.filter((read) => whole(read) && !read.inside);
      assert.ok(outside.some(placeHolders), `${who}: the head is not at the rolling stage, or does not say the places held`);
      assert.deepEqual(outside.filter((read) => !placeHolders(read)), [], `${who}: another whole read of the intake's applications`);
    }
    // A reviewer's head says nothing of places, and reads none of it.
    reads.log.length = 0;
    await draw("lloyd", Layout, PARAMS, { segment: "home", children: null });
    assert.deepEqual(reads.log.filter((read) => whole(read) && !read.inside), [], "lloyd");
  });

  test("drawing the head reads none of the intake's applications, reviews or decisions outside the one kept reading, and none at all while that reading is kept", async (t) => {
    const Layout = (await loadTs(LAYOUT)).default;
    mock.timers.setTime(BEFORE.getTime());
    t.after(() => mock.timers.setTime(WHEN.getTime()));
    keptStandIn.keep(true);
    t.after(() => keptStandIn.keep(false));
    fresh(withApplicants(beforeSeed)());
    // The pages are drawn on the course routes' view of the database.
    const reads = spyOnQueries(world.courseDb);
    t.after(reads.stop);
    // A whole read of the intake's applications, or of anything kept about them. The head's own two questions of its
    // applications ask the database for a count, or for one document at most (whether a place has been sent).
    const whole = (read) => WHOLE_INTAKE.has(read.path) && !(read.path === "intakeApplications" && (read.aggregate || read.limit === 1));
    for (const who of ["tess", "zach", "lloyd"]) {
      reads.log.length = 0;
      const first = applicationsNumber((await draw(who, Layout, PARAMS, { segment: "home", children: null })).html);
      assert.ok(first > 0, `${who}: ${first}`);
      assert.deepEqual(reads.log.filter((read) => whole(read) && !read.inside), [], `${who}: read outside the kept reading`);
      assert.ok(reads.log.some((read) => read.inside && read.path === "intakeApplications"), `${who}: the number is not the kept reading's`);
      // Drawn again within the minute: the kept copy, and none of the intake's applications read at all.
      reads.log.length = 0;
      const again = applicationsNumber((await draw(who, Layout, PARAMS, { segment: "home", children: null })).html);
      assert.equal(again, first, who);
      assert.deepEqual(reads.log.filter(whole), [], `${who}: read again while the copy is kept`);
    }
  });
});
