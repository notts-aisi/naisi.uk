/**
 * THE OLDER DRAWING OF A COURSE'S PUBLIC PAGE, held byte for byte (run via
 * `npm test`: the real page and the components it draws, rendered on the
 * server, with the page's kept reads handed in by the suite).
 *
 * `/courses/<course>` draws a course in one of two ways. A course whose
 * current intake is of a term whose courses each take their own applications
 * is drawn by `PerCoursePage`; every other course (a course on a term's
 * combined application form, and any course with no such intake) is drawn by
 * the rest of `page.tsx`, the older drawing. A change to the first must never
 * reach the second, so this suite draws the second for a made-up course with
 * every part of its public page typed and compares it with a frozen render.
 *
 * `tests/fixtures/course-public-page-older-drawing.html` is that render. When
 * it is missing the first run writes it and FAILS, so a missing file can never
 * pass silently; read the new file, decide whether the change to the page was
 * meant, and commit it. A change to the older drawing that is meant is made by
 * deleting the file and running this suite twice.
 *
 * The call to action is a client island with its own suite, and it is left
 * out here (`CourseCTA` draws nothing), as are the pitch's rich text
 * (`BlockView`, with its own suite) and the course's intake pages. A link is
 * drawn as an `<a>` with every prop it is given, so a link's attributes are
 * held with the rest.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { mock } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const GOLDEN = join(REPO_ROOT, "tests", "fixtures", "course-public-page-older-drawing.html");

// The journey marks the step whose day has come, in London: the clock is the suite's own.
mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-10T12:00:00Z") });

globalThis.__olderDrawing = { h: createElement, found: null, page: null, term: null, intakeDraws: 0 };
const handle = "globalThis.__olderDrawing";

/** Every stylesheet the pages import, as its own class names. */
function stylesheets() {
  const found = new Set();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) {
        for (const [, specifier] of readFileSync(path, "utf8").matchAll(/from\s+"([^"]+\.module\.css)"/g)) found.add(specifier);
      }
    }
  };
  walk(SRC);
  return [...found];
}
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";

const { loadTs } = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    // The page's reads, each as the kept read hands it to the page.
    [
      "@/features/courses/perCourse/keptReads",
      `export async function keptPublishedCourse() { return ${handle}.found; }\n` +
        `export async function keptCoursePage() { return ${handle}.page; }\n` +
        `export async function keptPublicTerm() { return ${handle}.term; }\n` +
        "export async function keptCourseRunSet() { return { featuredRun: null, runIds: [], runsById: new Map() }; }\n" +
        "export async function keptLastTerm() { return null; }\n" +
        "export async function keptPublicIntakes() { return { terms: [], current: null }; }\n" +
        "export async function keptLiveRound() { return null; }\n" +
        "export async function keptFormRound() { return null; }\n" +
        "export async function keptGroupPicker() { return []; }",
    ],
    ["@/features/courses/perCourse/fetchPublicIntakes", "export async function fetchRunIsNamedByAnIntake() { return false; }"],
    // Counted, so the suite knows the older drawing is the one it read.
    ["@/features/courses/perCourse/PerCoursePage", `export default function PerCoursePage() { ${handle}.intakeDraws += 1; return null; }`],
    ["@/features/courses/CourseCTA", "export default function CourseCTA() { return null; }"],
    ["@/features/events/BlockView", "export default function BlockView() { return null; }"],
    // Every prop a link is given is drawn on its `<a>` (a week link's `aria-label` among them), as the real one does.
    ["next/link", `export default ({ children, ...props }) => ${handle}.h("a", props, children);`],
    ["next/navigation", "export function notFound() { throw new Error('NEXT_NOT_FOUND'); } export function redirect() { throw new Error('NEXT_REDIRECT'); }"],
    ["@/components/ui/NetField", `export default ({ className, children }) => ${handle}.h("div", { className }, children);`],
    ["@/hooks/useHydrated", "export function useHydrated() { return false; }"],
    ...stylesheets().map((specifier) => [specifier, CLASS_NAMES]),
  ]),
});

const { default: PublicCoursePage } = await loadTs(join("app", "(public)", "courses", "[courseId]", "page.tsx"));
const { normalizeCourse, normalizeCourseWeek } = await loadTs(join("lib", "firestore", "courses.ts"));
const { normalizeCoursePage } = await loadTs(join("lib", "firestore", "coursePages.ts"));

const COURSE_ID = "a-made-up-older-course__c0urse61";

/** Every part of the public page typed, each with made-up words of its own. */
const TYPED = {
  headline: "A made-up line under the course's name",
  whoItIsFor: "Made-up readers first. Made-up words on who it is for.",
  howSelectionWorks: "A made-up way of choosing. Made-up words on how people are chosen.",
  membershipExpectation: "Made-up words on joining the society, as a lead might type them.",
  formatText: "A made-up format",
  sessionsText: "Made-up words on the sessions",
  weeklyHoursText: "Made-up words on the hours",
  timelineStyle: "list",
  howItWorks: "Made-up words on how it works.",
  whatYouLeaveWith: "Made-up words on what you leave with.",
  timelineIntro: "A made-up line above the weeks.",
  invitesFromCourseId: null,
  invitationLabel: "A made-up label",
  invitationBody: "A made-up sentence under the label.",
  invitationButton: "A made-up button",
  weeklyThemes: [
    { weekNumber: 1, title: "A made-up first theme", blurb: "A made-up blurb for the first week." },
    { weekNumber: 2, title: "A made-up second theme", blurb: "" },
  ],
  sampleWeekNumber: 1,
  faq: [{ q: "A made-up question?", a: "A made-up answer." }],
  journey: [
    { label: "A made-up first step", detail: "A made-up detail", dateKey: "2027-03-01" },
    { label: "A made-up step to come", detail: "", dateKey: "2027-04-01" },
  ],
};

function world() {
  const course = normalizeCourse(COURSE_ID, {
    title: "A made-up older course",
    tagline: "A made-up tagline",
    track: "technical",
    level: "A made-up level",
    estimatedWeeklyHours: 3,
    status: "published",
  });
  const week = normalizeCourseWeek("w1", {
    runId: "a-made-up-run",
    weekNumber: 1,
    title: "A made-up published week",
    summary: "A made-up summary of the week.",
    published: true,
    guideBlocks: [],
    materials: [{ id: "m1", type: "note", title: "A made-up note", body: "Made-up words of the note." }],
    exercises: [],
    checklist: [],
  });
  return {
    found: { course, showcaseRun: null, weeks: [week] },
    page: normalizeCoursePage(COURSE_ID, TYPED),
    term: { stage: "none", label: null, opensAt: null, closesAt: null, decisionsByDate: null, applyPath: null, next: null, programmes: [] },
  };
}

async function drawn() {
  Object.assign(globalThis.__olderDrawing, world(), { intakeDraws: 0 });
  const html = renderToStaticMarkup(await PublicCoursePage({ params: Promise.resolve({ courseId: COURSE_ID }) }));
  assert.equal(globalThis.__olderDrawing.intakeDraws, 0, "the older drawing, never the page of a course in a term of its own");
  return html;
}

test("the older drawing of a course's public page is the frozen render, every part typed", async () => {
  const html = await drawn();
  if (!existsSync(GOLDEN)) {
    writeFileSync(GOLDEN, html);
    assert.fail(
      "tests/fixtures/course-public-page-older-drawing.html was missing. It has just been written from the current"
        + " render: read it, decide whether the change to the older drawing was meant, and commit it.",
    );
  }
  assert.equal(
    html,
    readFileSync(GOLDEN, "utf8"),
    "the older drawing of a course's public page changed. If that was meant, delete"
      + " tests/fixtures/course-public-page-older-drawing.html and run this suite twice; if it was not, a change to the"
      + " page of a course in a term of its own has reached every other course.",
  );
  // Drawn twice, the same: nothing in it reads a clock of its own, a random id or a counter.
  assert.equal(html, await drawn());
});

test("the older drawing draws every one of the seven parts the form holds for it", async () => {
  const html = await drawn();
  for (const words of [
    TYPED.sessionsText,
    TYPED.weeklyHoursText,
    TYPED.membershipExpectation,
    "Made-up words on how people are chosen.",
    TYPED.weeklyThemes[0].title,
    // The sample week, drawn whole from the published week it names.
    "Made-up words of the note.",
    TYPED.journey[0].label,
  ]) {
    assert.ok(html.includes(words.replace(/'/g, "&#x27;")), words);
  }
});
