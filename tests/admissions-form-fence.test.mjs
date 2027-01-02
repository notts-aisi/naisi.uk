/**
 * THE FENCE BETWEEN THE OLDER ROUND CODE AND AN APPLICATION FORM.
 *
 * Run with `npm test` (Node's built-in runner, no emulator, no credentials).
 *
 * ## The rule
 *
 * An application form is stored on an admission round, in the same collection
 * and under the same kind of id as the rounds that came before it. So every
 * route, page, job and lookup written for those rounds can be pointed at one.
 * None of that code knows a form's programmes, its question sets, the two
 * copies of an application or decision day, and the rule
 * (`src/lib/admissions/formFence.ts`) is one sentence: A ROUND THAT IS AN
 * APPLICATION FORM IS EDITED, APPLIED TO, REMINDED ABOUT AND DECIDED ONLY BY
 * THE APPLICATION FORM'S OWN CODE.
 *
 * A rule like that is only as good as the last route somebody added, so this
 * file does not test the fence where it happens to be. It walks the tree for
 * everywhere it has to be:
 *
 *  1. EVERY ROUTE, PAGE AND LAYOUT WITH A ROUND ID IN ITS ADDRESS is listed in
 *     `ROUND_SURFACES` as `older` (it refuses a form), `form` (it is the
 *     application form's own) or `both` (it serves both, with the reason),
 *     and what the entry says is then read out of the source: an `older`
 *     handler really calls the fence, after its "not found" answers and before
 *     its first write, send or older-shaped response. Both directions, so a
 *     new route cannot arrive unlisted and an entry cannot outlive its file.
 *  2. EVERYTHING ELSE THAT CAN ADDRESS A ROUND is found by what it names (the
 *     collection, its normaliser, the two helpers that build a reference to a
 *     round) and listed in `ROUND_READERS`: the scheduler jobs, the lookups
 *     behind the course pages and the status pages, the shared loaders, the
 *     cascades. A round id that arrives some other way than an address (in a
 *     query over open rounds, in a request body) is exactly what the first
 *     walk cannot see, so it is enumerated here instead of being skipped.
 *  3. A ROUND MADE FROM ANOTHER ROUND would carry its source's id in a request
 *     body. Nothing copies a round today, and `CLONE_MENTIONS` holds that:
 *     every file that names the field is listed, and the one writer writes
 *     null.
 *
 * Then it executes. Every older handler is called with a stored form and has
 * to answer with the refusal and write nothing; called with a round of the
 * older kind it has to carry on past the fence. The shared loaders, the two
 * lookups and the status list are run against an in-memory store the same way,
 * and the staff notice is rendered to the HTML the older round page returns.
 * (The two scheduler jobs are executed beside their own suites, in
 * `tests/admissions-reminders.test.mjs` and
 * `tests/admissions-stage-release.test.mjs`.)
 *
 * Faked: the session, the Admin SDK handle, `next/server`, the Admin SDK
 * sentinels and every door that sends. Nothing here can reach a Firestore
 * project or put mail on the wire.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createLoader } from "./lib/tsLoader.mjs";
import { UNREADABLE_EXPORT, exportedHandlers, moduleScope } from "./lib/routeScan.mjs";
import { assertReadable, stripSource } from "./lib/stripSource.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(REPO_ROOT, "src");
const APP = join(SRC, "app");

const rel = (file) => relative(REPO_ROOT, file).split("\\").join("/");

// ---------------------------------------------------------------------------
// Reading a file
// ---------------------------------------------------------------------------

/**
 * One file, read three ways.
 *
 *  - `bare`: comments gone and string bodies emptied. Call sites and their
 *    order are read from this, so a sentence that mentions a function is not a
 *    call to it and a brace inside a message cannot end a handler early.
 *  - `kept`: comments gone, strings kept. Import specifiers and the
 *    collection's name are strings, so those are read from this.
 *  - `scope`: what the module imports, and the functions it defines.
 */
const readings = new Map();
function read(file) {
  const cached = readings.get(file);
  if (cached) return cached;
  const raw = readFileSync(file, "utf8");
  const bare = stripSource(raw);
  const kept = stripSource(raw, { keepStrings: true });
  assertReadable(raw, bare, rel(file), assert);
  const reading = { raw, bare, kept, scope: moduleScope(bare, kept) };
  readings.set(file, reading);
  return reading;
}

/**
 * The code of a file with its strings kept, for a scan over the whole of
 * `src`. Not checked for a collapse the way `read` is: a file that is nothing
 * but types or prose reads as empty, and that is the right reading of it.
 */
const keptCode = new Map();
function codeOf(file) {
  let kept = keptCode.get(file);
  if (kept === undefined) {
    kept = stripSource(readFileSync(file, "utf8"), { keepStrings: true });
    keptCode.set(file, kept);
  }
  return kept;
}

function sourceFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(path, found);
    else if (/\.tsx?$/.test(entry.name)) found.push(path);
  }
  return found;
}

// ---------------------------------------------------------------------------
// The fence, as the source spells it
// ---------------------------------------------------------------------------

const FENCE_MODULE = "@/lib/admissions/formFence";
const NORMALISE_MODULE = "@/lib/applications/normalise";

/** The call an older route makes. See `refuseApplicationForm` in the module. */
const REFUSES = /\brefuseApplicationForm\s*\(/;

/** The question everything else asks of the stored document. */
const ASKS = /\bisApplicationForm\s*\(/;

/**
 * A refusal that is worked out and then RETURNED. A handler that called the
 * helper and dropped what it answered would read as fenced to a check that
 * only looked for the name.
 */
const RETURNS_THE_REFUSAL =
  /const\s+([A-Za-z_$][\w$]*)\s*=\s*refuseApplicationForm\s*\([^;]*\)\s*;\s*if\s*\(\s*\1\s*\)\s*return\s+\1\s*;/;

/**
 * Everything an older handler must not reach on a form: a write, a send, a
 * job run, the member record sweep, and a response in the older shape.
 */
const EFFECT = new RegExp(
  [
    String.raw`\.(?:update|set|create|delete|commit)\s*\(`,
    String.raw`\brunTransaction\s*\(`,
    String.raw`\bsendAdmissionEmail\s*\(`,
    String.raw`\bmirrorCourseDecisionToPush\s*\(`,
    String.raw`\brunAdmissionsReminders\s*\(`,
    String.raw`\brunAdmissionsStageRelease\s*\(`,
    String.raw`\bwriteRecordsForRound\s*\(`,
    String.raw`\bserialise[A-Za-z]*\s*\(`,
  ].join("|"),
);

/** `search` that reads as "never" rather than as -1 when there is no match. */
function at(text, pattern) {
  const index = typeof pattern === "string" ? text.indexOf(pattern) : text.search(pattern);
  return index === -1 ? Infinity : index;
}

// ---------------------------------------------------------------------------
// The loaders an older surface may reach a round through
// ---------------------------------------------------------------------------

/**
 * A surface does not have to call the fence itself when the ONLY way it
 * reaches a round is a shared loader that does. Each loader is listed with
 * the module it has to be imported from and what it answers for a form, and
 * section 4 reads each one's body to check it. Section 6 runs them.
 */
const SHARED_LOADERS = {
  loadRound: {
    from: "@/lib/admissions/applyContext",
    file: "src/lib/admissions/applyContext.ts",
    why:
      "the applicant's own routes all load the round here, and for a form it throws the " +
      "applicant's refusal after its two not-found answers",
  },
  loadAppointmentRound: {
    from: "@/lib/admissions/appointmentQueueData",
    file: "src/lib/admissions/appointmentQueueData.ts",
    why:
      "the appointment queue's only way to a round, and it answers null for a form whatever " +
      "kind the document carries",
  },
};

/**
 * The loader behind the two pages of one person's applications. It was in the
 * table above while the page that reads one application back stood aside for
 * a form through it. That page shows a form on the form's own screen now and
 * is listed as `both`, so no `older` surface goes through this loader and it
 * is not a shared FENCE any more. It still says when a round is a form, which
 * the page acts on, and it still lists an application made on one. Section 4
 * reads it and section 6 runs it, as before.
 */
const STATUS_LOADER = {
  from: "@/lib/admissions/statusHubData",
  file: "src/lib/admissions/statusHubData.ts",
};

// ---------------------------------------------------------------------------
// 1. Every route, page and layout with a round id in its address
// ---------------------------------------------------------------------------

/** The older console's routes. Nothing under here is the form's own. */
const OLDER_TREE = "/api/admissions/rounds/";

/** The application form's own routes. Nothing under here is older. */
const FORM_TREE = "/api/admissions/forms/";

/** The application form's own staff pages, beside the older console's. */
const FORM_PAGES = "/(app)/admin/admissions/forms/";

/**
 * What a `form` surface may not reach a round through: the older plumbing.
 * A form's own code reads the round through `src/lib/applications/`, whose
 * loader answers null for a round that is not a form.
 */
const OLDER_PLUMBING = [
  "@/lib/admissions/roundRoutes",
  "@/lib/admissions/applyContext",
  "@/lib/admissions/statusHubData",
  "@/lib/admissions/appointmentQueueData",
];

/**
 * Every `route.ts`, `page.tsx` and `layout.tsx` under `src/app` whose path has
 * a `[roundId]` segment, keyed the way `tests/persona-route-gates.registry.mjs`
 * keys a route or a page (the path under `src/app`, route groups kept, with
 * `/route.ts` or `/page.tsx` removed). A layout keeps its file name, because a
 * layout and a page can share a folder.
 *
 *  - `older`: written for rounds of the older kind, and it refuses a form. A
 *    route says how PER HANDLER (`refuses`: it calls `refuseApplicationForm`
 *    itself; or the name of a shared loader above). A handler that refuses
 *    itself also says what its refusal comes `after`: the check of who is
 *    asking, or the "not found" answer a stranger must get first. EVERY such
 *    handler says so, so that only somebody the route answers at all is told
 *    an id is a form (`REFUSAL_COMES_AFTER` below is what `after` may name).
 *    A page says the same once for the file, with the notice it returns.
 *  - `form`: the application form's own. It reaches a round only through the
 *    form's own code and never reads one with the older plumbing.
 *  - `both`: it serves a form and an older round alike, on purpose. `proof`
 *    is what the file still has to contain for the reason to be about it.
 *  - `forwards`: a retired page whose address forwards to the page that
 *    replaced it, worked out from the address alone. It reads no round of
 *    either kind and nothing else, so it can neither take a form for an
 *    older round nor the reverse; the page it forwards to answers with its
 *    own entry here. Held to calling `redirect` and to reading nothing.
 *
 * A NEW ENTRY IS A DECISION. A route added under the older tree has to say
 * what it does when the round is a form before it can merge, which is the
 * whole point of the list.
 */
const ROUND_SURFACES = {
  "/(app)/admin/(admin-only)/surveys/kairos/[roundId]/[programmeId]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the Kairos report for one programme of an application form. It reaches the round only through " +
      "loadKairosProgramme, which starts from the form's own loader and answers null for a round that is not a form",
  },
  "/(app)/admin/(admin-only)/surveys/check-ins/[roundId]/[programmeId]/chart": {
    kind: "form",
    perCourse: "not-found",
    why:
      "Make a chart across one programme's check-ins, an admin's. It reaches the round only through the form's " +
      "own loader (loadForm), which answers null for a round that is not a form; check-ins are opened only for a " +
      "form's programmes, so an older round has none and the page says there are no check-ins here",
  },
  "/api/surveys/check-ins/[roundId]/[programmeId]/chart": {
    kind: "form",
    perCourse: "not-found",
    why:
      "Make a chart's numbers across one programme's check-ins, an admin's. It reaches the round only through " +
      "the form's own loader (loadForm), which answers null for a round that is not a form; check-ins are opened " +
      "only for a form's programmes, so an older round has none and the route answers 404",
  },
  "/(app)/admin/admissions/[roundId]": {
    kind: "older",
    perCourse: "refuses",
    asksPerCourse: 1,
    page: {
      fence: "asks",
      notice: "ApplicationFormStaffNotice",
      why:
        "the older round editor. For a form it renders the staff notice and, for an admin, the " +
        "danger zone, and nothing else of the editor: every save the editor offers is refused " +
        "for a form, and destroying is the one thing the two kinds share",
    },
  },
  "/(app)/admin/admissions/[roundId]/appointments": {
    kind: "older",
    perCourse: "refuses",
    page: {
      fence: "loadAppointmentRound",
      why:
        "the appointment queue. It reaches a round only through loadAppointmentRound, which " +
        "answers null for a form, so the page answers as it does for a round that is not there " +
        "and the queue's join of every applicant's details is never read for one",
    },
  },
  "/(app)/admin/admissions/forms/[roundId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "draws a per-course term's own page for an admin, through loadTermPage, which reads the round " +
      "and answers nothing for any other kind; anybody else, and every round that is not a per-course " +
      "term, go on to the combined form's page",
    why:
      "one term's programmes, for anybody with a role on the form. A combined form reaches the round " +
      "only through loadFormForStaff, which starts from the form's own loader and answers null for " +
      "a round that is not a form, and the page then says there is no application form here",
  },
  "/(app)/admin/admissions/forms/[roundId]/form": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a per-course term's shared sections, for an admin, through loadFormScreen, which asks isPerCourseTerm; " +
      "anybody else, and any round that is not one, falls through to the combined form's editor below",
    why:
      "the application form's editor, an admin's. The round comes from loadFormForStaff and " +
      "the question sets from the form's own repository, so a round of the older kind renders " +
      "the same 'no application form here' as one that does not exist",
  },
  "/(app)/admin/admissions/forms/[roundId]/next-term": {
    kind: "form",
    perCourse: "not-found",
    why:
      "Next term: who to ask, an admin's page. It loads the round with the form's own loader, " +
      "which answers null for a round that is not a form, and the page then answers as it does " +
      "for a form that is not there; its runs are the ones the form's programmes name",
  },
  "/(app)/admin/admissions/forms/[roundId]/pool": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the pooled applicants, an admin's page. It loads the round with the form's own loader, " +
      "which answers null for a round that is not a form, and the page then answers as it " +
      "does for a form that is not there",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/applications": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the list of one programme's applications. It loads through loadProgrammeBoard, which " +
      "starts from the form's own loader, so a round of the older kind has no programme and no " +
      "applications to list and the page says there is nothing here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/applications/freed-places": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the page that offers a programme's freed places. It loads through loadOfferBoard, which " +
      "starts from the form's own loader, so a round of the older kind has no programme here " +
      "and the page says there is nothing here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/written": {
    kind: "forwards",
    perCourse: "reads-nothing",
    why:
      "the programme's lead's review page for written answers, retired: its address forwards, from the address alone, to " +
      "the reading view of one person's week (`./coursework/[uid]`) or the page of one question (`./question`), each with " +
      "its own entry here, reading nothing",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/applications/[uid]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one application, to read, score and decide. It loads through loadReview, which starts " +
      "from the form's own loader and finds nothing for a round that is not a form",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/layout.tsx": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the head of the course hub's tabbed pages, for a programme on a combined form and an intake of a " +
      "per-course term alike, through loadHubProgrammeForStaff; each page beneath decides for itself",
    why:
      "the header and tab strip over one programme's tabbed pages, its settings and its list " +
      "of applications. It loads the programme through loadProgrammeForStaff, which starts " +
      "from the form's own loader, so a round of the older kind has no programme here to draw",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake of a per-course term too, through loadPeopleInGroups, which reads a term of either kind, and then " +
      "loadPlacingBoard (the placing reader's gate), which draws the intake its own placing board",
    why:
      "one programme's Groups tab, People in groups: the run's allocation board, the programme's lead's and an " +
      "admin's. It reaches the round only through loadPeopleInGroups, which starts from the form's own loader and " +
      "answers 'none' for a round that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/circles": {
    kind: "form",
    perCourse: "not-found",
    why:
      "Circles' old address, which forwards an admin and the programme's lead to People in groups shown as Rings. " +
      "It reaches the round only through the form's own loader (loadForm), which answers nothing for a round that " +
      "is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/publish": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one programme's Groups tab, Publish's own page for the run it names. It reaches the round only through " +
      "loadProgrammeRun, which starts from the form's own loader and answers 'none' for a round that is not a form",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one group's page for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; everything after the gate is read from the run and the group, and every change " +
      "goes through the run's and the group's own routes",
    why:
      "one group's own page under the programme's Groups tab, the programme's lead's and an admin's. It " +
      "reaches the round only through loadHubProgrammeRun, which reads a combined form as the form's own " +
      "loader does and answers 'none' for a round of the older kind, and the page then says there is no " +
      "programme here",
  },
  // ADDED (November 2026), with covering a register: the group's register,
  // and the report its writer writes in a facilitator's place, under its page.
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/register": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one group's register for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; the register's own gate and every save are the group's, keyed by the " +
      "run",
    why:
      "one group's register under its page in the programme's Groups tab, the programme's lead's and an " +
      "admin's. It reaches the round only through loadHubProgrammeRun, which reads a combined form as the " +
      "form's own loader does and answers 'none' for a round of the older kind, and the page then says " +
      "there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/report": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one session's report for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; the report itself is read and sent by the group's own route",
    why:
      "one session's report, written by whoever took its register in a facilitator's place, under the " +
      "group's page in the programme's Groups tab. It reaches the round only through loadHubProgrammeRun, " +
      "which reads a combined form as the form's own loader does and answers 'none' for a round of the " +
      "older kind, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/sessions": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "All groups for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term " +
      "of either kind; for an intake, which has no decision day and no Times view, it draws Times' own Add " +
      "a group as soon as the run is there",
    why:
      "one programme's Groups tab, its All groups view (once Sessions), each group of the run it names, and " +
      "its archived groups. It reaches the round only through loadHubProgrammeRun, which reads a combined " +
      "form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/times": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one programme's Groups tab, its Times view, the programme's lead's and an admin's. It reaches the round only " +
      "through loadTimesPicture, which starts from the form's own loader and answers 'none' for a round that is not a " +
      "form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/publish": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one programme's Groups tab, Publish's own page, the programme's lead's and an admin's. It reaches the round " +
      "only through loadProgrammeRun and the getReady reader, each of which starts from the form's own loader and " +
      "answers 'none' or null for a round that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/free": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's own view of its Groups tab, When people are free, through loadHubProgrammeRun and loadWhenFreeView, " +
      "which read a term of either kind and serve an intake alone; a combined form's programme is drawn as no programme here",
    why:
      "one intake's Groups tab, its When people are free view. It reaches the round only through loadHubProgrammeRun and " +
      "the placing reader, each of which answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/facilitators": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Facilitators view for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; its model is read through hubAskContext, and nobody is listed to be " +
      "asked for an intake",
    why:
      "one programme's Groups tab, its Facilitators view. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Coursework tab for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind; its rows are the intake's places held, sent or given by its run alone (hubPlacesOn), and the run's facilitators",
    why:
      "the programme's Coursework tab, for its lead and admins. It reaches the round only through loadHubProgrammeRun, " +
      "which reads a combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one person's coursework for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the person holds a place sent on the intake or a seat on its run, and the intake's lead " +
      "is drawn the column of notes, as a programme's lead is, through the notes route that serves either kind",
    why:
      "one person's coursework on the programme, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a round " +
      "of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one person's page for an intake of a per-course term too, through loadTeamPersonPage (loadHubProgrammeRun and " +
      "the People tab's loadHubProgrammePeople), for somebody the list of everybody on the course names; what only the " +
      "combined form holds (their application's line, when they're free, Claude's and Pangram's reads) is not read for one",
    why:
      "one person's page on the programme, for its lead and admins. It reaches the round only through " +
      "loadTeamPersonPage, whose gate is loadHubProgrammeRun, which reads a combined form as the form's own loader does " +
      "and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "moving somebody to another group for good on an intake of a per-course term too, through loadHubProgrammeRun, " +
      "for somebody holding a place there by the list of everybody on the course (holdsPlaceOnIntake); the move is the " +
      "run's own, as for a programme",
    why:
      "moving one person on the programme to another group for good, for its lead and admins. It reaches the round " +
      "only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/visit": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a one-week visit to another group's session on an intake of a per-course term too, through loadHubProgrammeRun, " +
      "for somebody holding a place there by the list of everybody on the course (holdsPlaceOnIntake); the visit is the " +
      "run's own, as for a programme",
    why:
      "arranging a one-week visit to another group's session for one person on the programme, for its lead and admins. It reaches " +
      "the round only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers " +
      "'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/question": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one question across a group for an intake of a per-course term too, through openLeadDoor, which " +
      "reads a term of either kind; after the door everything is keyed by the run and the group",
    why:
      "one question of a week across a group of the programme's run, for its lead and admins. It reaches " +
      "the round only through openLeadDoor, which calls loadHubProgrammeRun, which reads a combined form as " +
      "the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/reflections": {
    kind: "forwards",
    perCourse: "reads-nothing",
    why:
      "the lead's and admins' reading of one group's reflections, retired: its address forwards, from the address alone, " +
      "to the page of one question across the group (`./question`, its own entry above), reading nothing",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/week": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a group's week for an intake of a per-course term too, through openLeadDoor, which reads a term of " +
      "either kind; after the door everything is keyed by the run and the group",
    why:
      "the lead's and admins' view of one group's week. It reaches the round only through openLeadDoor, " +
      "which calls loadHubProgrammeRun, which reads a combined form as the form's own loader does and " +
      "answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/attendance": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Attendance tab's address for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind: once the gate has answered, it sends the intake's lead and admins on to its Sessions tab, in Attendance's place",
    why:
      "one programme's Attendance tab, every register of the run it names. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a round " +
      "of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the People tab for an intake of a per-course term too, through loadHubProgrammePeople, which draws the list of " +
      "everybody on the course (loadEverybodyOnIntake) in the tab's shape, with no column for when they're free",
    why:
      "one programme's People tab, everyone who holds a place on it or gave it back. It reaches the round only " +
      "through loadHubProgrammePeople, which reads a combined form through the tab's own loadProgrammePeople and " +
      "answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a programme's own address for an intake of a per-course term too, through loadHubFormForStaff, which " +
      "reads a term of either kind; it forwards an intake's admin and lead to its home and its reviewer to " +
      "Review",
    why:
      "a programme's own address with no tab, which forwards to its Overview or its applications. It " +
      "reaches the round only through loadHubFormForStaff, which reads a combined form as the form's own " +
      "loader does and answers null for a round of the older kind, and the page then says there is no " +
      "programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/home": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's home, for an admin and the intake's lead, through loadIntakeHome, which reads the term through the list of " +
      "everybody's gate and then reads the intake as a term of its own kind (loadIntakeStanding); a reviewer is sent to Review",
    why:
      "an intake's home, which a programme on a combined form does not have: loadIntakeHome answers one as combined and the page " +
      "forwards it to the programme's own address; a round of the older kind is no term to the hub's loader, and the page says " +
      "there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/settings": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Settings, for an admin and the intake's lead, through loadIntakeSetUp, which reads the term as a term of its " +
      "own kind (readTerm) and asks the caller's role on the intake at the point of use; a reviewer is sent to Review",
    why:
      "an intake's own Settings, which a programme on a combined form does not have (its Settings tab is setup, unchanged): " +
      "loadIntakeSetUp answers one as combined and the page forwards it to the programme's own address; a round of the older kind " +
      "is no term, and the page says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/set-up": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the guided page that starts an intake, for an admin and the intake's lead, through loadIntakeSetUp, which reads the term " +
      "as a term of its own kind (readTerm) and asks the caller's role on the intake at the point of use; a reviewer is sent to Review",
    why:
      "starting an intake, which a programme on a combined form does not have: loadIntakeSetUp answers one as combined and the page " +
      "forwards it to the programme's own address; a round of the older kind is no term, and the page says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/overview": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one programme's Overview tab, the week, sessions and registers of the run it names. It reaches the round " +
      "only through loadProgrammeRun and the form's own loader, each of which answers 'none' or null for a round " +
      "that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/overview/certificates": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the preview of one certificate and its email, for a programme's lead and admins. It reaches the round " +
      "only through loadCertificatesPreview, which starts from the form's own loader and answers 'none' for a " +
      "round that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/pitches": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the pitches from one programme's pitching week, for its lead and admins. It reaches the " +
      "round only through loadProgrammePitches, which starts from the form's own loader and " +
      "answers 'none' for a round that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/messages": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Messages tab for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind; the updates, their audiences and their counts are the run's own, read and sent through the " +
      "run's updates route, and the way to Messages is not drawn, since Messages starts from a combined form only",
    why:
      "one programme's Messages tab, the updates to the people on the run it names. It reaches the round only " +
      "through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Feedback tab, From participants, through openFeedbackTab and loadHubProgrammeRun, which read a term " +
      "of either kind and serve an intake alone: the check-ins whose audience names the term and the intake, a week at " +
      "a time once fixed; a combined form's programme is drawn as no programme here, its Surveys tab unchanged",
    why:
      "one intake's Feedback tab, From participants. It reaches the round only through loadHubProgrammeRun, which reads a " +
      "combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/facilitators": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Feedback tab, From facilitators, through openFeedbackTab and loadHubProgrammeRun, which read a term " +
      "of either kind and serve an intake alone: the session reports on the run the intake names; a combined form's " +
      "programme is drawn as no programme here, its Surveys tab unchanged",
    why:
      "one intake's Feedback tab, From facilitators. It reaches the round only through loadHubProgrammeRun, which reads a " +
      "combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/course": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Feedback tab, The whole course, through openFeedbackTab and loadHubProgrammeRun, which read a term " +
      "of either kind and serve an intake alone: the surveys whose audience names the term and the intake, the ratings " +
      "on the run it names, anonymous feedback naming it (admins alone) and its People list's count of places given " +
      "back; a combined form's programme is drawn as no programme here, its Surveys tab unchanged",
    why:
      "one intake's Feedback tab, The whole course. It reaches the round only through loadHubProgrammeRun, which reads a " +
      "combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Surveys tab's own address for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; for an intake it forwards the lead and admins to its Feedback tab, and reads " +
      "nothing of its surveys, check-ins or reports",
    why:
      "a programme's Surveys tab, for its lead and admins. It reaches the round only through loadHubProgrammeRun, " +
      "which reads a combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/[surveyId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one of an intake's surveys' results too, through loadHubProgrammeRun, which reads a term of either kind; " +
      "the survey is read only when its audience names the term and the intake, and the lead reads its totals " +
      "and comments, never a name",
    why:
      "one of a programme's surveys' results, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/before": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Before view for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term " +
      "of either kind; the surveys listed are those whose audience names the term and the intake",
    why:
      "the Surveys tab's Before view, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/check-ins": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the Surveys tab's Check-ins view, for its lead and admins. It reaches the round only through " +
      "loadProgrammeRun, which starts from the form's own loader and answers 'none' for a round that is not a form",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/end": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the End view for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind; the surveys listed are those whose audience names the term and the intake, and the sources " +
      "rated are its run's",
    why:
      "the Surveys tab's End view, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/follow-ups": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Follow-ups view for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the surveys listed are those whose audience names the term and the intake",
    why:
      "the Surveys tab's Follow-ups view, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/reports": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the session reports for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the reports are the run's own, read as for a programme",
    why:
      "a programme's session reports, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/teams": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an incubator's Teams tab, for its lead and admins. It reaches the round only through " +
      "loadProgrammeTeams, which starts from the form's own loader and answers 'none' for a round " +
      "that is not a form, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/teams/[teamId]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one team's page, read only, for an incubator's lead and admins. It reaches the round only through " +
      "teamsGate, which starts from the form's own loader and answers 'none' for a round that is not a form, " +
      "and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ratings": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ratings for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of either " +
      "kind; the ratings, the groups and their people are the run's own, read as for a programme",
    why:
      "one programme's Ratings, what each group's facilitators said about their fellows at the end. It reaches the " +
      "round only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers " +
      "'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Weeks tab for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term " +
      "of either kind; the run's weeks are read by the run as before",
    why:
      "one programme's Weeks tab, the weeks of the run it names, for its lead and admins. It reaches the round only " +
      "through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a " +
      "round of the older kind, and the page then says there is no programme here",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/form": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Application form tab, through loadHubProgrammeForStaff and loadFormScreen, which read a " +
      "per-course term and answer nothing for a combined form",
    why:
      "the application form of one intake of a per-course term, for its lead and admins. A programme of " +
      "Autumn's combined form is drawn 'there is no programme here': its questions are edited on its own " +
      "form page",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Ready to send tab, through readReadyToSend, which reads a per-course term and answers nothing for a combined form",
    why:
      "an intake's Ready to send, On hold and Interviews, for its deciders; its reviewer is sent to its Review as every page of an intake sends them. A programme of Autumn's combined form is drawn 'there is no programme here': it has no intake whose decisions wait to be sent",
  },
  // ADDED (December 2026): an intake's Offers, a view of its one Applications tab.
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/offers": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Offers, through loadOffersView, which reads a per-course term and answers nothing for a combined form",
    why:
      "an intake's Offers, where everybody whose application it reads stands, for its deciders; its reviewer is sent to its Review as every page of an intake sends them. A programme of Autumn's combined form is drawn 'there is no programme here': it has no intake whose offers to follow",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Review tab, through intakeRoleFor and readIntakeList, which read a per-course term and answer nothing for a combined form",
    why:
      "an intake's Review tab, for the roles that review it. A programme of Autumn's combined form is drawn 'there is no programme here' (or 'not here'): it has no intake to review",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one application of an intake, through readIntakeApplication, which read a per-course term and answer nothing for a combined form",
    why:
      "one application of an intake, for the roles that review it. A programme of Autumn's combined form is drawn 'there is no programme here' (or 'not here'): it has no intake to review",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/copy": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Copy weeks from the course for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the copy writes only into the run the intake names, through the run's own routes",
    why:
      "Copy weeks from the course, a page of one programme's Weeks tab, for its lead and admins. It reaches the round " +
      "only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/review": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a week's review for an intake of a per-course term too, an admin's alone, through loadHubProgrammeRun and the " +
      "coursework door, which read a term of either kind; who is reviewed is the intake's places held, sent or given by its run alone",
    why:
      "A week's review, an admin's alone: loadHubProgrammeRun first, which reads a combined form as the form's own " +
      "loader does and answers 'none' for a round of the older kind, then the review's own door",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/review/explainer": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Schedule an explainer for an intake of a per-course term too, an admin's alone, through loadHubProgrammeRun and " +
      "the review's door, which read a term of either kind; the sessions offered are the groups of the intake's run",
    why:
      "Schedule an explainer, under a week's review, an admin's alone: loadHubProgrammeRun first, which reads a combined " +
      "form as the form's own loader does and answers 'none' for a round of the older kind, then the review's own door",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/notes": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a week's notes about people for an intake of a per-course term too, through loadHubProgrammeRun and the " +
      "coursework door, which read a term of either kind; an admin's drafts and the lead's saved notes are the intake's run's",
    why:
      "A week's notes about people, an admin's drafts and the lead's saved notes: loadHubProgrammeRun first, which reads " +
      "a combined form as the form's own loader does and answers 'none' for a round of the older kind, then the week's door",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one week's page for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind; the week is read and written by the run the intake names, through the run's own routes, and, " +
      "for an admin, the course's facilitator guide, which every run of the course shares",
    why:
      "one week's page on a programme's Weeks tab, for its lead and admins. It reaches the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for a round " +
      "of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/history": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a week's history for an intake of a per-course term too, through loadHubProgrammeRun, which reads a term of " +
      "either kind; the saves listed are the intake's own run's",
    why:
      "A week's history, from a week's page on a programme's Weeks tab, for its lead and admins. It reaches the round " +
      "only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/preview": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "The old Preview as a fellow address for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; it opens See it as on the week of the run the intake names and reads nobody's answers",
    why:
      "The old Preview as a fellow address, from a week's page on a programme's Weeks tab, for its lead and admins. It reaches the " +
      "round only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers " +
      "'none' for a round of the older kind",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/setup": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one programme's settings, for its lead and for admins. It loads through loadSetup, " +
      "which starts from the form's own loader and finds nothing for a round that is not a form",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/anonymous-feedback": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the anonymous form's answers for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; the form and the answers read are those whose ids are the term's and the intake's",
    why:
      "one programme's answers to its anonymous keep, change and drop form, for its lead and admins. It reaches " +
      "the round only through loadHubProgrammeRun, which reads a combined form as the form's own loader does and " +
      "answers 'none' for a round of the older kind, and the page then says there is no programme here",
  },
  "/(public)/applications/[roundId]": {
    kind: "both",
    perCourse: "not-found",
    proof: ["await renderApplicationStatus({", "if (loaded.applicationForm) notFound();"],
    why:
      "one address for both kinds. A form this caller may be told about is shown by the form's " +
      "own screen, which the page asks for first and returns: the sent status, the outcome and " +
      "the reply buttons. Everything after that reads one application back in the older shape, " +
      "stage by stage, which an application made on a form does not have. So to the older half " +
      "a form is a round that is not there, and it answers one that way before it reads a row " +
      "or draws anything",
  },
  "/(public)/applications/[roundId]/free": {
    kind: "form",
    perCourse: "not-found",
    why:
      "changing when you're free, for somebody holding a place on a fellowship until groups go out. " +
      "It reaches the round only through loadWhenFree, which starts from the form's own loader and " +
      "answers null for a round that is not a form, and the page then sends the caller to their application page",
  },
  "/(public)/applications/[roundId]/[intakeId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "reads one person's application to one course of a per-course term back to them through " +
      "loadOwnApplicationPage, which reads the round through loadApplyContext and answers a combined form " +
      "and a round of the older kind as no application form",
    why:
      "the per-course term's own page for one application, beside the combined form's. It reaches the round " +
      "only through loadApplyContext, which answers a combined form and a round of the older kind as no " +
      "form, and reads nothing the committee wrote",
  },
  "/(public)/applications/[roundId]/[intakeId]/free": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "asks one person holding a place on one course of a per-course term whether their week and campuses are still " +
      "right, through loadFreeConfirmPage, which reads the round through loadApplyContext and answers a combined form " +
      "and a round of the older kind as no application form",
    why:
      "the per-course term's own page about a place's week, beside the application's page. It reaches the round only " +
      "through loadApplyContext, which answers a combined form and a round of the older kind as no form, and reads " +
      "nothing the committee wrote",
  },
  "/(public)/applications/[roundId]/[intakeId]/different-group": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "asks one person asked to accept their group, or holding an offer that names a group and not answered yet, which " +
      "other groups of the course they could make, through " +
      "loadGroupAskPage, which reads the round through loadApplyContext and answers a combined form and a round of the " +
      "older kind as no application form",
    why:
      "the per-course term's own page for asking for a different group, beside the application's page. It reaches the " +
      "round only through loadApplyContext, which answers a combined form and a round of the older kind as no form, and " +
      "reads nothing the committee wrote",
  },
  "/(public)/apply/[roundId]/[intakeId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "draws the apply screen for one course of a per-course term through loadApplyPage and " +
      "loadApplyContext, which answer a combined form and a round of the older kind as no application form",
    why:
      "the per-course term's own apply page, beside the combined form's. It reaches the round only through " +
      "loadApplyContext and loadApplyPage, which answer a combined form and a round of the older kind as no " +
      "form, so nothing is read or written for either",
  },
  "/(public)/apply/[roundId]": {
    kind: "both",
    perCourse: "not-found",
    asksPerCourse: 1,
    proof: [
      "await renderApplicationForm({",
      "if (isApplicationForm(roundSnap.data())) return null;",
      "if (isPerCourseTerm(roundSnap.data())) return null;",
    ],
    why:
      "one address for both kinds. A form that is there to be seen is shown by the form's own " +
      "screen, which the page asks for first and returns. Everything after that is the older " +
      "apply flow, which saves and submits through the older apply routes. Its loader still " +
      "stops at a form before it reads stages or anybody's application, so to the older half a " +
      "form is a round that is not there and the older flow is never drawn for one",
  },
  "/(app)/admin/admissions/forms/[roundId]/rooms": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the week's rooms, an admin's and a programme's lead's page. It loads the round with the form's own loader, " +
      "which answers null for a round that is not a form, and the page then draws 'there is no programme here'",
  },
  "/(app)/admin/admissions/forms/[roundId]/rooms/term": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the term's rooms, the same gate and the same loader as the week's rooms: a round of the older kind is " +
      "answered as a form with no programme the reader may see",
  },
  "/(app)/admin/admissions/forms/[roundId]/send": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the decision day send, an admin's page. It loads the round with the form's own loader, " +
      "so a round of the older kind has no decision day to draw and is answered as not found",
  },
  "/api/admissions/forms/[roundId]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads and changes the form itself: its name, its dates, the order of its programmes, a " +
      "new programme. The GET loads through loadFormForStaff and the PATCH writes through " +
      "changeForm, whose transaction reads the round and stops unless it is a form",
  },
  "/api/admissions/forms/[roundId]/application": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the applicant's own read and draft save on a form. It reaches the round only through " +
      "loadVisibleForm, which starts from the form's own loader and answers null for a round " +
      "that is not a form, exactly as it does for a form that is still a draft",
  },
  "/api/admissions/forms/[roundId]/application/access-requirements": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads and saves the caller's own access-requirements answer on a form. It loads the " +
      "round through the form's own loader, which answers null for a round that is not a " +
      "form, so no row is ever written beside an application made on a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/application/reply": {
    kind: "form",
    perCourse: "not-found",
    why:
      "records the applicant's reply to what decision day told them. It loads the round " +
      "through the form's own loader, which answers null for a round that is not a form, and " +
      "writes through recordReply, which is handed the form that loader returned",
  },
  "/api/admissions/forms/[roundId]/application/availability": {
    kind: "form",
    perCourse: "not-found",
    why:
      "changes the week a place painted until groups go out. It loads the round through the form's " +
      "own loader, which answers null for a round that is not a form, and writes through " +
      "changeSentAvailability, which is handed the form that loader returned",
  },
  "/api/admissions/forms/[roundId]/application/send": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sends the applicant's stored draft as their application. It loads the round through " +
      "loadVisibleForm, the same way, and writes through sendApplication, which is handed the " +
      "form that loader returned",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads one application for review through loadReview, which starts from the form's own " +
      "loader and answers 404 for a round that is not a form, as for a form that is not there",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/access-requirements": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin opens one applicant's access-requirements answer through " +
      "openAccessRequirements, which starts from the form's own loader and answers not found " +
      "for a round that is not a form, before it reads the answer or records the read",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/assessment": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin reads or asks for Claude's read and Pangram's check of one application " +
      "through loadReview, which starts from the form's own loader and answers 404 for a " +
      "round that is not a form, before anything is read or sent",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/decision": {
    kind: "form",
    perCourse: "not-found",
    why:
      "records and revokes a programme's decision through decideApplication and " +
      "revokeAcceptance. Each reads the round inside its transaction and stops unless it is a " +
      "form, so a decision document is never written against a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/review": {
    kind: "form",
    perCourse: "not-found",
    why:
      "saves the caller's own scores and comments through saveReview, and reads the " +
      "application back through loadReview. Both start from the form's own loader",
  },
  "/api/admissions/forms/[roundId]/pool": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads the pooled applicants and picks what each will hear. The round comes from the " +
      "form's own loader, and setPooledOutcome reads it again inside its transaction and stops " +
      "unless it is a form",
  },
  "/api/admissions/forms/[roundId]/pool/note": {
    kind: "form",
    perCourse: "not-found",
    why:
      "saves or drafts the personal note in a pooled applicant's invitation. setInviteNote reads the " +
      "round inside its transaction and stops unless it is a form; draftInviteNote starts from the " +
      "form's own loader; and the page it answers with is built from the form's own loader",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads and changes one programme's settings. It loads through loadSetup and writes " +
      "through changeProgramme, and both stop at a round that is not a form before anything " +
      "is read as a programme",
  },
  "/(app)/admin/admissions/forms/[roundId]/intake": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin plans the whole intake from the form's own loader (loadForm), and not found " +
      "answers a round that is not a form before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/placement": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one person's placement goes through loadIntake, which starts from the form's own loader and " +
      "answers 404 for a round that is not a form, before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/applications/[uid]/second-place": {
    kind: "form",
    perCourse: "not-found",
    why:
      "one person's second place starts from the form's own loader (loadForm), and not found answers a round that " +
      "is not a form, before their application or their decisions are read",
  },
  "/api/admissions/forms/[roundId]/intake/fill": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the fill goes through loadIntake, which starts from the form's own loader and answers 404 for " +
      "a round that is not a form, before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/intake": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin's plan of the whole intake goes through loadIntake, which starts from the form's " +
      "own loader and answers 404 for a round that is not a form, before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/intake/clear": {
    kind: "form",
    perCourse: "not-found",
    why:
      "clearing every read goes through clearReads, which starts from the form's own loader and " +
      "answers 404 for a round that is not a form, before anything is deleted",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/arrangement": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin asks for an arrangement of a programme's people into groups through " +
      "loadArranging, which starts from the form's own loader and answers 404 for a round " +
      "that is not a form, before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/review": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Review with Claude for an intake of a per-course term too, an admin's alone, through openWeekReview and the " +
      "coursework door, which read a term of either kind; whose work is sent is the intake's places held, sent or given by its run alone",
    why:
      "Review with Claude on a week of the programme's run, an admin's alone, through openWeekReview and the " +
      "coursework door, which starts from loadHubProgrammeRun, reading a combined form as the form's own loader does " +
      "and answering 'none' (a 404) for a round of the older kind, before anybody's work is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/review/follow-up": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a follow-up from a week's review for an intake of a per-course term too, an admin's alone: the person holds a " +
      "place sent on the intake, and the task and its email go to their group's facilitators on the intake's run",
    why:
      "A follow-up task from a week's review, an admin's alone, through openWeekReview and the coursework door, " +
      "which starts from loadHubProgrammeRun, reading a combined form as the form's own loader does and answering " +
      "'none' (a 404) for a round of the older kind, before anybody is read or a task is made",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/explainers": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "scheduling an explainer for an intake of a per-course term too, an admin's alone, through openWeekReview: the " +
      "sessions are the next ones of the intake's run's groups, and the one email goes to whoever explains",
    why:
      "Scheduling an explainer from a week's review, an admin's alone, through openWeekReview and the coursework " +
      "door, which starts from loadHubProgrammeRun, reading a combined form as the form's own loader does and " +
      "answering 'none' (a 404) for a round of the older kind, before anybody is read or anything is written",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/explainers/[explainerId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "cancelling an explainer for an intake of a per-course term too, an admin's alone, through loadHubProgrammeRun, " +
      "which reads a term of either kind; only an explainer on the intake's own run is cancelled, and nobody is emailed",
    why:
      "Cancelling an explainer, an admin's alone, through loadHubProgrammeRun, which reads a combined form as the form's " +
      "own loader does and answers 'none' (a 404) for a round of the older kind, before the explainer is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/draft": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Claude's draft of one person's end-of-week note for an intake of a per-course term too, an admin's alone: the " +
      "person holds a place sent on the intake, and their work is read from the intake's run",
    why:
      "Claude drafts one person's end-of-week note, an admin's alone, through openWeekNotes and the coursework door, " +
      "which starts from loadHubProgrammeRun, reading a combined form as the form's own loader does and answering " +
      "'none' (a 404) for a round of the older kind, before anybody's work is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/[uid]/save": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "saving an end-of-week note for an intake of a per-course term too, an admin's alone: the person holds a place " +
      "sent on the intake, and the note is kept from the intake's run",
    why:
      "Save an end-of-week note, an admin's alone, through openWeekNotes and the coursework door, which starts from " +
      "loadHubProgrammeRun, reading a combined form as the form's own loader does and answering 'none' (a 404) for a " +
      "round of the older kind, before a draft is read or a note kept",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "discarding an end-of-week draft for an intake of a per-course term too, an admin's alone: the draft is the " +
      "intake's run's own",
    why:
      "Discard an end-of-week draft, an admin's alone, through openWeekNotes and the coursework door, which starts " +
      "from loadHubProgrammeRun, reading a combined form as the form's own loader does and answering 'none' (a 404) " +
      "for a round of the older kind, before a draft is read or deleted",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/best-answers": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Claude's best answers for an intake of a per-course term too, an admin's alone, through openCourseworkDoor, " +
      "which reads a term of either kind; whose answers are read is the intake's places held, sent or given by its run alone",
    why:
      "Claude's best answers to a week of the programme's run, an admin's alone, through openCourseworkDoor, " +
      "which starts from loadHubProgrammeRun, reading a combined form as the form's own loader does and answering " +
      "'none' (a 404) for a round of the older kind, before anybody's coursework is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/pangram": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "who a week's Pangram check would send for an intake of a per-course term too, an admin's alone, through " +
      "openCourseworkDoor: the intake's places held, sent or given by its run alone, never a facilitator's own work",
    why:
      "who a week's Pangram check would send, an admin's alone, through openCourseworkDoor, which answers " +
      "'none' (a 404) for a round of the older kind before anybody's coursework is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/pangram": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Pangram's readings of one person's coursework for an intake of a per-course term too, an admin's alone, " +
      "through openCourseworkDoor: the person holds a place sent on the intake",
    why:
      "Pangram's readings of one person's coursework, an admin's alone, through openCourseworkDoor, which " +
      "answers 'none' (a 404) for a round of the older kind before their coursework is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "moves somebody on an intake of a per-course term too, through loadHubProgrammeRun, only somebody holding a place " +
      "there by the list of everybody on the course (holdsPlaceOnIntake, a 404 otherwise); the run's own move after it",
    why:
      "moving one person on the programme to another group for good, for its lead and admins, through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' (a 404) for " +
      "a round of the older kind, before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/visit": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "arranges or calls off a visit on an intake of a per-course term too, through loadHubProgrammeRun, only for " +
      "somebody holding a place there by the list of everybody on the course (holdsPlaceOnIntake, a 404 otherwise)",
    why:
      "arranging or calling off a one-week visit for one person on the programme, for its lead and admins, through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' (a 404) for " +
      "a round of the older kind, before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/joined-week": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sets the week somebody has been in their group since on an intake of a per-course term too, an admin's, through " +
      "loadHubProgrammeRun, only for somebody holding a place there by the list of everybody on the course",
    why:
      "setting the week one person has been in their group since, for an admin, through loadHubProgrammeRun, which " +
      "reads a combined form as the form's own loader does and answers 'none' (a 404) for a round of the older kind, " +
      "before the seat is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/spoken-to": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "marks or undoes a lead's talk with somebody after a second note on an intake's course, through loadHubProgrammeRun " +
      "and then the notes' own gate (forLeadOrAdmin) on the run the intake names; such notes are kept only there",
    why:
      "the course's leads' and admins' press after a second note, through loadHubProgrammeRun, which reads a combined form " +
      "as the form's own loader does and answers 'none' (a 404) for a round of the older kind; a combined form's programme " +
      "keeps no such notes and is refused (a 404) before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/reports/[reportId]/follow-up": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "records a hand asked for in a session report as followed up on an intake's course, through loadHubProgrammeRun " +
      "and then the notes' own gate (forLeadOrAdmin) on the run the intake names; such a report is kept only there",
    why:
      "the course's leads' and admins' Done on a hand asked for, through loadHubProgrammeRun, which reads a combined form " +
      "as the form's own loader does and answers 'none' (a 404) for a round of the older kind; a combined form's programme " +
      "is refused (a 404) before the report is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/notes": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the notes about somebody on an intake of a per-course term too, through openProgrammeNotes, whose gate is " +
      "loadHubProgrammeRun and which asks the list of everybody on the course who holds a place there",
    why:
      "the notes about one person on the programme, for its lead and admins, through openProgrammeNotes, which " +
      "starts from loadHubProgrammeRun and, for a combined form, the form's own loader, and answers 'none' (a 404) " +
      "for a round of the older kind, before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/notes/[noteId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "changing or deleting one note about somebody on an intake of a per-course term too, through the same door as " +
      "the list (openProgrammeNotes), before the note is read",
    why:
      "changing or deleting one note about a person on the programme, through the same door as the list, which " +
      "answers 'none' (a 404) for a round of the older kind before the note is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/circles": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin's Circles arranging, on People in groups shown as Rings, reads the run's groups as they are through loadCircles, " +
      "which starts from the form's own loader and answers 'none' (a 404) for a round that is not a form, " +
      "before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/arranging": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the programme's lead's arranging, on People in groups, reads the run's groups as they are through loadLeadArranging, " +
      "which starts from loadArranging and the form's own loader and answers Not found (a 404) for a round that is not a form, " +
      "before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/panel": {
    kind: "form",
    perCourse: "not-found",
    why:
      "the person's panel on People in groups, read for everybody on the board through loadBoardPanel, which " +
      "starts from the Groups tab's own loader (loadProgrammeRun, the form's) and answers 'none' (a 404) for a " +
      "round that is not a form, before anybody's application is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/assessments": {
    kind: "form",
    perCourse: "not-found",
    why:
      "an admin reads the Claude and Pangram marks on one programme's list through " +
      "loadProgrammeBoard, which starts from the form's own loader and answers 404 for a " +
      "round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/applications": {
    kind: "form",
    perCourse: "not-found",
    why:
      "lists a programme's applications through loadProgrammeBoard and decides several at once " +
      "through decideMany, whose every decision is a transaction that reads the round and " +
      "stops unless it is a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/roles": {
    kind: "form",
    perCourse: "not-found",
    why:
      "names a programme's lead and reviewers through setProgrammeRoles, the one writer, " +
      "which asks whether the round is a form before its transaction and again inside it",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run": {
    kind: "form",
    perCourse: "not-found",
    why:
      "names the course run a programme places people on, through setProgrammeRun, and reads " +
      "the panel beside it through loadRunPanel. The writer is a transaction that reads the " +
      "round and stops unless it is a form, and the panel starts from the form's own loader",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/hand-over": {
    kind: "form",
    perCourse: "not-found",
    why:
      "hands the people who hold a place on a programme over to its course run, through " +
      "handOverProgramme. It loads the round with the form's own loader before it reads " +
      "anybody's application, and every transaction that writes a row reads the round again " +
      "and stops unless it is a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/details": {
    kind: "form",
    perCourse: "not-found",
    why:
      "saves the details of the course run a programme names, through saveRunDetails. It loads " +
      "the round with the form's own loader, which reads only a form, before it reads the run, " +
      "and answers with the panel, which starts from the same loader",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/new": {
    kind: "form",
    perCourse: "not-found",
    why:
      "makes a new course run and names it on a programme, through makeProgrammeRun, a transaction " +
      "that reads the round and stops unless it is a form before it writes, and answers with the " +
      "panel, which starts from the form's own loader",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/run/roles": {
    kind: "form",
    perCourse: "not-found",
    why:
      "takes somebody off a role of the course run a programme names, through removeFromRunRole, " +
      "which loads the round with the form's own loader before it reads the run, and answers with " +
      "the panel, which starts from the same loader",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places": {
    kind: "form",
    perCourse: "not-found",
    why:
      "offers a programme's freed places after decision day, through offerFreedPlaces, and sends " +
      "the emails still to go. Each press loads the round with the form's own loader before it " +
      "reads anybody's application, and every transaction that writes reads the round again and " +
      "stops unless it is a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/freed-places/test": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sends the admin a test of a freed-place email, through sendFreedPlaceTest, which loads " +
      "the round with the form's own loader and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/attendance/export": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the Attendance tab's CSV for an intake of a per-course term too, through loadHubProgrammeRun: every register of " +
      "the intake's run, logged against that run",
    why:
      "every register of the run a programme names, as a CSV for its lead and admins. It reaches the round only " +
      "through loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' for " +
      "a round of the older kind, so nothing is read, logged or handed over for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/registers/remind": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "reminding a group's facilitators about a register for an intake of a per-course term too, through " +
      "loadHubProgrammeRun: the group is one of the intake's run's, and only its facilitators are emailed",
    why:
      "emails the facilitators of one group of the run a programme names about an unfinished register. It " +
      "reaches the round only through loadHubProgrammeRun, which reads a combined form as the form's own loader " +
      "does and answers 'none' for a round of the older kind, so nobody is emailed for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/check-ins/remind": {
    kind: "form",
    perCourse: "not-found",
    why:
      "emails the facilitators of one group of the run a programme names that a session's check-in or register " +
      "is not done, an admin's press. It reaches the round only through loadProgrammeRun, which starts from the " +
      "form's own loader and answers 'none' for a round that is not a form, so nobody is emailed for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ask N people on an intake's When people are free, through readPlacingWeeks, which reads the round through " +
      "loadTermForHub and answers a combined form and a round of the older kind as none, so nobody is emailed for either",
    why:
      "emails the people holding a place on an intake who have not confirmed their week and campuses. It reaches the " +
      "round only through readPlacingWeeks, which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ask N people's email as a test to its sender, through prepareFreeAskTest and recordFreeAskTest, which read the " +
      "round through the per-course term's own reader and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to Ask N people's email as a test, through prepareFreeAskTest and recordFreeAskTest. " +
      "It reaches the round only through readTerm, which answers anything but a per-course term as the one \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/hold": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Hold back for now on an intake's placing board, through setHeldBack, which asks readPlacingWeeks first: it reads " +
      "the round through loadTermForHub and answers a combined form and a round of the older kind as none, so nothing is written for either",
    why:
      "writes who is held back from placing on an intake's settings. It reaches the round only through readPlacingWeeks, " +
      "which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/weeks": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the week in an intake's placing board's panel, through loadPlacingCharts, which asks readPlacingWeeks first: it reads " +
      "the round through loadTermForHub and answers a combined form and a round of the older kind as none",
    why:
      "reads the weeks of the people holding a place on an intake as the panel's chart. It reaches the round only through " +
      "readPlacingWeeks, which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ask if they can get elsewhere on an intake's placing board, through askElsewhere, which asks readPlacingWeeks first: " +
      "it reads the round through loadTermForHub and answers a combined form and a round of the older kind as none, so nobody is emailed for either",
    why:
      "emails one person holding a place on an intake whether they can get to another campus. It reaches the round only " +
      "through readPlacingWeeks, which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the ask about another campus as a test to its sender, through prepareElsewhereTest and recordElsewhereTest, which read " +
      "the round through the per-course term's own reader and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the ask about another campus as a test, through prepareElsewhereTest and " +
      "recordElsewhereTest. It reaches the round only through readTerm, which answers anything but a per-course term as the one \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/slot": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "who could come to a new group on an intake's placing board, through loadStartSlot, which asks readPlacingWeeks first: it " +
      "reads the round through loadTermForHub and answers a combined form and a round of the older kind as none",
    why:
      "reads who of the people holding a place on an intake could come to a group at one day, time and campus, as counts, " +
      "names and words. It reaches the round only through readPlacingWeeks, which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/start": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Start the group on an intake's placing board, through loadHubProgrammeRun, which reads a term of either kind; a round " +
      "that is not a per-course term is answered as no programme before anything is written, so it serves an intake alone",
    why:
      "makes a group on the run an intake names, with its campus and room, then sets its facilitator and places people through " +
      "their own routes. It reaches the round only through loadHubProgrammeRun, and refuses a combined form's programme",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Add somebody on an intake's People tab, through readAddGate and addByHand, which read the round as a per-course term " +
      "and answer a combined form and a round of the older kind as the one \"Not found\", so nothing is written for either",
    why:
      "gives somebody a place on an intake by hand. It reaches the round only through readAddGate and addByHand, which " +
      "answer anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/find": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "finding an account for Add somebody, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", before anybody is read",
    why:
      "finds accounts for an intake's lead or an admin to add. It reaches the round only through readAddGate, which answers " +
      "anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/join-link": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the link to join first in Add somebody, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", so nobody is emailed for either",
    why:
      "emails an address a link to make an account so its owner can be added to an intake. It reaches the round only through " +
      "readAddGate, which answers anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/people/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one of the two emails of giving a place by hand as a test to its sender, through readAddGate, prepareByHandTest and " +
      "recordByHandTest, which read the round as a per-course term and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the two emails of giving a place by hand as a test. It reaches the round only through " +
      "readAddGate and readTerm, which answer anything but a per-course term as the one \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/remind": {
    kind: "form",
    perCourse: "not-found",
    why:
      "emails the people holding a place on a programme who have not said when they are free. It reaches the " +
      "round only through loadProgrammeRun and the form's own loader, each of which answers 'none' or null for a " +
      "round that is not a form, so nobody is emailed for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/finishing": {
    kind: "form",
    perCourse: "not-found",
    why:
      "records whether one person finished the run a programme names, through decideFinished. It " +
      "reaches the round only through loadProgrammeRun, which starts from the form's own loader and " +
      "answers 'none' for a round that is not a form, so nothing is written for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/certificates": {
    kind: "form",
    perCourse: "not-found",
    why:
      "makes and emails a programme's certificates, through sendCertificates, which loads the round with the " +
      "form's own loader and finds nothing for a round that is not a form, so nothing is made or sent for one",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/certificates/test": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sends the caller a test of the certificate email, through sendCertificateTest, which loads the round " +
      "with the form's own loader and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/ask": {
    kind: "form",
    perCourse: "not-found",
    why:
      "asks one person to facilitate a group of the run a programme names, through askToFacilitate, " +
      "which reaches the round only through loadProgrammeRun and the form's own loader, and answers a " +
      "round that is not a form as a programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/ask/test": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sends a test of the ask's email, through sendAskTest, which reaches the round as the ask does " +
      "and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/case/draft": {
    kind: "form",
    perCourse: "not-found",
    why:
      "drafts the sentence that makes the case to somebody who did not offer, through draftCase, which " +
      "reaches the round only through askContext and the form's own loader, and answers a round that " +
      "is not a form as a programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/remind": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reminds one person of their ask, through remindAsk, which reaches the round as the ask does " +
      "and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/training": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sets the facilitators' training of the run a programme names, through setTraining, which " +
      "reaches the round only through loadProgrammeRun and answers a round that is not a form as a " +
      "programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/finishing/rule": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sets the rule for who finished the run a programme names, through setFinishRule, which reaches " +
      "the round only through loadProgrammeRun and answers a round that is not a form as a programme " +
      "that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups-go-out": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the day groups go out for an intake of a per-course term too, through loadHubProgrammeRun, which " +
      "reads a term of either kind; it writes that day on the intake's run and emails nobody",
    why:
      "sets the day groups go out on the run a programme names, reaching the round only through " +
      "loadHubProgrammeRun, which reads a combined form as the form's own loader does and answers 'none' " +
      "for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "adds a group to the run an intake of a per-course term names too, through loadHubProgrammeRun, which " +
      "reads a term of either kind, as soon as the run is there; it emails nobody",
    why:
      "adds a group to the run a programme names, from the Groups tab's Times view (and All groups for an " +
      "intake), reaching the round only through loadHubProgrammeRun, which reads a combined form as the " +
      "form's own loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a group's room for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; who is told is the group's told people, read from the run",
    why:
      "sets a group's weekly room through setGroupRoom, after loadHubProgrammeRun, which reads a combined " +
      "form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/places": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a group's places for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the places are counted on the run",
    why:
      "sets a group's own places through setGroupPlaces, after loadHubProgrammeRun, which reads a combined " +
      "form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/name": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a group's name for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; the name is the group's own",
    why:
      "renames a group through renameGroup, after loadHubProgrammeRun, which reads a combined form as the " +
      "form's own loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/campus": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a group's campus for an intake of a per-course term too, through loadHubProgrammeRun, which reads a " +
      "term of either kind; it emails nobody",
    why:
      "sets one group's campus on the run a programme names, from the Room panel of the group's page, " +
      "reaching the round only through loadHubProgrammeRun, which reads a combined form as the form's own " +
      "loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/time": {
    kind: "form",
    perCourse: "not-found",
    why:
      "changes one group's day and start on the run a programme names, from the Groups tab's Times view, " +
      "reaching the round only through loadProgrammeRun, which answers a round that is not a form as a " +
      "programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/teams": {
    kind: "form",
    perCourse: "not-found",
    why:
      "makes and changes an incubator's teams, through actOnTeams. It loads the round with the " +
      "form's own loader before it reads anybody's application or team, and answers a round that " +
      "is not a form as a programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/pitching-week": {
    kind: "form",
    perCourse: "not-found",
    why:
      "saves pitching week's settings on the run a programme names, from Groups, Pitches, through " +
      "savePitchingWeek, which loads the round with the form's own loader before it reads the run, and " +
      "answers a round that is not a form as a programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/tell": {
    kind: "form",
    perCourse: "not-found",
    why:
      "emails everyone in an incubator's teams their team, through sendTeamEmails, which loads the " +
      "round with the form's own loader and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/tell/test": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sends the caller a test of the team email, through sendTeamEmailTest, which loads the round " +
      "with the form's own loader and finds nothing for a round that is not a form",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/teams/hand-in": {
    kind: "form",
    perCourse: "not-found",
    why:
      "sets an incubator's hand-in dates on the run its programme names. It loads the round through " +
      "teamsGate, the form's own loader, before it reads or writes the run, and answers a round that is " +
      "not a form as a programme that is not here",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/test-email": {
    kind: "form",
    perCourse: "not-found",
    why:
      "mails whoever asked one of a programme's own decision emails. It loads the round with " +
      "the form's own loader, which answers null for a round that is not a form, so no test is " +
      "made from a round of the older kind and the caller is told the programme is not here",
  },
  "/api/admissions/forms/[roundId]/courses": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "adds a course to a per-course term through addCourseToTerm, whose transaction reads the round and " +
      "asks what it is before it writes the intake, its run and its side document",
    why:
      "adds a course to a term whose courses each take their own applications. It reaches the round only " +
      "through addCourseToTerm, which answers a combined form with its own refusal and a round of the older " +
      "kind as no term, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "configures one intake of a per-course term through updateIntake, whose transaction reads the round " +
      "and asks what it is before it writes the intake, its run's first day and its side document, and " +
      "answers with the intake through loadIntakePanel",
    why:
      "configures an intake of a term whose courses each take their own applications. It reaches the round " +
      "only through updateIntake, which answers a combined form with its own refusal and a round of the " +
      "older kind as no term, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/start-from": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "starts one intake of a per-course term from its course's intake on an earlier per-course term, through startIntakeFrom, which " +
      "reads the term through readTerm, every per-course term for the earlier intake, and saves through updateIntake",
    why:
      "starts an intake of a term whose courses each take their own applications. It reaches the round only through " +
      "startIntakeFrom, which answers a combined form and a round of the older kind as no intake, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sends one intake's confirmation email to the caller as a test and records that it went, through " +
      "prepareConfirmationTest and recordConfirmationTest, each of which reads the round, asks what it is " +
      "(readTerm) and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's test of its confirmation email, which the intake's switch needs before it opens. " +
      "It reaches the round only through the two readers, which answer a combined form and a round of the " +
      "older kind as no intake, so nothing is written to either, and it emails only the caller",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "starts and saves one person's application to one intake of a per-course term through saveIntakeApplication, " +
      "whose transaction reads the round through loadApplyContext, which asks what it is (readTerm) and " +
      "answers a combined form and a round of the older kind as no application form before anything is written",
    why:
      "the per-course term's own applicant route, with an intake in its address. It reaches the round only " +
      "through loadApplyContext, which answers a combined form and a round of the older kind as no form, so " +
      "nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/send": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sends one person's application to one intake of a per-course term through sendIntakeApplication, whose " +
      "transaction reads the round through loadApplyContext and answers a combined form and a round of the " +
      "older kind as no application form before anything is written",
    why:
      "the per-course term's own send. It reaches the round only through loadApplyContext, which answers a " +
      "combined form and a round of the older kind as no form, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/ranking": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "puts one person's applications to a per-course term in their order through saveRanking, whose " +
      "transaction reads the round through loadApplyContext and answers a combined form and a round of the " +
      "older kind as no application form before anything is written",
    why:
      "the per-course term's own order of preference. It reaches the round only through loadApplyContext, " +
      "which answers a combined form and a round of the older kind as no form, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/reply": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "records one person's answer to what they were sent for one intake of a per-course term through recordIntakeReply, " +
      "whose transaction reads the round through openContext (loadApplyContext), which answers a combined form and a " +
      "round of the older kind as no application form before anything is written",
    why:
      "the per-course term's own reply, with an intake in its address. It reaches the round only through " +
      "loadApplyContext, which answers a combined form and a round of the older kind as no form, so nothing is " +
      "written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "records one person's acceptance of the group Send groups asked them to accept, on one intake of a per-course " +
      "term, through recordGroupAnswer, whose transaction reads the round through openContext (loadApplyContext), which " +
      "answers a combined form and a round of the older kind as no application form before anything is written",
    why:
      "the per-course term's own answer to a group, with an intake in its address. It reaches the round only through " +
      "loadApplyContext, which answers a combined form and a round of the older kind as no form, so nothing is " +
      "written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/ask": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "records one person's ask for a different group, on one intake of a per-course term, through recordGroupAsk, " +
      "whose transaction reads the round through openContext (loadApplyContext), which answers a combined form and a " +
      "round of the older kind as no application form before anything is written",
    why:
      "the per-course term's own ask for a different group, with an intake in its address. It reaches the round only " +
      "through loadApplyContext, which answers a combined form and a round of the older kind as no form, so nothing is " +
      "written to either",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/application/access-requirements": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "reads and saves one person's access-requirements answer for a per-course term, through " +
      "loadApplyContext, which answers a combined form and a round of the older kind as no application form " +
      "before anything is read or written",
    why:
      "the per-course term's own door to the access-requirements answer, beside the combined form's. It " +
      "reaches the round only through loadApplyContext, which answers a combined form and a round of the " +
      "older kind as no form, so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's list of applications, through loadWorld (loadApplyContext), which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an intake's list of applications. It reaches the round only through loadWorld (loadApplyContext), which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one application of an intake, through loadWorld (loadApplyContext), which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to one application of an intake. It reaches the round only through loadWorld (loadApplyContext), which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/mine": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a reviewer's own review, through saveMyReview, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to a reviewer's own review. It reaches the round only through saveMyReview, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/access-requirements": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an admin's opening of one applicant's access requirements, through openIntakeAccessRequirements, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an admin's opening of an access-requirements answer. It reaches the round only through openIntakeAccessRequirements, which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/access-markers": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "where an applicant has written something under access requirements, through accessMarkersFor, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own marker of where an answer has words in it, for an admin. It reaches the round only through accessMarkersFor, which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/applications": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the admins' Flag column on an intake's All applications, through applicationsFlagList, which reads the round only through readIntakeList and answers a combined form and a round of the older kind as no intake",
    why:
      "an admin's Flag column beside an intake's own list of applications. It reaches the round only through applicationsFlagList, which answers a combined form and a round of the older kind as the one \"Not found\", so no flag is read and nothing is recorded for either",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/people": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the admins' Flag column on an intake's People tab, through peopleFlagList, which reads the round only through loadTermForHub and the tab's own loadHubProgrammePeople, and draws a column for a programme of a combined form only once its course is over",
    why:
      "an admin's Flag column beside a course's People tab. It reaches the round only through peopleFlagList, which answers a combined form's course still running and a round of the older kind as the one \"Not found\", so no flag is read and nothing is recorded for either",
  },
  "/api/admin/flags/courses/[roundId]/[programmeId]/several": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "flags several people of a finished course at once, through peopleFlagList, which reads the round only through loadTermForHub and the tab's own loadHubProgrammePeople, for an intake as for a programme of a combined form once its course is over",
    why:
      "an admin's press that flags several people of a finished course's People tab. It reaches the round only through peopleFlagList, which answers a course still running on a combined form and a round of the older kind as the one \"Not found\", so nothing is written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/let-through": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "letting an application kept back for a check through, via letKeptBackThrough, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an admin's letting one application through. It reaches the round only through letKeptBackThrough, which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "who reviews what, through readReviewSetup and changeReviewSettings, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to who reviews what. It reaches the round only through readReviewSetup and changeReviewSettings, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup/reviewers": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's reviewers, through setIntakeReviewers, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an intake's reviewers. It reaches the round only through setIntakeReviewers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one application's decision, through changeDecision, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to one application's decision, through changeDecision. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/preview": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the email one waiting decision would send, through readPreview, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the email one waiting decision would send, through readPreview. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ready to send, On hold and Interviews, through readReadyToSend, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to Ready to send, On hold and Interviews, through readReadyToSend. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/marker": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "which of a lead's Ready to send rows show the marker, through markersOnReadyToSend, which reads the round only through readReadyToSend and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the marker on Ready to send, through markersOnReadyToSend. It reaches the round only through readReadyToSend, which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/marker": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the marker on one application of an intake, through markerOnApplication, which reads the round only through readIntakeApplication and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the marker on one application, through markerOnApplication. It reaches the round only through readIntakeApplication, which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one decision's send, through sendDecision, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to one decision's send, through sendDecision. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send-all": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "every tested waiting decision's send, through sendAllReady, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to every tested waiting decision's send, through sendAllReady. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an outcome email as a test to its decider, through prepareOutcomeTest and recordOutcomeTest, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an outcome email as a test to its decider, through prepareOutcomeTest and recordOutcomeTest. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/reverse": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a reversal of a sent decision, through reverseDecision, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to a reversal of a sent decision, through reverseDecision. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/invite": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an invitation to an invitation-only intake, through inviteToIntake, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an invitation to an invitation-only intake, through inviteToIntake. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/interview": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an invitation to interview with a day, a time and a place or a link, through inviteToInterview, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an invitation to interview, through inviteToInterview. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the five groups of an intake's applicants and the emails sent to them from the Review tab, through readStageView, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the five groups of an intake's applicants and the emails sent to them from the Review tab, through readStageView. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an email to everybody at a stage as a test to its decider, through pressStageTest, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an email to everybody at a stage as a test to its decider, through pressStageTest. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/send": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an email to everybody at a stage, through pressStageSend, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an email to everybody at a stage, through pressStageSend. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]/assess": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an admin's press for Pangram's check or Claude's read of one application, through runIntakeAssessment, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to an assessment of one application. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/resend": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sending a sent decision's email again, through resendDecisionEmail, which read the round through the per-course term's own readers and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to sending a sent decision's email again. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "reminding one person of the offer they have not answered, through remindOffer, or of their group answer, through remindGroupAnswer, each of which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to reminding one person of the offer they have not answered. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/different-group": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "deciding one person's ask for a different group (a move to a group they ticked, or Write back) and the test of " +
      "its two emails, through decideGroupAsk, which reads the round through readTerm and answers a combined form and a " +
      "round of the older kind as no intake",
    why:
      "the per-course term's own door to an ask for a different group. It reaches the round only through readTerm, " +
      "which answers a combined form and a round of the older kind as the one \"Not found\", so nothing is read or " +
      "written for either",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/more-time": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "giving one person more time to answer their offer, through giveMoreTime, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to giving one person more time to answer their offer. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/withdraw": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "withdrawing an offer nobody answered, through withdrawOffer, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to withdrawing an offer nobody answered. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  // ADDED (December 2026): chasing an offer nobody has answered.
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind-everyone": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "reminding everybody whose offer waits for an answer, through remindEveryone, which reads the round through the per-course term's own readers and answers a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to reminding everybody whose offer waits for an answer. It reaches the round only through the per-course readers, which answer a combined form and a round of the older kind as the one \"Not found\", so nothing is read or written for either",
  },
  "/api/admissions/forms/[roundId]/course-sets": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "makes a section of a per-course term's questions through createFormSet, whose transaction reads the " +
      "round, asks what it is and refuses a combined form before it writes the section and the term's order",
    why:
      "the per-course term's own door beside /sets, which refuses a per-course term. It reaches the round " +
      "only through createFormSet, which answers a combined form with its own refusal and a round of the " +
      "older kind as no term, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/course-sets/[setId]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "changes, moves and deletes a section of a per-course term's questions through changeFormSet and " +
      "deleteFormSet, each of which reads the round in its transaction, asks what it is and refuses a " +
      "combined form before it writes",
    why:
      "the per-course term's own door beside /sets/[setId], which refuses a per-course term. It reaches " +
      "the round only through the two writers, which answer a combined form with its own refusal and a " +
      "round of the older kind as no term, so nothing is written to either",
  },
  "/api/admissions/forms/[roundId]/question-preview": {
    kind: "form",
    perCourse: "serves",
    asksPerCourse: 1,
    perCourseWhy:
      "reads the round, asks isPerCourseTerm and draws a question's text as segments for a decider of the " +
      "term; it writes nothing",
    why:
      "a preview of a question's text for the per-course term's form builder. It asks whether the stored " +
      "round is a per-course term before it answers, and a combined form or a round of the older kind is " +
      "refused as no term, whoever asks",
  },
  "/api/admissions/forms/[roundId]/review-settings": {
    kind: "form",
    perCourse: "not-found",
    why:
      "switches whether a first review shows other reviewers' scores, through " +
      "setRevealOtherReviews, which loads the round with the form's own loader before it " +
      "writes the one field, so the switch is never set on a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/send": {
    kind: "form",
    perCourse: "not-found",
    why:
      "reads the decision day line-up and runs the send through runDecisionDay, which loads " +
      "the round with the form's own loader before it publishes anything and refuses a round " +
      "that is not a form as one that is not there",
  },
  "/api/admissions/forms/[roundId]/send/test": {
    kind: "form",
    perCourse: "not-found",
    why:
      "mails the admin one of the form's three decision emails through sendTestEmail, and " +
      "records on the form who tested and when. sendTestEmail loads the round with the form's " +
      "own loader first, so no test is made from, or recorded on, a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/sets": {
    kind: "form",
    perCourse: "not-found",
    why:
      "lists the form's question sets for the editor and adds one. It loads through loadEditor " +
      "and writes through createSet, whose transaction stops unless the round is a form",
  },
  "/api/admissions/forms/[roundId]/sets/[setId]": {
    kind: "form",
    perCourse: "not-found",
    why:
      "edits and deletes one question set through changeSet and deleteSet. Each reads the " +
      "round inside its transaction and stops unless it is a form, so a question set is never " +
      "written under a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/status": {
    kind: "form",
    perCourse: "not-found",
    why:
      "opens, closes, reopens and settles a form through moveFormStatus, the one writer of a " +
      "form's status. Its transaction reads the round and stops unless it is a form, so the " +
      "older round console keeps the only way to move a round of the older kind",
  },
  "/api/admissions/rounds/[roundId]": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      GET: {
        fence: "refuses",
        after: "canSeeRound(",
        why:
          "serves the round and its stages in the older shape to the older editor. Refused " +
          "after the answer for a round the caller may not see, so only somebody who can see " +
          "the round is told it is a form",
      },
      PATCH: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why:
          "edits a round's own fields, and on a form several of those are the form's to keep: " +
          "its dates, its availability grid, its reminder schedule",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/apply": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      GET: {
        fence: "loadRound",
        why: "reads the caller's own application back in the older shape, stage by stage",
      },
      POST: {
        fence: "loadRound",
        why:
          "starts an application in the older shape and moves the round's draft counter: on a " +
          "form that would be a second kind of row beside the form's own, counted on the form " +
          "and read by nobody",
      },
      PATCH: {
        fence: "loadRound",
        why: "saves answers keyed by stage onto the caller's application, and a form has no stages",
      },
      DELETE: {
        fence: "loadRound",
        why: "withdraws through the older counters. Withdrawing from a form is the form's own route",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/apply/stage/[stageId]": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "loadRound",
        why: "files and freezes the answers to one later stage, and a form has no stages",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/apply/submit": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "loadRound",
        why:
          "submits in the older shape: it freezes stages, moves two counters and emails the " +
          "older flow's receipt",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/decide": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "refuses",
        after: "canSeeRound(",
        why:
          "decides one application on an appointment round: it moves the round's counters, " +
          "writes a run's facilitator list and emails the applicant. A form is decided programme " +
          "by programme in its own documents, and nobody on one hears before decision day. " +
          "Refused after the answer for a round the caller may not see, so only somebody who " +
          "can see the round is told it is a form",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/destroy": {
    kind: "both",
    perCourse: "both",
    perCourseWhy:
      "destroys a per-course term by its id as it destroys any round, behind the same admin gate and " +
      "confirmation",
    proof: ["destroyRoundCascade("],
    why:
      "destroying is the one older action a form shares. The cascade takes a form's question " +
      "sets, its decision documents and the log lines about its decisions with the round, and " +
      "writes the member records first (src/lib/admissions/destroy.ts)",
  },
  "/api/admissions/rounds/[roundId]/destroy-manifest": {
    kind: "both",
    perCourse: "both",
    perCourseWhy:
      "counts what destroying a per-course term would take, by its id, as it counts for any round, so " +
      "one can be destroyed",
    proof: ["countRoundDestroyTargets("],
    why:
      "the live counts behind the destroy dialog, which include a form's question sets and " +
      "decisions. It has to answer for a form or a form could not be destroyed",
  },
  "/api/admissions/rounds/[roundId]/reminders/send-now": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why:
          "runs the deadline reminders for one round by hand, which sends everybody holding a " +
          "draft the older apply flow's reminder",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/roles": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      PUT: {
        fence: "refuses",
        after: "user.role !==",
        why:
          "writes the round's reviewer list from the request. On a form that list is the union " +
          "of every programme's lead and reviewers, kept by the one writer in " +
          "src/lib/applications/roles.ts, and a list saved here would replace it",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/stages": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      GET: {
        fence: "refuses",
        after: "round.archived",
        why:
          "the applicant's read of a round's stages, and a form has none. Refused in the " +
          "applicant's words, after both not-found answers, so a form nobody has opened reads " +
          "as a round that is not there",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/stages/[stageId]": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      PUT: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why:
          "writes a stage document and the round's stage list. A form asks its questions " +
          "through question sets and has no stages",
      },
      DELETE: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why: "deletes a stage document and rewrites the round's stage list",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/stages/[stageId]/release": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why:
          "stamps a stage as released and runs the stage release job, which emails and pushes " +
          "to everybody live on the round",
      },
    },
  },
  "/api/admissions/rounds/[roundId]/status": {
    kind: "older",
    perCourse: "refuses",
    handlers: {
      POST: {
        fence: "refuses",
        after: "canAuthorRounds(",
        why:
          "moves a round along the older lifecycle by the older readiness check, which counts " +
          "stages a form does not have. A form is opened and closed by the form's own routes",
      },
    },
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/suggest": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Suggest groups on an intake's placing board, through readSuggestedGroups and placeSuggestedGroups, which ask readPlacingWeeks " +
      "first: it reads the round through loadTermForHub and answers a combined form and a round of the older kind as none",
    why:
      "reads a suggestion of groups for the people holding a place on an intake, as counts, names and words, and uses it through " +
      "the start and allocate routes. It reaches the round only through readPlacingWeeks, which answers 'none' for a round that is not a per-course term",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "adds a facilitator by hand on an intake, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", and addFacilitatorByHand, which asks again in its transaction",
    why:
      "adds somebody as a facilitator of an intake's course by hand. It reaches the round only through readAddGate and the add, which " +
      "answer anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the email to somebody added as a facilitator as a test to its sender, through readAddGate, prepareFacilitatorTest and " +
      "recordFacilitatorTest, which read the round as a per-course term and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the email to somebody added as a facilitator as a test. It reaches the round only through " +
      "readAddGate and readTerm, which answer anything but a per-course term as the one \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/availability": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "Ask for their availability, through readAddGate, which reads the round as a per-course term and answers a combined form " +
      "and a round of the older kind as the one \"Not found\", so nobody is emailed for either",
    why:
      "emails somebody added as a facilitator by hand to ask when they are free. It reaches the round only through readAddGate, " +
      "which answers anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/find": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "finding an account for Add a facilitator, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", before anybody is read",
    why:
      "finds accounts for an intake's lead or an admin to add as a facilitator. It reaches the round only through readAddGate, " +
      "which answers anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's form for applying to facilitate, through mayEditFacilitatorForm, loadFacilitatorFormCard and saveFacilitatorForm, " +
      "which read the round as a per-course term and answer a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "reads and saves an intake's questions for facilitators and its closing day. It reaches the round only through the form's own " +
      "store, which answers anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form/start-from": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "copies an earlier combined form's questions for facilitators into an intake's form, through mayEditFacilitatorForm and " +
      "startFacilitatorFormFrom, which read this round as a per-course term and the earlier one as a combined form",
    why:
      "starts an intake's form for applying to facilitate from an earlier term. It reaches the rounds only through the form's own " +
      "store, which answers anything but a per-course term as \"Not found\" and reads the combined form's set without writing it",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a person's own draft of an application to facilitate one course of a per-course term, through saveFacilitatorDraft, which " +
      "reads the round as a per-course term and answers a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "saves the caller's own application to facilitate. It reaches the round only through the application's own store, which " +
      "answers anything but a per-course term as \"Not found\" before anything about the person is read",
  },
  "/(public)/applications/[roundId]/[intakeId]/facilitate": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the page one person applies to facilitate one course of a per-course term on, through loadFacilitatePage, which reads the round " +
      "through loadApplyContext and answers a combined form and a round of the older kind as no application form",
    why:
      "the per-course term's own page for applying to facilitate. It reaches the round only through loadApplyContext, which answers a " +
      "combined form and a round of the older kind as no form, and reads nothing the committee wrote",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/answer": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "records a person's own answer to an offer to co-facilitate one course of a per-course term, through answerCoFacilitatorOffer, which " +
      "reads the round as a per-course term and answers a combined form and a round of the older kind as \"There is no offer here.\"",
    why:
      "the caller's own answer to an offer to co-facilitate. It reaches the round only through the answer's own writer, which answers " +
      "anything but a per-course term as no offer before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/send": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sends a person's own application to facilitate one course of a per-course term, through sendFacilitatorApplication, which " +
      "reads the round as a per-course term and answers a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "sends the caller's own application to facilitate. It reaches the round only through the application's own store, which " +
      "answers anything but a per-course term as \"Not found\" before anything about the person is read",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/sessions": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "an intake's Sessions tab, through loadSessionsTab, which asks loadHubProgrammeRun, a reader of a term of either kind: every " +
      "session of the intake's run by group and by person, counted by the one rule of who is due where, and the Attendance tab's " +
      "cards under it",
    why:
      "the Sessions tab's address on a programme of a combined form, which keeps its Attendance tab: after the gate it forwards " +
      "the lead and admins there and reads nothing of the run. It reaches the round only through loadHubProgrammeRun, which reads " +
      "a combined form as the form's own loader does and answers 'none' for a round of the older kind",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "invites somebody to facilitate an intake's course, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", and inviteToFacilitate, which asks again in its transaction",
    why:
      "invites somebody to facilitate an intake's course and emails them. It reaches the round only through readAddGate and the " +
      "invitation, which answer anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/remind": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "a reminder of an invitation to facilitate, through readAddGate, which reads the round as a per-course term and answers a " +
      "combined form and a round of the older kind as the one \"Not found\", so nobody is emailed for either",
    why:
      "emails somebody invited to facilitate a reminder. It reaches the round only through readAddGate, which answers anything " +
      "but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the invitation to facilitate as a test to its sender, through readAddGate, prepareInvitationTest and recordInvitationTest, " +
      "which read the round as a per-course term and answer a combined form and a round of the older kind as no intake",
    why:
      "the per-course term's own door to the invitation to facilitate as a test. It reaches the round only through readAddGate and " +
      "readTerm, which answer anything but a per-course term as the one \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "one sent application to facilitate one course of a per-course term, for its staff, through readFacilitatorApplicationForStaff, which reads the round as a " +
      "per-course term and answers a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "reads one application to facilitate for an intake's admin, lead or reviewer. It reaches the round only through the one staff reader, which answers " +
      "anything but a per-course term as \"Not found\" before anything about the person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/decide": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "decides an application to facilitate one course of a per-course term, through readFacilitatorGate and decideFacilitatorApplication, which read the round " +
      "as a per-course term and answer a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "writes a decision on an application to facilitate. It reaches the round only through the one staff reader's gate, which answers anything but a " +
      "per-course term as \"Not found\" before the body is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/test": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sends and records a test of a decision's email on one course of a per-course term, through readFacilitatorGate and prepareDecisionTest, which read the " +
      "round as a per-course term and answer anything else as the one \"Not found\"",
    why:
      "a test of an email a decision on an application to facilitate sends. It reaches the round only through the staff reader's gate and the test's own " +
      "record, which answer anything but a per-course term as \"Not found\"",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/co-facilitators/[uid]/put-back": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "puts a co-facilitator of one course of a per-course term back to a participant, through readFacilitatorGate and putBackCoFacilitator, which " +
      "read the round as a per-course term and answer a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "ends one co-facilitator's standing and emails them. It reaches the round only through the one staff reader's gate, which answers anything but a " +
      "per-course term as \"Not found\" before anything about a person is read",
  },
  "/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/resend": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "sends a decided application to facilitate's email again on one course of a per-course term, through readFacilitatorGate and sendDecisionEmailAgain, which " +
      "read the round as a per-course term and answer a combined form and a round of the older kind as the one \"Not found\"",
    why:
      "sends the one email of a decision on an application to facilitate that did not go. It reaches the round only through the one staff reader's gate, which " +
      "answers anything but a per-course term as \"Not found\" before anything about a person is read",
  },
  "/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people/facilitate/[uid]": {
    kind: "form",
    perCourse: "serves",
    perCourseWhy:
      "the page an intake's staff read one application to facilitate on, through readFacilitatorGate and readFacilitatorApplicationForStaff, which read the round " +
      "as a per-course term and answer a combined form and a round of the older kind as no programme here",
    why:
      "the per-course term's own page for one application to facilitate. It reaches the round only through the one staff reader, which answers anything " +
      "but a per-course term as no intake, and reads nothing before the caller's role on the intake is known",
  },
};

const SURFACE_FILES = { "route.ts": "route", "page.tsx": "page", "layout.tsx": "layout" };

function roundSurfaces() {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name in SURFACE_FILES) found.push(path);
    }
  };
  walk(APP);
  return found
    .filter((file) => relative(APP, file).split(/[\\/]/).includes("[roundId]"))
    .map((file) => ({ file, key: keyOf(file), type: SURFACE_FILES[file.split(/[\\/]/).pop()] }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function keyOf(file) {
  const path = `/${relative(APP, file).split("\\").join("/")}`;
  return path.replace(/\/(?:route\.ts|page\.tsx)$/, "");
}

/** Does this file import `name` from `from`? */
function importsFrom(scope, name, from) {
  return scope.imports.get(name) === from;
}

/** The contract module that defines the question, as a path in the repository. */
const NORMALISE_FILE = "src/lib/applications/normalise";

/**
 * Does the file at `path` import the contract's own `isApplicationForm`? By
 * the alias, or by a relative path that RESOLVES to the contract's module
 * from where the file sits: `./normalise` beside it, `../normalise` from a
 * folder under it. A relative path is resolved and not matched by its
 * spelling, so a `./normalise` in some other folder is not the contract's.
 */
function importsTheQuestion(path, scope) {
  const from = scope.imports.get("isApplicationForm");
  if (from === NORMALISE_MODULE) return true;
  if (typeof from !== "string" || !from.startsWith(".")) return false;
  return rel(join(dirname(path), from)) === NORMALISE_FILE;
}

/**
 * WHAT A HANDLER'S OWN REFUSAL MAY COME AFTER, and whether asking it needs the
 * round read as a round of the older kind first.
 *
 * The first two are asked of the session alone, before any document is read:
 * somebody who may not author rounds is turned away the same whatever the id
 * addresses. The last two are asked of the round, so the round is read
 * first: `canSeeRound` answers "not found" to anybody the round does not
 * name, and `round.archived` is the applicant's "not found" for a round
 * nobody has opened.
 */
const REFUSAL_COMES_AFTER = {
  "canAuthorRounds(": { readsTheRound: false },
  "user.role !==": { readsTheRound: false },
  "canSeeRound(": { readsTheRound: true },
  "round.archived": { readsTheRound: true },
};

/**
 * What is wrong with one `older` route handler, as sentences. Empty means the
 * handler is fenced the way its entry says. Pure, so section 5 can hand it
 * handlers written to be wrong.
 */
function handlerProblems(body, entry, scope) {
  const problems = [];
  const firstEffect = at(body, EFFECT);

  if (entry.fence === "refuses") {
    if (!importsFrom(scope, "refuseApplicationForm", FENCE_MODULE)) {
      problems.push(`does not import refuseApplicationForm from ${FENCE_MODULE}`);
    }
    const fenceAt = at(body, REFUSES);
    if (fenceAt === Infinity) {
      problems.push("never calls refuseApplicationForm");
      return problems;
    }
    if (!RETURNS_THE_REFUSAL.test(body)) {
      problems.push("calls refuseApplicationForm and does not return what it answers");
    }
    if (at(body, /\.exists\b/) > fenceAt) {
      problems.push("asks before it has loaded the round, so its own not-found answer comes second");
    }
    const comesAfter = Object.hasOwn(REFUSAL_COMES_AFTER, entry.after ?? "")
      ? REFUSAL_COMES_AFTER[entry.after]
      : null;
    if (!entry.after) {
      problems.push("its entry does not say what the refusal comes after: who is asking, or its own not-found answer");
    } else if (!comesAfter) {
      problems.push(`its entry puts the refusal after \`${entry.after}\`, which is not a check of who is asking`);
    } else if (at(body, entry.after) > fenceAt) {
      problems.push(`refuses before \`${entry.after}\`, which its entry says has to come first`);
    }
    if (!comesAfter?.readsTheRound && at(body, /\bnormalizeAdmissionRound\s*\(/) < fenceAt) {
      problems.push("reads the form as a round of the older kind before it refuses");
    }
    if (firstEffect < fenceAt) {
      problems.push("writes, sends or serves the older shape before it refuses");
    }
    return problems;
  }

  const loader = SHARED_LOADERS[entry.fence];
  if (!loader) {
    problems.push(`names a fence, \`${entry.fence}\`, that is neither \`refuses\` nor a shared loader`);
    return problems;
  }
  if (!importsFrom(scope, entry.fence, loader.from)) {
    problems.push(`does not import ${entry.fence} from ${loader.from}`);
  }
  const loadAt = at(body, new RegExp(String.raw`\b${entry.fence}\s*\(`));
  if (loadAt === Infinity) {
    problems.push(`never calls ${entry.fence}`);
    return problems;
  }
  if (firstEffect < loadAt) {
    problems.push(`writes, sends or serves the older shape before it calls ${entry.fence}`);
  }
  if (entry.fence === "loadRound" && !/instanceof\s+ApplyError\s*\)\s*return\s+[\w$]+\.toResponse\s*\(\s*\)/.test(body)) {
    // The loader refuses by throwing. A handler that did not turn that into a
    // response would answer a form with a 500 instead of the sentence.
    problems.push("does not turn the loader's refusal into a response");
  }
  return problems;
}

/** What is wrong with one `older` page, as sentences. */
function pageProblems(reading, entry) {
  const { bare, scope } = reading;
  const problems = [];
  if (entry.fence === "asks") {
    if (!importsFrom(scope, "isApplicationForm", NORMALISE_MODULE)) {
      problems.push(`does not import isApplicationForm from ${NORMALISE_MODULE}`);
    }
    if (!ASKS.test(bare)) problems.push("never asks isApplicationForm");
  } else {
    const loader = SHARED_LOADERS[entry.fence];
    if (!loader) {
      problems.push(`names a fence, \`${entry.fence}\`, that is neither \`asks\` nor a shared loader`);
      return problems;
    }
    if (!importsFrom(scope, entry.fence, loader.from)) {
      problems.push(`does not import ${entry.fence} from ${loader.from}`);
    }
    if (!new RegExp(String.raw`\b${entry.fence}\s*\(`).test(bare)) {
      problems.push(`never calls ${entry.fence}`);
    }
    // No other way to a round may sit beside the loader.
    if (/\bnormalizeAdmissionRound\s*\(/.test(bare)) {
      problems.push("also reads a round by itself, beside the loader");
    }
  }
  if (entry.notice) {
    if (!importsFrom(scope, entry.notice, `@/features/admissions/${entry.notice}`)) {
      problems.push(`does not import ${entry.notice}`);
    }
    if (!new RegExp(String.raw`return\s*\(?\s*<${entry.notice}\b`).test(bare)) {
      problems.push(`never returns <${entry.notice}>`);
    }
  }
  return problems;
}

/** What is wrong with one `form` surface, as sentences. */
function formProblems(reading) {
  const { bare, kept, scope } = reading;
  const problems = [];
  if (/\bnormalizeAdmissionRound\s*\(/.test(bare)) {
    problems.push("reads a round with the older normaliser");
  }
  if (/\bROUNDS_COLLECTION\b|["'`]admissionRounds["'`]/.test(kept)) {
    problems.push("names the rounds collection itself, instead of loading the form through the form's own code");
  }
  for (const [name, from] of scope.imports) {
    if (OLDER_PLUMBING.includes(from)) problems.push(`imports ${name} from ${from}, the older plumbing`);
  }
  if (REFUSES.test(bare)) problems.push("calls the fence, which refuses the very forms it is for");
  const ownCode = [...scope.imports.values()].some(
    (from) => from.startsWith("@/lib/applications/") || from.startsWith("@/features/applications/"),
  );
  if (!ownCode) problems.push("imports nothing from the application form's own code");
  return problems;
}

describe("every route, page and layout with a round id in its address", () => {
  const surfaces = roundSurfaces();

  test("the walk finds them", () => {
    assert.ok(
      surfaces.length >= 43,
      `only ${surfaces.length} files with a [roundId] segment were found: the trees have moved`,
    );
  });

  test("each one is listed, and every entry is a file that is still there", () => {
    const found = surfaces.map((surface) => surface.key);
    assert.deepEqual(
      found.filter((key) => !(key in ROUND_SURFACES)),
      [],
      "These take a round id and are not in ROUND_SURFACES. Decide what each does when the round " +
        "is an application form: `older` (it refuses one, see src/lib/admissions/formFence.ts), " +
        "`form` (it is the form's own), `both`, or `forwards` (a retired page that only forwards), with the reason.",
    );
    assert.deepEqual(
      Object.keys(ROUND_SURFACES).filter((key) => !found.includes(key)),
      [],
      "ROUND_SURFACES lists a route or a page that is gone. Delete the entry.",
    );
  });

  test("every entry says what it is and why", () => {
    for (const [key, entry] of Object.entries(ROUND_SURFACES)) {
      assert.ok(["older", "form", "both", "forwards"].includes(entry.kind), `${key}: \`${entry.kind}\` is not a kind`);
      // An `older` route answers per handler and an `older` page once.
      // Everything else gives one reason for the file.
      const reasons =
        entry.kind !== "older"
          ? [entry.why]
          : entry.page
            ? [entry.page.why]
            : Object.values(entry.handlers ?? {}).map((handler) => handler.why);
      assert.ok(reasons.length > 0, `${key}: says nothing about how it is fenced`);
      for (const why of reasons) {
        assert.ok(typeof why === "string" && why.length >= 40, `${key}: a reason is missing or too short to be one`);
      }
    }
  });

  test("the older tree holds nothing of the form's, and the form's tree nothing older", () => {
    for (const { key } of surfaces) {
      const kind = ROUND_SURFACES[key]?.kind;
      if (key.startsWith(OLDER_TREE) || `${key}/`.startsWith(OLDER_TREE)) {
        assert.notEqual(kind, "form", `${key} is under the older console's routes and is listed as the form's own`);
      }
      if (key.startsWith(FORM_TREE) || `${key}/`.startsWith(FORM_TREE)) {
        assert.equal(kind, "form", `${key} is under the application form's own routes and is not listed as \`form\``);
      }
      if (key.startsWith(FORM_PAGES)) {
        // A retired page there may only forward, reading nothing (held below).
        assert.ok(kind === "form" || kind === "forwards", `${key} is under the application form's own pages and is not listed as \`form\``);
      }
    }
  });

  for (const { file, key, type } of surfaces) {
    const entry = ROUND_SURFACES[key];
    if (!entry) continue;

    if (entry.kind === "older" && type === "route") {
      test(`${key} refuses an application form in every handler`, () => {
        const reading = read(file);
        assert.ok(
          !UNREADABLE_EXPORT.test(reading.bare),
          `${rel(file)} exports a handler in a form this guard cannot read. Use \`export async function\`.`,
        );
        const handlers = exportedHandlers(reading.bare);
        assert.deepEqual(
          handlers.map((handler) => handler.method).sort(),
          Object.keys(entry.handlers ?? {}).sort(),
          `${key}: the handlers in the file and the handlers in its entry are not the same list`,
        );
        for (const handler of handlers) {
          assert.ok(handler.span, `${key} ${handler.method}: the handler's body could not be read`);
          assert.deepEqual(
            handlerProblems(handler.span.text, entry.handlers[handler.method], reading.scope),
            [],
            `${key} ${handler.method} is listed as \`older\` and is not fenced the way its entry says`,
          );
        }
      });
    }

    if (entry.kind === "older" && type !== "route") {
      test(`${key} stands aside for an application form`, () => {
        assert.ok(entry.page, `${key}: a page listed as \`older\` says how under \`page\``);
        assert.deepEqual(
          pageProblems(read(file), entry.page),
          [],
          `${key} is listed as \`older\` and is not fenced the way its entry says`,
        );
      });
    }

    if (entry.kind === "form") {
      test(`${key} reaches a round only through the application form's own code`, () => {
        assert.deepEqual(formProblems(read(file)), [], `${key} is listed as \`form\``);
      });
    }

    if (entry.kind === "forwards") {
      test(`${key} forwards from its address alone, reading no round of either kind`, () => {
        const reading = read(file);
        assert.match(reading.bare, /\bredirect\(/, `${key} is listed as \`forwards\` and does not forward`);
        assert.doesNotMatch(
          reading.bare,
          /\bgetAdminDb\b|\.collection\(|\.doc\(|\bnormalizeAdmissionRound\s*\(|\bloadProgrammeRun\b|\bopenLeadDoor\b|\bloadForm\b|\bfetch\(/,
          `${key} is listed as \`forwards\` and reads something before it forwards`,
        );
        assert.ok(!REFUSES.test(reading.bare), `${key} is listed as \`forwards\` and refuses an application form`);
        for (const [name, from] of reading.scope.imports) {
          assert.ok(!OLDER_PLUMBING.includes(from), `${key} imports ${name} from ${from}, the older plumbing`);
        }
        assert.deepEqual(
          [...reading.scope.imports.values()].filter((from) => from !== "next/navigation" && from !== "@/lib/courses/coursework/forwards"),
          [],
          `${key} is listed as \`forwards\` and imports more than the forward`,
        );
      });
    }

    if (entry.kind === "both") {
      test(`${key} serves a form and an older round alike`, () => {
        const reading = read(file);
        // A file that called the refusal would turn a form away, which is
        // `older`, whatever its entry said. A `both` PAGE may still ask the
        // question, to choose which of its two halves to draw.
        assert.ok(!REFUSES.test(reading.bare), `${key} is listed as \`both\` and refuses an application form`);
        assert.ok(Array.isArray(entry.proof) && entry.proof.length > 0, `${key}: a \`both\` entry names what the file still has to contain`);
        for (const literal of entry.proof) {
          assert.ok(reading.kept.includes(literal), `${key}: its reason is about \`${literal}\`, which the file no longer contains`);
        }
      });
    }
  }
});

// ---------------------------------------------------------------------------
// 2. Everything else that can address a round
// ---------------------------------------------------------------------------

/**
 * A file that can ADDRESS a round document: it names the collection, by its
 * string or by the constant that holds it, it calls the older normaliser, or
 * it calls one of the two helpers that build a reference to a round.
 */
const ADDRESSES_A_ROUND =
  /\bROUNDS_COLLECTION\b|["'`]admissionRounds["'`]|\bnormalizeAdmissionRound\s*\(|\bformRef\s*\(|\broundRef\s*\(/;

/**
 * Every file in `src` that can address a round and is NOT one of the routes,
 * pages and layouts walked above, with what it does about an application
 * form.
 *
 *  - `skips`: older code that walks rounds and leaves a form out.
 *  - `refuses`: a shared loader that answers a form with a refusal, or with
 *    nothing.
 *  - `form`: the application form's own code, which asks whether a round IS a
 *    form before it treats it as one.
 *    All three have to call `isApplicationForm`, `asks` times when the file
 *    reads rounds in more than one place.
 *  - `lists`: it lists what it is asked for, forms included, on purpose.
 *  - `both`: it handles both kinds, on purpose.
 *    Both carry `proof`: what the file still has to contain for the reason to
 *    be about it.
 *  - `names`: it defines or passes on the collection's name and reads no
 *    document, which the check holds it to.
 *
 * TWO PAGES LOOK AS IF THEY BELONG HERE AND DO NOT. `/learn/[runId]/admissions`
 * and `/courses/[courseId]/apply` are the per-run course applications, which
 * live in `courseApplications` and are keyed by a run. Neither addresses an
 * admission round, by its address or by anything it names, so neither walk
 * finds them and a form cannot be put in front of either.
 */
const ROUND_READERS = new Map([
  [
    "src/app/api/admissions/rounds/route.ts",
    {
      kind: "lists",
      perCourse: "lists",
      perCourseWhy:
        "lists a per-course term to the older console like any round the caller may see, through " +
        "serialiseRound, which carries nothing a term keeps for itself; every route behind the list " +
        "refuses one",
      proof: ["rounds.map(serialiseRound)", "clonedFromRoundId: null"],
      why:
        "the older console's list and its create. The GET lists every round the caller may see, " +
        "forms included, because this list is how the console finds a form at all, and it sends " +
        "each through serialiseRound, which carries what the older normaliser read and nothing " +
        "a form keeps for itself. The POST makes a round of the older kind from a name and " +
        "reads no other round",
    },
  ],
  [
    "src/features/courses/fetchLiveRound.ts",
    {
      kind: "skips",
      perCourse: "skips",
      asks: 2,
      asksPerCourse: 2,
      why:
        "the round a public course page speaks about as that course's own intake. Both fetchers " +
        "drop a form before it can be ranked, so a course page never offers one that way: how " +
        "a course page offers the form is the form's own to decide",
    },
  ],
  [
    "src/lib/admissions/applyContext.ts",
    {
      kind: "refuses",
      perCourse: "refuses",
      asks: 1,
      asksPerCourse: 1,
      why: SHARED_LOADERS.loadRound.why,
    },
  ],
  [
    "src/lib/admissions/appointmentQueueData.ts",
    {
      kind: "refuses",
      perCourse: "refuses",
      asks: 1,
      asksPerCourse: 1,
      why: SHARED_LOADERS.loadAppointmentRound.why,
    },
  ],
  [
    "src/lib/admissions/destroy.ts",
    {
      kind: "both",
      perCourse: "both",
      asksPerCourse: 1,
      perCourseWhy:
        "drains a per-course term by its id as it drains any round, its question sets included. It " +
        "asks the stored round once whether it is one, and for one drains the term's own collections " +
        "too (its intakes' applications with the decision at each id, reviews, stage emails, rankings " +
        "and side documents), and is held by its intakes rather than its status",
      proof: ["QUESTION_SETS_SUBCOLLECTION", "DECISIONS_COLLECTION"],
      why:
        "the round destroy. It drains by the round's id whatever kind the round is, and it takes " +
        "a form's question sets and decision documents with the rest",
    },
  ],
  [
    "src/lib/admissions/memberRecordSync.ts",
    {
      kind: "both",
      perCourse: "both",
      perCourseWhy:
        "a per-course term keeps none of its applications in the collection this walks, so nothing of " +
        "one turns up here to be read as either kind",
      proof: ["normaliseApplication(", "buildFormApplicationRecord("],
      why:
        "writes the record the committee keeps about each application. It decides per " +
        "application which kind it is, and reads the form only when one made on a form turns up",
    },
  ],
  [
    "src/lib/admissions/roundRoutes.ts",
    {
      kind: "names",
      perCourse: "names",
      why:
        "passes on the collection's name, decides who may see a round it is handed and builds " +
        "the older wire shapes. It reads no document, so there is nothing here to point at a form",
    },
  ],
  [
    "src/lib/admissions/statusHubData.ts",
    {
      kind: "lists",
      perCourse: "not-found",
      asksPerCourse: 1,
      proof: ["isApplicationForm(snap.data())", "applicationForm: true", "if (isPerCourseTerm(snap.data())) return null;"],
      why:
        "the list of one person's applications. An application made on a form stays in it, " +
        "because a list that said nothing had been applied for would read as the site having " +
        "lost it. It reads no stages for a form, and tells the page that reads one application " +
        "back when the round is a form",
    },
  ],
  [
    "src/lib/applications/applicant/store.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 0,
      proof: ["const form = await loadForm(db, roundId);", "form: ApplicationForm,", "loaded: LoadedForm,"],
      why:
        "what the applicant's two routes and the form's own screen load and write. It reads no " +
        "round itself. Its one way to what a round holds is the form's own loader, which asks " +
        "and answers null for a round that is not a form, and its two writers are handed the " +
        "form that loader returned and touch the round only to move its counters",
    },
  ],
  [
    "src/lib/applications/decisionDay/pool.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 2,
      proof: ["const form = await loadForm(db, roundId);"],
      why:
        "the pooled applicants' board, the one writer of a pooled outcome and the one writer of an " +
        "invitation's note. Each writer loads the round with the form's own loader, then reads it " +
        "again inside its transaction and asks before it writes a decision document",
    },
  ],
  [
    "src/lib/applications/decisionDay/send.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["const form = await loadForm(db, roundId);"],
      why:
        "the decision day send and its rehearsal. Both start from the form's own loader, which " +
        "answers null for a round that is not a form. The transaction that stamps the form as " +
        "sent reads the round again and asks before it writes",
    },
  ],
  [
    "src/lib/applications/editor/load.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "loadHubProgrammeForStaff and loadHubFormForStaff read a term of either kind through loadTermForHub, " +
        "for the head the course hub's tabbed pages sit under and a programme's own address; every other " +
        "loader here reads the combined form alone",
      asks: 1,
      proof: ['.where("formVersion", "==", FORM_VERSION)', "loadForm(db, roundId)"],
      why:
        "the editor's loaders. One form is loaded through the form's own loader, which answers " +
        "null for a round that is not a form. The list of forms asks the database for forms " +
        "only, and asks each stored document the question again before it reads it as one",
    },
  ],
  [
    "src/lib/applications/editor/write.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["formVersion: FORM_VERSION", "await readForm(tx, db, roundId)"],
      why:
        "every write the editor makes. A new form is created as a form. Every other write is a " +
        "transaction that reads the round through one reader, which asks, and stops before it " +
        "writes anything when the round is not a form",
    },
  ],
  [
    "src/lib/applications/lifecycle/move.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["if (!snap.exists || !raw || !isApplicationForm(raw)) return NO_FORM;"],
      why:
        "the one writer of a form's status. The move is one transaction that reads the round " +
        "and asks before it plans anything, so a round of the older kind is answered as no form " +
        "here and its status is never written from the form's side",
    },
  ],
  [
    "src/lib/applications/lifecycle/openForm.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "runTakesPeopleFromForm reads every per-course term's intakes, so the run an intake names " +
        "takes no application of its own; nothing else here reads or offers one",
      asks: 1,
      asksPerCourse: 1,
      proof: ['.where("formVersion", "==", FORM_VERSION)', "if (!isApplicationForm(doc.data())) continue;"],
      why:
        "which application form is open, for a page that offers Apply. It asks the database for " +
        "forms only, and asks each stored document the question again before it reads it as " +
        "one, so a round of the older kind is never the form a visitor is sent to. A per-course " +
        "term is read in one place, runTakesPeopleFromForm, to shut the run an intake names, and " +
        "is offered by nothing here",
    },
  ],
  [
    "src/lib/applications/normalise.ts",
    {
      kind: "form",
      perCourse: "defines",
      perCourseWhy:
        "defines isPerCourseTerm beside isApplicationForm: each asks one fixed field of the stored " +
        "document, and neither answers yes for the other kind",
      asks: 0,
      proof: ["export function isApplicationForm(", "export function isPerCourseTerm("],
      why:
        "defines the question itself, and reads a form by handing the round to the older " +
        "normaliser for the fields a form keeps from a round (the window, the grid, the counters)",
    },
  ],
  [
    "src/lib/applications/repo.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "loadTermForHub, the course hub's door to a term of either kind, beside loadForm, which " +
        "answers null for a per-course term",
      asks: 1,
      why: "the form's own loader, which answers null for a round that is not a form",
    },
  ],
  [
    "src/lib/applications/review/decide.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 2,
      proof: ["const form = await loadForm(db, roundId);"],
      why:
        "the decision writers and the reviewers' switch. A decision and a revocation are each a " +
        "transaction that reads the round and asks before it writes anything. The gate in front " +
        "of them and the switch load the round through the form's own loader, which asks too",
    },
  ],
  [
    "src/lib/applications/intake/secondPlace.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 2,
      proof: ["const form = await loadForm(db, roundId);"],
      why:
        "a second place, given and taken back. Each is a transaction that reads the round and asks before it " +
        "writes anything; the read and the gate in front of them load the round through the form's own loader, " +
        "which asks too",
    },
  ],
  [
    "src/lib/applications/freedPlaces/offer.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 2,
      proof: ["const form = await loadForm(db, roundId);", "const formSnap = await tx.get(formRef(db, roundId));"],
      why:
        "the one writer of a freed place. Each press, resend and test starts from the form's own " +
        "loader, which answers null for a round that is not a form; the press's transaction and " +
        "each claim of an email still to go read the round again and ask before they write",
    },
  ],
  [
    "src/lib/applications/handover/handOver.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["const form = await loadForm(db, roundId);", "await tx.get(formRef(db, roundId))"],
      why:
        "the hand-over of a programme's place holders to its course run. The press starts from " +
        "the form's own loader, which answers null for a round that is not a form, and each " +
        "transaction that creates rows reads the round again and asks before it writes",
    },
  ],
  [
    "src/lib/applications/handover/onAcceptance.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["await tx.get(formRef(db, form.round.id))"],
      why:
        "the hand-over that follows an accepted invitation, called by the reply route with the " +
        "form it already loaded through the form's own loader. Its transaction reads the round " +
        "again and asks before it writes the one row",
    },
  ],
  [
    "src/lib/applications/handover/run.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "listTermsForHub reads every term of either kind, for which programme names a run and who " +
        "leads it, and the writer's rule that no other programme names a run asks it too, so a run an " +
        "intake names cannot be named on a combined form as well",
      asks: 3,
      proof: ['.where("formVersion", "==", FORM_VERSION)', "const snap = await tx.get(roundRef);"],
      why:
        "the one writer of the course run a programme names, by naming one or by making a new one. " +
        "Each of its two transactions reads the round and asks before it writes. To see whether " +
        "another programme already names the run it asks the database for forms only, and asks " +
        "each stored document the question again",
    },
  ],
  [
    "src/lib/applications/handover/pitchingWeekSave.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ["const snap = await tx.get(formRef(db, roundId));"],
      why:
        "pitching week's save reads the form with the form's own loader before its transaction and again " +
        "inside it, to ask who may and which run the programme names, and asks of the second read that it " +
        "is a form before it reads one, so a round of the older kind is read as no programme",
    },
  ],
  [
    "src/lib/courses/weekPlanEdit/facts.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads the term that names a run through hubTermOf, so the Weeks tab's plan of an intake's run " +
        "is judged and changed as a combined form's programme's run is",
      asks: 0,
      proof: ["const snap = await tx.get(formRef(db, naming.roundId));", "hubTermOf(snap.id, data)", "hubTermOf(formSnap.id, formData)"],
      why:
        "the week plan's check reads the term that names the run, for whether decisions are sent and " +
        "whether the programme still names the run. Each read goes through hubTermOf, which reads a " +
        "combined form or a per-course term and answers null for a round of the older kind, so that " +
        "round is read as no form; a per-course term has no decision day, so nobody on one is told",
    },
  ],
  [
    "src/lib/applications/roles.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 2,
      why:
        "the one writer of a programme's lead and reviewers. It asks before the transaction and " +
        "again inside it, so it never writes a programme onto a round of the older kind",
    },
  ],
  [
    "src/lib/applications/status/record.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 0,
      proof: ["form: ApplicationForm,", "const roundRef = formRef(db, roundId);", "tx.update(roundRef, {"],
      why:
        "the one writer of an applicant's reply, and of the same reply made by leaving a run or by Remove. " +
        "It reads no round itself. It is handed the form by the reply route, the one leave " +
        "(lib/courses/leaveRun.ts) or Remove, each loaded with the form's own loader, which asks and answers " +
        "null for a round that is not a form, and it touches the round only to move its counters in " +
        "the transaction that moves the application's status",
    },
  ],
  [
    "src/lib/applications/status/restore.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 0,
      proof: ["form: ApplicationForm,", "roundRef: formRef(db, roundId)", "tx.update(ref, update);"],
      why:
        "gives somebody put back on a run their place on the form again. It reads no round itself. It is " +
        "handed the form by the allocate route, loaded with the form's own loader, which asks and answers " +
        "null for a round that is not a form, and it touches the round only to move its counters in the " +
        "transaction that puts them back",
    },
  ],
  [
    "src/lib/firestore/accountDeletion.ts",
    {
      kind: "both",
      perCourse: "both",
      perCourseWhy:
        "clears a deleted account from the lead and the reviewers of every programme entry on any " +
        "round, so from an intake of a per-course term as from a programme on a combined form",
      proof: ["clearAdmissionRoundRoles", 'new FieldPath("programmes"'],
      why:
        "takes a deleted account out of every round that names it: the reviewer list and the " +
        "final decider of any round, and the lead and reviewers of each programme on a form",
    },
  ],
  [
    "src/lib/firestore/courseDeletion.ts",
    {
      kind: "both",
      perCourse: "both",
      perCourseWhy:
        "a run is blocked from being destroyed while any per-course term's intake leads to it, read as one " +
        "equality on the term's version; a combined form's programme runs are not looked at",
      proof: ["PER_COURSE_FORM_VERSION", "applications to this course lead to this run"],
      why:
        "reads the per-course terms, and only those, to say which of them still lead to a run before its destroy",
    },
  ],
  [
    "src/lib/firestore/admissionRounds.ts",
    {
      kind: "names",
      perCourse: "names",
      why:
        "defines the collection's name and the older normaliser. It reads no document, so there " +
        "is nothing here to point at a form",
    },
  ],
  [
    "src/lib/applications/intakes/normalise.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a per-course term (normalisePerCourseTerm) and defines hubTermOf, the one door by which the " +
        "course hub reads a term of either kind: a combined form by the form's own reader, a per-course " +
        "term in the same shape with nothing only a combined form has",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (isApplicationForm(data)) return normaliseForm(id, data);"],
      why:
        "the per-course term's reader. It hands a round to the older normaliser only for the fields a " +
        "term keeps from a round, and reads a combined form only through the form's own reader, after " +
        "asking, so a round of the older kind is no term to it",
    },
  ],
  [
    "src/lib/applications/intakes/load.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "loads one term's intakes and one course's intakes across both kinds of term, each stored round " +
        "read by readTerm, for the intake view",
      asks: 0,
      proof: ["const read = readTerm(snap.id, snap.data());", "const read = readTerm(doc.id, doc.data());"],
      why:
        "reads every term of either kind and asks each stored round what it is through readTerm, which " +
        "asks the contract's two questions and answers null for a round of the older kind",
    },
  ],
  [
    "src/lib/applications/intakes/adminLoad.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a per-course term (normalisePerCourseTerm) and every term of either kind (readEveryTerm) for " +
        "the admin screens: a course's intakes, one intake, one term's page and the list of per-course terms",
      asks: 0,
      asksPerCourse: 3,
      proof: ["if (!snap.exists || !isPerCourseTerm(snap.data())) return null;"],
      why:
        "reads a round only to show a per-course term to an admin: it asks isPerCourseTerm before it reads " +
        "one as a term and answers nothing for a combined form or a round of the older kind",
    },
  ],
  [
    "src/lib/applications/intakes/apply/context.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round, the intake's run and the term's sections for an applicant's page and routes, and asks " +
        "readTerm what the round is before it answers",
      asks: 0,
      proof: ['if (!read || read.kind !== "per-course") return missing();'],
      why:
        "reads a round only to apply to one course of a per-course term: it asks readTerm what the round is " +
        "and answers a combined form, a round of the older kind and an unknown intake as the same missing form",
    },
  ],
  [
    "src/lib/applications/intakes/apply/store.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the applicant's writers for one course of a per-course term: each reads the round through " +
        "loadApplyContext in its transaction, and the send stamps the term's shared lock on it",
      asks: 0,
      proof: ["termRefusesWrites(context.stored)", "sharedLockedAt"],
      why:
        "starts, saves, orders and sends an application to a per-course term. Every writer reads the round " +
        "through loadApplyContext first, which answers a combined form and a round of the older kind as no " +
        "form, and the send writes only the term's `sharedLockedAt` on the round, when it reads open",
    },
  ],
  [
    "src/lib/applications/intakes/confirmationRecord.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to send a decider the confirmation email as a test and " +
        "record it, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why:
        "reads a round only to test one intake's confirmation email: it asks readTerm what the round is " +
        "and answers a combined form and a round of the older kind as no intake, and it writes only the " +
        "intake's side document",
    },
  ],
  [
    "src/lib/applications/intakes/decide/facts.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads the term, the intake and one application's decision inside a writer's transaction, asking what the round is before it reads or writes anything of an intake",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;"],
      why:
        "reads a round only for one intake of a per-course term: it answers a combined form and a round of the older kind as the one \"Not found\" before anything is read or written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/store.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "chooses, holds or clears one application's decision on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/sendOne.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "sends one decision on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/reverse.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reverses a sent decision on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/interview.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "invites a person to interview on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  // ADDED (December 2026): chasing an offer nobody has answered.
  [
    "src/lib/applications/intakes/decide/chaseFacts.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads what a chase of one offer on an intake of a per-course term asks first, handing the term it read in the chase's transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/groupRemind.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reminds one person of their group answer on an intake of a per-course term, handing the term it read in its own transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const termSnap = await tx.get(formRef(db, termId));", "const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/remind.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reminds everybody whose offer on an intake of a per-course term waits for an answer: the caller's role from the term alone (readRoleOnIntake), which has none for a combined form, before the term is read again to ask whether it takes writes",
      asks: 0,
      proof: ["const opened = await readRoleOnIntake(db, actor, termId, intakeId);", "const read = await readChaseFacts(db, tx, actor, termId, intakeId, uid);"],
      why:
        "reads a round only after readRoleOnIntake has answered it as an intake of a per-course term the caller decides, and one person's offer only through readChaseFacts and readDecisionFacts, which answer a combined form and a round of the older kind as no intake",
    },
  ],
  [
    "src/lib/applications/intakes/decide/invite.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "invites a person to an intake on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/home/courses.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "lists the per-course terms (one equality on formVersion) and reads each through hubTermOf for the Courses page's cards " +
        "of this term's intakes, each card's standing through loadIntakeStanding",
      asks: 0,
      proof: ["const form = hubTermOf(doc.id, doc.data());", "if (!form || form.formVersion !== PER_COURSE_FORM_VERSION) continue;"],
      why:
        "queries the per-course terms alone and reads each through hubTermOf, which asks the contract's questions; a combined form " +
        "is left to its own cards (loadProgrammesList), and a round of the older kind is no term to it",
    },
  ],
  [
    "src/lib/applications/intakes/home/standing.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads one intake of a per-course term, its dates and its switch, through readTerm, with the run it names, to work out " +
        "where it stands for its head, its home and the Courses page",
      asks: 0,
      proof: ["const read = snap.exists ? readTerm(snap.id, snap.data()) : null;", 'if (!read || read.kind !== "per-course") return null;'],
      why:
        "reads a round by its id and asks it what it is through readTerm, which asks the contract's two questions; a combined form " +
        "and a round of the older kind are answered as no intake before anything else is read",
    },
  ],
  [
    "src/lib/applications/intakes/setUp/startFrom.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads one intake of a per-course term through readTerm, and every per-course term (a combined form is never a source) for " +
        "the course's intake on an earlier term, to fill the intake in from it through updateIntake",
      asks: 0,
      proof: ["const read = snap.exists ? readTerm(snap.id, snap.data()) : null;", 'if (!read || read.kind !== "per-course")'],
      why:
        "reads a round by its id and asks it what it is through readTerm, which asks the contract's two questions; a combined form " +
        "and a round of the older kind are no intake to start, and are read only as the course's last intake, never written",
    },
  ],
  [
    "src/lib/applications/intakes/setUp/load.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads one intake of a per-course term through readTerm, with its settings, its run, its places held and its own " +
        "questions, for its Settings tab, the page that sets it up and its home's checklist; for an admin on that page, the " +
        "earlier per-course term it could start from, through startFromOffer",
      asks: 0,
      proof: ["const read = readTerm(snap.id, snap.data());", 'if (read.kind === "legacy") {'],
      why:
        "reads a round by its id and asks it what it is through readTerm, which asks the contract's two questions; a combined " +
        "form is answered as combined to a caller with a role on the programme (its own Settings are unchanged) and as nothing to " +
        "anybody else, and a round of the older kind is no term",
    },
  ],
  [
    "src/lib/applications/intakes/decide/places.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads one intake's number of places off a per-course term and counts the places held from that intake's own applications, asking what the round is before it reads anything of an intake",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;"],
      why:
        "reads a round only for one intake of a per-course term: it answers a combined form and a round of the older kind as no count, before anything else is read",
    },
  ],
  [
    "src/lib/applications/intakes/decide/assess.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "runs Pangram's check or Claude's read on one application of an intake, handing the term it read in each transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is claimed or written",
    },
  ],
  [
    "src/lib/applications/intakes/decide/resend.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "sends a sent decision's email again on an intake of a per-course term, handing the term it read in its transaction to readDecisionFacts, which asks what it is",
      asks: 0,
      proof: ["const facts = await readDecisionFacts(db, tx, termSnap, termId, intakeId, uid);"],
      why:
        "reads a round only through readDecisionFacts, which answers a combined form and a round of the older kind as no intake before anything is sent",
    },
  ],
  [
    "src/lib/applications/intakes/review/world.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "asks readRoleOnIntake what the round is before it asks anything of an intake, and answers a combined form as no role; " +
        "joinsByInvitation asks the same before it says whether an intake is joined by invitation, and answers a combined form as not",
      asks: 2,
      asksPerCourse: 2,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;", "if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return false;"],
      why:
        "reads a round alone, in readRoleOnIntake, to ask the caller's role on one intake before anything of the intake is read: it answers a combined form and a round of the older kind as no role; " +
        "and in joinsByInvitation, to tell an intake's Review and Application form whether the course takes applications, answering a combined form as not joined by invitation",
    },
  ],
  [
    "src/lib/applications/intakes/placing/elsewhereTestRecord.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of the ask about another campus, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of the ask about another campus, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/applications/intakes/decide/groupAsks.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's entry to decide an ask for a different group or record its emails' test, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "an ask for a different group on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/applications/intakes/placing/holdBack.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads the term in the transaction that holds somebody back on one intake, only after readPlacingWeeks has found it is a per-course term and the caller its admin or lead",
      asks: 0,
      proof: ["tx.get(formRef(db, reading.termId))", "termRefusesWrites(stored)"],
      why: "holding somebody back on an intake's placing board: the term is read again inside the write only to refuse a term being destroyed or archived",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/add.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "who may give a place by hand on one intake of a per-course term, read from the term before a route reads its body, and " +
        "asked again in the transaction that gives it, which reads the term and asks what it is before it writes",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;", "const closed = termRefusesWrites(stored);"],
      why:
        "gives somebody a place on an intake by hand. Each read of the round asks what it is first: a combined form and a round " +
        "of the older kind are no intake, answered as the one \"Not found\" before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/emailTestRecord.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of one of the two emails of giving a place by hand, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of one of the two emails of giving a place by hand, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/applications/intakes/whenFree/askTestRecord.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of Ask N people's email, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of Ask N people's email, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/applications/intakes/decide/outcomeRecord.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to send a decider an outcome email as a test and record it, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why:
        "reads a round only to test one intake's outcome emails: it asks readTerm what the round is and answers a combined form and a round of the older kind as no intake, and it writes only the intake's side document",
    },
  ],
  [
    "src/lib/applications/intakes/review/accessRequirements.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "opens one applicant's access requirements, and says where there are some, on an intake of a per-course term, reading the term and asking what it is before it reads anything else",
      asks: 2,
      asksPerCourse: 2,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return NOT_FOUND;"],
      why:
        "reads a round only to open or mark an access-requirements answer on one intake of a per-course term: it answers a combined form and a round of the older kind as the one \"Not found\" before anything is read or recorded",
    },
  ],
  [
    "src/lib/applications/intakes/review/letThrough.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "lets one application kept back for a check into review, reading the term in its transaction " +
        "and asking what it is before it writes",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);"],
      why:
        "reads a round only to let one application through on an intake of a per-course term: it answers a combined form and " +
        "a round of the older kind as the one \"Not found\" before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/review/store.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "writes one reviewer's own review of a sent application of an intake, reading the term in its transaction " +
        "and asking what it is before it writes",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);"],
      why:
        "reads a round only to save a review on one intake of a per-course term: it answers a combined form and " +
        "a round of the older kind as the one \"Not found\" before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/review/settingsWrite.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "names an intake's reviewers and changes how its applications are shared, each reading the term in its " +
        "transaction and asking what it is before it writes",
      asks: 2,
      asksPerCourse: 2,
      proof: ["if (isApplicationForm(stored) || !isPerCourseTerm(stored)) return refuse(404, NOT_FOUND_ERROR);"],
      why:
        "reads a round only to change who reviews an intake of a per-course term: it answers a combined form " +
        "and a round of the older kind as the one \"Not found\" before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/formLoad.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a per-course term's sections for the form builder's two screens and for what a write answers " +
        "with, after asking isPerCourseTerm",
      asks: 0,
      asksPerCourse: 2,
      proof: ["if (!termSnap.exists || !isPerCourseTerm(termSnap.data())) return null;"],
      why:
        "reads a round only to show a per-course term's questions to a decider: it asks isPerCourseTerm " +
        "before it reads one as a term and answers nothing for a combined form or a round of the older kind",
    },
  ],
  [
    "src/lib/applications/intakes/formWrite.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the three writers of a per-course term's sections, each reading the term in its transaction and " +
        "asking what it is before it writes",
      asks: 4,
      asksPerCourse: 4,
      proof: ["if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);"],
      why:
        "makes, changes and deletes a section of a per-course term. The shared read in each transaction " +
        "refuses a combined form with its own sentence and a round of the older kind as no term",
    },
  ],
  [
    "src/lib/applications/intakes/write.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the two writers of a per-course term: making one, and adding a course to one inside a " +
        "transaction that reads the term and asks what it is before it writes; and the question a route " +
        "asks before it reads a body, whether the caller leads an intake of a per-course term; and the day " +
        "an intake's groups go out, set from the Groups tab inside a transaction that reads the term and " +
        "compares the day with the intake's own days only when the term is a per-course one",
      asks: 4,
      asksPerCourse: 4,
      proof: ["if (isApplicationForm(stored)) return refuse(409, COMBINED_FORM);", "formVersion: PER_COURSE_FORM_VERSION"],
      why:
        "makes a term of the second kind, adds a course to one and configures one of its intakes. Adding " +
        "and configuring each read the round in their transaction and ask first: a combined form is " +
        "refused with its own sentence, and a round of the older kind is no term. Before a route reads a " +
        "body it asks whether the caller leads the intake (mayConfigureIntake), and a combined form or a " +
        "round of the older kind answers no. Setting the day groups go out reads the round again and, for " +
        "a combined form or a round of the older kind, compares nothing and writes the run as before",
    },
  ],
  [
    "src/lib/applications/intakes/weekOneWait.ts",
    {
      kind: "form",
      perCourse: "serves",
      asksPerCourse: 1,
      perCourseWhy:
        "reads every per-course term and asks each stored document what it is, for the runs its intakes name " +
        "while their week 1 is not set; it hands on run ids alone and writes nothing",
      asks: 0,
      proof: ['.where("formVersion", "==", PER_COURSE_FORM_VERSION)', "if (isPerCourseTerm(data)) terms.push(normalisePerCourseTerm(doc.id, data));"],
      why:
        "which runs Publish and the two register jobs leave alone until their intake's week 1 is set. It asks the " +
        "database for per-course terms only, so a combined form and a round of the older kind are never read, " +
        "and asks each stored document the per-course question again",
    },
  ],
  [
    "src/lib/applications/intakes/public.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the public reader of a per-course term: every such term is read by readTerm and handed to a " +
        "visitor's page as a field-by-field projection of the intakes shown, which carries no lead, " +
        "no reviewer, no places and nothing of an intake's settings but its timeline",
      asks: 0,
      proof: ["const read = readTerm(doc.id, doc.data());", "term.round.archived || suspect?.term"],
      why:
        "reads the second kind of term for public pages (the course page, the courses list, the " +
        "home page and the incubator's forward) and never a combined form: it queries the one " +
        "version, asks each stored round what it is through readTerm, which answers null for a round " +
        "of the older kind, and keeps only a per-course term. Archived terms show nothing",
    },
  ],
  [
    "src/lib/scheduler/jobs/admissionsReminders.ts",
    {
      kind: "skips",
      perCourse: "skips",
      asks: 2,
      asksPerCourse: 2,
      why:
        "walks every open round and sends whoever holds a draft the older apply flow's reminder. " +
        "A form is left out of the walk and out of a run named for one round, and counted, so " +
        "nothing older emails an applicant on a form",
    },
  ],
  [
    "src/lib/scheduler/jobs/admissionsStageRelease.ts",
    {
      kind: "skips",
      perCourse: "skips",
      asks: 2,
      asksPerCourse: 2,
      why:
        "walks every open round and tells everybody live on it about a newly released stage, by " +
        "email and by push. A form has no stages. It is left out of the walk and out of a run " +
        "named for one round, and counted",
    },
  ],
  [
    "src/lib/scheduler/jobs/applicationInvitationReminders.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ['.where("formVersion", "==", FORM_VERSION)', ".filter((doc) => isApplicationForm(doc.data()))"],
      why:
        "the daily reminder for an invitation nobody has answered, the form's own job. It asks " +
        "the database for forms only, and asks each stored document the question again before " +
        "it reads it as one, so nobody on a round of the older kind is ever sent it",
    },
  ],
  [
    "src/lib/scheduler/jobs/applicationPlaceConfirmations.ts",
    {
      kind: "form",
      perCourse: "not-found",
      asks: 1,
      proof: ['.where("formVersion", "==", FORM_VERSION)', ".filter((doc) => isApplicationForm(doc.data()))"],
      why:
        "the daily reminder to confirm a place, the form's own job. It asks the database for forms " +
        "only, and asks each stored document the question again before it reads it as one",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/facilitatorTest.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of the email to somebody added as a facilitator by hand, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of the email to somebody added as a facilitator by hand, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/courses/facilitating/add.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "adding a facilitator by hand on one intake of a per-course term: the transaction reads the term again and asks what it is, who may and whether it takes writes before it writes the standing",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return false;", "const closed = termRefusesWrites(stored);"],
      why:
        "adds somebody as a facilitator by hand. Its read of the round asks what it is first: a combined form and a round of the older kind are no intake, answered as the one \"Not found\" before anything is written",
    },
  ],
  [
    "src/lib/courses/facilitating/formStore.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "an intake's form for applying to facilitate, on one intake of a per-course term: each read of that term asks what it is, who may and whether it takes writes; " +
        "and, to start the form, the combined forms' facilitating questions, each round asked what it is through readTerm, read and never written",
      asks: 1,
      asksPerCourse: 1,
      proof: [
        "if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;",
        "fixed: termRefusesWrites(stored) ?? (entry.closed ? W.TAKEN_OFF : null)",
        "if (!read || read.kind !== \"legacy\") continue;",
        "const offered = (await earlierFacilitatingForms(db, gate.startKey)).find((form) => form.termId === fromTermId);",
      ],
      why:
        "the one writer of an intake's form for applying to facilitate. An intake's own term is asked what it is first (a combined form and a round of the older kind " +
        "are the one \"Not found\"); the combined forms it lists, through readTerm, are read only for their facilitating questions, which are copied, never written",
    },
  ],
  [
    "src/lib/courses/facilitating/applicationStore.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "a person's own application to facilitate one intake of a per-course term: the transaction reads the term, asks what it is and whether it takes writes, " +
        "and reads the run the intake names before it writes the person's own record",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (!stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) throw new FacilitateRefusal(404, W.NOT_HERE);", "const closed = termRefusesWrites(stored);"],
      why:
        "the person's draft and send of an application to facilitate. Its read of the round asks what it is first: a combined form and a round of the older kind " +
        "are no intake, answered as the one \"There is no application form here.\" before anything is written",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/invitationTest.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of the invitation to facilitate, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of the invitation to facilitate, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
  [
    "src/lib/courses/facilitating/invite.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "inviting somebody to facilitate on one intake of a per-course term: the transaction reads the term again and asks the add's own question of it (stillMayAdd: what it is and who may), and whether it takes writes, before it writes the invitation",
      asks: 0,
      asksPerCourse: 1,
      proof: [
        "if (!termSnap.exists || !isPerCourseTerm(stored) || !stillMayAdd(actor, at.termId, at.intakeId, stored, termSnap.id, runId)) return refuse(404, W.NOT_FOUND);",
        "const closed = termRefusesWrites(stored);",
      ],
      why:
        "invites somebody to facilitate. Its read of the round is asked by the add's own stillMayAdd, which answers a combined form and a round of the older kind as no intake, the one \"Not found\", before anything is written",
    },
  ],
  [
    "src/lib/courses/facilitating/coFacilitatorAnswer.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the answer to an offer to co-facilitate reads the term the intake is on, asks that it is a per-course term (an offer is made only on one), and whether it takes writes",
      asks: 1,
      asksPerCourse: 2,
      proof: ["if (!firstStored || isApplicationForm(firstStored) || !isPerCourseTerm(firstStored)) return refuse(404, C.NO_OFFER);", "const closed = termRefusesWrites(stored);"],
      why:
        "records the answer to an offer to co-facilitate. It reads the round to ask isApplicationForm, isPerCourseTerm and termRefusesWrites; anything but a per-course term is no offer, writing nothing",
    },
  ],
  [
    "src/lib/courses/facilitating/invitationAnswer.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "the yes to an invitation to facilitate reads the term the invitation names, asks that it is a per-course term (an invitation is made only on one), and whether it takes writes",
      asks: 0,
      asksPerCourse: 1,
      proof: ["!isPerCourseTerm(termSnap.data())", "const closed = termRefusesWrites(termSnap.data());"],
      why:
        "records the yes to an invitation to facilitate. It reads the round the invitation was made on to ask isPerCourseTerm and termRefusesWrites; anything but a per-course term closes the invitation, writing nothing",
    },
  ],
  [
    "src/lib/courses/facilitating/applicationRead.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads one intake of a per-course term and the run it names, to say who may read and decide its applications to facilitate: it asks what the round is " +
        "before it reads the intake, and reads no application before the caller's role on the intake is known",
      asks: 1,
      asksPerCourse: 1,
      proof: ["if (!actor || !stored || isApplicationForm(stored) || !isPerCourseTerm(stored)) return null;"],
      why:
        "the one staff reader of an application to facilitate. Its read of the round asks what it is first: a combined form and a round of the older kind " +
        "are no intake, answered as the one \"Not found\" before anything about a person is read",
    },
  ],
  [
    "src/lib/courses/facilitating/coFacilitatorPutBack.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "puts a co-facilitator of one intake of a per-course term back: its transaction reads the term again and asks the reader's gate (gateOfTerm) who may, " +
        "whether the course is still on it and whether it takes writes, before it ends the standing",
      asks: 0,
      proof: ["const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;"],
      why:
        "the one writer that puts a co-facilitator back. It reads the round only to hand it to the reader's gate, which asks what it is: a combined form and a " +
        "round of the older kind are the one \"Not found\"",
    },
  ],
  [
    "src/lib/courses/facilitating/applicationDecide.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "decides an application to facilitate one intake of a per-course term: its transaction reads the term again and asks the reader's gate (gateOfTerm) who may, " +
        "whether the course is still on it and whether it takes writes, before it writes the decision",
      asks: 0,
      proof: ["const again = termSnap.exists ? gateOfTerm(actor, termId, intakeId, termSnap.data(), termSnap.id) : null;"],
      why:
        "the one writer of a decision on an application to facilitate. It reads the round only to hand it to the reader's gate, which asks what it is: a combined " +
        "form and a round of the older kind are the one \"Not found\"",
    },
  ],
  [
    "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts",
    {
      kind: "form",
      perCourse: "serves",
      perCourseWhy:
        "reads a round and one intake's settings to record a test of an email a decision on an application to facilitate sends, after asking readTerm what the round is",
      asks: 0,
      proof: ['if (!term || term.kind !== "per-course") return null;'],
      why: "the record of a test of an email a decision on an application to facilitate sends, on one intake of a per-course term; anything else is the one \"Not found\"",
    },
  ],
]);

const READER_KINDS = ["skips", "refuses", "form", "lists", "both", "names"];

function countOf(text, pattern) {
  return [...text.matchAll(new RegExp(pattern.source, "g"))].length;
}

describe("everything else that can address a round", () => {
  const walked = new Set(roundSurfaces().map((surface) => rel(surface.file)));
  const readers = sourceFiles(SRC)
    .filter((file) => ADDRESSES_A_ROUND.test(codeOf(file)))
    .map(rel)
    .filter((file) => !walked.has(file))
    .sort();

  test("each one is listed, and every entry is a file that still addresses a round", () => {
    assert.ok(readers.length >= 10, `only ${readers.length} such files were found: the scan has stopped reading`);
    assert.deepEqual(
      readers.filter((file) => !ROUND_READERS.has(file)),
      [],
      "These can address a round document and are not in ROUND_READERS. A job, a lookup or a " +
        "loader that reads rounds reads application forms too, so decide what each does about " +
        "one (see src/lib/admissions/formFence.ts) and list it with the reason.",
    );
    assert.deepEqual(
      [...ROUND_READERS.keys()].filter((file) => !readers.includes(file)),
      [],
      "ROUND_READERS lists a file that no longer addresses a round, or that is now one of the " +
        "routes and pages listed in ROUND_SURFACES. Delete the entry.",
    );
  });

  for (const [file, entry] of ROUND_READERS) {
    test(`${file} does what its entry says about an application form`, () => {
      assert.ok(READER_KINDS.includes(entry.kind), `\`${entry.kind}\` is not a kind`);
      assert.ok(typeof entry.why === "string" && entry.why.length >= 40, "a reason is missing or too short to be one");
      const path = join(REPO_ROOT, ...file.split("/"));
      assert.ok(existsSync(path), "the file is gone");
      const { bare, kept, scope } = read(path);

      if (entry.kind === "skips" || entry.kind === "refuses" || entry.kind === "form") {
        assert.ok(Number.isInteger(entry.asks), "says how many times it asks");
        // An entry that asks no times has to name what it does instead, or
        // it would be listed and held to nothing.
        assert.ok(
          entry.asks > 0 || (Array.isArray(entry.proof) && entry.proof.length > 0),
          "asks no times and names nothing the file has to contain",
        );
        // The definition is not a call, so it is not counted: the module
        // that defines the question asks it no times. So does a module that
        // reads no round of its own and is handed a form the form's own loader
        // already asked about. Either way the entry names what the file has to
        // contain instead, which the check above holds it to.
        const definitions = countOf(bare, /\bfunction\s+isApplicationForm\s*\(/);
        assert.equal(
          countOf(bare, ASKS) - definitions,
          entry.asks,
          "It does not ask isApplicationForm the number of times its entry says. A place that " +
            "reads rounds and stopped asking is a place that now treats a form as a round.",
        );
        if (entry.asks > 0 && definitions === 0) {
          assert.ok(
            importsTheQuestion(path, scope),
            "it asks a question of its own instead of the contract's isApplicationForm",
          );
        }
      }
      if (entry.kind === "lists" || entry.kind === "both") {
        assert.ok(Array.isArray(entry.proof) && entry.proof.length > 0, "names what the file still has to contain");
      }
      for (const literal of entry.proof ?? []) {
        assert.ok(kept.includes(literal), `its reason is about \`${literal}\`, which the file no longer contains`);
      }
      if (entry.kind === "names") {
        assert.ok(
          !/\.(?:collection|collectionGroup|doc|get|getAll)\s*\(/.test(bare),
          "It is listed as naming the collection without reading it, and it now reads something. " +
            "Decide what that read does about an application form.",
        );
      }
      // Nothing outside the routes refuses with the route helper: a job or a
      // lookup has no response to return it in.
      assert.ok(!REFUSES.test(bare), "calls the route helper outside a route");
    });
  }
});

// ---------------------------------------------------------------------------
// 3. A round made from another round
// ---------------------------------------------------------------------------

/**
 * A round carries `clonedFromRoundId`, and nothing sets it: there is no route
 * that copies one round into another. If one is written, the source round's
 * id will arrive in a request BODY, where neither walk above can see it, and
 * a form must be refused as the source of a round of the older kind (its
 * programmes and question sets have nowhere to go in one).
 *
 * So every file whose code names the field is listed, with what it does with
 * it. A copy route cannot be added without naming it, and when it is, this is
 * where its author reads the rule: load the source, and answer
 * `refuseApplicationForm(source.data())` before copying anything.
 */
const CLONE_MENTIONS = new Map([
  [
    "src/app/api/admissions/rounds/[roundId]/route.ts",
    {
      proof: '"clonedFromRoundId"',
      why: "refuses the field in an edit: it is among the fields a save here may not write",
    },
  ],
  [
    "src/app/api/admissions/rounds/route.ts",
    {
      proof: "clonedFromRoundId: null",
      why: "the one writer, and it writes null: a new round is made from a name, with no source",
    },
  ],
  [
    "src/lib/applications/editor/write.ts",
    {
      proof: "clonedFromRoundId: null",
      why: "makes a new application form from a name and writes null: a form has no source either, and the create reads no round",
    },
  ],
  [
    "src/lib/applications/intakes/write.ts",
    {
      proof: "clonedFromRoundId: null",
      why: "makes a new per-course term from a name and two days and writes null: a term has no source, and the make reads no round",
    },
  ],
  [
    "src/lib/firestore/admissionRounds.ts",
    {
      proof: "clonedFromRoundId: str(data.clonedFromRoundId) || null",
      why: "the stored shape and the normaliser that reads the field back",
    },
  ],
]);

describe("a round made from another round", () => {
  test("every file that names the source of a copy is listed", () => {
    const mentions = sourceFiles(SRC)
      .filter((file) => /\bclonedFromRoundId\b/.test(codeOf(file)))
      .map(rel)
      .sort();
    assert.deepEqual(
      mentions.filter((file) => !CLONE_MENTIONS.has(file)),
      [],
      "These name clonedFromRoundId and are not in CLONE_MENTIONS. If one of them copies a round, " +
        "it has to refuse an application form as the source (refuseApplicationForm on the source " +
        "document, before anything is copied), and say so in its entry.",
    );
    assert.deepEqual(
      [...CLONE_MENTIONS.keys()].filter((file) => !mentions.includes(file)),
      [],
      "CLONE_MENTIONS lists a file that no longer names the field. Delete the entry.",
    );
    for (const [file, entry] of CLONE_MENTIONS) {
      assert.ok(entry.why.length >= 40, `${file}: a reason is missing or too short to be one`);
      assert.ok(
        read(join(REPO_ROOT, ...file.split("/"))).kept.includes(entry.proof),
        `${file}: its reason is about \`${entry.proof}\`, which the file no longer contains`,
      );
    }
  });

  test("the create reads no round, so it has no source that could be a form", () => {
    const reading = read(join(APP, "api", "admissions", "rounds", "route.ts"));
    const post = exportedHandlers(reading.bare).find((handler) => handler.method === "POST");
    assert.ok(post?.span, "the create handler could not be read");
    assert.ok(
      !/\.get\s*\(|\bgetAll\s*\(|\.where\s*\(/.test(post.span.text),
      "The create now reads a document. If that is the round it copies from, an application " +
        "form has to be refused as the source before anything is copied.",
    );
    assert.equal(
      countOf(reading.kept, /\bclonedFromRoundId\s*:/),
      1,
      "clonedFromRoundId is written in more than one place in the create",
    );
  });
});

// ---------------------------------------------------------------------------
// 4. The shared loaders, read
// ---------------------------------------------------------------------------

describe("the loaders an older surface may reach a round through", () => {
  const bodyOf = (file, name) => {
    const reading = read(join(REPO_ROOT, ...file.split("/")));
    const span = reading.scope.locals.get(name);
    assert.ok(span, `${file} no longer defines ${name}`);
    return span.text;
  };

  test("every one of them is a file that is there, with its reason", () => {
    for (const [name, loader] of Object.entries(SHARED_LOADERS)) {
      assert.ok(existsSync(join(REPO_ROOT, ...loader.file.split("/"))), `${name}: ${loader.file} is gone`);
      assert.ok(loader.why.length >= 40, `${name}: a reason is missing or too short to be one`);
      assert.equal(loader.from, `@/${loader.file.replace(/^src\//, "").replace(/\.ts$/, "")}`);
    }
  });

  test("every one of them is used by something listed, or it is not shared", () => {
    const used = new Set();
    for (const entry of Object.values(ROUND_SURFACES)) {
      if (entry.page) used.add(entry.page.fence);
      for (const handler of Object.values(entry.handlers ?? {})) used.add(handler.fence);
    }
    assert.deepEqual(
      Object.keys(SHARED_LOADERS).filter((name) => !used.has(name)),
      [],
      "SHARED_LOADERS lists a loader no entry in ROUND_SURFACES goes through. Delete it.",
    );
  });

  test("loadRound refuses a form in the applicant's words, after its two not-found answers", () => {
    const body = bodyOf(SHARED_LOADERS.loadRound.file, "loadRound");
    const exists = at(body, /\.exists\b/);
    const hidden = at(body, "round.archived");
    const asks = at(body, ASKS);
    assert.ok(exists < hidden && hidden < asks && asks < Infinity, "the order is: is it there, is it public, is it a form");
    assert.match(
      body.slice(asks),
      /^isApplicationForm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*\{\s*throw new ApplyError\s*\(\s*MADE_ON_THE_APPLICATION_FORM\s*,\s*APPLICATION_FORM_REFUSAL_STATUS\s*\)/,
      "the refusal is not the fence's own sentence and status",
    );
    assert.ok(asks < at(body, /\breturn\s+round\b/), "the round is handed back before the question is asked");
  });

  test("loadAppointmentRound answers null for a form before it reads it as a round", () => {
    const body = bodyOf(SHARED_LOADERS.loadAppointmentRound.file, "loadAppointmentRound");
    assert.match(body, /if\s*\(\s*!snap\.exists\s*\|\|\s*isApplicationForm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*return null/);
    assert.ok(at(body, ASKS) < at(body, /\bnormalizeAdmissionRound\s*\(/));
  });

  test("the status loader reads no stages for a form, and says the round is one", () => {
    const bundle = bodyOf(STATUS_LOADER.file, "loadRoundBundle");
    assert.ok(
      at(bundle, ASKS) < at(bundle, "STAGES_SUBCOLLECTION"),
      "the stages are read before the question is asked",
    );
    assert.match(bundle, /if\s*\(\s*isApplicationForm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*return\s*\{\s*round\s*,\s*stages\s*:\s*\[\s*\]\s*,\s*applicationForm\s*:\s*true\s*\}/);
    const single = bodyOf(STATUS_LOADER.file, "loadStatusRowForRound");
    assert.equal(
      countOf(single, /\breturn\s*\{[^}]*\bapplicationForm\b/),
      2,
      "both answers for a round that exists have to say whether it is a form",
    );
  });

  test("the page that reads one application back shows a form on the form's own screen, and its older half answers one as not there", () => {
    const reading = read(join(APP, "(public)", "applications", "[roundId]", "page.tsx"));
    const { bare } = reading;

    // THE ORDER. While the form had no screen for what follows a send, this
    // page returned the applicant notice for one, after its two not-found
    // answers, and this test held that order. The form's own screen is served
    // at this address now, so the order held is the new one: the caller is
    // known, the form's own screen is asked for and what it answers is
    // returned, and the older loader is called only after that.
    assert.ok(
      importsFrom(reading.scope, "renderApplicationStatus", "@/features/applications/status/renderApplicationStatus"),
    );
    assert.ok(importsFrom(reading.scope, "loadStatusRowForRound", STATUS_LOADER.from));
    const pageAt = at(bare, /export\s+default\s+async\s+function\s+ApplicationDetailPage\b/);
    assert.ok(pageAt < Infinity, "the page's own function could not be found");
    const page = bare.slice(pageAt);
    const signedInAt = at(page, /if\s*\(\s*!user\s*\)\s*\{\s*redirect\s*\(/);
    const formAt = at(
      page,
      /const\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+renderApplicationStatus\s*\(\s*\{[^;]*\}\s*\)\s*;\s*if\s*\(\s*\1\s*\)\s*return\s+\1\s*;/,
    );
    assert.ok(formAt < Infinity, "the page does not return what the form's own screen answers");
    assert.ok(signedInAt < formAt, "the form's own screen is asked for before the caller is known to be signed in");
    const olderAt = at(page, /\bloadStatusRowForRound\s*\(/);
    assert.ok(olderAt < Infinity, "the older half no longer reads through the status loader");
    assert.ok(formAt < olderAt, "the older loader is called before the form's own screen has been asked for");

    // THE OLDER HALF. The form's own screen answers null for a form this
    // caller may not be told about, so the older loader can still be handed
    // one. It says so, and the page answers a form as it answers a round that
    // is not there, before it reads a row or draws anything in the older
    // shape. So the older read-back can never be drawn for a form. No notice:
    // a second thing drawn for a form at this address would be a second place
    // that decides what an applicant on one is shown.
    const missingAt = at(page, /if\s*\(\s*loaded\.roundMissing\s*\)\s*notFound\s*\(\s*\)/);
    const standsAt = at(page, /if\s*\(\s*loaded\.applicationForm\s*\)\s*notFound\s*\(\s*\)\s*;/);
    assert.ok(standsAt < Infinity, "the older half no longer answers a form as a round that is not there");
    assert.ok(olderAt < missingAt && missingAt < standsAt, "a round that is not there has to be answered first");
    assert.ok(standsAt < at(page, /\bloaded\.row\b/), "a row is read before a form is answered");
    assert.ok(standsAt < at(page, "row.stages"), "the older read-back comes before a form is answered");
    assert.ok(at(page, "row.stages") < Infinity, "the older read-back is gone, so this page is no longer both");
    assert.equal(
      countOf(page, /\bloaded\.applicationForm\b/),
      1,
      "the older half acts on the loader's answer about a form in more than one place",
    );

    // THE TITLE is the page's own and the same for both kinds, so the form's
    // status screen is never served under a title that names nothing.
    assert.match(
      reading.kept,
      /export\s+const\s+metadata\s*:\s*Metadata\s*=\s*\{\s*title\s*:\s*"Your application"\s*,/,
      "the page has lost its title",
    );
  });

  test("the apply page shows a form on the form's own screen, and its older half still stops at one", () => {
    const reading = read(join(APP, "(public)", "apply", "[roundId]", "page.tsx"));
    const body = reading.scope.locals.get("loadRound")?.text;
    assert.ok(body, "the page no longer has a loader of its own");

    // THE OLDER HALF. Its loader asks after the answer a draft or archived
    // round gets, and before it reads anything in the older shape. It answers
    // a form the way it answers a round that is not there.
    const asks = at(body, ASKS);
    assert.ok(at(body, "round.archived") < asks && asks < Infinity, "a draft or archived round has to be answered first");
    assert.match(
      body,
      /if\s*\(\s*isApplicationForm\s*\(\s*roundSnap\.data\s*\(\s*\)\s*\)\s*\)\s*return null\s*;/,
      "the older loader hands a form on instead of stopping at it",
    );
    assert.ok(asks < at(body, "STAGES_SUBCOLLECTION"), "the stages are read before the question is asked");
    assert.ok(asks < at(body, "admissionApplicationId("), "an application is read before the question is asked");

    // THE PAGE. While the form had no screen of its own the page returned the
    // applicant notice for one, after its not-found answer, and this test held
    // that order. The form is shown at this address now, so the order held is
    // the new one: the form's own screen is asked for first and what it
    // answers is returned, the older loader is called only after that, and the
    // older flow is drawn only past that loader's not-found answer. With the
    // loader's null for a form, the older flow can never be drawn for one.
    const { bare } = reading;
    assert.ok(importsFrom(reading.scope, "renderApplicationForm", "@/features/applications/apply/ApplyScreen"));
    const pageAt = at(bare, /export\s+default\s+async\s+function\s+ApplyPage\b/);
    assert.ok(pageAt < Infinity, "the page's own function could not be found");
    const page = bare.slice(pageAt);
    const formAt = at(
      page,
      /const\s+([A-Za-z_$][\w$]*)\s*=\s*await\s+renderApplicationForm\s*\(\s*\{[^;]*\}\s*\)\s*;\s*if\s*\(\s*\1\s*\)\s*return\s+\1\s*;/,
    );
    assert.ok(formAt < Infinity, "the page does not return what the form's own screen answers");
    const olderAt = at(page, /\bloadRound\s*\(/);
    const notFoundAt = at(page, /if\s*\(\s*!loaded\s*\)\s*notFound\s*\(\s*\)/);
    assert.ok(formAt < olderAt, "the older loader is called before the form's own screen has been asked for");
    assert.ok(olderAt < notFoundAt && notFoundAt < Infinity, "the older loader's answer is not checked before anything is drawn");
    assert.ok(notFoundAt < at(page, "<ApplyFlow"), "the older flow is drawn before the not-found answer");
    assert.ok(at(page, "<ApplyFlow") < Infinity, "the older flow is gone, so this page is no longer both");

    // THE TITLE keeps the page's order, so a form has a title of its own and a
    // form nobody may see yet has none. The form's applicant-safe read is
    // asked first and its answer returned, only its null reaches the older
    // loader, and the older loader's own null is the title every round that
    // is not there takes.
    const meta = reading.scope.locals.get("generateMetadata")?.text;
    assert.ok(meta, "the page's metadata function could not be found");
    assert.ok(importsFrom(reading.scope, "loadFormTitle", "@/lib/applications/applicant/store"));
    const titleAt = at(meta, /\bloadFormTitle\s*\(/);
    const titleBack = at(meta, /if\s*\(\s*form\s*\)\s*return\s+applyMetadata\s*\(\s*form\.label\s*,\s*form\.windowState\b/);
    const olderTitleAt = at(meta, /\bloadRound\s*\(/);
    assert.ok(titleAt < titleBack && titleBack < olderTitleAt, "the form's title is not asked for, and returned, before the older loader");
    assert.ok(olderTitleAt < Infinity, "the older half no longer has a title of its own");
    const plainAt = at(meta, /if\s*\(\s*!loaded\s*\)\s*\{\s*return\s*\{\s*title\s*:\s*""\s*,/);
    assert.ok(
      olderTitleAt < plainAt && plainAt < Infinity,
      "a round that is not there no longer takes the plain title, which names nothing",
    );
  });

  test("the older round page shows a form only to somebody who may see the round", () => {
    const reading = read(join(APP, "(app)", "admin", "admissions", "[roundId]", "page.tsx"));
    const body = reading.scope.locals.get("applicationFormHere")?.text;
    assert.ok(body, "the page no longer decides for itself what is at this address");
    assert.match(body, /if\s*\(\s*!snap\.exists\s*\|\|\s*!isApplicationForm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*return null/);
    assert.match(body, /if\s*\(\s*!canSeeRound\s*\(\s*user\s*,\s*round\s*\)\s*\)\s*return null/);
    assert.ok(importsFrom(reading.scope, "canSeeRound", "@/lib/admissions/roundRoutes"));
    const { bare } = reading;
    assert.ok(
      at(bare, /return\s*\(?\s*<ApplicationFormStaffNotice\b/) < at(bare, "<RoundEditor"),
      "the editor is drawn before the notice",
    );
    assert.ok(at(bare, "requireAdmissionsPage(") < at(bare, "applicationFormHere("), "the gate has to run before the round is read");
    // The link to the form's own pages is decided here, with the question
    // those pages ask of a caller, of the stored document, and only once the
    // caller is known to be somebody who may see the round.
    assert.ok(importsFrom(reading.scope, "canSeeForm", "@/lib/applications/access"));
    assert.match(body, /canOpen:\s*canSeeForm\s*\(\s*user\s*,\s*normaliseFormFields\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)/);
    assert.ok(
      at(body, /!canSeeRound\s*\(/) < at(body, /\bcanSeeForm\s*\(/),
      "the page works out who may open the form before it knows the caller may see the round",
    );
    assert.match(bare, /<ApplicationFormStaffNotice\b[^>]*\bcanOpen=\{form\.canOpen\}/);
  });

  test("the staff notice keeps the danger zone, for an admin, and nothing else of the editor", () => {
    const notice = read(join(SRC, "features", "admissions", "ApplicationFormStaffNotice.tsx"));
    assert.ok(!notice.raw.trimStart().startsWith('"use client"'), "the notice has to stay a server component");
    assert.match(notice.bare, /\{\s*isAdmin\s*&&\s*\(\s*<ApplicationFormDangerZone\b/);
    assert.ok(importsFrom(notice.scope, "EDITED_IN_THE_APPLICATION_FORM", FENCE_MODULE));
    for (const older of ["RoundEditor", "StagesSection", "patchRound", "setRoundStatus", "setRoundRoles"]) {
      assert.ok(!new RegExp(String.raw`\b${older}\b`).test(notice.bare), `the notice reaches for ${older}`);
    }
    // The one way on from the notice is the form's own pages, and it is drawn
    // only when the page says this caller is somebody they open for.
    assert.ok(importsFrom(notice.scope, "applicationFormPath", "@/lib/applications/editor/olderRounds"));
    assert.match(notice.bare, /\{\s*canOpen\s*&&\s*\(\s*<p\b[^>]*>\s*<Link href=\{applicationFormPath\(roundId\)\}>/);
    assert.equal(countOf(notice.bare, /<Link\b/), 2, "the notice has grown a link this test does not know about");
    const zone = read(join(SRC, "features", "admissions", "ApplicationFormDangerZone.tsx"));
    assert.match(zone.kept, /kind="admission-round"/);
    assert.ok(importsFrom(zone.scope, "DestroyPanel", "@/features/destroy/DestroyPanel"));
  });

  test("no page draws a notice of its own for an applicant on a form", () => {
    // There was one, `ApplicationFormNotice`, returned by the two applicant
    // pages while the form had no screens of its own, and two tests here held
    // it to one sentence with no props and no link. Both pages show a form on
    // the form's own screens now (the two tests above hold the order), so no
    // page returns it and it is gone. What is held in its place: the
    // applicant's sentence is still the fence's own, it is spoken only where
    // an older ROUTE refuses a form, and no page under the public tree
    // imports it to draw one more thing for a form.
    assert.ok(
      !existsSync(join(SRC, "features", "admissions", "ApplicationFormNotice.tsx")),
      "the applicant notice is back. Say which page returns it, and hold it here to one sentence, no props and no link",
    );
    const speakers = sourceFiles(SRC)
      .filter((file) => /\bMADE_ON_THE_APPLICATION_FORM\b/.test(codeOf(file)))
      .map(rel)
      .sort();
    assert.deepEqual(
      speakers,
      ["src/lib/admissions/applyContext.ts", "src/lib/admissions/formFence.ts"],
      "the applicant's sentence is read somewhere new. A page that draws it is a notice by another name",
    );
  });
});

// ---------------------------------------------------------------------------
// 5. The scanners, on handlers written to be wrong
// ---------------------------------------------------------------------------

describe("the checks catch what they are for", () => {
  const withFence = { imports: new Map([["refuseApplicationForm", FENCE_MODULE]]), locals: new Map() };
  const REFUSES_ENTRY = { fence: "refuses", after: "canAuthorRounds(", why: "" };
  /** Who is asking, as every handler that refuses asks it before it reads. */
  const GATE = 'if (!canAuthorRounds(user)) return NextResponse.json({ error: "" }, { status: 403 });';

  const GOOD = `
    ${GATE}
    const snap = await ref.get();
    if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
    const fenced = refuseApplicationForm(snap.data());
    if (fenced) return fenced;
    const round = normalizeAdmissionRound(snap.id, snap.data() ?? {});
    await ref.update({ label: "" });
  `;

  test("a handler fenced the way the routes are passes", () => {
    assert.deepEqual(handlerProblems(GOOD, REFUSES_ENTRY, withFence), []);
  });

  test("a handler with the call taken out fails", () => {
    const without = GOOD.replace(/const fenced[^\n]*\n\s*if \(fenced\) return fenced;/, "");
    assert.notEqual(without, GOOD);
    assert.deepEqual(handlerProblems(without, REFUSES_ENTRY, withFence), ["never calls refuseApplicationForm"]);
  });

  test("a handler that works the refusal out and drops it fails", () => {
    const dropped = GOOD.replace("if (fenced) return fenced;", "");
    assert.match(handlerProblems(dropped, REFUSES_ENTRY, withFence).join(" "), /does not return what it answers/);
  });

  test("a handler that writes first fails", () => {
    const late = `
      ${GATE}
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
      await ref.update({ label: "" });
      const fenced = refuseApplicationForm(snap.data());
      if (fenced) return fenced;
    `;
    assert.match(handlerProblems(late, REFUSES_ENTRY, withFence).join(" "), /before it refuses/);
  });

  test("a handler that reads the form as a round first fails, unless its entry names what comes first", () => {
    const normalisedFirst = `
      ${GATE}
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
      const round = normalizeAdmissionRound(snap.id, snap.data() ?? {});
      if (!canSeeRound(user, round)) return NextResponse.json({ error: "" }, { status: 404 });
      const fenced = refuseApplicationForm(snap.data());
      if (fenced) return fenced;
    `;
    assert.deepEqual(handlerProblems(normalisedFirst, REFUSES_ENTRY, withFence), [
      "reads the form as a round of the older kind before it refuses",
    ]);
    assert.deepEqual(
      handlerProblems(normalisedFirst, { fence: "refuses", after: "canSeeRound(", why: "" }, withFence),
      [],
    );
  });

  test("a handler that refuses before the answer its entry puts first fails", () => {
    const early = `
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
      const fenced = refuseApplicationForm(snap.data());
      if (fenced) return fenced;
      const round = normalizeAdmissionRound(snap.id, snap.data() ?? {});
      if (!canSeeRound(user, round)) return NextResponse.json({ error: "" }, { status: 404 });
    `;
    assert.match(
      handlerProblems(early, { fence: "refuses", after: "canSeeRound(", why: "" }, withFence).join(" "),
      /has to come first/,
    );
  });

  test("an entry that does not say what the refusal comes after fails, and so does one that names something else", () => {
    assert.deepEqual(handlerProblems(GOOD, { fence: "refuses", why: "" }, withFence), [
      "its entry does not say what the refusal comes after: who is asking, or its own not-found answer",
    ]);
    assert.deepEqual(handlerProblems(GOOD, { fence: "refuses", after: "snap.exists", why: "" }, withFence), [
      "its entry puts the refusal after `snap.exists`, which is not a check of who is asking",
    ]);
  });

  test("a handler that refuses before it has asked who is calling fails", () => {
    const refusesFirst = `
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
      const fenced = refuseApplicationForm(snap.data());
      if (fenced) return fenced;
      ${GATE}
    `;
    assert.deepEqual(handlerProblems(refusesFirst, REFUSES_ENTRY, withFence), [
      "refuses before `canAuthorRounds(`, which its entry says has to come first",
    ]);
  });

  test("every handler that refuses a form itself says what its refusal comes after", () => {
    const silent = [];
    let refusing = 0;
    for (const [key, entry] of Object.entries(ROUND_SURFACES)) {
      for (const [method, handler] of Object.entries(entry.handlers ?? {})) {
        if (handler.fence !== "refuses") continue;
        refusing += 1;
        if (!Object.hasOwn(REFUSAL_COMES_AFTER, handler.after ?? "")) silent.push(`${key} ${method}`);
      }
    }
    assert.deepEqual(silent, []);
    assert.equal(refusing, 10, "the handlers that refuse a form themselves: a new one is counted here");
  });

  test("a handler that asks before it has loaded anything fails", () => {
    const blind = `
      ${GATE}
      const fenced = refuseApplicationForm(body);
      if (fenced) return fenced;
      const snap = await ref.get();
      if (!snap.exists) return NextResponse.json({ error: "" }, { status: 404 });
    `;
    assert.match(handlerProblems(blind, REFUSES_ENTRY, withFence).join(" "), /before it has loaded the round/);
  });

  test("a helper of the same name from somewhere else does not count", () => {
    const elsewhere = { imports: new Map([["refuseApplicationForm", "./mine"]]), locals: new Map() };
    assert.match(handlerProblems(GOOD, REFUSES_ENTRY, elsewhere).join(" "), /does not import refuseApplicationForm/);
  });

  test("a route that goes through the shared loader has to turn its refusal into an answer", () => {
    const withLoader = { imports: new Map([["loadRound", SHARED_LOADERS.loadRound.from]]), locals: new Map() };
    const entry = { fence: "loadRound", why: "" };
    const good = `
      try {
        const round = await loadRound(db, roundId);
        await ref.update({});
      } catch (err) {
        if (err instanceof ApplyError) return err.toResponse();
      }
    `;
    assert.deepEqual(handlerProblems(good, entry, withLoader), []);
    assert.match(
      handlerProblems(good.replace("if (err instanceof ApplyError) return err.toResponse();", ""), entry, withLoader).join(" "),
      /does not turn the loader's refusal into a response/,
    );
    assert.match(
      handlerProblems("await ref.update({}); const round = await loadRound(db, roundId);", entry, withLoader).join(" "),
      /before it calls loadRound/,
    );
    assert.deepEqual(handlerProblems("await ref.update({});", entry, withLoader), ["never calls loadRound"]);
  });

  test("a route listed as the form's own may not read a round the older way", () => {
    const reading = (source) => {
      const bare = stripSource(source);
      const kept = stripSource(source, { keepStrings: true });
      return { bare, kept, scope: moduleScope(bare, kept) };
    };
    const own = `
      import { loadForm } from "@/lib/applications/repo";
      export async function GET() { const form = await loadForm(db, roundId); }
    `;
    assert.deepEqual(formProblems(reading(own)), []);
    const older = `
      import { loadForm } from "@/lib/applications/repo";
      import { ROUNDS_COLLECTION, canSeeRound } from "@/lib/admissions/roundRoutes";
      import { normalizeAdmissionRound } from "@/lib/firestore/admissionRounds";
      export async function GET() {
        const snap = await db.collection(ROUNDS_COLLECTION).doc(roundId).get();
        const round = normalizeAdmissionRound(snap.id, snap.data());
      }
    `;
    const problems = formProblems(reading(older)).join(" | ");
    assert.match(problems, /reads a round with the older normaliser/);
    assert.match(problems, /names the rounds collection itself/);
    assert.match(problems, /the older plumbing/);
    assert.match(
      formProblems(reading(`import { NextResponse } from "next/server";`)).join(" "),
      /imports nothing from the application form's own code/,
    );
  });

  test("the contract's question is told from one of the same name, wherever the file sits", () => {
    const asking = (from) => ({ imports: new Map([["isApplicationForm", from]]), locals: new Map() });
    const inRepo = (file) => join(REPO_ROOT, ...file.split("/"));
    // The contract's own module, reached by the alias, from beside it and
    // from a folder under it.
    assert.ok(importsTheQuestion(inRepo("src/lib/scheduler/jobs/x.ts"), asking(NORMALISE_MODULE)));
    assert.ok(importsTheQuestion(inRepo("src/lib/applications/repo.ts"), asking("./normalise")));
    assert.ok(importsTheQuestion(inRepo("src/lib/applications/editor/write.ts"), asking("../normalise")));
    // The same spelling from somewhere it does not lead to the contract.
    assert.ok(!importsTheQuestion(inRepo("src/lib/admissions/x.ts"), asking("./normalise")));
    assert.ok(!importsTheQuestion(inRepo("src/lib/applications/repo.ts"), asking("../normalise")));
    assert.ok(!importsTheQuestion(inRepo("src/lib/applications/editor/write.ts"), asking("./normalise")));
    assert.ok(!importsTheQuestion(inRepo("src/lib/applications/editor/write.ts"), asking("@/lib/mine/normalise")));
    assert.ok(!importsTheQuestion(inRepo("src/lib/applications/editor/write.ts"), { imports: new Map(), locals: new Map() }));
  });

  test("the scan for what addresses a round reads code and not prose", () => {
    const kept = (source) => stripSource(source, { keepStrings: true });
    for (const hit of [
      `db.collection(ROUNDS_COLLECTION)`,
      `db.collection("admissionRounds")`,
      `normalizeAdmissionRound(snap.id, snap.data())`,
      `formRef(db, id)`,
      `roundRef(db, id)`,
    ]) {
      assert.ok(ADDRESSES_A_ROUND.test(kept(hit)), `missed: ${hit}`);
    }
    for (const miss of [
      `// reads admissionRounds through ROUNDS_COLLECTION`,
      `/* normalizeAdmissionRound(x) */ const a = 1;`,
      `isNamedWithStanding(user, "admissionRounds.reviewerUids", uids)`,
      `import type { AdmissionRoundDoc } from "@/lib/firestore/admissionRounds";`,
    ]) {
      assert.ok(!ADDRESSES_A_ROUND.test(kept(miss)), `read as addressing a round: ${miss}`);
    }
  });
});

// ---------------------------------------------------------------------------
// 6. Execution
// ---------------------------------------------------------------------------

/** The Admin SDK's sentinels, as values this store can apply. */
const FIRESTORE_STUB = `
export const FieldValue = {
  serverTimestamp: () => ({ __sentinel: "serverTimestamp" }),
  increment: (n) => ({ __sentinel: "increment", n }),
  arrayUnion: (...values) => ({ __sentinel: "arrayUnion", values }),
  arrayRemove: (...values) => ({ __sentinel: "arrayRemove", values }),
  delete: () => ({ __sentinel: "delete" }),
};
export class FieldPath {
  constructor(...segments) { this.segments = segments; }
  static documentId() { return new FieldPath("__name__"); }
}
export class Timestamp {
  constructor(date) { this.date = date; }
  static now() { return new Timestamp(new Date()); }
  static fromDate(date) { return new Timestamp(date); }
  toDate() { return this.date; }
  toMillis() { return this.date.getTime(); }
}
`;

/**
 * `NextResponse` as a class the routes can build AND test with `instanceof`,
 * which the applicant gate does. `body` and `status` are what an assertion
 * reads.
 */
const NEXT_SERVER_STUB = `
export class NextResponse {
  constructor(body, init) {
    this.body = body;
    this.status = init?.status ?? 200;
    this.headers = init?.headers ?? {};
  }
  static json(body, init) { return new NextResponse(body, init); }
}
`;

/**
 * The doors to the outside world, replaced. Every send records itself on
 * `globalThis.__fence.sends`, so "nobody was emailed" is something a test can
 * count rather than assume.
 */
const STUBS = new Map([
  ["server-only", "export {};"],
  ["next/server", NEXT_SERVER_STUB],
  ["firebase-admin/firestore", FIRESTORE_STUB],
  ["@/lib/firebase/admin", "export const getAdminDb = () => globalThis.__fence?.db ?? null;"],
  ["@/lib/firebase/session", "export const getCurrentUser = async () => globalThis.__fence?.user ?? null;"],
  [
    "@/lib/firebase/impersonation",
    "export const assertNotImpersonating = async () => null;\n" +
      "export const getImpersonator = async () => null;\n" +
      "export const markerIsLive = () => false;",
  ],
  ["@/lib/recaptcha/server", "export const verifyRecaptcha = async () => true;"],
  [
    "@/lib/email/admissionEmails",
    "export const admissionApplicationPath = (roundId, surface) =>\n" +
      "  `/${surface === 'apply' ? 'apply' : 'applications'}/${roundId}`;\n" +
      "export const admissionApplicationUrl = (roundId, surface) =>\n" +
      "  `https://example.invalid${admissionApplicationPath(roundId, surface)}`;\n" +
      "export const sendAdmissionEmail = async (opts) => {\n" +
      "  globalThis.__fence.sends.push(['email', opts.kind]);\n" +
      "  return 'sent';\n" +
      "};",
  ],
  [
    "@/lib/push/courseNotifications",
    "export const mirrorCourseDecisionToPush = async () => {\n" +
      "  globalThis.__fence.sends.push(['push']);\n" +
      "};",
  ],
  [
    "@/lib/firestore/suppression",
    "export const isSuppressed = async () => false;\n" +
      "export const filterSuppressed = async (db, addrs) => ({ allowed: addrs, suppressed: [] });",
  ],
  [
    "@/lib/email/courseFacilitatorEmails",
    "export const resolveCohortAudience = async () => ({ members: [], skipped: 0, enrolledCount: 0, refusal: null });\n" +
      // The week's emails' audience, which the registry's course jobs import.
      "export const resolveNoticeAudience = async () => ({ members: [], skipped: 0, enrolledCount: 0, refusal: null, dropped: [] });\n" +
      "export const hasOptedOutOfCourseAnnouncements = () => false;\n" +
      "export const memberNameOf = () => '';",
  ],
  // The two routes that run a scheduler job by hand import the registry, and
  // the registry imports every job by value, so each job's doors are in this
  // suite's graph whether or not anything here runs it.
  [
    "@/lib/email/worksheetReminderEmails",
    "export const worksheetRespondPath = () => '';\n" +
      "export const worksheetDueSoonSubject = () => '';\n" +
      "export const formatWorksheetDue = () => '';\n" +
      "export const sendWorksheetDueSoonEmail = async () => 'sent';",
  ],
  ["@/lib/push/taskNotifications", "export const mirrorTaskEmailToPush = async () => {};"],
  [
    "@/lib/email/eventAnnouncement",
    "export const MAX_QUEUED_ANNOUNCEMENT_ROWS = 5000;\n" +
      "export const announcementRecipientKey = (r) => `u${r.uid}`;\n" +
      "export const resolveAnnouncementAudience = async () => ({\n" +
      "  recipients: [], skipped: 0, refusal: null,\n" +
      "});\n" +
      "export const sendAnnouncementToRecipient = async () => ({\n" +
      "  sent: 0, suppressed: 0, failed: 0,\n" +
      "});",
  ],
  ["@/lib/push/rowAudience", "export const rowPushOwners = async () => ({ uids: [], refusal: null });"],
  [
    "@/lib/push/send",
    "export const sendPushToUid = async () => ({\n" +
      "  sent: 0, pruned: 0, deferred: 0, failed: 0, retried: 0,\n" +
      "});",
  ],
]);

const { loadTs } = createLoader({ stubs: STUBS });

// --- an in-memory Firestore ------------------------------------------------

function applySentinels(current, data) {
  const next = { ...current };
  for (const [field, value] of Object.entries(data)) {
    // A dotted name addresses a field inside a map, as `update` does.
    const path = field.split(".");
    let target = next;
    for (const segment of path.slice(0, -1)) {
      target[segment] = { ...(target[segment] ?? {}) };
      target = target[segment];
    }
    const last = path[path.length - 1];
    const sentinel = value && typeof value === "object" ? value.__sentinel : undefined;
    if (sentinel === "serverTimestamp") target[last] = new Date("2026-10-07T09:00:00.000Z");
    else if (sentinel === "increment") target[last] = (target[last] ?? 0) + value.n;
    else if (sentinel === "arrayUnion") target[last] = [...new Set([...(target[last] ?? []), ...value.values])];
    else if (sentinel === "arrayRemove") target[last] = (target[last] ?? []).filter((item) => !value.values.includes(item));
    else if (sentinel === "delete") delete target[last];
    else target[last] = value;
  }
  return next;
}

/**
 * Documents by full path. `writes` records every write that was attempted, in
 * order, whether it was direct, in a batch or in a transaction, which is what
 * lets a test say "nothing was written" about a refusal.
 */
function makeDb(seed = {}) {
  const docs = new Map(Object.entries(seed).map(([path, data]) => [path, { ...data }]));
  const writes = [];
  let minted = 0;

  const snapshot = (path) => {
    const data = docs.get(path);
    return {
      id: path.split("/").pop(),
      exists: data !== undefined,
      data: () => (data === undefined ? undefined : { ...data }),
      ref: docRef(path),
    };
  };

  const write = (op, path, data, options) => {
    writes.push([op, path]);
    if (op === "delete") docs.delete(path);
    else if (op === "create") {
      if (docs.has(path)) throw Object.assign(new Error(`already exists: ${path}`), { code: 6 });
      docs.set(path, applySentinels({}, data));
    } else if (op === "set") {
      docs.set(path, applySentinels(options?.merge ? (docs.get(path) ?? {}) : {}, data));
    } else {
      if (!docs.has(path)) throw Object.assign(new Error(`no document to update: ${path}`), { code: 5 });
      docs.set(path, applySentinels(docs.get(path), data));
    }
  };

  function docRef(path) {
    return {
      id: path.split("/").pop(),
      path,
      get: async () => snapshot(path),
      collection: (name) => collectionRef(`${path}/${name}`),
      set: async (data, options) => write("set", path, data, options),
      update: async (data) => write("update", path, data),
      create: async (data) => write("create", path, data),
      delete: async () => write("delete", path),
    };
  }

  const matches = (data, [field, op, value]) => {
    const stored = data[field];
    if (op === "==") return stored === value;
    if (op === "array-contains") return Array.isArray(stored) && stored.includes(value);
    if (op === "array-contains-any") return Array.isArray(stored) && stored.some((item) => value.includes(item));
    if (op === "in") return value.includes(stored);
    throw new Error(`this store does not serve the operator ${op}`);
  };

  function query(path, filters, limit) {
    const run = () => {
      const prefix = `${path}/`;
      return [...docs.keys()]
        .filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/"))
        .sort()
        .filter((key) => filters.every((filter) => matches(docs.get(key), filter)))
        .slice(0, limit ?? Infinity);
    };
    return {
      where: (field, op, value) => query(path, [...filters, [field, op, value]], limit),
      limit: (n) => query(path, filters, n),
      select: () => query(path, filters, limit),
      get: async () => {
        const found = run().map(snapshot);
        return { empty: found.length === 0, size: found.length, docs: found };
      },
      count: () => ({ get: async () => ({ data: () => ({ count: run().length }) }) }),
    };
  }

  function collectionRef(path) {
    return {
      ...query(path, [], null),
      doc: (id) => docRef(`${path}/${id ?? `minted-${(minted += 1)}`}`),
    };
  }

  const buffered = () => {
    const pending = [];
    return {
      pending,
      set: (ref, data, options) => pending.push(["set", ref.path, data, options]),
      update: (ref, data) => pending.push(["update", ref.path, data]),
      create: (ref, data) => pending.push(["create", ref.path, data]),
      delete: (ref) => pending.push(["delete", ref.path]),
    };
  };

  return {
    collection: (name) => collectionRef(name),
    getAll: async (...refs) => refs.map((ref) => snapshot(ref.path)),
    batch() {
      const buffer = buffered();
      return { ...buffer, commit: async () => buffer.pending.forEach((op) => write(...op)) };
    },
    async runTransaction(body) {
      const buffer = buffered();
      const result = await body({ ...buffer, get: async (ref) => snapshot(ref.path) });
      buffer.pending.forEach((op) => write(...op));
      return result;
    },
    writes,
    read: (path) => (docs.has(path) ? { ...docs.get(path) } : null),
  };
}

// --- the cast, and what is stored -------------------------------------------

const ADMIN = { uid: "admin-1", role: "admin", email: "ada@nottingham.ac.uk", displayName: "Ada" };
const MEMBER = { uid: "member-1", role: "member", email: "member-1@example.com", displayName: "Sam" };

const FORM_ID = "autumn-2026__f0rm0001";
const OLDER_ID = "facilitators-2026__r0und001";

/** The fields every round carries, of either kind. Nothing here says which. */
function roundDoc(overrides = {}) {
  return {
    kind: "enrolment",
    label: "Autumn 2026",
    slug: "autumn-2026",
    blurb: "",
    academicYear: "2026/27",
    status: "open",
    opensAt: null,
    closesAt: null,
    decisionsByDate: null,
    stageIds: [],
    reviewerUids: [],
    finalDeciderUid: null,
    reminderOffsets: [],
    outcomeRunIds: [],
    applicationCounts: { draft: 0, submitted: 0 },
    archived: false,
    ...overrides,
  };
}

/** An application form: the same document, carrying the one field that says so. */
function formDoc(overrides = {}) {
  return roundDoc({
    formVersion: 2,
    programmeIds: ["agi-strategy"],
    programmes: {
      "agi-strategy": {
        kind: "fellowship",
        name: "AGI Strategy Fellowship",
        shortName: "AGI Strategy",
        leadUid: "lead-1",
        reviewerUids: ["reviewer-1"],
      },
    },
    questionSetIds: [],
    asksFacilitating: true,
    reviewerUids: ["lead-1", "reviewer-1"],
    ...overrides,
  });
}

const fence = await loadTs("lib/admissions/formFence.ts");

function stage({ user, seed }) {
  const db = makeDb(seed);
  globalThis.__fence = { db, user, sends: [] };
  return db;
}

let caller = 0;
/**
 * A request no rate limit has seen before, so no test can be refused for
 * another's. The apply routes throttle on the address AND on the account, so
 * `call` below gives each request an account of its own as well.
 */
function request(method, body, url = "https://example.invalid/") {
  caller += 1;
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${caller}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const ROUTES = "app/api/admissions/rounds/[roundId]";

/**
 * Every `older` handler, with a request that gets it as far as loading the
 * round, and what it answers for a round of the older kind in the state
 * given. That second answer is each route's own next check: it is here to
 * show the handler carried on PAST the fence, so it must be something other
 * than the refusal.
 *
 * `reader` is whose sentence a form gets. `draftIsHidden` marks the routes an
 * applicant reaches, where a form nobody has opened has to read as a round
 * that is not there.
 */
const OLDER_HANDLERS = [
  {
    key: "/api/admissions/rounds/[roundId]",
    file: `${ROUTES}/route.ts`,
    method: "GET",
    user: ADMIN,
    older: { status: 200 },
  },
  {
    key: "/api/admissions/rounds/[roundId]",
    file: `${ROUTES}/route.ts`,
    method: "PATCH",
    user: ADMIN,
    body: { label: "A new name" },
    older: { status: 200, wrote: true },
  },
  {
    key: "/api/admissions/rounds/[roundId]/roles",
    file: `${ROUTES}/roles/route.ts`,
    method: "PUT",
    user: ADMIN,
    body: { reviewerUids: [], finalDeciderUid: null },
    older: { status: 200, wrote: true },
  },
  {
    key: "/api/admissions/rounds/[roundId]/status",
    file: `${ROUTES}/status/route.ts`,
    method: "POST",
    user: ADMIN,
    body: { status: "closed" },
    older: { status: 200, wrote: true },
  },
  {
    key: "/api/admissions/rounds/[roundId]/decide",
    file: `${ROUTES}/decide/route.ts`,
    method: "POST",
    user: ADMIN,
    body: { applicationId: `${OLDER_ID}__member-1`, decision: "decline" },
    // An enrolment round, which this route says it cannot decide yet.
    older: { status: 400 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/reminders/send-now",
    file: `${ROUTES}/reminders/send-now/route.ts`,
    method: "POST",
    user: ADMIN,
    // Open, with no closing date to count back from.
    older: { status: 409 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/stages",
    file: `${ROUTES}/stages/route.ts`,
    method: "GET",
    user: MEMBER,
    reader: "applicant",
    draftIsHidden: true,
    older: { status: 200 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/stages/[stageId]",
    file: `${ROUTES}/stages/[stageId]/route.ts`,
    method: "PUT",
    user: ADMIN,
    params: { stageId: "s0" },
    body: { label: "Application", questions: [] },
    // An edit to a stage the round does not have.
    older: { status: 404 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/stages/[stageId]",
    file: `${ROUTES}/stages/[stageId]/route.ts`,
    method: "DELETE",
    user: ADMIN,
    params: { stageId: "s0" },
    older: { status: 404 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/stages/[stageId]/release",
    file: `${ROUTES}/stages/[stageId]/release/route.ts`,
    method: "POST",
    user: ADMIN,
    params: { stageId: "s0" },
    older: { status: 404 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply",
    file: `${ROUTES}/apply/route.ts`,
    method: "GET",
    user: MEMBER,
    reader: "applicant",
    draftIsHidden: true,
    older: { status: 200 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply",
    file: `${ROUTES}/apply/route.ts`,
    method: "POST",
    user: MEMBER,
    body: {},
    reader: "applicant",
    draftIsHidden: true,
    older: { status: 200, wrote: true },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply",
    file: `${ROUTES}/apply/route.ts`,
    method: "PATCH",
    user: MEMBER,
    body: {},
    reader: "applicant",
    draftIsHidden: true,
    // No application of theirs to save onto.
    older: { status: 404 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply",
    file: `${ROUTES}/apply/route.ts`,
    method: "DELETE",
    user: MEMBER,
    body: { confirm: "WITHDRAW" },
    reader: "applicant",
    draftIsHidden: true,
    older: { status: 404 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply/submit",
    file: `${ROUTES}/apply/submit/route.ts`,
    method: "POST",
    user: MEMBER,
    body: {},
    reader: "applicant",
    draftIsHidden: true,
    // No stage has been released, so there is nothing to submit.
    older: { status: 400 },
  },
  {
    key: "/api/admissions/rounds/[roundId]/apply/stage/[stageId]",
    file: `${ROUTES}/apply/stage/[stageId]/route.ts`,
    method: "POST",
    user: MEMBER,
    params: { stageId: "s0" },
    body: { answers: {} },
    reader: "applicant",
    draftIsHidden: true,
    older: { status: 404 },
  },
];

async function call(entry, roundId) {
  const route = await loadTs(entry.file);
  const handler = route[entry.method];
  assert.equal(typeof handler, "function", `${entry.file} exports no ${entry.method}`);
  const incoming = request(entry.method, entry.body);
  // An applicant nobody has throttled yet. Staff keep the uid a round names.
  const staged = globalThis.__fence;
  if (staged.user?.uid === MEMBER.uid) staged.user = { ...MEMBER, uid: `member-${caller}` };
  const response = await handler(incoming, {
    params: Promise.resolve({ roundId, ...(entry.params ?? {}) }),
  });
  return { status: response.status, body: response.body };
}

const isRefusal = (response) =>
  response.status === fence.APPLICATION_FORM_REFUSAL_STATUS &&
  [
    fence.EDITED_IN_THE_APPLICATION_FORM,
    fence.MADE_ON_THE_APPLICATION_FORM,
    fence.NOT_EDITED_HERE_AS_A_TERM,
    fence.MADE_ON_EACH_COURSE,
  ].includes(response.body?.error);

describe("the refusal itself", () => {
  test("an application form is refused, in the words for whoever is reading", () => {
    const staff = fence.refuseApplicationForm(formDoc());
    assert.deepEqual([staff.status, staff.body], [409, { error: fence.EDITED_IN_THE_APPLICATION_FORM }]);
    const applicant = fence.refuseApplicationForm(formDoc(), "applicant");
    assert.deepEqual([applicant.status, applicant.body], [409, { error: fence.MADE_ON_THE_APPLICATION_FORM }]);
  });

  test("a round of the older kind is not, and neither is anything that is not a form", () => {
    for (const data of [roundDoc(), {}, null, undefined, "2", [], { formVersion: 1 }, { formVersion: "2" }, { formVersion: true }]) {
      assert.equal(fence.refuseApplicationForm(data), null, `refused: ${JSON.stringify(data)}`);
      assert.equal(fence.refuseApplicationForm(data, "applicant"), null);
    }
  });

  test("the two sentences are the ones the screens and the routes were given", () => {
    assert.equal(
      fence.EDITED_IN_THE_APPLICATION_FORM,
      "This round is an application form, so it is edited in the application form and not here. Open it from Admissions.",
    );
    assert.equal(
      fence.MADE_ON_THE_APPLICATION_FORM,
      "Applications for this term are made on the application form.",
    );
    assert.equal(fence.APPLICATION_FORM_REFUSAL_STATUS, 409);
  });

  test("neither sentence uses a word an applicant never reads, and neither carries a dash", async () => {
    const { WORDS_APPLICANTS_NEVER_SEE } = await loadTs("lib/applications/words.ts");
    for (const sentence of [fence.EDITED_IN_THE_APPLICATION_FORM, fence.MADE_ON_THE_APPLICATION_FORM]) {
      for (const word of WORDS_APPLICANTS_NEVER_SEE) {
        assert.ok(!sentence.toLowerCase().includes(word), `"${sentence}" says "${word}"`);
      }
      assert.ok(!/[\u2013\u2014]/.test(sentence), `"${sentence}" carries a dash`);
    }
  });
});

describe("every older handler, called with an application form", () => {
  test("the list below is every handler the tree lists as older", () => {
    const listed = [];
    for (const [key, entry] of Object.entries(ROUND_SURFACES)) {
      if (entry.kind !== "older" || !entry.handlers) continue;
      for (const method of Object.keys(entry.handlers)) listed.push(`${key} ${method}`);
    }
    assert.deepEqual(
      OLDER_HANDLERS.map((entry) => `${entry.key} ${entry.method}`).sort(),
      listed.sort(),
      "A handler is listed as `older` and is not executed here, or the other way round.",
    );
  });

  for (const entry of OLDER_HANDLERS) {
    const name = `${entry.key} ${entry.method}`;
    const sentence = () =>
      entry.reader === "applicant" ? fence.MADE_ON_THE_APPLICATION_FORM : fence.EDITED_IN_THE_APPLICATION_FORM;

    test(`${name} refuses an open form, writes nothing and sends nothing`, async () => {
      const seed = { [`admissionRounds/${FORM_ID}`]: formDoc() };
      const db = stage({ user: entry.user, seed });
      const response = await call(entry, FORM_ID);
      assert.deepEqual([response.status, response.body], [409, { error: sentence() }]);
      assert.deepEqual(db.writes, [], "a refused request wrote something");
      assert.deepEqual(globalThis.__fence.sends, [], "a refused request sent something");
      assert.deepEqual(db.read(`admissionRounds/${FORM_ID}`), seed[`admissionRounds/${FORM_ID}`]);
    });

    test(`${name} carries on past the fence for a round of the older kind`, async () => {
      const db = stage({ user: entry.user, seed: { [`admissionRounds/${OLDER_ID}`]: roundDoc() } });
      const response = await call(entry, OLDER_ID);
      assert.ok(!isRefusal(response), `an older round was refused as a form: ${JSON.stringify(response.body)}`);
      assert.equal(response.status, entry.older.status, JSON.stringify(response.body));
      assert.equal(db.writes.length > 0, entry.older.wrote === true, `writes: ${JSON.stringify(db.writes)}`);
    });

    test(`${name} still answers "not found" for a round that is not there`, async () => {
      stage({ user: entry.user, seed: {} });
      const response = await call(entry, "no-such-round");
      assert.equal(response.status, 404, JSON.stringify(response.body));
    });

    if (entry.draftIsHidden) {
      test(`${name} reads a form nobody has opened as a round that is not there`, async () => {
        for (const hidden of [{ status: "draft" }, { archived: true }]) {
          const db = stage({ user: entry.user, seed: { [`admissionRounds/${FORM_ID}`]: formDoc(hidden) } });
          const response = await call(entry, FORM_ID);
          assert.deepEqual(
            [response.status, response.body],
            [404, { error: "Round not found." }],
            `a form that is ${JSON.stringify(hidden)} was answered as something other than absent`,
          );
          assert.deepEqual(db.writes, []);
        }
      });
    }
  }

  // WHO IS ASKING COMES BEFORE WHAT THE ROUND IS. An account with no role is
  // given one answer by each of these routes, whatever is stored at the id: a
  // form, a form nobody has opened, a round of the older kind in any state,
  // or nothing. So nothing a route says tells it what an id addresses.
  const STORED = [
    ["an open form", FORM_ID, { [`admissionRounds/${FORM_ID}`]: formDoc() }],
    ["a form nobody has opened", FORM_ID, { [`admissionRounds/${FORM_ID}`]: formDoc({ status: "draft" }) }],
    ["an enrolment round", OLDER_ID, { [`admissionRounds/${OLDER_ID}`]: roundDoc() }],
    ["an appointment round", OLDER_ID, { [`admissionRounds/${OLDER_ID}`]: roundDoc({ kind: "appointment" }) }],
    ["an archived appointment round", OLDER_ID, { [`admissionRounds/${OLDER_ID}`]: roundDoc({ kind: "appointment", archived: true }) }],
    ["nothing", "no-such-round", {}],
  ];
  for (const entry of OLDER_HANDLERS.filter((each) => each.reader !== "applicant")) {
    test(`${entry.key} ${entry.method} gives somebody with no role one answer, whatever the id addresses`, async () => {
      const answers = new Map();
      for (const [what, id, seed] of STORED) {
        const db = stage({ user: MEMBER, seed });
        const response = await call(entry, id);
        assert.ok(!isRefusal(response), `somebody with no role was told that ${what} is an application form`);
        assert.deepEqual(db.writes, [], `a request from somebody with no role wrote to ${what}`);
        answers.set(what, JSON.stringify([response.status, response.body]));
      }
      const distinct = [...new Set(answers.values())];
      assert.equal(distinct.length, 1, `the answer depends on what the id addresses: ${JSON.stringify([...answers])}`);
      assert.ok([403, 404].includes(JSON.parse(distinct[0])[0]), distinct[0]);
    });
  }

  test("the decide route tells somebody the round names, who is not its decider, only that", async () => {
    const decide = OLDER_HANDLERS.find((entry) => entry.key === "/api/admissions/rounds/[roundId]/decide");
    const reviewer = { uid: "reviewer-1", role: "committee", suRecognised: true, email: "reviewer-1@example.com", displayName: "Rae" };
    const named = { reviewerUids: ["reviewer-1"] };
    // Before the round's kind, and before its state.
    for (const round of [
      roundDoc({ ...named, kind: "appointment" }),
      roundDoc({ ...named }),
      roundDoc({ ...named, kind: "appointment", archived: true }),
      roundDoc({ ...named, kind: "appointment", status: "cancelled" }),
    ]) {
      const db = stage({ user: reviewer, seed: { [`admissionRounds/${OLDER_ID}`]: round } });
      const response = await call(decide, OLDER_ID);
      assert.deepEqual(
        [response.status, response.body],
        [403, { error: "Only this round's final decider or an admin can appoint a facilitator. Reviewers can read the queue." }],
        JSON.stringify(round),
      );
      assert.deepEqual(db.writes, []);
    }
    // A form they are named on is one they may see, so they are told what it is.
    stage({ user: reviewer, seed: { [`admissionRounds/${FORM_ID}`]: formDoc() } });
    const onAForm = await call(decide, FORM_ID);
    assert.deepEqual([onAForm.status, onAForm.body], [409, { error: fence.EDITED_IN_THE_APPLICATION_FORM }]);
  });

  test("somebody who may not see the round is told it is not there, form or not", async () => {
    const read = OLDER_HANDLERS.find((entry) => entry.key === "/api/admissions/rounds/[roundId]" && entry.method === "GET");
    for (const [id, doc] of [[FORM_ID, formDoc()], [OLDER_ID, roundDoc()]]) {
      stage({ user: MEMBER, seed: { [`admissionRounds/${id}`]: doc } });
      const response = await call(read, id);
      assert.deepEqual([response.status, response.body], [404, { error: "Round not found" }]);
    }
  });

  test("somebody the form names may see it, and is told where it is edited", async () => {
    const read = OLDER_HANDLERS.find((entry) => entry.key === "/api/admissions/rounds/[roundId]" && entry.method === "GET");
    const reviewer = { uid: "reviewer-1", role: "committee", suRecognised: true, email: "reviewer-1@example.com", displayName: "Rae" };
    stage({ user: reviewer, seed: { [`admissionRounds/${FORM_ID}`]: formDoc() } });
    const response = await call(read, FORM_ID);
    assert.deepEqual([response.status, response.body], [409, { error: fence.EDITED_IN_THE_APPLICATION_FORM }]);
  });
});

/**
 * NOBODY DECIDES THEIR OWN APPLICATION ON A ROUND OF THE OLDER KIND EITHER.
 *
 * The rule is the application form's (`OWN_APPLICATION` in
 * `src/lib/applications/review/refusals.ts`), and the older decide route
 * keeps it: an appointment puts the applicant on a run's facilitator list,
 * and that is somebody else's to give. The route is run here as the round's
 * decider and as an admin, each with an application of their own on the
 * round, beside somebody else's.
 *
 * Three things are held. The caller's own application is refused and nothing
 * is written or sent. The refusal is said before anything about the
 * application is read, so it is the same wherever that application stands.
 * And it comes after the answers for somebody who may not see the round and
 * for somebody who may not decide on it, so neither of them is told anything
 * by it.
 */
describe("the decide route never decides the caller's own application", () => {
  const decide = OLDER_HANDLERS.find((entry) => entry.key === "/api/admissions/rounds/[roundId]/decide");
  const DECIDER = { uid: "decider-1", role: "committee", suRecognised: true, email: "decider-1@example.com", displayName: "Dee" };
  const REVIEWER = { uid: "reviewer-1", role: "committee", suRecognised: true, email: "reviewer-1@example.com", displayName: "Rae" };
  const OUTSIDER = { uid: "outsider-1", role: "member", email: "outsider-1@example.com", displayName: "Oz" };
  const RUN = "courseRuns/run-1";
  const OWN_SENTENCE = "You can’t decide your own application. Another decider or an admin has to decide it.";
  const NOT_THE_DECIDER =
    "Only this round's final decider or an admin can appoint a facilitator. Reviewers can read the queue.";

  const idOf = (uid) => `${OLDER_ID}__${uid}`;
  const pathOf = (uid) => `admissionApplications/${idOf(uid)}`;
  const round = (over = {}) =>
    roundDoc({
      kind: "appointment",
      status: "closed",
      finalDeciderUid: DECIDER.uid,
      reviewerUids: [REVIEWER.uid],
      applicationCounts: { draft: 0, submitted: 4 },
      ...over,
    });
  const application = (uid, over = {}) => ({
    roundId: OLDER_ID,
    uid,
    email: `${uid}@example.com`,
    displayName: `Applicant ${uid}`,
    status: "submitted",
    ...over,
  });
  /** An appointment round with a run to appoint onto, and four people who applied to it. */
  const seeded = (over = {}) => ({
    [`admissionRounds/${OLDER_ID}`]: round(),
    [RUN]: { courseTitle: "AI Safety Fundamentals", label: "Autumn 2026", status: "draft", startDate: "2026-10-26", runFacilitatorUids: [] },
    [pathOf(DECIDER.uid)]: application(DECIDER.uid),
    [pathOf(ADMIN.uid)]: application(ADMIN.uid),
    [pathOf(REVIEWER.uid)]: application(REVIEWER.uid),
    [pathOf("applicant-9")]: application("applicant-9"),
    ...over,
  });
  const appoint = (uid) => ({ applicationId: idOf(uid), decision: "appoint", runId: "run-1", note: "Training is on the 5th." });
  const decline = (uid) => ({ applicationId: idOf(uid), decision: "decline", note: "Not this time.", reasonShared: true });
  async function post(user, body, seed = seeded()) {
    const db = stage({ user, seed });
    const response = await call({ ...decide, body }, OLDER_ID);
    return { db, seed, response, sends: globalThis.__fence.sends };
  }
  /** Refused in the one sentence, with every document as it was and nothing sent. */
  function assertRefusedUntouched({ db, seed, response, sends }, what) {
    assert.deepEqual([response.status, response.body], [403, { error: OWN_SENTENCE }], what);
    assert.deepEqual(db.writes, [], `${what}: a refused decision wrote something`);
    assert.deepEqual(sends, [], `${what}: a refused decision sent something`);
    for (const path of Object.keys(seed)) assert.deepEqual(db.read(path), seed[path], `${what}: ${path} changed`);
  }

  test("the sentence is the application form's own, and then says who can decide it", async () => {
    const { OWN_APPLICATION } = await loadTs("lib/applications/review/refusals.ts");
    assert.ok(OWN_SENTENCE.startsWith(`${OWN_APPLICATION} `), "the first sentence is the one every decision writer answers with");
    assert.match(OWN_SENTENCE, /Another decider or an admin has to decide it\.$/);
    assert.ok(!/[\u2013\u2014]/.test(OWN_SENTENCE), "the sentence carries a dash");
  });

  test("the round's decider is refused their own application, to appoint it and to decline it, and nothing is written", async () => {
    for (const body of [appoint(DECIDER.uid), decline(DECIDER.uid)]) {
      assertRefusedUntouched(await post(DECIDER, body), `the decider, ${body.decision}`);
    }
  });

  test("an admin is refused their own likewise", async () => {
    for (const body of [appoint(ADMIN.uid), decline(ADMIN.uid)]) {
      assertRefusedUntouched(await post(ADMIN, body), `an admin, ${body.decision}`);
    }
  });

  test("it is said before anything about the application is read: the same wherever their own application stands", async () => {
    const stands = {
      "sent, and undecided": application(DECIDER.uid),
      "appointed already": application(DECIDER.uid, { status: "appointed", outcome: { decision: "appoint", targetRunId: "run-1" } }),
      "declined already": application(DECIDER.uid, { status: "rejected", outcome: { decision: "decline" } }),
      "withdrawn": application(DECIDER.uid, { status: "withdrawn" }),
      "still a draft": application(DECIDER.uid, { status: "draft" }),
      "on another round": application(DECIDER.uid, { roundId: "another-round" }),
    };
    const answers = new Set();
    for (const [what, own] of Object.entries(stands)) {
      for (const body of [appoint(DECIDER.uid), decline(DECIDER.uid)]) {
        const result = await post(DECIDER, body, seeded({ [pathOf(DECIDER.uid)]: own }));
        assertRefusedUntouched(result, `${what}, ${body.decision}`);
        answers.add(JSON.stringify([result.response.status, result.response.body]));
      }
    }
    // And with no application of theirs on the round at all.
    const none = seeded();
    delete none[pathOf(DECIDER.uid)];
    const result = await post(DECIDER, appoint(DECIDER.uid), none);
    assertRefusedUntouched(result, "no application of their own");
    answers.add(JSON.stringify([result.response.status, result.response.body]));
    assert.equal(answers.size, 1, `the answer depends on where their application stands: ${[...answers].join(" | ")}`);
  });

  test("and before the round's kind or its state is said", async () => {
    for (const [what, doc] of [
      ["an enrolment round", round({ kind: "enrolment" })],
      ["an archived round", round({ archived: true })],
      ["a cancelled round", round({ status: "cancelled" })],
      ["a round still in draft", round({ status: "draft" })],
    ]) {
      const seed = seeded({ [`admissionRounds/${OLDER_ID}`]: doc });
      assertRefusedUntouched(await post(ADMIN, appoint(ADMIN.uid), seed), what);
      assertRefusedUntouched(await post(DECIDER, decline(DECIDER.uid), seed), what);
    }
  });

  test("somebody who may not decide, or may not see the round, is told what they were always told", async () => {
    // A reviewer may read the queue and may not decide. Naming their own
    // application changes nothing about what they are told.
    const reviewer = await post(REVIEWER, appoint(REVIEWER.uid));
    assert.deepEqual([reviewer.response.status, reviewer.response.body], [403, { error: NOT_THE_DECIDER }]);
    assert.deepEqual(reviewer.db.writes, []);
    // Somebody the round does not name is told the round is not there,
    // whoever's application they name: their own would be at this id.
    const own = seeded({ [pathOf(OUTSIDER.uid)]: application(OUTSIDER.uid) });
    for (const body of [appoint(OUTSIDER.uid), decline(OUTSIDER.uid), appoint("applicant-9")]) {
      const outsider = await post(OUTSIDER, body, own);
      assert.deepEqual([outsider.response.status, outsider.response.body], [404, { error: "Round not found" }]);
      assert.deepEqual(outsider.db.writes, []);
    }
    // And on an application form the fence still answers first.
    stage({ user: DECIDER, seed: { [`admissionRounds/${FORM_ID}`]: formDoc({ finalDeciderUid: DECIDER.uid }) } });
    const onAForm = await call({ ...decide, body: { applicationId: `${FORM_ID}__${DECIDER.uid}`, decision: "decline" } }, FORM_ID);
    assert.deepEqual([onAForm.status, onAForm.body], [409, { error: fence.EDITED_IN_THE_APPLICATION_FORM }]);
  });

  test("a row of the caller's kept under another id is refused by what the row says, whatever its state", async () => {
    for (const [what, own] of [
      ["undecided", application(DECIDER.uid)],
      ["appointed already", application(DECIDER.uid, { status: "appointed", outcome: { decision: "appoint", targetRunId: "run-1" } })],
      ["withdrawn", application(DECIDER.uid, { status: "withdrawn" })],
    ]) {
      const seed = seeded({ "admissionApplications/kept-under-another-id": own });
      for (const decision of ["appoint", "decline"]) {
        const body = { applicationId: "kept-under-another-id", decision, runId: "run-1" };
        assertRefusedUntouched(await post(DECIDER, body, seed), `${what}, ${decision}`);
      }
    }
  });

  test("somebody else's application is decided as before: the decider appoints, and everything that goes with it is written", async () => {
    const { db, response, sends } = await post(DECIDER, appoint("applicant-9"));
    assert.deepEqual(
      [response.status, response.body],
      [200, { ok: true, alreadyDecided: false, decision: "appoint", status: "appointed", runId: "run-1" }],
    );
    assert.deepEqual(db.read(RUN).runFacilitatorUids, ["applicant-9"]);
    const decided = db.read(pathOf("applicant-9"));
    assert.deepEqual(
      [decided.status, decided.outcome.decision, decided.outcome.targetRunId, decided.outcome.decidedByUid],
      ["appointed", "appoint", "run-1", DECIDER.uid],
    );
    assert.deepEqual(db.read(`admissionRounds/${OLDER_ID}`).applicationCounts, { draft: 0, submitted: 3, appointed: 1 });
    const logged = db.writes.filter(([op, path]) => op === "create" && path.startsWith("courseAudit/"));
    assert.equal(logged.length, 1, "one line in the log for one appointment");
    const line = db.read(logged[0][1]);
    assert.deepEqual([line.kind, line.subjectUid, line.actorUid, line.runId], ["facilitator-appointed", "applicant-9", DECIDER.uid, "run-1"]);
    assert.deepEqual(sends, [["email", "appointed"], ["push"]]);
    // Nobody else's application moved, the decider's own least of all.
    for (const uid of [DECIDER.uid, ADMIN.uid, REVIEWER.uid]) assert.equal(db.read(pathOf(uid)).status, "submitted", uid);
  });

  test("and an admin declines it, and can decide the decider's own", async () => {
    const declined = await post(ADMIN, decline("applicant-9"));
    assert.deepEqual(
      [declined.response.status, declined.response.body],
      [200, { ok: true, alreadyDecided: false, decision: "decline", status: "rejected", runId: null }],
    );
    assert.equal(declined.db.read(pathOf("applicant-9")).outcome.decidedByUid, ADMIN.uid);
    assert.deepEqual(declined.db.read(RUN).runFacilitatorUids, [], "a decline names no run");
    assert.deepEqual(declined.sends, [["email", "declined"], ["push"]]);

    // The decider's own application is another decider's or an admin's to
    // decide, and an admin's own is the decider's.
    const byAdmin = await post(ADMIN, appoint(DECIDER.uid));
    assert.equal(byAdmin.response.status, 200, JSON.stringify(byAdmin.response.body));
    assert.deepEqual(byAdmin.db.read(RUN).runFacilitatorUids, [DECIDER.uid]);
    assert.equal(byAdmin.db.read(pathOf(DECIDER.uid)).outcome.decidedByUid, ADMIN.uid);
    const byDecider = await post(DECIDER, appoint(ADMIN.uid));
    assert.equal(byDecider.response.status, 200, JSON.stringify(byDecider.response.body));
    assert.equal(byDecider.db.read(pathOf(ADMIN.uid)).outcome.decidedByUid, DECIDER.uid);
  });

  test("in the source, each asking comes before anything it has to come before", () => {
    const { bare } = read(join(SRC, decide.file));
    const handler = bare.slice(bare.indexOf("export async function POST("));
    const where = (pattern) => {
      const found = pattern.exec(handler);
      return found ? found.index : -1;
    };
    const mayDecide = where(/\bcanDecideAppointments\s*\(/);
    const ofTheRequest = where(/applicationId\s*===\s*admissionApplicationId\s*\(\s*roundId\s*,\s*user\.uid\s*\)/);
    const kind = where(/round\.kind\s*!==/);
    const transaction = where(/\.runTransaction\s*\(/);
    const ofTheRow = where(/application\.uid\s*===\s*user\.uid/);
    const state = where(/\bappointmentDecideDisposition\s*\(/);
    const firstWrite = where(/\btx\.(update|set|create|delete)\s*\(/);
    for (const [name, index] of Object.entries({ mayDecide, ofTheRequest, kind, transaction, ofTheRow, state, firstWrite })) {
      assert.ok(index !== -1, `the decide route has lost \`${name}\``);
    }
    assert.ok(mayDecide < ofTheRequest, "whose application it is comes after who may decide");
    assert.ok(ofTheRequest < kind && ofTheRequest < transaction, "and before the round's kind, and before anything is read of the application");
    assert.ok(transaction < ofTheRow && ofTheRow < state && ofTheRow < firstWrite, "the stored row is asked before its state, and before any write");
  });
});

describe("the two routes that serve both kinds, called with an application form", () => {
  test("the destroy gets as far as checking the typed name, so a form can be destroyed here", async () => {
    const db = stage({ user: ADMIN, seed: { [`admissionRounds/${FORM_ID}`]: formDoc() } });
    const response = await call(
      { file: `${ROUTES}/destroy/route.ts`, method: "POST", body: { confirmName: "not the name" } },
      FORM_ID,
    );
    assert.ok(!isRefusal(response), "the destroy refused an application form");
    assert.deepEqual([response.status, response.body.error], [400, "That doesn't match the round's label. Type it exactly to confirm."]);
    assert.deepEqual(db.writes, []);
  });

  test("the manifest answers for a form", async () => {
    stage({ user: ADMIN, seed: { [`admissionRounds/${FORM_ID}`]: formDoc() } });
    const route = await loadTs(`${ROUTES}/destroy-manifest/route.ts`);
    const response = await route.GET(
      request("GET", undefined, "https://example.invalid/?probe=interrupted"),
      { params: Promise.resolve({ roundId: FORM_ID }) },
    );
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.target.id, FORM_ID);
    assert.equal(response.body.target.label, "Autumn 2026");
    assert.equal(response.body.interrupted, null);
  });
});

/**
 * The staff notice is what the older round PAGE returns for a form, and a
 * page cannot be run here. Its notice can: it is a plain server component, so
 * it is rendered to the HTML the page would send. A loader of its own,
 * because what it imports is a stylesheet and three components, none of which
 * is a door to anything: each is replaced by the smallest thing that renders.
 *
 * There were two notices. The applicant's went when both applicant pages
 * began to show a form on the form's own screens: section 4 says what is held
 * in its place.
 */
const h = "globalThis.__fence.h";
const CLASS_NAMES = "export default new Proxy({}, { get: (_, name) => String(name) });";
const notices = createLoader({
  stubs: new Map([
    ["server-only", "export {};"],
    ["next/server", NEXT_SERVER_STUB],
    ["./RoundEditor.module.css", CLASS_NAMES],
    ["next/link", `export default ({ href, children }) => ${h}("a", { href }, children);`],
    ["@/components/ui/Badge", `export default ({ children }) => ${h}("span", { "data-badge": "" }, children);`],
    [
      "./ApplicationFormDangerZone",
      `export default ({ roundId, label, subtitle }) =>\n` +
        `  ${h}("div", { "data-danger-zone": roundId, "data-label": label, "data-subtitle": subtitle });`,
    ],
  ]),
});

describe("what the older round page returns for an application form", () => {
  const render = (component, props) => {
    globalThis.__fence = { h: createElement };
    return renderToStaticMarkup(createElement(component, props));
  };

  test("the staff notice says where a form is edited and gives an admin the danger zone", async () => {
    const { default: ApplicationFormStaffNotice } = await notices.loadTs("features/admissions/ApplicationFormStaffNotice.tsx");
    const props = { roundId: FORM_ID, label: "Autumn 2026", academicYear: "2026/27" };

    const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
    const OWN_PAGES = `/admin/admissions/forms/${FORM_ID}`;

    const admin = render(ApplicationFormStaffNotice, { ...props, isAdmin: true, canOpen: true });
    assert.match(admin, /<h1[^>]*>Autumn 2026<\/h1>/);
    assert.ok(admin.includes(`<p style="margin:0">${fence.EDITED_IN_THE_APPLICATION_FORM}</p>`), admin);
    assert.match(admin, /<a href="\/admin\/admissions">/);
    assert.ok(admin.includes(`<a href="${OWN_PAGES}">Open the application form</a>`), admin);
    assert.ok(
      admin.includes(`<div data-danger-zone="${FORM_ID}" data-label="Autumn 2026" data-subtitle="Application form · 2026/27"></div>`),
      admin,
    );

    const reviewer = render(ApplicationFormStaffNotice, { ...props, isAdmin: false, canOpen: true });
    assert.ok(reviewer.includes(fence.EDITED_IN_THE_APPLICATION_FORM));
    assert.ok(!reviewer.includes("data-danger-zone"), "somebody who is not an admin was drawn the danger zone");
    // Two links and no more: back to the list, and on to the form's own
    // pages. This was one link, back to the list, while the form's pages had
    // no address. They have one now, so the notice leads to it, for somebody
    // those pages open for.
    assert.deepEqual(hrefs(reviewer), ["/admin/admissions", OWN_PAGES]);

    // Somebody who may see the round and is named on no programme (a course
    // author on no form) is not offered the way on: the form's own pages
    // would tell them there is no form there. For them it is still one link,
    // and it goes back to the list.
    const author = render(ApplicationFormStaffNotice, { ...props, isAdmin: false, canOpen: false });
    assert.ok(author.includes(fence.EDITED_IN_THE_APPLICATION_FORM));
    assert.deepEqual(hrefs(author), ["/admin/admissions"]);
    assert.ok(!author.includes("Open the application form"), author);
  });

  test("a form with no year says so in fewer words, and its name is text, never markup", async () => {
    const { default: ApplicationFormStaffNotice } = await notices.loadTs("features/admissions/ApplicationFormStaffNotice.tsx");
    const html = render(ApplicationFormStaffNotice, {
      roundId: FORM_ID,
      label: "<b>Autumn</b>",
      academicYear: "",
      isAdmin: true,
    });
    assert.ok(html.includes('data-subtitle="Application form"'), html);
    assert.ok(html.includes("&lt;b&gt;Autumn&lt;/b&gt;") && !html.includes("<b>Autumn</b>"), html);
  });
});

describe("the shared loaders, run", () => {
  test("loadAppointmentRound answers null for a form, whatever kind its document carries", async () => {
    const { loadAppointmentRound } = await loadTs("lib/admissions/appointmentQueueData.ts");
    const db = makeDb({
      [`admissionRounds/${FORM_ID}`]: formDoc({ kind: "appointment" }),
      [`admissionRounds/${OLDER_ID}`]: roundDoc({ kind: "appointment" }),
    });
    assert.equal(await loadAppointmentRound(db, FORM_ID), null);
    assert.equal((await loadAppointmentRound(db, OLDER_ID))?.id, OLDER_ID);
    assert.equal(await loadAppointmentRound(db, "no-such-round"), null);
  });

  test("loadRound throws the applicant's refusal for a form, and hands back an older round", async () => {
    const { ApplyError, loadRound } = await loadTs("lib/admissions/applyContext.ts");
    const db = makeDb({
      [`admissionRounds/${FORM_ID}`]: formDoc(),
      [`admissionRounds/${OLDER_ID}`]: roundDoc(),
      "admissionRounds/draft-form": formDoc({ status: "draft" }),
    });
    await assert.rejects(loadRound(db, FORM_ID), (err) => {
      assert.ok(err instanceof ApplyError);
      assert.deepEqual([err.status, err.message], [409, fence.MADE_ON_THE_APPLICATION_FORM]);
      return true;
    });
    await assert.rejects(loadRound(db, "draft-form"), (err) => {
      assert.deepEqual([err.status, err.message], [404, "Round not found."]);
      return true;
    });
    assert.equal((await loadRound(db, OLDER_ID)).id, OLDER_ID);
  });
});

describe("the list of one person's applications", () => {
  const UID = "member-1";
  /** An application made on a form: two copies of the content, and no stage answers. */
  const onForm = (status) => ({
    roundId: FORM_ID,
    uid: UID,
    email: "member-1@example.com",
    displayName: "Sam",
    formVersion: 2,
    status,
    draft: { rankedProgrammeIds: ["agi-strategy"], answers: {} },
    sent: status === "draft" ? null : { rankedProgrammeIds: ["agi-strategy"], answers: {} },
    submittedAt: status === "draft" ? null : new Date("2026-10-10T10:00:00.000Z"),
    sentAt: status === "draft" ? null : new Date("2026-10-10T10:00:00.000Z"),
    result: null,
    updatedAt: new Date("2026-10-10T10:00:00.000Z"),
  });
  const onOlder = {
    roundId: OLDER_ID,
    uid: UID,
    email: "member-1@example.com",
    displayName: "Sam",
    status: "submitted",
    stageAnswers: {},
    stageSubmittedAt: {},
    updatedAt: new Date("2026-10-01T10:00:00.000Z"),
  };
  const NOW = new Date("2026-10-12T12:00:00.000Z");

  test("an application made on a form is listed, with the status it has", async () => {
    const hub = await loadTs("lib/admissions/statusHubData.ts");
    for (const status of ["draft", "submitted", "accepted", "invited", "no-offer", "declined", "withdrawn"]) {
      const db = makeDb({
        [`admissionRounds/${FORM_ID}`]: formDoc(),
        [`admissionRounds/${OLDER_ID}`]: roundDoc({ kind: "appointment", label: "Facilitators" }),
        [`admissionApplications/${FORM_ID}__${UID}`]: onForm(status),
        [`admissionApplications/${OLDER_ID}__${UID}`]: onOlder,
      });
      const rows = await hub.loadStatusRows(db, UID, NOW);
      assert.deepEqual(
        rows.map((row) => [row.round.id, row.application.status]),
        [[FORM_ID, status], [OLDER_ID, "submitted"]],
        `listing a form application that is ${status}`,
      );
      // What the row says is its status and its dates. Nothing a form keeps
      // for itself is on it, and nothing in the older shape was read for it.
      const row = rows[0];
      assert.deepEqual(row.stages, []);
      assert.equal(row.nextStage, null);
      assert.equal(row.sharedDecisionReason, "");
      // The row's link is the one address both kinds of round share. For a
      // form the page there shows the form on the form's own screen, so the
      // list never has to know which kind a row is. It is never the older
      // flow: to the page's own loader a form is a round that is not there
      // (section 4).
      assert.equal(row.href, `/apply/${FORM_ID}`);
      assert.equal(row.hrefKind, status === "draft" ? "resume" : "view");
      const wire = JSON.stringify(row);
      for (const kept of ["rankedProgrammeIds", "agi-strategy", '"draft":', '"sent":', "programmes", "formVersion"]) {
        assert.ok(!wire.includes(kept), `the row carries ${kept}`);
      }
    }
  });

  test("no stages are read for a form, even when a document sits where one would be", async () => {
    const hub = await loadTs("lib/admissions/statusHubData.ts");
    const db = makeDb({
      [`admissionRounds/${FORM_ID}`]: formDoc({ stageIds: ["s0"] }),
      [`admissionRounds/${FORM_ID}/stages/s0`]: { roundId: FORM_ID, label: "Application", questions: [], order: 0 },
      [`admissionApplications/${FORM_ID}__${UID}`]: onForm("submitted"),
    });
    const [row] = await hub.loadStatusRows(db, UID, NOW);
    assert.deepEqual(row.stages, []);
    assert.equal(row.nextStage, null);
  });

  test("the single-round loader says when the round is a form, with or without an application", async () => {
    const hub = await loadTs("lib/admissions/statusHubData.ts");
    const db = makeDb({
      [`admissionRounds/${FORM_ID}`]: formDoc(),
      [`admissionRounds/${OLDER_ID}`]: roundDoc(),
      "admissionRounds/draft-form": formDoc({ status: "draft" }),
      [`admissionApplications/${FORM_ID}__${UID}`]: onForm("submitted"),
    });
    const applied = await hub.loadStatusRowForRound(db, UID, FORM_ID, NOW);
    assert.deepEqual(
      [applied.roundMissing, applied.applicationForm, applied.roundPublic, applied.row?.application.status],
      [false, true, true, "submitted"],
    );
    const stranger = await hub.loadStatusRowForRound(db, "somebody-else", FORM_ID, NOW);
    assert.deepEqual([stranger.applicationForm, stranger.row], [true, null]);
    const unopened = await hub.loadStatusRowForRound(db, "somebody-else", "draft-form", NOW);
    assert.deepEqual([unopened.applicationForm, unopened.roundPublic, unopened.row], [true, false, null]);
    const older = await hub.loadStatusRowForRound(db, UID, OLDER_ID, NOW);
    assert.deepEqual([older.roundMissing, older.applicationForm], [false, false]);
    assert.deepEqual(await hub.loadStatusRowForRound(db, UID, "no-such-round", NOW), { roundMissing: true });
  });
});

describe("the round a course page speaks about", () => {
  const NOW = new Date("2026-10-12T12:00:00.000Z");
  const names = { outcomeRunIds: ["run-1"], status: "open" };

  test("a form is never the answer for a course's runs, and an older round still is", async () => {
    const { fetchLiveRoundForRuns } = await loadTs("features/courses/fetchLiveRound.ts");
    stage({ user: null, seed: { [`admissionRounds/${FORM_ID}`]: formDoc(names) } });
    assert.equal(await fetchLiveRoundForRuns(["run-1"], NOW), null);

    stage({
      user: null,
      seed: {
        [`admissionRounds/${FORM_ID}`]: formDoc(names),
        [`admissionRounds/${OLDER_ID}`]: roundDoc(names),
      },
    });
    assert.equal((await fetchLiveRoundForRuns(["run-1"], NOW))?.id, OLDER_ID);
  });

  test("the catalogue leaves a form out as well", async () => {
    const { listLiveRoundsByCourse } = await loadTs("features/courses/fetchLiveRound.ts");
    const known = new Map([["run-1", { id: "run-1", courseId: "course-1" }]]);

    stage({ user: null, seed: { [`admissionRounds/${FORM_ID}`]: formDoc(names) } });
    assert.deepEqual([...(await listLiveRoundsByCourse(known, NOW)).rounds.keys()], []);

    stage({
      user: null,
      seed: {
        [`admissionRounds/${FORM_ID}`]: formDoc(names),
        [`admissionRounds/${OLDER_ID}`]: roundDoc(names),
      },
    });
    const { rounds } = await listLiveRoundsByCourse(known, NOW);
    assert.deepEqual([...rounds.entries()].map(([course, round]) => [course, round.id]), [["course-1", OLDER_ID]]);
  });
});

// ---------------------------------------------------------------------------
// 7. A term whose courses each take their own applications
// ---------------------------------------------------------------------------

/**
 * A SECOND KIND OF TERM IS STORED ON AN ADMISSION ROUND: one whose courses
 * each take their own applications (`formVersion: 3`,
 * `src/lib/applications/intakes/model.ts`). Every file the two walks above
 * find, and every route, page and layout with a round id in its address,
 * says in its entry what it does with one (`perCourse`), and what it says is
 * read out of its source and executed here, as the claims about a form are.
 *
 * What a claim may be, and what each is held to:
 */
const PER_COURSE_CLAIMS = {
  refuses:
    "older code that refuses one as it refuses a form: a route through refuseApplicationForm, which " +
    "refuses both kinds, or a shared loader, and a file of its own asking isPerCourseTerm beside every " +
    "isApplicationForm it asks",
  skips: "older code that leaves one out, asking isPerCourseTerm beside every isApplicationForm it asks",
  "not-found":
    "reaches a round only through the combined form's own code, which answers null for one, so to it a " +
    "per-course term is a round that is not there; it calls nothing that reads one",
  serves: "reads one on purpose, through a door below, and says what it does with it",
  defines: "defines the question itself",
  both: "serves every kind of round on purpose, and says what it does with this one",
  lists: "lists one as it lists any round, on purpose, and says how",
  names: "reads no document, so there is nothing to point at one",
  "reads-nothing": "a page that forwards from its address alone and reads nothing",
};

/** Which claims each kind of entry may make. */
const CLAIMS_BY_KIND = {
  older: ["refuses"],
  form: ["not-found", "serves", "defines"],
  both: ["both", "not-found"],
  forwards: ["reads-nothing"],
  skips: ["skips"],
  refuses: ["refuses"],
  lists: ["lists", "not-found"],
  names: ["names"],
};

/** The claims that need a sentence of their own about this kind of term. */
const SAYS_WHY = new Set(["serves", "defines", "both", "lists"]);

/** The per-course question, as the older code asks it beside the combined form's. */
const ASKS_PER_COURSE = /\bisPerCourseTerm\s*\(/;

/**
 * THE WAYS TO A PER-COURSE TERM. A function that reads or writes a stored
 * round as one on its caller's behalf, or hands one on, is a DOOR. These
 * three are where it starts.
 */
const PER_COURSE_ROOTS = ["hubTermOf", "normalisePerCourseTerm", "normalisePerCourseTermFields"];

/**
 * EVERY FILE IN `src` THAT CALLS A DOOR, with the doors it exports in turn
 * (`doors`: the functions that hand a per-course term, or its intakes, on to
 * whoever calls them) and what it does. A file with no doors of its own uses
 * what it read and hands nothing of the term on.
 *
 * Both directions: a file that calls a door and is not here fails, and so
 * does an entry for a file that calls none. Every door named here is a door
 * as well, so a caller of `loadHubProgrammeRun` has to be here as surely as a
 * caller of `hubTermOf`: the list is closed under calling. That includes the
 * three that say who leads a run (`readNamingProgramme`, `programmeLedBy`,
 * `readRunLead`), which hand an intake's term id, kind and lead to their
 * callers.
 *
 * ONE PLACE IT STOPS ON PURPOSE: `runStaffingOf` hands on `leadOf`, the ids of
 * the programme or intake the caller leads, to some thirty routes that only
 * test it for presence or compare it with a row's `fromForm`. Rather than list
 * them all, the test below holds every file that READS the ids out of a
 * `leadOf` to this list, so a new reader of them has to say what it does.
 */
const PER_COURSE_READERS = new Map([
  [
    "src/lib/applications/intakes/normalise.ts",
    {
      doors: ["hubTermOf", "normalisePerCourseTerm", "normalisePerCourseTermFields"],
      why: "the per-course term's own reader, and hubTermOf, which reads a term of either kind in the hub's shape",
    },
  ],
  [
    "src/lib/applications/intakes/view.ts",
    { doors: ["readTerm"], why: "reads a stored round as a term of either kind for the one intake shape" },
  ],
  [
    "src/lib/applications/intakes/load.ts",
    {
      // readEveryTerm added (December 2026): it hands every term of either
      // kind on, so whoever calls it is a reader of a per-course term too.
      doors: ["loadTermIntakes", "listCourseIntakes", "readEveryTerm"],
      why:
        "a term's intakes and a course's intakes across both kinds of term, for staff (nothing calls those two yet), " +
        "and every term of either kind read (readEveryTerm), for the admin screens and the menu",
    },
  ],
  [
    "src/lib/applications/intakes/weekOneWait.ts",
    {
      doors: [],
      why:
        "every per-course term read through normalisePerCourseTerm, for the runs its intakes name while their " +
        "week 1 is not set; hands on run ids alone, for Publish and the two register jobs",
    },
  ],
  [
    "src/lib/applications/intakes/menu.ts",
    {
      doors: ["loadIntakesMenu"],
      why:
        "the intakes the menu lists under Courses: every per-course term through readEveryTerm, each intake the " +
        "caller has a role on (roleOnIntake, held to the bar of the role), by short name with the address its role " +
        "opens, and its Review N through keptIntakeWaiting while it takes applications; it hands on names, " +
        "addresses and counts, nothing else of the term",
    },
  ],
  [
    "src/lib/applications/intakes/menuCounts.ts",
    {
      doors: ["keptIntakeWaiting"],
      why:
        "one reader's Review N on one intake, readIntakeWaiting's number kept for a minute per reader and intake; " +
        "it hands on a whole number and nothing else of the term",
    },
  ],
  [
    "src/lib/applications/adminFlags/lists.ts",
    {
      doors: ["applicationsFlagList", "peopleFlagList"],
      why:
        "the lists an admin's flag columns are drawn beside: an intake's All applications through readAllWithOpenDecisions " +
        "(readIntakeList's own list with which sent decisions are still open), and an intake's People tab through " +
        "loadTermForHub and loadHubProgrammePeople, a combined form's only once its run has finished by its own record; " +
        "hands on account ids, stages, which decisions are open and what a flag about the course keeps, never the term, " +
        "and reads no flag",
    },
  ],
  [
    "src/app/api/admin/flags/courses/[roundId]/[programmeId]/applications/route.ts",
    { doors: [], why: "an admin's Flag column on an intake's All applications, through applicationsFlagList; hands on kinds and counts, never the term" },
  ],
  [
    "src/app/api/admin/flags/courses/[roundId]/[programmeId]/people/route.ts",
    { doors: [], why: "an admin's Flag column on an intake's People tab, through peopleFlagList; hands on kinds, never the term" },
  ],
  [
    "src/app/api/admin/flags/courses/[roundId]/[programmeId]/several/route.ts",
    { doors: [], why: "an admin's press that flags several people of a finished course at once, through peopleFlagList; hands on counts, never the term" },
  ],
  [
    "src/app/api/admin/flags/choices/route.ts",
    {
      doors: [],
      why:
        "what a new flag can be about, for an admin's form: every term of either kind through readEveryTerm, each " +
        "intake read by listTermIntakes for its name, its term's name and its ids, and the per-course terms' first " +
        "and last days for the day to look again; it hands on names, ids and a day, and writes nothing",
    },
  ],
  [
    "src/app/api/admissions/programmes/menu/route.ts",
    {
      doors: [],
      why:
        "the menu's courses for the caller: the combined form's programmes and, through loadIntakesMenu, the " +
        "per-course terms' intakes the caller has a role on, after the same gate (readsProgrammesFor)",
    },
  ],
  [
    "src/lib/applications/intakes/adminLoad.ts",
    {
      doors: ["loadCoursePanels", "loadIntakePanel", "loadTermPage", "listPerCourseTerms"],
      why: "a course's intakes, one intake, one term's page and the per-course terms, for an admin's screens",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/route.ts",
    { doors: [], why: "an admin's or the intake's lead's request to configure an intake of a per-course term, through mayConfigureIntake and updateIntake" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/page.tsx",
    { doors: [], why: "a per-course term's own page, for an admin, through loadTermPage" },
  ],
  [
    "src/app/(app)/admin/admissions/programmes/page.tsx",
    { doors: [], why: "the Courses page: this term's intakes as cards through loadIntakeCards, and the list of per-course terms beside the programmes, for an admin, through listPerCourseTerms" },
  ],
  [
    "src/app/(app)/admin/courses/[courseId]/page.tsx",
    { doors: [], why: "a course's intakes as tabs, for an admin, through loadCoursePanels" },
  ],
  [
    "src/lib/applications/intakes/write.ts",
    {
      doors: ["createPerCourseTerm", "addCourseToTerm", "updateIntake", "mayConfigureIntake"],
      why:
        "the three writers: makes a per-course term, adds a course to one after reading it and every " +
        "term for the course's last intake, and configures one of its intakes; each hands back ids. " +
        "And whether a caller may configure an intake at all, which hands back a yes or no",
    },
  ],
  [
    "src/lib/applications/intakes/public.ts",
    {
      doors: ["readPublicIntakes"],
      why:
        "the public reader: reads every per-course term and hands a visitor's page a projection of " +
        "its shown intakes (readPublicIntakes), with no lead, reviewer, place count or setting but the timeline",
    },
  ],
  [
    "src/features/courses/perCourse/keptReads.ts",
    {
      doors: [],
      why:
        "the pages' kept reads: asks readPublicIntakes inside a cache that stores only an answer, and falls back " +
        "to fetchPublicIntakes, so the public pages' view of a per-course term is the reader's projection kept for a minute",
    },
  ],
  [
    "src/features/courses/perCourse/fetchPublicIntakes.ts",
    {
      doors: [],
      why:
        "the pages' one way to the public reader: asks readPublicIntakes and answers the empty world " +
        "when there is no database or the read fails, so a page then draws as it did before such terms",
    },
  ],
  [
    "src/app/api/admissions/forms/terms/route.ts",
    { doors: [], why: "an admin's request to make a per-course term, through createPerCourseTerm" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/courses/route.ts",
    { doors: [], why: "an admin's request to add a course to a per-course term, through addCourseToTerm" },
  ],
  [
    "src/lib/applications/intakes/formLoad.ts",
    {
      doors: ["loadSections", "loadFormScreen"],
      why: "a per-course term's sections for the form builder: one scope's, and one screen's with who may edit and what has locked",
    },
  ],
  [
    "src/lib/applications/intakes/formWrite.ts",
    {
      doors: ["createFormSet", "changeFormSet", "deleteFormSet"],
      why: "the three writers of a per-course term's sections; each hands back an id and the scope it changed",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/question-preview/route.ts",
    { doors: [], why: "a decider's request for a question's text as segments; it reads the term to ask who may and writes nothing" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/course-sets/route.ts",
    { doors: [], why: "a decider's request to make a section of a per-course term's questions, through createFormSet" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/course-sets/[setId]/route.ts",
    { doors: [], why: "a decider's request to change, move or delete a section of a per-course term's questions, through changeFormSet and deleteFormSet" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/form/page.tsx",
    { doors: [], why: "a per-course term's shared sections, for an admin, through loadFormScreen" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/form/page.tsx",
    { doors: [], why: "an intake's Application form tab, through loadHubProgrammeForStaff and loadFormScreen" },
  ],
  [
    "src/lib/applications/intakes/review/world.ts",
    { doors: ["loadWorld"], why: "an intake's term, applications, reviews and decisions for a staff screen, read through loadApplyContext" },
  ],
  [
    "src/lib/applications/intakes/review/store.ts",
    { doors: ["saveMyReview"], why: "one reviewer's own review of one sent application of an intake" },
  ],
  [
    "src/lib/applications/intakes/review/earlyRound.ts",
    {
      doors: ["readEarlyRound"],
      why:
        "the early round of one intake for its deciders, named at the head of its applications: the role from the term alone " +
        "(readRoleOnIntake), then the intake's deadline and decisions day through loadApplyContext, and two counts; it hands on two lines of words",
    },
  ],
  [
    "src/lib/applications/intakes/review/settingsWrite.ts",
    { doors: ["setIntakeReviewers", "changeReviewSettings"], why: "who reviews an intake, and how its applications are shared between them" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/mine/route.ts",
    { doors: [], why: "a reviewer's request to save or submit their own review, through saveMyReview" },
  ],
  [
    "src/lib/applications/intakes/review/letThrough.ts",
    { doors: ["letKeptBackThrough"], why: "an admin's letting one application through from the waiting block" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/let-through/route.ts",
    { doors: [], why: "an admin's request to let one application through, through letKeptBackThrough" },
  ],
  [
    "src/lib/applications/intakes/review/accessRequirements.ts",
    { doors: ["openIntakeAccessRequirements", "accessMarkersFor"], why: "an admin's opening of one applicant's access requirements on a per-course term, and the marker that says where there are some" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/access-requirements/route.ts",
    { doors: [], why: "an admin's request to open one applicant's access requirements, through openIntakeAccessRequirements" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/access-markers/route.ts",
    { doors: [], why: "an admin's request for where applicants have written something under access requirements, through accessMarkersFor" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup/reviewers/route.ts",
    { doors: [], why: "a decider's request to name an intake's reviewers, through setIntakeReviewers" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/setup/route.ts",
    { doors: [], why: "a decider's request to read or change who reviews an intake, through readReviewSetup and changeReviewSettings" },
  ],
  [
    "src/lib/applications/intakes/review/read.ts",
    {
      doors: ["readIntakeList", "readIntakeApplication", "readReviewSetup", "readApplicantUids", "intakeRoleFor", "readIntakeWaiting", "readAllWithOpenDecisions"],
      why:
        "an intake's applications, one application and the review settings, each for the caller's role, read through loadWorld; " +
        "and how many wait for the caller (readIntakeWaiting), by the same lists, for the menu; " +
        "and the deciders' list with which sent decisions are still open (readAllWithOpenDecisions), for the admins' flag column",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/route.ts",
    { doors: [], why: "a reviewer's queue or the deciders' list of an intake's applications, through readIntakeList" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/route.ts",
    { doors: [], why: "one application of an intake for the role that asks, through readIntakeApplication" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ready/page.tsx",
    {
      doors: [],
      why: "an intake's Ready to send tab for its deciders, through readReadyToSend and readEarlyRound, and its reviewer turned away through intakeRoleFor",
    },
  ],
  // ADDED (December 2026): an intake's Offers, and the two numbers of its Applications tab.
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/offers/page.tsx",
    { doors: [], why: "an intake's Offers for its deciders, through loadOffersView, and its reviewer turned away; it hands on a drawing and nothing of the term" },
  ],
  [
    "src/lib/applications/intakes/decide/offers.ts",
    {
      doors: ["loadOffersView"],
      why:
        "where everybody an intake reads stands, for its deciders alone: the role from the term alone (readRoleOnIntake), " +
        "then the intake through loadWorld; hands on names, the words of each pill and numbers, never the term",
    },
  ],
  [
    "src/lib/applications/intakes/review/applicationsCounts.ts",
    {
      doors: [],
      why:
        "the two numbers of an intake's Applications tab for its deciders (To review through keptIntakeWaiting, the menu's " +
        "kept copy, Ready to send over loadWorld) and the stage they are counted at (loadApplyContext); hands on two " +
        "numbers and nothing else",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/review/page.tsx",
    { doors: [], why: "an intake's Review tab for its deciders and reviewers, through intakeRoleFor and readIntakeList, and readEarlyRound for its deciders" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/page.tsx",
    { doors: [], why: "one application of an intake for the role that asks, through readIntakeApplication" },
  ],
  [
    "src/lib/applications/intakes/apply/context.ts",
    { doors: ["loadApplyContext"], why: "the term, the intake and the sections an applicant's page and routes read, read live; hands the intake's own entry on" },
  ],
  [
    "src/lib/applications/intakes/apply/store.ts",
    {
      doors: ["openContext", "readOwnState", "saveIntakeApplication", "sendIntakeApplication", "saveRanking"],
      why: "an applicant's own application to one intake: its reads and its four writers, each addressed by the session's uid",
    },
  ],
  [
    "src/lib/applications/intakes/apply/accessRequirements.ts",
    { doors: ["saveOwnTermAccessRequirements"], why: "the writer of a person's own access-requirements answer for a term, beside their application to an intake" },
  ],
  [
    "src/lib/applications/intakes/apply/view.ts",
    { doors: ["loadApplyPage"], why: "what the apply page draws for a signed-in person: the intake's sections as fields, with their own answers" },
  ],
  [
    "src/lib/applications/intakes/apply/freePage.ts",
    { doors: ["loadFreeConfirmPage"], why: "the page that asks a person with a place on one intake whether their week and campuses are still right, read by the session's uid" },
  ],
  [
    "src/lib/applications/intakes/apply/mine.ts",
    { doors: ["listOwnIntakeApplications", "listOwnIntakeApplicationsOrNone", "loadOwnApplicationPage"], why: "a person's own applications to the courses of per-course terms: one line each, and one application read back" },
  ],
  [
    "src/lib/applications/intakes/decide/reverse.ts",
    { doors: ["reverseDecision"], why: "one sent decision's reversal, with the place on the run given back" },
  ],
  [
    "src/lib/applications/intakes/decide/invite.ts",
    { doors: ["inviteToIntake"], why: "one person's invitation to an invitation-only intake" },
  ],
  [
    "src/lib/applications/intakes/decide/interview.ts",
    { doors: ["inviteToInterview"], why: "one person's invitation to interview, with a day, a time and a place or a link" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/reverse/route.ts",
    { doors: [], why: "a decider's request to reverse a sent decision, through reverseDecision" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/interview/route.ts",
    { doors: [], why: "a decider's request to invite a person to interview, through inviteToInterview" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/invite/route.ts",
    { doors: [], why: "a decider's request to invite a person to an intake, through inviteToIntake" },
  ],
  [
    "src/features/applications/intakeReview/DecidePanel.tsx",
    { doors: [], why: "the decide panel on one application of an intake, which reads and writes through the deciding routes and reaches no round itself" },
  ],
  [
    "src/features/applications/intakeReview/InterviewDialog.tsx",
    { doors: [], why: "the decide panel's Invite to interview dialog, which sends through the deciding routes and reaches no round itself" },
  ],
  [
    "src/lib/applications/intakes/decide/assess.ts",
    { doors: ["runIntakeAssessment", "assessmentBlockOf"], why: "Pangram's check and Claude's read of one application of an intake, on an admin's press, and the block that shows them" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]/assess/route.ts",
    { doors: [], why: "an admin's request to run Pangram's check or Claude's read on one application, through runIntakeAssessment" },
  ],
  [
    "src/lib/applications/intakes/decide/resend.ts",
    { doors: ["resendDecisionEmail"], why: "sending a sent decision's email again when the first did not go, through the same claim" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/resend/route.ts",
    { doors: [], why: "a decider's request to send a sent decision's email again, through resendDecisionEmail" },
  ],
  // ADDED (December 2026): chasing an offer nobody has answered.
  [
    "src/lib/applications/intakes/decide/chaseFacts.ts",
    { doors: ["readChaseFacts"], why: "what a chase of one offer reads and asks first, in its own transaction, through readDecisionFacts" },
  ],
  [
    "src/lib/applications/intakes/decide/remind.ts",
    {
      doors: ["remindOffer", "remindEveryone"],
      why: "a reminder of one offer, through readChaseFacts, and Remind everyone, through readRoleOnIntake and loadWorld, each person then through remindOffer",
    },
  ],
  [
    "src/lib/applications/intakes/decide/groupRemind.ts",
    { doors: ["remindGroupAnswer", "testGroupReminder"], why: "a reminder of one person's group answer, through readDecisionFacts, and its email after the claim's commit; and its test to the presser, through the same readDecisionFacts" },
  ],
  [
    "src/lib/applications/intakes/decide/moreTime.ts",
    { doors: ["giveMoreTime"], why: "a later day for one offer, through readChaseFacts, and its email after the commit" },
  ],
  [
    "src/lib/applications/intakes/decide/withdraw.ts",
    { doors: ["withdrawOffer"], why: "an offer nobody answered withdrawn, through readChaseFacts, and its email after the commit through deliverSentDecision" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/different-group/route.ts",
    { doors: [], why: "a decider's press on an ask for a different group (move, write back, or the emails' test), through decideGroupAsk" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind/route.ts",
    { doors: [], why: "a decider's press of Remind for one person, through remindOffer, or for their group answer through remindGroupAnswer, or its test to the presser through testGroupReminder" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/more-time/route.ts",
    { doors: [], why: "a decider's press of Give more time for one person, through giveMoreTime" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/withdraw/route.ts",
    { doors: [], why: "a decider's press of Withdraw the offer for one person, through withdrawOffer" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/remind-everyone/route.ts",
    { doors: [], why: "a decider's press of Remind everyone who hasn't answered, through remindEveryone" },
  ],
  [
    "src/lib/applications/intakes/decide/facts.ts",
    { doors: ["readDecisionFacts"], why: "the term, the intake and one application's decision, read in a writer's transaction" },
  ],
  [
    "src/lib/applications/intakes/decide/outcomeRecord.ts",
    { doors: ["prepareOutcomeTest", "recordOutcomeTest"], why: "sending an intake's decider one of its outcome emails as a test, and recording it" },
  ],
  [
    "src/lib/applications/intakes/whenFree/askTestRecord.ts",
    { doors: ["prepareFreeAskTest", "recordFreeAskTest"], why: "who may send Ask N people's email as a test on an intake, and recording it" },
  ],
  [
    "src/lib/applications/intakes/placing/load.ts",
    {
      doors: ["loadPlacingBoard"],
      why:
        "an intake's placing board, worked out from the placing reader into counts and words; reads the term again by id " +
        "(loadTermForHub) for its other courses' runs, to say whether two groups meet at once. Hands on the intake's ids",
    },
  ],
  [
    "src/lib/applications/intakes/placing/charts.ts",
    { doors: ["loadPlacingCharts"], why: "the week in the placing board's panel, through the placing reader's gate; hands on charts and nothing else of the term" },
  ],
  [
    "src/lib/applications/intakes/placing/holdBack.ts",
    { doors: ["setHeldBack"], why: "holding somebody back on an intake, through the placing reader's gate; hands on whether they are held, nothing else of the term" },
  ],
  [
    "src/lib/applications/intakes/placing/elsewhere.ts",
    { doors: ["askElsewhere"], why: "the ask about another campus, through the placing reader's gate; hands on counts, nothing else of the term" },
  ],
  [
    "src/lib/applications/intakes/decide/groupAsks.ts",
    { doors: ["decideGroupAsk"], why: "deciding an ask for a different group, and the test of its two emails, for an admin or the intake's lead" },
  ],
  [
    "src/lib/applications/intakes/placing/elsewhereTestRecord.ts",
    { doors: ["prepareElsewhereTest", "recordElsewhereTest"], why: "who may send the ask about another campus as a test on an intake, and recording it" },
  ],
  [
    "src/lib/applications/intakes/placing/intakeRun.ts",
    {
      doors: ["runNamingIfKnown"],
      why:
        "whether a run is the one an intake names, and which, from every term (listTermsForHub), and, when the terms cannot be read, whether a combined form names it (listForms); hands on a yes or no, or the intake's two ids, nothing else of the term; " +
        "runNamingIfKnown hands on that yes, no or not known with the naming programme the same read found (namingProgrammeIn) and whether the combined forms were unread too",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/add.ts",
    {
      doors: ["readAddGate", "addByHand"],
      why:
        "giving somebody a place on an intake by hand: who may, from the term, and the add, which reads the term again in its " +
        "transaction and the placing board's warnings through loadPlacingBoard's gate; hands on the place's words and counts",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/add/route.ts",
    { doors: [], why: "a press of Add somebody on an intake's People tab, through readAddGate and addByHand" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/find/route.ts",
    { doors: [], why: "finding an account in Add somebody, through readAddGate; answers each person found's uid, name, initials and one line" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/join-link/route.ts",
    { doors: [], why: "the link to join first in Add somebody, through readAddGate; answers the line that says it went" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/test/route.ts",
    { doors: [], why: "a test of one of the two emails of giving a place by hand to its sender, through readAddGate, prepareByHandTest and recordByHandTest" },
  ],
  [
    "src/lib/applications/intakes/byHand/emailTestRecord.ts",
    { doors: ["prepareByHandTest", "recordByHandTest"], why: "who may send one of the two emails of giving a place by hand as a test on an intake, and recording it" },
  ],
  [
    "src/lib/applications/intakes/byHand/warnings.ts",
    {
      doors: ["placingWarningsOfAdd"],
      why: "the placing board's two warnings for a place being given by hand, through loadPlacingBoard and its gate; hands on the warnings' kinds and words",
    },
  ],
  [
    "src/lib/applications/intakes/byHand/dialog.ts",
    {
      doors: ["loadAddDialog"],
      why:
        "what the dialog Add somebody is handed: who may, through readAddGate, and the groups as the placing board says them, " +
        "through loadPlacingBoard; hands on the groups' ids and words, and whether the groups have gone out",
    },
  ],
  [
    "src/lib/courses/sendGroups/intake.ts",
    {
      doors: [],
      why:
        "Send groups on a run an intake names: which intake (intakeNamingRun, from every term) and the placing board's own facts " +
        "for the caller through loadPlacingBoard and its gate; hands Publish's plan the names of those not placed, who is held " +
        "back by uid, who is placed and has not answered their offer by uid, and the three things that stop the press, " +
        "nothing else of the term",
    },
  ],
  [
    "src/lib/applications/intakes/placing/warningsAgain.ts",
    {
      doors: ["askWarningsAgain"],
      why:
        "the placing board's warnings asked again at a press on the allocate route, through loadPlacingBoard and its gate; " +
        "hands on the warnings' kinds and words, or what they were worked out from, nothing else of the term",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/allocate/route.ts",
    {
      doors: [],
      why:
        "a press on an intake's run that says which warnings it was shown: asks them again through askWarningsAgain and the " +
        "placing reader's gate, with the intake's ids from intakeNamingRun; a press with no list reaches the terms only to ask whether an intake names the run",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/hold/route.ts",
    { doors: [], why: "Hold back for now and Stop holding back on an intake, through setHeldBack and the placing reader's gate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/weeks/route.ts",
    { doors: [], why: "the week in the placing board's panel, through loadPlacingCharts and the placing reader's gate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere/route.ts",
    { doors: [], why: "the ask about another campus on an intake, through askElsewhere and the placing reader's gate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/ask-elsewhere/test/route.ts",
    { doors: [], why: "a test of the ask about another campus to its sender, through prepareElsewhereTest and recordElsewhereTest" },
  ],
  [
    "src/lib/applications/intakes/placing/slotLoad.ts",
    { doors: ["loadStartSlot"], why: "who could come to a new group on an intake, through the placing reader's gate; hands on counts, names and words, nothing else of the term" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/slot/route.ts",
    { doors: [], why: "who could come to a new group on an intake, through loadStartSlot and the placing reader's gate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/start/route.ts",
    { doors: [], why: "Start the group on an intake, through loadHubProgrammeRun; a combined form's programme is refused before anything is written" },
  ],
  [
    "src/lib/applications/intakes/whenFree/read.ts",
    {
      doors: ["readPlacingWeeks"],
      why:
        "the placing reader: the weeks and campuses of the people holding a place on one intake, for an admin and the intake's " +
        "lead, through loadTermForHub and loadEverybodyOnIntake; a combined form is none. Hands on the intake's name and kind",
    },
  ],
  [
    "src/lib/applications/intakes/whenFree/view.ts",
    { doors: ["loadWhenFreeView"], why: "When people are free for one intake, worked out from the placing reader into counts and words" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/route.ts",
    { doors: [], why: "Ask N people on an intake, through the placing reader's own gate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/ask/test/route.ts",
    { doors: [], why: "a test of Ask N people's email to its sender, through prepareFreeAskTest and recordFreeAskTest" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/free/page.tsx",
    { doors: [], why: "When people are free's gate (the Groups tab's, then the placing reader's), for an intake alone" },
  ],
  [
    "src/lib/applications/intakes/stageEmail/read.ts",
    { doors: ["openStage", "readPeople"], why: "an intake's applicants in the five groups an email by stage is written to, read through the apply package's own context reader" },
  ],
  [
    "src/lib/applications/intakes/stageEmail/view.ts",
    { doors: ["readStageView"], why: "the five groups with their counts and the emails sent from an intake's Review tab, for its deciders" },
  ],
  [
    "src/lib/applications/intakes/stageEmail/press.ts",
    { doors: ["pressStageTest", "pressStageSend"], why: "an email by stage tested on its decider and sent, each in a transaction that asks again who may and who is in the group" },
  ],
  [
    "src/lib/applications/intakes/decide/read.ts",
    {
      doors: ["readReadyToSend", "readPreview", "readSentOffer"],
      why: "an intake's waiting decisions, holds and interviews for its deciders, and a sent place's email read back, read through loadWorld",
    },
  ],
  [
    "src/lib/applications/intakes/decide/store.ts",
    { doors: ["changeDecision"], why: "one decision on one application of an intake: choosing, holding, clearing" },
  ],
  [
    "src/lib/applications/intakes/decide/sendOne.ts",
    { doors: ["sendDecision", "deliverSentDecision"], why: "one decision's send in one transaction, and the email it goes with after the commit" },
  ],
  [
    "src/lib/applications/intakes/decide/sendAll.ts",
    { doors: ["sendAllReady"], why: "every tested waiting decision's send, one at a time" },
  ],
  [
    "src/lib/applications/intakes/decide/adminFirstMarkers.ts",
    {
      doors: ["markerOnApplication", "markersOnReadyToSend"],
      why: "whether an admin decides an application alone, for its lead or a reviewer, asked only of what readIntakeApplication or readReadyToSend lets the caller read; it hands on the admins to ask and the rows' account ids",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/review/applications/[uid]/marker/route.ts",
    { doors: [], why: "a lead's or a reviewer's request for the marker on one application, through markerOnApplication" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/marker/route.ts",
    { doors: [], why: "a lead's request for which Ready to send rows show the marker, through markersOnReadyToSend" },
  ],
  [
    "src/lib/applications/intakes/decide/places.ts",
    { doors: [], why: "one intake's number of places, places held and places answered coming; it hands on three numbers and nothing of the term" },
  ],
  // Where an intake stands, worked out for its head, its home and the Courses page.
  [
    "src/lib/applications/intakes/home/standing.ts",
    {
      doors: ["loadIntakeStanding"],
      why:
        "reads a per-course term as a term of its own kind (readTerm) for one intake's dates and switch, with its run, and hands " +
        "on the intake's view and where it stands; for an admin, the intake's lead or its reviewer, whom the caller has gated",
    },
  ],
  [
    "src/lib/applications/intakes/home/courses.ts",
    {
      doors: ["loadIntakeCards"],
      why:
        "the Courses page's cards for this term's intakes: the per-course terms through hubTermOf, each intake the reader has a role on " +
        "asked at the point of use, and its standing; it hands on cards, one an intake",
    },
  ],
  [
    "src/lib/applications/intakes/home/load.ts",
    {
      doors: ["loadIntakeHome"],
      why:
        "an intake's home: the list of everybody's gate first, then where the intake stands (loadIntakeStanding), and the run's records; " +
        "it hands on the home's view of the intake, and answers a combined form's programme as combined",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/home/page.tsx",
    { doors: [], why: "an intake's home, through loadIntakeHome: an admin and the intake's lead, a reviewer to Review, a combined form to its own address" },
  ],
  [
    "src/lib/applications/intakes/setUp/startFrom.ts",
    {
      doors: ["startIntakeFrom"],
      why:
        "an admin's press that fills an intake being set up in from its course's intake on an earlier term, through the intake's " +
        "own writer, asked of what that writer's transaction reads; it hands on the term's name and how many weeks it copied",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/set-up/page.tsx",
    { doors: [], why: "the guided page that starts an intake, through loadIntakeSetUp: an admin and the intake's lead, a reviewer turned away with the way to Review, a combined form to its own address" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/start-from/route.ts",
    { doors: [], why: "an admin's request to start an intake from its course's last intake, through startIntakeFrom" },
  ],
  [
    "src/lib/applications/intakes/setUp/load.ts",
    {
      doors: ["loadIntakeSetUp"],
      why:
        "one intake as its setting up shows it: the caller's role on the intake first, then its dates, places, weeks, lead and " +
        "reviewers, its email tests and its own questions; it hands on plain data, and answers a combined form's programme as combined",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/settings/page.tsx",
    { doors: [], why: "an intake's Settings, through loadIntakeSetUp: an admin and the intake's lead, a reviewer turned away with the way to Review, a combined form to its own address" },
  ],
  [
    "src/features/applications/intakeHome/IntakeFrame.tsx",
    { doors: [], why: "the head and tabs over an intake's pages, from where the intake stands; it hands on a drawing and nothing of the term" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/applications/[uid]/route.ts",
    { doors: [], why: "a decider's request for one application's decision, through changeDecision" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/preview/route.ts",
    { doors: [], why: "a decider's request for the email one waiting decision would send, through readPreview" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/ready/route.ts",
    { doors: [], why: "a decider's request for Ready to send, On hold and Interviews, through readReadyToSend" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send/route.ts",
    { doors: [], why: "a decider's request for one decision's send, through sendDecision" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/send-all/route.ts",
    { doors: [], why: "a decider's request for every tested waiting decision's send, through sendAllReady" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/route.ts",
    { doors: [], why: "a decider's request for the five groups of an intake's applicants and the emails sent to them, through readStageView" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/test/route.ts",
    { doors: [], why: "a decider's request for an email by stage as a test to its decider, through pressStageTest" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/stage-emails/send/route.ts",
    { doors: [], why: "a decider's request to send an email by stage, through pressStageSend" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/decide/test/route.ts",
    { doors: [], why: "a decider's request for an outcome email as a test to its decider, through prepareOutcomeTest and recordOutcomeTest" },
  ],
  [
    "src/lib/applications/intakes/apply/ownOutcome.ts",
    { doors: ["readOutcomeCard"], why: "what a person is told about their own application once something has been sent, and the state of the other intake a suggestion names, read live through loadApplyContext" },
  ],
  [
    "src/lib/applications/intakes/apply/replyStore.ts",
    { doors: ["recordIntakeReply"], why: "a person's answer to what they were sent, and the place it moves on the intake's run, addressed by the session's uid" },
  ],
  [
    "src/lib/applications/intakes/apply/groupAnswerStore.ts",
    { doors: ["recordGroupAnswer"], why: "a person accepting the group Send groups asked them to accept, on their own seat on the intake's run, addressed by the session's uid" },
  ],
  [
    "src/lib/applications/intakes/apply/groupAskStore.ts",
    {
      doors: ["recordGroupAsk", "loadGroupAskPage"],
      why: "a person's ask for a different group and the page it is asked from, on their own seat on the intake's run, addressed by the session's uid",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/route.ts",
    { doors: [], why: "a person's request to accept the group Send groups asked them to accept, through recordGroupAnswer" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/reply/route.ts",
    { doors: [], why: "a person's request to answer what they were sent about their own application to one intake, through recordIntakeReply" },
  ],
  [
    "src/lib/applications/intakes/confirmationRecord.ts",
    { doors: ["prepareConfirmationTest", "recordConfirmationTest"], why: "sending an intake's decider its confirmation email as a test, and recording it" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/route.ts",
    { doors: [], why: "a person's request to start or save their own application to one intake, through saveIntakeApplication" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/send/route.ts",
    { doors: [], why: "a person's request to send their own application to one intake, through sendIntakeApplication" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/ranking/route.ts",
    { doors: [], why: "a person's request to put their applications to a term in order, through saveRanking" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/access-requirements/route.ts",
    { doors: [], why: "a person's own access-requirements answer for a term, through loadApplyContext and saveOwnTermAccessRequirements" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/intake/confirmation-test/route.ts",
    { doors: [], why: "a decider's request to send themselves an intake's confirmation email as a test, through prepareConfirmationTest and recordConfirmationTest" },
  ],
  [
    "src/app/(public)/apply/[roundId]/[intakeId]/page.tsx",
    { doors: [], why: "the apply page for one course of a per-course term, through loadApplyContext and loadApplyPage" },
  ],
  [
    "src/app/(public)/applications/[roundId]/[intakeId]/page.tsx",
    { doors: [], why: "one application to a per-course term read back to its owner, through loadOwnApplicationPage" },
  ],
  [
    "src/app/(public)/applications/[roundId]/[intakeId]/different-group/page.tsx",
    { doors: [], why: "a person's own page for asking for a different group, through loadGroupAskPage" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/application/group/ask/route.ts",
    { doors: [], why: "a person's ask for a different group, through recordGroupAsk" },
  ],
  [
    "src/app/(public)/applications/[roundId]/[intakeId]/free/page.tsx",
    { doors: [], why: "a person's own page about whether their week and campuses are still right, for a place on one course of a per-course term, through loadFreeConfirmPage" },
  ],
  [
    "src/app/(public)/applications/page.tsx",
    { doors: [], why: "the list of a person's applications: Autumn's as it was, and a line for each to a course of a per-course term, through listOwnIntakeApplications" },
  ],
  [
    "src/app/(app)/dashboard/page.tsx",
    { doors: [], why: "the dashboard's Your applications card, which names a person's per-course applications beside Autumn's, through listOwnIntakeApplications" },
  ],
  [
    "src/lib/applications/repo.ts",
    { doors: ["loadTermForHub"], why: "loadTermForHub, the hub's loader for a term of either kind" },
  ],
  [
    "src/lib/applications/editor/load.ts",
    {
      doors: ["loadHubProgrammeForStaff", "loadHubFormForStaff"],
      why:
        "the head of the course hub's tabbed pages, for a programme on a combined form or an intake, and the " +
        "term of either kind for a programme's own address, which forwards to the caller's first tab",
    },
  ],
  [
    "src/lib/applications/handover/peopleInGroups.ts",
    { doors: ["loadPeopleInGroups"], why: "the Groups tab's load, for a term of either kind" },
  ],
  [
    "src/lib/applications/intakes/everybody/load.ts",
    {
      doors: ["loadEverybodyOnIntake"],
      why:
        "everybody on one course in a term, for an admin and the course's lead, for a term of either kind: an intake's own " +
        "applications and run, or a combined form's People tab model, and who leads the run through readRunLead to hold a session given to somebody to its bar; hands on the list, never the term",
    },
  ],
  [
    "src/lib/applications/handover/programmeRun.ts",
    { doors: ["loadHubProgrammeRun"], why: "the Weeks tab's load, for a term of either kind; loadProgrammeRun reads the combined form alone" },
  ],
  [
    "src/lib/applications/handover/run.ts",
    {
      doors: ["listTermsForHub"],
      why: "every term of either kind, for which programme names a run; the writer's rule 5 asks it in its transaction",
    },
  ],
  [
    "src/lib/applications/handover/load.ts",
    {
      doors: [],
      why: "the run picker marks a run another term's programme names as taken, as the writer refuses it; hands back the note only",
    },
  ],
  [
    "src/lib/applications/lifecycle/openForm.ts",
    { doors: [], why: "runTakesPeopleFromForm shuts the run an intake names; answers yes or no only" },
  ],
  [
    "src/lib/courses/programmeLead.ts",
    {
      doors: ["readNamingProgramme", "programmeLedBy", "readRunLead", "readRunLeads", "readSigningLead"],
      why:
        "who leads a run is the lead of the programme that names it, on either kind of term; it hands its " +
        "callers the term's and the programme's ids, the programme's kind and short name, and the lead (or every lead, readRunLeads), so " +
        "every caller is listed with what it does with them for an intake",
    },
  ],
  [
    "src/lib/courses/weekPlanEdit/facts.ts",
    {
      doors: ["namingOf"],
      why:
        "the week plan's check reads the term that names the run through hubTermOf, and namingOf hands the " +
        "naming on to the plan's change and its view",
    },
  ],
  // The callers of the doors above that read who leads a run, each with what it
  // does with an intake's term: most only ask whether the caller leads, or who
  // does, or the programme's name or kind; a few fall closed through loadForm.
  [
    "src/lib/courses/olderEditor/naming.ts",
    { doors: ["namingProgrammeOf"], why: "readNamingProgramme once per render for the older run editor's pages, which use the naming's ids for links into the programme's hub" },
  ],
  [
    "src/lib/courses/packsAndCases/readers.ts",
    { doors: ["drawGate", "openDrawGroup"], why: "the draw's gate admits the lead of the programme or intake naming the group's run, and hands their ids on as leadOf, which two pages read for a link to the hub's Groups tab" },
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/edit/[weekId]/page.tsx",
    { doors: [], why: "for an admin, a link from a group's week to the same week on the programme's Weeks page in the hub, built from the naming's ids; for an intake that is the intake's own week page, which serves an intake" },
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/page.tsx",
    {
      doors: [],
      why:
        "readRunLead for who leads the run: who to ask about an archived group, and the lead named in the lines saying who " +
        "reads the group's notes and a facilitator's own work, which an intake's lead reads as a programme's does; nothing of the term is read",
    },
  ],
  [
    "src/app/(app)/learn/[runId]/group/[groupId]/question/page.tsx",
    { doors: [], why: "readRunLead for the lead named in the lines saying who reads reflections with names and a facilitator's own work, which an intake's lead reads as a programme's does; nothing of the term is read" },
  ],
  [
    "src/app/(app)/learn/[runId]/weeks/[n]/page.tsx",
    { doors: [], why: "readRunLead for the lead named in the line saying who reads the notes a group shares, which an intake's lead reads on its Attendance tab as a programme's does; nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/overview/route.ts",
    { doors: [], why: "readRunLead, on a run no combined form's programme names, for the lead a week page names where it says who reads somebody's work, which an intake's lead reads as a programme's does; nothing of the term is read" },
  ],
  [
    "src/features/courses/guide/pageGate.ts",
    { doors: [], why: "readRunLeads for every lead Start here names where it says who reads somebody's reflections, which an intake's leads read as a programme's lead does; nothing of the term is read" },
  ],
  [
    "src/lib/courses/seeItAs/run.ts",
    { doors: [], why: "readRunLeads, on a run no combined form's programme names, for every lead See it as names where it says who reads somebody's work, as the member's own pages do; nothing of the term is read" },
  ],
  [
    "src/lib/courses/seeItAs/gate.ts",
    { doors: [], why: "programmeLedBy, the week editor's own question, for whether the person asking leads the programme or intake that names the run and so may see its pages as somebody else; the term's ids are not handed on" },
  ],
  [
    "src/lib/courses/placeNoGroup/door.ts",
    {
      doors: [],
      why:
        "the door for somebody with a place and no group yet: every term (listTermsForHub) for the intake of a per-course term " +
        "that names the run, its course for the run's standing, and the person's own application on it by address; for the " +
        "list of a person's courses, the runs the intakes of per-course terms name, asked only when the person's own " +
        "per-course applications, seats or rows point at one; hands on the intake's two ids, its kind and short name, and " +
        "nothing else of the term",
    },
  ],
  [
    "src/lib/courses/courseOwnPages/gate.ts",
    {
      doors: [],
      why:
        "the course's own pages' gate: every term (listTermsForHub) for the intakes of per-course terms the caller leads while they " +
        "stand, each the one programme naming its run; reads those runs (and the groups of each that is of the asked course) for " +
        "whether one is of this course and not over (programmeIsOver); hands on the intake's two ids and its run's id, nothing else of the term",
    },
  ],
  [
    "src/features/courses/weekEditor/courseDetails/open.ts",
    {
      doors: [],
      why:
        "Course details in the editor: courseOwnPagesGate for who may open it, then intakeNamingRun for whether an intake names the run " +
        "(the page opens only for one) and its two ids, used for nothing but the address of that intake's Weeks tab; for anybody but an " +
        "admin, every term (listTermsForHub) through intakesLedBy for whether that intake is one they lead, answering only yes or no; " +
        "readNamingProgramme for where a run no intake names keeps its course; nothing else of the term is read or handed on",
    },
  ],
  [
    "src/lib/courses/intakeLead.ts",
    { doors: [], why: "whether the caller leads the intake of a per-course term that names the run, from every term (listTermsForHub); hands on the intake's two ids only" },
  ],
  [
    "src/lib/courses/weekEdit/startFrom.ts",
    {
      doors: [],
      why:
        "Start from another term's gate: every term (listTermsForHub) for whether an intake of a per-course term names the run " +
        "(an admin) or the caller leads it (intakeLedBy, handed the terms read); hands on the term's label alone, for the dialog's " +
        "line, and nothing else of the term",
    },
  ],
  [
    "src/app/(app)/learn/[runId]/leave/page.tsx",
    {
      doors: [],
      why:
        "readRunLead for the first name of who reads a leaver's reason, where runProgrammeOf (combined forms alone) finds " +
        "no programme: for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/room/route.ts",
    { doors: [], why: "a group's room, for an intake as for a programme (loadHubProgrammeRun); whether the programme naming the run is an incubator; who is told is read from the run" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/when-free/remind/route.ts",
    { doors: [], why: "loads the programme through loadProgrammeRun and the form through loadForm, both of which answer none for an intake, so it falls closed before it asks who leads the run" },
  ],
  [
    "src/app/api/courses/[courseId]/templates/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/archive/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/remove/route.ts",
    {
      doors: [],
      why:
        "programmeLedBy as a gate on the run it is asked about (an intake's lead is admitted to ask, as a programme's lead is on " +
        "theirs), and intakeOfRun (intakeNamingRun, from every term) for whether an intake names the group's run: a yes or no, nothing else of the term",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/push/route.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/attendance/route.ts",
    { doors: [], why: "readRunLead for the first name of who leads the run, which the register's GET tells the readers of the notes on lines of an intake's register (who else reads them): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/ratings/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/remind/route.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/rooms-email/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/change/route.ts",
    { doors: [], why: "a gate on the group's run, and whether its programme is an incubator: an intake's lead is admitted on their intake's run, and an intake answers its kind from its own entry" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/session/regular/route.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/weeks/[weekId]/blocks/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/weeks/[weekId]/fork/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/apply-template/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/enrolments/[uid]/remove/route.ts",
    {
      doors: [],
      why:
        "the programme's short name for the words of a take-off, and whether it is an intake (namingOfRun), which adds an " +
        "intake's question and press; for an admin's flag on an intake, what it is about (courseForFlag) and the lead's " +
        "first name (readRunLead); the row's own form is loaded by the row's fromForm through loadForm, never by the " +
        "naming, and answers null for an intake",
    },
  ],
  [
    "src/lib/courses/takeOff/intake.ts",
    {
      doors: ["namingOfRun", "courseForFlag"],
      why:
        "taking somebody off an intake's course: which programme names the run, from every term of either kind " +
        "(listTermsForHub), and whether its term is a per-course one; and for an admin's flag the intake's name, its " +
        "term's name and ids and the per-course terms' first and last days (readEveryTerm, listTermIntakes), as the " +
        "flags' choices route reads them; it hands on ids, names, a yes or no and days, and writes nothing of a term",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/facilitators/asking/route.ts",
    { doors: [], why: "hands the naming's ids to the facilitators' model, which reads a term of either kind, so an intake's run is read for its lead and admins" },
  ],
  [
    "src/app/api/courses/runs/[runId]/normalise-weeks/route.ts",
    { doors: [], why: "readNamingProgramme as a yes or no: a run a programme or an intake names is the hub's to plan, and the older tidy stands aside for both; nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/reflections/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/status/route.ts",
    { doors: [], why: "readNamingProgramme as a yes or no, whether a programme names the run: an intake's run counts as named, as a programme's does, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/week-plan/route.ts",
    { doors: [], why: "a gate on the run, then namingOf hands the naming to the week plan's change, which reads the term through hubTermOf, so an intake's plan is changed as a programme's is" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/blocks/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/mode/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/owner/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/ready/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/settings/route.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/app/api/courses/runs/[runId]/weeks/[weekId]/tell/route.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/applications/handover/runProgramme.ts",
    { doors: [], why: "finds the programme on the combined forms alone (listForms), so an intake's run has no programme here, and asks readRunLead only of a naming a combined form gave" },
  ],
  [
    "src/lib/applications/handover/teamsTell.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/applications/handover/whyOffered.ts",
    { doors: [], why: "loads the term by the naming's roundId through loadForm, which answers null for a per-course term, so for an intake's run it falls closed" },
  ],
  [
    "src/lib/courses/allocationPublish.ts",
    { doors: [], why: "who signs the facilitators' email, the programme's short name and whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/coursework/door.ts",
    {
      doors: ["openCourseworkDoor"],
      why:
        "the coursework door for a term of either kind, through loadHubProgrammeRun: who holds a place is the combined " +
        "form's after decision day, or an intake's places held, sent or given by its run alone (hubPlacesOn); readRunLeads for every lead's " +
        "uid among the run's staff, whose names are scrubbed. Hands on the programme's name, its run and its holders",
    },
  ],
  [
    "src/lib/courses/excused/ask.ts",
    { doors: [], why: "stores the naming term's and programme's ids on the request it writes, for the Requests page to link to the programme's hub by; for an intake that is the intake's hub page" },
  ],
  [
    "src/lib/courses/excused/page.ts",
    { doors: [], why: "listTermsForHub for the short name a request's row and its page show, from the programme or intake that names the run, else the course's title; admins alone read the page, and nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/facilitatorAsks/act.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/facilitatorAsks/load.ts",
    {
      doors: ["loadFacilitatorsModel"],
      why:
        "the Facilitators view's model, through hubAskContext, for a programme on a combined form or an intake: " +
        "for an intake its groups, their facilitators and the run's asks, nobody listed as having offered, and the " +
        "people an admin may make the case to left unread; readRunLead for who signs an ask",
    },
  ],
  [
    "src/lib/courses/facilitatorGuide/access.ts",
    { doors: [], why: "programmeLedBy as a gate, whether the caller leads a programme or an intake naming a run of the course; nothing of the term is read" },
  ],
  [
    "src/lib/courses/facilitatorGuide/weekRows.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/fillInBoxes/access.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/groupArchive/read.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/groupPage/load.ts",
    { doors: [], why: "the programme's short name, whether it is an incubator and who leads it, which an intake answers from its own entry and its own lead; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/moveRequest/ask.ts",
    { doors: [], why: "stores the naming term's and programme's ids on the request it writes, for the Requests page to link to the programme's hub by; for an intake that is the intake's hub page; read once before its transaction (readCourse) and handed to the facts" },
  ],
  [
    "src/lib/courses/moveRequest/decider.ts",
    {
      doors: [],
      why:
        "who decides a member's request to change group for good: an admin, or on a run an intake names (intakeNamingRun) that intake's lead, " +
        "held to programmeLedBy and compared with the intake's two ids; hands on a yes or a no, nothing of the term",
    },
  ],
  [
    "src/lib/courses/moveRequest/facts.ts",
    {
      doors: [],
      why:
        "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; " +
        "on a run an intake names (intakeNamingRun) it reads that intake's settings by the two ids for its people in a group, so a full group " +
        "means what it means on the placing board, and hands on only each group's count and size; or the same read handed in by a caller that " +
        "made it before (readCourse)",
    },
  ],
  [
    "src/lib/courses/moveRequest/own.ts",
    { doors: [], why: "a person's own page and card to change group for good: the course's kind and naming programme read once (readCourse) and handed to the facts; a kind not known offers nothing (the card) or one sentence (the page); hands nothing of the term on" },
  ],
  [
    "src/lib/courses/moveRequest/page.ts",
    {
      doors: [],
      why:
        "listTermsForHub for the short name a request's row and its page show, from the programme or intake that names the run, else the course's title; " +
        "whoever decides the request reads the page (an admin, or on a run an intake names its lead: decider.ts), and nothing addresses the term by its id",
    },
  ],
  [
    "src/lib/courses/programmeOverview.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/registerCorrection/column.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/registerCover/runsThings.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/registerEnding.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/registerRemind.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/registerTaskPeople.ts",
    { doors: [], why: "readRunLeads for everybody who leads the run, each given the register's card: for an intake's run its lead and co-leads, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/requests/decide.ts",
    { doors: [], why: "stores the naming term's and programme's ids on the request it writes, for the Requests page to link to the programme's hub by; for an intake that is the intake's hub page" },
  ],
  [
    "src/lib/courses/requests/home.ts",
    { doors: [], why: "programmeLedBy as a gate, whether the caller leads the run a request is about; nothing of the term is read" },
  ],
  [
    "src/lib/courses/requests/load.ts",
    {
      doors: [],
      why:
        "listTermsForHub for the runs a programme or an intake names, each held to programmeLedBy, so an intake's lead lists " +
        "their own intake's requests and nobody else's; the row's name is the programme's or intake's short name; each " +
        "request's link to the hub is built from the ids stored on the request, which for an intake are the intake's",
    },
  ],
  [
    "src/lib/courses/runStaffing.ts",
    { doors: [], why: "hands its callers leadOf, the ids of the programme or intake the caller leads, which every caller tests for presence or compares with a row's fromForm; a file that reads the ids out of a leadOf is held to this list below" },
  ],
  [
    "src/lib/courses/sessionChange/roomWrite.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/sessionChange/view.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/sessionReports/context.ts",
    { doors: [], why: "readRunLead for who leads the run (who signs, who is told, who is given the task): for an intake's run that is the intake's lead, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/staffMove/plan.ts",
    {
      doors: [],
      why:
        "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; " +
        "the move's facts carry the intake's two ids from intakeNamingRun (MoveFacts.intake), handed only to size.ts to read the placing board; " +
        "nothing else addresses the term by its id",
    },
  ],
  [
    "src/lib/courses/staffMove/size.ts",
    {
      doors: [],
      why:
        "a move for good on an intake's run (the People tab's, or an approved request) and an appointment by hand there ask the placing " +
        "board's size warning, through loadPlacingBoard and askWarningsAgain behind the board's own gate, with the intake's ids intakeNamingRun " +
        "gave; hands on each group's count and size as the board counts it, the board's sentence for a group at or over its size, or what it " +
        "was worked out from, nothing else of the term",
    },
  ],
  [
    "src/lib/courses/termRoomsEmail/send.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/updates/readers.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/visit/plan.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry, or the same read handed in by a press that made it before its transaction (readCourse); nothing addresses the term by its id" },
  ],
  // The People tab, a person's page, moving them, a one-week visit, the week
  // they joined their group and the notes about them, opened to an intake:
  // who is on it is the list of everybody on the course's answer, never the
  // combined form's. When they're free stays the combined form's alone.
  [
    "src/lib/applications/people/hubLoad.ts",
    {
      doors: ["loadHubProgrammePeople", "loadHubPeopleTab"],
      why:
        "the People tab's load for a term of either kind: a combined form through the tab's own loadProgrammePeople, " +
        "an intake from the list of everybody on the course (loadEverybodyOnIntake), drawn in the tab's shape and, for " +
        "the redesigned list, as one row a person (loadHubPeopleTab); hands on the rows, the list and the list of " +
        "everybody it was worked out from, never the term",
    },
  ],
  [
    "src/lib/applications/people/roleChoices.ts",
    {
      doors: ["loadRoleChoices"],
      why:
        "what giving a role needs on an intake person's page: who may, through Add somebody's readAddGate, and who leads " +
        "and reviews the intake; hands on uids, the leads' names, the course's and term's names, never the term",
    },
  ],
  [
    "src/lib/courses/personPage/panelLoad.ts",
    {
      doors: ["loadPersonPanel"],
      why:
        "one person's panel on an intake, from what the People tab already read and, for somebody with a page, " +
        "loadTeamPersonPage and its gate; hands on the panel's view, never the term",
    },
  ],
  [
    "src/lib/courses/personPage/load.ts",
    {
      doors: ["loadTeamPersonPage"],
      why:
        "a person's page for the team, gated by loadHubProgrammeRun and the People tab's loadHubProgrammePeople; for an " +
        "intake it reads nothing of the combined form (no application line, no week, no Claude or Pangram), the run's " +
        "records as for a programme, and for its lead and an admin the reason somebody gave when their place ended " +
        "(their seat, or their own application's reply); hands on the page's view",
    },
  ],
  [
    "src/lib/memberNotes/programme.ts",
    {
      doors: ["openProgrammeNotes"],
      why:
        "the notes door, gated by loadHubProgrammeRun; for an intake, holding a place is the list of everybody on the " +
        "course's answer (hubPlacesOn) beside facilitating a live group of the run; hands on the door, never the term",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people/page.tsx",
    { doors: [], why: "the People tab, for an intake as for a programme, with no column for when they're free on an intake" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/page.tsx",
    { doors: [], why: "one person's page, for an intake as for a programme, through loadTeamPersonPage, which says what is not read for one" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move/page.tsx",
    { doors: [], why: "moving one person for good: on an intake only somebody holding a place there, then the run's own plan, as for a programme" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/visit/page.tsx",
    { doors: [], why: "a one-week visit for one person: on an intake only somebody holding a place there, then the run's own plan, as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/move/route.ts",
    { doors: [], why: "the move's press and preview: on an intake only somebody holding a place there, then the run's own save, as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/visit/route.ts",
    { doors: [], why: "a visit's press, preview and calling off: on an intake only somebody holding a place there, then the run's own save" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/joined-week/route.ts",
    { doors: [], why: "the week somebody joined their group, an admin's: on an intake only somebody holding a place there, then the run's seat" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/spoken-to/route.ts",
    { doors: [], why: "Mark as spoken to and Undo on an intake: loadHubProgrammeRun, then the notes' own gate on the run it names; refuses a combined form's programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/reports/[reportId]/follow-up/route.ts",
    { doors: [], why: "Done on a hand asked for on an intake: loadHubProgrammeRun, then the notes' own gate on the run it names; refuses a combined form's programme" },
  ],
  [
    "src/lib/courses/personPage/fromFacilitators.ts",
    { doors: [], why: "the card From facilitators on an intake person's page: programmeLedBy, through forLeadOrAdmin, on the run the page already read; nothing of the term is read or handed on" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/notes/route.ts",
    { doors: [], why: "the notes about one person, through openProgrammeNotes, for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/people/[uid]/notes/[noteId]/route.ts",
    { doors: [], why: "one note about one person, through openProgrammeNotes, for an intake as for a programme" },
  ],
  [
    "src/lib/courses/visitRequest/ask.ts",
    { doors: [], why: "stores the naming term's and programme's ids on the request it writes, for the Requests page to link to the programme's hub by; for an intake that is the intake's hub page; read once before its transaction (readCourse, handed in by the route) and handed to the facts" },
  ],
  [
    "src/lib/courses/visitRequest/page.ts",
    { doors: [], why: "listTermsForHub for the short name a request's row and its page show, from the programme or intake that names the run, else the course's title; admins alone read the page, and nothing addresses the term by its id" },
  ],
  [
    "src/lib/courses/weekEdit/gate.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/features/courses/weekEditor/open.ts",
    {
      doors: [],
      why:
        "the week editor's page: weekEditGate for who may open it, then intakeNamingRun for whether an intake names the run (the editor opens " +
        "only for one) and its two ids, used for nothing but the address of that intake's Weeks tab; readNamingProgramme for where a run no " +
        "intake names keeps its weeks' page; nothing else of the term is read or handed on",
    },
  ],
  [
    "src/features/courses/weekEditor/coursePage/open.ts",
    {
      doors: [],
      why:
        "a course page in the editor: intakeLedBy for who may open it, then intakeNamingRun for whether an intake names the run (the page opens " +
        "only for one) and its two ids, used for nothing but the address of that intake's Weeks tab; readNamingProgramme for where a run no " +
        "intake names keeps its course pages; nothing else of the term is read or handed on",
    },
  ],
  [
    "src/lib/courses/weeksTab/load.ts",
    { doors: [], why: "readRunLeads for every lead of the run, each a week's owner to choose from: for an intake's run its lead and co-leads, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/courses/whosComing.ts",
    { doors: [], why: "loads the term by the naming's roundId through loadForm, which answers null for a per-course term, so for an intake's run it falls closed" },
  ],
  [
    "src/lib/courses/writtenAnswers/access.ts",
    { doors: [], why: "programmeLedBy as a gate on the run it is asked about: an intake's lead is admitted on their own intake's run as a programme's lead is on theirs, and nothing of the term is read" },
  ],
  [
    "src/lib/ratings/view.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/scheduler/jobs/registerReminders.ts",
    { doors: [], why: "the lead who is given the register task, and the task's link to the programme's hub by the naming's ids; for an intake that hub page still says there is no programme here" },
  ],
  [
    "src/lib/scheduler/jobs/weekReminders.ts",
    { doors: [], why: "readNamingProgramme for the programme's short name or whether it is an incubator, which an intake answers from its own entry; nothing addresses the term by its id" },
  ],
  [
    "src/lib/surveys/checkIns/answerView.ts",
    { doors: [], why: "readRunLeads for every lead the check-in's box names as reading totals: for an intake's run its lead and co-leads, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/lib/surveys/checkIns/programme.ts",
    {
      doors: ["checkInProgrammeOf"],
      why:
        "loads the term by the naming's roundId through loadTermForHub, a term of either kind, for the name, the kind and the ids a " +
        "check-in is opened with: an intake's run opens one as a programme's does, keyed by the term's id and the intake's; " +
        "nothing else of the term is read or handed on",
    },
  ],
  [
    "src/lib/surveys/checkIns/open.ts",
    { doors: [], why: "checkInProgrammeOf for the name a check-in carries and the term's and intake's ids its audience is keyed by, for an intake's run as for a programme's; nothing else of the term is read or handed on" },
  ],
  [
    "src/lib/surveys/checkIns/facilitatorView.ts",
    { doors: [], why: "checkInProgrammeOf asked only for whether it can be read, so the register's card offers nothing when it cannot; nothing of the term is read or handed on" },
  ],
  [
    "src/lib/surveys/create.ts",
    {
      doors: [],
      why:
        "New survey's list reads every term of either kind (listTermsForHub) and a survey is made through loadTermForHub, so an " +
        "intake's surveys are made as a programme's, keyed by the term's id and the intake's; whether anybody holds a place on " +
        "an intake is the hub's one answer, handed in by the admin's page or route; hands on each choice's names and what blocks " +
        "it, never the term",
    },
  ],
  [
    "src/lib/surveys/audience.ts",
    {
      doors: [],
      why:
        "who a survey is for, the term read through loadTermForHub: a combined form's place holders as before, an intake's by " +
        "the hub's one answer, handed in for the admin reading; its read carries the term beside the holders, and its " +
        "two callers (sending and the survey hub) use the holders alone",
    },
  ],
  [
    "src/lib/surveys/hub/load.ts",
    {
      doors: [],
      why:
        "every term of either kind (listTermsForHub) names the survey cards, an intake's under its term; the term the tab opens on " +
        "is chosen from the combined forms alone; hands on labels and counts, never the term",
    },
  ],
  [
    "src/lib/scheduler/jobs/surveyCheckInWeeks.ts",
    { doors: [], why: "every term of either kind (listTermsForHub) for the runs a programme or intake names, so an intake's weeks of check-ins are fixed as a programme's; only the naming's ids are used" },
  ],
  [
    "src/lib/surveys/courseTerm.ts",
    {
      doors: [],
      why:
        "reads a survey's own term through loadTermForHub only to ask whether it is a per-course term; " +
        "hands on a yes or a no, never the term",
    },
  ],
  [
    "src/app/api/courses/runs/[runId]/looked-at/route.ts",
    {
      doors: [],
      why:
        "the Feedback tab's beacon: the intake that names the run (intakeNamingRun), then the tab's own gate through " +
        "loadHubProgrammeRun, a term of either kind; a combined form's run is named by no intake, so it is answered 404 " +
        "once the terms show no intake names it; writes the caller's own record of the view looked at, nothing of the term",
    },
  ],
  [
    "src/lib/surveys/feedbackTab/course.ts",
    {
      doors: [],
      why:
        "The whole course on an intake's Feedback tab, once openFeedbackTab has answered: the surveys whose audience names " +
        "the term and the intake, the ratings on the run, anonymous feedback naming it for an admin, and the count of places " +
        "given back through loadEverybodyOnIntake, its own gate; hands on words and counts, never the term",
    },
  ],
  [
    "src/lib/surveys/feedbackTab/frame.ts",
    {
      doors: ["openFeedbackTab"],
      why:
        "an intake's Feedback tab's gate: loadHubProgrammeRun, a term of either kind, then an intake alone (a combined form's " +
        "programme is answered `combined`, and its page draws no programme here); the run's check-ins whose audience names the " +
        "term and the intake, and its reports; hands on the run's id and what the tab reads of it, never the term",
    },
  ],
  [
    "src/lib/surveys/courseLeaving.ts",
    {
      doors: [],
      why:
        "reads the term through loadTermForHub to make and open a per-course term's intake's own leaving survey, from the " +
        "intake's name, kind and course record; a combined form's programme is left alone; hands on what it did, never the term",
    },
  ],
  [
    "src/lib/surveys/personFacts.ts",
    { doors: [], why: "readRunLeads for every lead the survey's box names as reading totals, each left out of the facilitators: for an intake's run its lead and co-leads, held to the same bar, and nothing of the term is read" },
  ],
  [
    "src/app/(app)/admin/courses/[courseId]/runs/[runId]/layout.tsx",
    { doors: [], why: "a link from the older run editor's head to the programme's Overview in the hub, by namingProgrammeOf; for an intake that page still says there is no programme here" },
  ],
  [
    "src/app/(app)/admin/courses/[courseId]/runs/[runId]/page.tsx",
    { doors: [], why: "the programme's name and where its group pages are in the hub, by namingProgrammeOf; for an intake those pages still say there is no programme here" },
  ],
  [
    "src/app/(app)/admin/courses/[courseId]/runs/[runId]/weeks/[weekId]/page.tsx",
    { doors: [], why: "a link from a week in the older editor to the same week on the programme's Weeks page, by namingProgrammeOf; for an intake that is the intake's own week page, which serves an intake" },
  ],
  [
    "src/lib/courses/weekPlanEdit/view.ts",
    { doors: [], why: "hands namingOf's naming to readDone, which reads the term through hubTermOf, and reads the course log by the term's id, which holds nothing for a per-course term" },
  ],
  [
    "src/app/(app)/learn/draw/[groupId]/page.tsx",
    { doors: [], why: "for an intake's lead, a link to the intake's Groups tab built from the draw gate's leadOf; that tab serves an intake" },
  ],
  [
    "src/app/(app)/learn/pairs/[groupId]/page.tsx",
    { doors: [], why: "for an intake's lead, a link to the intake's Groups tab built from the draw gate's leadOf; that tab serves an intake" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/draw/route.ts",
    { doors: [], why: "openDrawGroup as the draw's gate: its leadOf is tested for presence and its ids are never read" },
  ],
  [
    "src/app/api/courses/groups/[groupId]/pairs/route.ts",
    { doors: [], why: "openDrawGroup as the pairs' gate: its leadOf is tested for presence and its ids are never read" },
  ],
  [
    "src/features/courses/register/HandOutRowLoader.tsx",
    { doors: [], why: "drawGate for one row of a register's hand-out: its leadOf is tested for presence and its ids are never read" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/layout.tsx",
    { doors: [], why: "the head of the hub's tabbed pages: a programme's as ever, and an intake's own head and tabs through intakeFrame" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/page.tsx",
    { doors: [], why: "People in groups for a programme, and an intake's placing board (loadPlacingBoard) for an intake" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/page.tsx",
    { doors: [], why: "the Weeks tab, for an intake as for a programme" },
  ],
  // A week's own pages, moved onto loadHubProgrammeRun as the tab was. The
  // week's review, its notes and its explainers are not here: they open
  // through the coursework door, which reads who holds a place from the
  // combined form's applications and decisions, and still answers nothing for
  // an intake.
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/page.tsx",
    { doors: [], why: "one week's page, for an intake as for a programme: the run the intake names, read and written through the run's own routes, and, for an admin, the course's facilitator guide, which every run of the course shares" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/history/page.tsx",
    { doors: [], why: "a week's history, for an intake as for a programme: the saves of the week on the run the intake names" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/preview/page.tsx",
    { doors: [], why: "the old Preview as a fellow address, for an intake as for a programme: it opens See it as on the week of the run the intake names, reading nobody's answers" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/copy/page.tsx",
    { doors: [], why: "Copy weeks from the course, for an intake as for a programme: the copy lands on the run the intake names alone" },
  ],
  // The groups pages and routes, moved onto loadHubProgrammeRun as the week
  // pages were, with what they hand on. Times, Publish, Pitches and Circles
  // are not here: Times and Publish need who holds a place on an intake, and
  // asking somebody to facilitate (askContext) needs the people to ask.
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/page.tsx",
    { doors: [], why: "a programme's own address, for an intake as for a programme: an admin and the lead to an intake's home or a programme's Overview, a reviewer to Review on an intake and to Applications on a combined form" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/sessions/page.tsx",
    { doors: [], why: "All groups, for an intake as for a programme: the run's groups, and for an intake Times' own Add a group, worked out from the run's own groups" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/groups/facilitators/page.tsx",
    { doors: [], why: "the Facilitators view's gate, for an intake as for a programme; the view reads its model through the run's asking route" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/page.tsx",
    { doors: [], why: "one group's page, for an intake as for a programme: the group of the run the intake names, read and changed through the group's own routes" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/register/page.tsx",
    { doors: [], why: "one group's register, for an intake as for a programme: the register's own gate, then the group's people as the run holds them" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/report/page.tsx",
    { doors: [], why: "one session's report, for an intake as for a programme: the report of a session of a group on the run the intake names" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/week/page.tsx",
    { doors: [], why: "a group's week through openLeadDoor, for an intake as for a programme: everything after the door is read by the run and the group" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/question/page.tsx",
    { doors: [], why: "one question across a group through openLeadDoor, for an intake as for a programme; readRunLead names an intake's lead under a facilitator's own work, which runProgrammeOf cannot" },
  ],
  [
    "src/lib/courses/facilitatorWeek/leadDoor.ts",
    { doors: ["openLeadDoor"], why: "the lead's door to a group's week and one question across it, through loadHubProgrammeRun: a programme on a combined form or an intake" },
  ],
  [
    "src/lib/courses/facilitatorAsks/context.ts",
    { doors: ["hubAskContext"], why: "the Facilitators view's gate and context for a term of either kind; askContext beside it, which every ask goes through, reads the combined form alone" },
  ],
  [
    "src/lib/courses/getReady/read.ts",
    { doors: [], why: "Publish's readiness and Overview's Get ready read the form through loadForm first and answer null for a per-course term, so the facilitators' model is asked for a combined form's programme alone" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/route.ts",
    { doors: [], why: "Add a group, for an intake as for a programme, as soon as its run is there; the group is added to the run the intake names" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/places/route.ts",
    { doors: [], why: "a group's places, for an intake as for a programme, counted on the run the intake names" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/name/route.ts",
    { doors: [], why: "a group's name, for an intake as for a programme, on a group of the run the intake names" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups/[groupId]/campus/route.ts",
    { doors: [], why: "a group's campus, for an intake as for a programme, on a group of the run the intake names" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/groups-go-out/route.ts",
    { doors: [], why: "the day groups go out, for an intake as for a programme, written on the run the intake names; it emails nobody" },
  ],
  // The coursework door and everything that opens through it, moved onto
  // loadHubProgrammeRun: the Coursework tab, a person's coursework, a week's
  // review, its notes and Schedule an explainer, and their routes. Who holds a
  // place on an intake is the hub's one answer (hubPlacesOn).
  [
    "src/lib/courses/coursework/load.ts",
    {
      doors: ["openCoursework", "loadPersonCoursework"],
      why:
        "the Coursework tab's gate and one person's coursework, for a term of either kind through loadHubProgrammeRun: " +
        "who holds a place by the term's own kind (listPlaceHolders on a combined form, hubPlacesOn for an intake); " +
        "hands on the term, the run and its holders",
    },
  ],
  [
    "src/lib/courses/coursework/tabLoad.ts",
    {
      doors: ["loadCourseworkTab"],
      why: "the Coursework tab, behind openCoursework, for an intake as for a programme; readRunLead for an intake's lead's first name, which runProgrammeOf reads from combined forms alone",
    },
  ],
  [
    "src/lib/courses/coursework/bestAnswers.ts",
    { doors: ["loadBestAnswers", "askBestAnswers"], why: "Claude's best answers to a week, an admin's alone, through openCourseworkDoor: an intake's places held, sent or given by its run alone, read on its run" },
  ],
  [
    "src/lib/courses/coursework/pangram.ts",
    {
      doors: ["loadPersonPangram", "checkPersonPangram", "pangramWeekPlan"],
      why: "Pangram on coursework, an admin's alone, through openCourseworkDoor: an intake's places held, sent or given by its run alone, read on its run",
    },
  ],
  [
    "src/lib/courses/weekReview/door.ts",
    { doors: ["openWeekReview"], why: "a week's review door, an admin's alone, through openCourseworkDoor; the week and its groups are the intake's run's" },
  ],
  [
    "src/lib/courses/weekReview/store.ts",
    { doors: ["loadWeekReview", "askWeekReview"], why: "a week's review, read and asked of Claude, behind openWeekReview: for an intake, its run's week and its places held, sent or given by its run alone" },
  ],
  [
    "src/lib/courses/weekReview/followUp.ts",
    { doors: ["askFollowUp"], why: "a follow-up from a week's review behind openWeekReview: the person holds a place sent on the intake, and their group's facilitators on its run are emailed" },
  ],
  [
    "src/lib/courses/explainers/schedule.ts",
    {
      doors: ["loadExplainerForm", "scheduleExplainer", "cancelExplainer"],
      why: "Schedule an explainer behind openWeekReview, and Cancel through loadHubProgrammeRun: the sessions of the intake's run's groups, and an explainer on that run alone",
    },
  ],
  [
    "src/lib/courses/weekNotes/door.ts",
    { doors: ["openWeekNotes"], why: "a week's notes door through openCourseworkDoor; the week and its groups are the intake's run's" },
  ],
  [
    "src/lib/courses/weekNotes/store.ts",
    {
      doors: ["loadWeekNotes", "draftWeekNote", "saveWeekNote", "discardWeekNote"],
      why:
        "a week's notes behind openWeekNotes: for an intake, its run's drafts and notes about its places sent and still " +
        "held. Who offered to facilitate is read through loadForm, which answers null for an intake, whose application asks nobody",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/coursework/page.tsx",
    { doors: [], why: "the Coursework tab, for an intake as for a programme: rows from the intake's places held, sent or given by its run alone, panels an admin's alone" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/page.tsx",
    { doors: [], why: "one person's coursework, for an intake as for a programme; an intake's lead is drawn the column of notes, through the notes route that serves either kind" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/review/page.tsx",
    { doors: [], why: "a week's review, an admin's alone, for an intake as for a programme: the intake's lead is told it is for admins" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/review/explainer/page.tsx",
    { doors: [], why: "Schedule an explainer, an admin's alone, for an intake as for a programme: the sessions of the intake's run's groups" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/weeks/[weekId]/notes/page.tsx",
    { doors: [], why: "a week's notes about people, for an intake as for a programme: an admin's drafts, and the lead's saved notes kept for leads from the intake's run" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/best-answers/route.ts",
    { doors: [], why: "Claude's best answers, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/pangram/route.ts",
    { doors: [], why: "who a week's Pangram check would send, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/coursework/[uid]/pangram/route.ts",
    { doors: [], why: "Pangram on one person's coursework, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/review/route.ts",
    { doors: [], why: "Review with Claude, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/review/follow-up/route.ts",
    { doors: [], why: "a follow-up from a week's review, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/explainers/route.ts",
    { doors: [], why: "scheduling an explainer, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/explainers/[explainerId]/route.ts",
    { doors: [], why: "cancelling an explainer, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/draft/route.ts",
    { doors: [], why: "Claude's draft of an end-of-week note, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/[uid]/save/route.ts",
    { doors: [], why: "saving an end-of-week note, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/weeks/[weekId]/notes/[uid]/route.ts",
    { doors: [], why: "discarding an end-of-week draft, an admin's alone (canRunTerm first), for an intake as for a programme" },
  ],
  // The Attendance tab and its two routes, moved onto loadHubProgrammeRun.
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/attendance/page.tsx",
    {
      doors: [],
      why:
        "the Attendance tab, for an intake as for a programme: the intake's run's registers; readRunLead for an intake's " +
        "lead's first name, and loadEverybodyOnIntake for whose names open their page (its participants)",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/attendance/export/route.ts",
    { doors: [], why: "the Attendance tab's CSV, for an intake as for a programme: the intake's run's registers, logged against that run" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/registers/remind/route.ts",
    { doors: [], why: "reminding one group's facilitators about a register, for an intake as for a programme: a group of the intake's run" },
  ],
  // The Messages tab, moved onto loadHubProgrammeRun: everything under its
  // gate is the run's own (its groups, its told places, its updates).
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/messages/page.tsx",
    { doors: [], why: "the Messages tab, for an intake as for a programme: the updates on the run the intake names, and the composer's counts of that run's told places and facilitators" },
  ],
  // The Surveys tab's views that read the run's own records or the surveys
  // whose audience names the intake, and the tab's own address, which sends an
  // intake on to the first of them. Check-ins is not here: a week of check-ins
  // shows only once the scheduler's job has fixed it, and that job reads the
  // combined forms alone.
  // An intake's Feedback tab, in the place of a combined form's Surveys, through its own gate (openFeedbackTab).
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/page.tsx",
    { doors: [], why: "an intake's Feedback tab, From participants: its check-ins a week at a time once fixed, with the lead's floors, never a name; a combined form's programme is drawn as no programme here" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/facilitators/page.tsx",
    { doors: [], why: "an intake's Feedback tab, From facilitators: the session reports on the run the intake names, a week at a time; a combined form's programme is drawn as no programme here" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/feedback/course/page.tsx",
    { doors: [], why: "an intake's Feedback tab, The whole course: the surveys before and after, the readings' ratings, anonymous feedback for admins and the leaving survey's answers, the lead's without names, from the first as on the survey's own results page; a combined form's programme is drawn as no programme here" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/page.tsx",
    { doors: [], why: "the Surveys tab's own address: for an intake, after the gate, it forwards the lead and admins to its Feedback tab, and reads nothing of the intake's surveys, check-ins or reports" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/before/page.tsx",
    { doors: [], why: "the Surveys tab's Before view, for a programme: the surveys whose audience names the term and the intake, totals and comments, never a name; for an intake, after the gate, it forwards the lead and admins to the Feedback tab's The whole course and reads nothing of its surveys" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/end/page.tsx",
    { doors: [], why: "the Surveys tab's End view, for a programme: the surveys whose audience names the term and the intake, and the sources people rated on the intake's run; for an intake, after the gate, it forwards the lead and admins to the Feedback tab's The whole course and reads nothing of its surveys" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/follow-ups/page.tsx",
    { doors: [], why: "the Surveys tab's Follow-ups view, for a programme: the follow-ups whose audience names the term and the intake; for an intake, after the gate, it forwards the lead and admins to the Feedback tab's The whole course and reads nothing of its surveys" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/[surveyId]/page.tsx",
    { doors: [], why: "one survey's results, for an intake as for a programme: only a survey whose audience names the term and the intake, never a name" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/surveys/reports/page.tsx",
    { doors: [], why: "the session reports, for an intake as for a programme: the reports on the run the intake names" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/ratings/page.tsx",
    { doors: [], why: "Ratings, for an intake as for a programme: the ratings on the run the intake names, its groups and their people" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/anonymous-feedback/page.tsx",
    { doors: [], why: "the anonymous form's answers, for an intake as for a programme: the form and answers whose ids are the term's and the intake's" },
  ],
  [
    "src/lib/applications/intakes/placing/suggest.ts",
    {
      doors: ["readSuggestedGroups", "placeSuggestedGroups"],
      why:
        "Suggest groups for one intake, through the placing reader's gate, worked out into the dialog's counts, names and words; " +
        "Use these groups makes and places through startGroup and the allocate route with the caller's session",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/placing/suggest/route.ts",
    { doors: [], why: "Suggest groups on an intake, through readSuggestedGroups and placeSuggestedGroups and the placing reader's gate" },
  ],
  [
    "src/lib/courses/facilitatorNotes/reader.ts",
    { doors: [], why: "programmeLedBy as the gate of the reader of facilitators' notes on the run it is asked about: an intake's lead is admitted on their own intake's run, and nothing of the term is read" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/route.ts",
    { doors: [], why: "a press of Add a facilitator on an intake's Groups tab, through readAddGate, addFacilitatorByHand and its email" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/add/test/route.ts",
    { doors: [], why: "a test of the email to somebody added as a facilitator, to its sender, through readAddGate, prepareFacilitatorTest and recordFacilitatorTest" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/availability/route.ts",
    { doors: [], why: "Ask for their availability, through readAddGate and askForAvailability; answers the line that says it went" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/find/route.ts",
    { doors: [], why: "finding an account in Add a facilitator, through readAddGate; answers each person found's uid, name, initials, first name and one line" },
  ],
  [
    "src/lib/applications/intakes/byHand/facilitatorTest.ts",
    { doors: ["prepareFacilitatorTest", "recordFacilitatorTest"], why: "who may send the email to somebody added as a facilitator as a test on an intake, and recording it" },
  ],
  [
    "src/lib/courses/facilitating/add.ts",
    {
      doors: ["addFacilitatorByHand"],
      why: "adding somebody as a facilitator by hand on an intake: the add reads the term again in its transaction to ask who may and whether it takes writes; hands on a first name, the run and the course's name",
    },
  ],
  [
    "src/lib/courses/facilitating/noGroupCards.ts",
    {
      doors: [],
      why:
        "readRunLeads for every lead who stands, named in the training's line on a Home card for a course somebody facilitates with no group yet, " +
        "as the page that asks somebody to facilitate names its lead; the term and intake are taken from the person's own standing, never read",
    },
  ],
  [
    "src/lib/courses/facilitating/formStore.ts",
    {
      doors: ["mayEditFacilitatorForm", "loadFacilitatorFormCard", "saveFacilitatorForm", "startFacilitatorFormFrom"],
      why: "an intake's form for applying to facilitate, through normalisePerCourseTerm: hands on whether the caller may set it up, and the form as the Settings card draws it (its questions, closing day, lock and address), never the term",
    },
  ],
  [
    "src/lib/courses/facilitating/applicationStore.ts",
    {
      doors: ["saveFacilitatorDraft", "sendFacilitatorApplication"],
      why: "the person's own application to facilitate an intake, through normalisePerCourseTerm: hands on only whether the record was made and when it was sent, never the term",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form/route.ts",
    { doors: [], why: "the card Applying to facilitate, through mayEditFacilitatorForm, loadFacilitatorFormCard and saveFacilitatorForm; answers the form as the card draws it" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/form/start-from/route.ts",
    { doors: [], why: "Start from an earlier term's questions, through mayEditFacilitatorForm and startFacilitatorFormFrom; answers the form and whether a question was cut" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/route.ts",
    { doors: [], why: "a person's own draft of an application to facilitate, through saveFacilitatorDraft; answers whether the record was made and when it saved" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/send/route.ts",
    { doors: [], why: "sending a person's own application to facilitate, through sendFacilitatorApplication; answers when it was sent" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/intakes/[intakeId]/facilitate/answer/route.ts",
    { doors: [], why: "a person's own answer to an offer to co-facilitate, through answerCoFacilitatorOffer; answers which answer it recorded and its sentence" },
  ],
  [
    "src/lib/courses/facilitating/coFacilitatorAnswer.ts",
    {
      doors: ["answerCoFacilitatorOffer"],
      why:
        "the answer to an offer to co-facilitate, through normalisePerCourseTerm inside its transaction: whether the intake is still on the " +
        "term and still names the offer's run, else closed; hands on only the answer it recorded and the course's name, never the term",
    },
  ],
  [
    "src/lib/courses/facilitating/applyPage.ts",
    {
      doors: ["loadFacilitatePage"],
      why:
        "the page a person applies to facilitate on, read by the session's uid: the course's name, term and crest, its form's questions as fields and the person's own draft; " +
        "for an open offer to co-facilitate, only whether it can still be answered, from their own record and seat",
    },
  ],
  [
    "src/app/(public)/applications/[roundId]/[intakeId]/facilitate/page.tsx",
    { doors: [], why: "the page a person applies to facilitate on, through loadFacilitatePage; hands its client part fields, never a document" },
  ],
  [
    "src/lib/courses/fourChoices/intake.ts",
    {
      doors: ["intakeOfRunIn", "readIntakeOfRun", "readCourseKind", "readCourseKindOfGroup", "readCourse", "readCourseOfGroup"],
      why:
        "whether a run is an intake's course, from every term of either kind (listTermsForHub) and the naming term's own kind; " +
        "hands on the intake's two ids and the naming programme, and reads the intake's settings for where its sessions are held; " +
        "when the terms cannot be read, readCourseKind asks whether a combined form names the run (runNamingIfKnown) and hands on only that, or not known; " +
        "readCourseKindOfGroup reads a group's run by the group's address and hands on that run's id and readCourseKind's answer; " +
        "readCourse and readCourseOfGroup hand on the same answer with the naming programme the same read found (from the combined forms alone when the terms could not be read) " +
        "and whether the combined forms were unread too, for a press that stores the programme's ids and asks whether to email",
    },
  ],
  [
    "src/app/api/courses/groups/[groupId]/excused/route.ts",
    { doors: [], why: "a press to be excused: the course's kind read once through the group (readCourseOfGroup), which refuses somebody whose own place is on an intake's course and is handed to the ask; hands nothing of the term on" },
  ],
  [
    "src/app/api/courses/runs/[runId]/requests/visit/route.ts",
    { doors: [], why: "a press to go to another session: the course's kind read once for the run (readCourse), which refuses somebody whose own place is on an intake's course and is handed to the ask; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/fourChoices/load.ts",
    { doors: [], why: "a participant's session card on an intake's course: where the intake's sessions are held and its lead's first name (readRunLead); hands on neither the term nor the ids" },
  ],
  [
    "src/lib/courses/cantMakeIt/seat.ts",
    { doors: [], why: "Can't make it: whether the run is an intake's course, which opens it to everybody named in the group and tells the group's facilitators, read once before its transaction (readCourseKindOfGroup); hands nothing of the term on" },
  ],
  [
    "src/lib/courses/fourChoices/swap.ts",
    { doors: [], why: "a participant's swap to another session on an intake's course: the course's kind and naming read once before its transaction (readCourse), which refuses when the kind cannot be known and is handed to both reads of the visit facts; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/joiningOnline/seat.ts",
    { doors: [], why: "joining online: whether the run is an intake's course that meets in person, which refuses it, read for a press once before its transaction (readCourseKindOfGroup); hands nothing of the term on" },
  ],
  [
    "src/lib/courses/visit/reading.ts",
    { doors: [], why: "who reads a visitor's work: on an intake's course the host's facilitators read none of it; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/coursework/readingLoad.ts",
    { doors: [], why: "the host's door to a visitor's week: shut on an intake's course; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/visit/card.ts",
    { doors: [], why: "who of the host may read each visit week of the caller's work: nobody on an intake's course; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/coursework/gridLoad.ts",
    {
      doors: ["loadCourseworkGrid", "loadWorkToRead"],
      why:
        "an intake's Coursework grid, behind a gate openCoursework has already answered, and Home's work to read, which asks " +
        "openCoursework itself and answers nothing for a combined form's programme: the run the intake names, its holders by the hub's one answer",
    },
  ],
  [
    "src/lib/courses/askAgain/lead.ts",
    {
      doors: [],
      why: "the one place the person's card and the ask's email for a piece asked for again name the course's leads, asking readRunLeads, in who can see it; it hands on their first names, and to the one server caller their ids, never the term",
    },
  ],
  [
    "src/lib/courses/sessionsTab/load.ts",
    {
      doors: ["loadSessionsTab"],
      why:
        "an intake's Sessions tab: loadHubProgrammeRun's gate (an admin and the intake's lead), then the run the intake names, read " +
        "once (readRunRecords); a combined form's programme is answered as combined, and nothing of its run is read",
    },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/sessions/page.tsx",
    {
      doors: [],
      why:
        "an intake's Sessions tab: loadSessionsTab for the gate and the tab, then readRunLeads for every lead's first name on " +
        "the notes' lines, as the Attendance tab reads them; a combined form's programme is forwarded to its Attendance tab",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/route.ts",
    { doors: [], why: "a press of Invite and email {Name} on an intake's Facilitators view, through readAddGate and inviteToFacilitate" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/remind/route.ts",
    { doors: [], why: "a reminder of an invitation to facilitate, through readAddGate and remindInvitation; answers the line that says it went" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/invite/test/route.ts",
    { doors: [], why: "a test of the invitation to facilitate, to its sender, through readAddGate, prepareInvitationTest and recordInvitationTest" },
  ],
  [
    "src/lib/applications/intakes/byHand/invitationTest.ts",
    { doors: ["prepareInvitationTest", "recordInvitationTest"], why: "who may send the invitation to facilitate as a test on an intake, and recording it" },
  ],
  [
    "src/app/(app)/learn/facilitate/invited/[inviteId]/page.tsx",
    { doors: [], why: "the page an invitation to facilitate opens, for the person invited alone, through loadInvitationPage" },
  ],
  [
    "src/lib/courses/facilitating/invitationPage.ts",
    { doors: ["loadInvitationPage"], why: "the page an invitation to facilitate opens, for the person invited alone: the course's name, term and week 1 through loadApplyContext" },
  ],
  [
    "src/lib/courses/facilitating/invitationAnswer.ts",
    {
      doors: [],
      why:
        "the yes to an invitation to facilitate, through normalisePerCourseTerm inside its transaction: whether the intake is still on the " +
        "term and still names the invitation's run, else closed; hands on only the answer it recorded, never the term",
    },
  ],
  [
    "src/lib/courses/teamAsk/course.ts",
    {
      doors: [],
      why:
        "the course a message to the team sent from an asked-again card is about: runNamedByIntake decides it is an intake's course " +
        "(a combined form's asks for nothing again, so has no card), programmeLedBy admits that course's standing lead to that one " +
        "message, and the leads' first names come through askAgain/lead.ts for the form; it hands on a yes or no and the run, never the term",
    },
  ],
  [
    "src/lib/courses/teamAsk/ask.ts",
    {
      doors: [],
      why:
        "the send of a message to the team: for a message that kept its course (aboutRunId), after the commit, readRunLeads reads every " +
        "standing lead of that course to be sent the admins' own email under their own switch; it hands on their account ids to the " +
        "admins' send alone, never the term, and a failed read hands on none",
    },
  ],
  [
    "src/lib/applications/intakes/decide/facilitatorDecisionTest.ts",
    { doors: ["prepareDecisionTest", "recordDecisionTest"], why: "who may send an email of a decision on an application to facilitate as a test on an intake, and recording it" },
  ],
  [
    "src/lib/courses/facilitating/applicationRead.ts",
    {
      doors: ["gateOfTerm", "readFacilitatorGate", "readFacilitatorApplicationForStaff"],
      why:
        "the one staff reader of an application to facilitate, through normalisePerCourseTerm: hands on the intake's entry, its run and the caller's role " +
        "on it to the decision's writer and the routes, and to a page only fields of one sent application, never the term",
    },
  ],
  [
    "src/lib/courses/facilitating/applicationDecide.ts",
    { doors: [], why: "deciding an application to facilitate: asks who may again of the term its transaction reads (gateOfTerm); hands on only the decision and a sentence" },
  ],
  [
    "src/lib/courses/facilitating/coFacilitatorPutBack.ts",
    {
      doors: [],
      why: "putting a co-facilitator back and the list it is pressed on, through readFacilitatorGate and gateOfTerm; hands on only names, whether the email is tested, and a sentence",
    },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/co-facilitators/[uid]/put-back/route.ts",
    { doors: [], why: "putting a co-facilitator back, through readFacilitatorGate and putBackCoFacilitator; answers whether the email went and a sentence" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/route.ts",
    { doors: [], why: "one sent application to facilitate for an intake's staff, through readFacilitatorApplicationForStaff; answers its fields, never the term" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/decide/route.ts",
    { doors: [], why: "deciding an application to facilitate, through readFacilitatorGate and decideFacilitatorApplication; answers the decision and what the email did" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/test/route.ts",
    { doors: [], why: "a test of a decision's email, through readFacilitatorGate, prepareDecisionTest and recordDecisionTest; answers where it went" },
  ],
  [
    "src/app/api/admissions/forms/[roundId]/programmes/[programmeId]/facilitators/applications/[uid]/resend/route.ts",
    { doors: [], why: "a decision's email sent again, through readFacilitatorGate and sendDecisionEmailAgain; answers what the email did and a sentence" },
  ],
  [
    "src/app/(app)/admin/admissions/forms/[roundId]/programmes/[programmeId]/(tabs)/people/facilitate/[uid]/page.tsx",
    { doors: [], why: "one application to facilitate under an intake's tabs, through readFacilitatorGate and readFacilitatorApplicationForStaff; hands its client part fields" },
  ],
  [
    "src/lib/courses/nextSession/answers.ts",
    { doors: [], why: "the session card's answers: whether the run is an intake's course, read once (readCourse) and handed to the answers that ask it, which the card chooses its buttons by and which says to accept a group first; a kind not known answers nothing but one sentence; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/visitRequest/own.ts",
    { doors: [], why: "the card's request to go to another session and its page: the course's kind and naming programme as the card read them, else read once here (readCourse), handed to the visit's facts and, for the page, to its Why lines; a kind not known offers nothing; hands nothing of the term on" },
  ],
  [
    "src/features/courses/fourChoices/pageData.ts",
    { doors: [], why: "a participant's pages for the four choices: whether the run is an intake's course, else the page is today's or sends them home; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/seeItAs/home.ts",
    { doors: [], why: "See it as's course home: whether the run is an intake's course and where its sessions are held, for the four choices drawn for nobody; hands nothing of the term on" },
  ],
  [
    "src/lib/courses/feedback/send.ts",
    {
      doors: [],
      why: "readNamingProgramme for the course's short name in the feedback email's subject, only for a run no combined form names (an intake's); a combined form's programme is read as ever, and nothing of the term is handed on",
    },
  ],
]);

/**
 * The doors that hand on WHO LEADS A RUN and which programme or intake names
 * it, never the term itself. A file that loads a round only through the
 * combined form's own code may still call one of these, once it is listed
 * above with what it does with an intake's ids: most only ask whether the
 * caller leads, or who does, or the programme's name or kind.
 */
const LEAD_DOORS = [
  "readNamingProgramme",
  "programmeLedBy",
  "readRunLead",
  "readRunLeads",
  "readSigningLead",
  "namingOf",
  "namingProgrammeOf",
  "drawGate",
  "openDrawGroup",
];

/** Every door: the roots and every door a reader exports. */
const PER_COURSE_DOORS = [
  ...new Set([...PER_COURSE_ROOTS, ...[...PER_COURSE_READERS.values()].flatMap((entry) => entry.doors)]),
];

/** How many times a file calls `name`, not counting where it defines it. */
function callsOf(bare, name) {
  return countOf(bare, new RegExp(String.raw`\b${name}\s*\(`)) - countOf(bare, new RegExp(String.raw`\bfunction\s+${name}\s*\(`));
}

/** The doors a file calls. */
function doorsCalledIn(bare) {
  return PER_COURSE_DOORS.filter((name) => callsOf(bare, name) > 0);
}

/** The source file behind an entry of either registry. */
function fileOfSurface(key) {
  const file = key.endsWith("/layout.tsx") ? join(APP, key.slice(1)) : null;
  if (file) return file;
  for (const name of ["route.ts", "page.tsx"]) {
    const path = join(APP, key.slice(1), name);
    if (existsSync(path)) return path;
  }
  return null;
}

describe("what every file that can address a round does with a per-course term", () => {
  const entries = [
    ...Object.entries(ROUND_SURFACES).map(([key, entry]) => [key, entry, fileOfSurface(key)]),
    ...[...ROUND_READERS].map(([file, entry]) => [file, entry, join(REPO_ROOT, ...file.split("/"))]),
  ];

  test("every claim is one this file knows, made by a kind that may make it, with its reason where one is owed", () => {
    for (const [key, entry] of entries) {
      assert.ok(Object.hasOwn(PER_COURSE_CLAIMS, entry.perCourse ?? ""), `${key}: \`${entry.perCourse}\` is not a claim about a per-course term`);
      assert.ok(CLAIMS_BY_KIND[entry.kind]?.includes(entry.perCourse), `${key}: a \`${entry.kind}\` entry may not claim \`${entry.perCourse}\``);
      if (SAYS_WHY.has(entry.perCourse)) {
        assert.ok(
          typeof entry.perCourseWhy === "string" && entry.perCourseWhy.length >= 40,
          `${key}: claims \`${entry.perCourse}\` and does not say what it does with a per-course term`,
        );
      }
    }
  });

  for (const [key, entry, file] of entries) {
    test(`${key} does what it says with a per-course term`, () => {
      assert.ok(file && existsSync(file), `${key}: its file could not be found`);
      const { bare, scope } = read(file);
      const asked = countOf(bare, ASKS_PER_COURSE) - countOf(bare, /\bfunction\s+isPerCourseTerm\s*\(/);
      assert.equal(
        asked,
        entry.asksPerCourse ?? 0,
        "It does not ask isPerCourseTerm the number of times its entry says (`asksPerCourse`). A place that " +
          "reads rounds and stopped asking is a place that now treats a per-course term as something else.",
      );
      if (asked > 0 && countOf(bare, /\bfunction\s+isPerCourseTerm\s*\(/) === 0) {
        assert.equal(
          scope.imports.get("isPerCourseTerm") === NORMALISE_MODULE ||
            rel(join(dirname(file), scope.imports.get("isPerCourseTerm") ?? "")) === NORMALISE_FILE,
          true,
          "it asks a question of its own instead of the contract's isPerCourseTerm",
        );
      }
      const doors = doorsCalledIn(bare);
      if (entry.perCourse === "serves") {
        assert.ok(doors.length > 0 || asked > 0, "it says it serves a per-course term and calls no door to one");
      } else if (entry.perCourse !== "defines") {
        assert.deepEqual(
          doors.filter((door) => !LEAD_DOORS.includes(door)),
          [],
          `it says \`${entry.perCourse}\` and calls a door to a per-course term`,
        );
        if (doors.length > 0) {
          assert.ok(
            PER_COURSE_READERS.has(rel(file)),
            `it says \`${entry.perCourse}\` and asks who leads a run (${doors.join(", ")}) without saying what it does with an intake's ids`,
          );
        }
      }
      if (entry.perCourse === "defines") {
        assert.match(bare, /\bexport\s+function\s+isPerCourseTerm\s*\(/);
      }
      // Older code asks the per-course question beside every form question it asks.
      if (entry.kind === "skips" || entry.kind === "refuses") {
        assert.equal(asked, entry.asks, "it asks isApplicationForm more times than it asks isPerCourseTerm");
      }
      if (entry.kind === "older" && entry.page?.fence === "asks") {
        assert.ok(asked > 0, "the older page asks whether the round is a form and not whether it is a per-course term");
      }
    });
  }
});

describe("the ways to a per-course term", () => {
  const callers = sourceFiles(SRC)
    .map((file) => [rel(file), file])
    .filter(([, file]) => doorsCalledIn(stripSource(readFileSync(file, "utf8"))).length > 0)
    .map(([path]) => path)
    .sort();

  test("every file that calls a door is listed, and every entry still calls one", () => {
    assert.ok(callers.length >= 10, `only ${callers.length} files call a door: the scan has stopped reading`);
    assert.deepEqual(
      callers.filter((file) => !PER_COURSE_READERS.has(file)),
      [],
      "These read a per-course term, or reach one through a door, and are not in PER_COURSE_READERS. Say " +
        "what each does with one, and name the doors it hands on, before it is pointed at one.",
    );
    assert.deepEqual(
      [...PER_COURSE_READERS.keys()].filter((file) => !callers.includes(file)),
      [],
      "PER_COURSE_READERS lists a file that calls no door any more. Delete the entry.",
    );
  });

  test("every file that reads the ids out of a lead's programme is listed", () => {
    const readers = sourceFiles(SRC)
      .filter((file) => /\bleadOf\??\.(?:roundId|programmeId)\b/.test(codeOf(file)))
      .map(rel)
      .sort();
    assert.ok(readers.length >= 1, "no file reads a leadOf's ids: the scan has stopped reading");
    assert.deepEqual(
      readers.filter((file) => !PER_COURSE_READERS.has(file)),
      [],
      "These read the term's or the programme's id out of a leadOf, which runStaffingOf and the draw's gate " +
        "hand on, and are not in PER_COURSE_READERS. Say what each does with an intake's ids.",
    );
  });

  test("every door a file says it hands on is one it exports, with its reason", () => {
    for (const [file, entry] of PER_COURSE_READERS) {
      assert.ok(entry.why.length >= 40, `${file}: a reason is missing or too short to be one`);
      const { bare } = read(join(REPO_ROOT, ...file.split("/")));
      for (const door of entry.doors) {
        assert.match(
          bare,
          new RegExp(String.raw`export\s+(?:(?:async\s+)?function\s+${door}\s*\(|const\s+${door}\s*=)`),
          `${file} does not export ${door}`,
        );
      }
    }
    for (const root of PER_COURSE_ROOTS) {
      assert.ok(
        [...PER_COURSE_READERS.values()].some((entry) => entry.doors.includes(root)),
        `${root} is a root nobody exports`,
      );
    }
  });

  test("the combined form's own loader is no door, so everything written for the form stays shut", () => {
    for (const name of ["loadForm", "loadFormForStaff", "loadProgrammeForStaff", "loadProgrammeRun", "listForms", "readForms"]) {
      assert.ok(!PER_COURSE_DOORS.includes(name), `${name} is listed as a door to a per-course term`);
    }
    const repo = read(join(SRC, "lib", "applications", "repo.ts"));
    const loadForm = repo.scope.locals.get("loadForm")?.text ?? "";
    assert.match(loadForm, /!isApplicationForm\s*\(\s*snap\.data\s*\(\s*\)\s*\)/, "loadForm no longer asks whether the round is a combined form");
    assert.deepEqual(doorsCalledIn(loadForm), [], "loadForm reaches a per-course term");
  });
});

describe("the older code's own lines about a per-course term", () => {
  const bodyOf = (file, name) => {
    const reading = read(join(REPO_ROOT, ...file.split("/")));
    const span = reading.scope.locals.get(name);
    assert.ok(span, `${file} no longer defines ${name}`);
    return span.text;
  };

  test("loadRound refuses one in its own words, after the same two not-found answers and the form's", () => {
    const body = bodyOf(SHARED_LOADERS.loadRound.file, "loadRound");
    const form = at(body, ASKS);
    const perCourse = at(body, ASKS_PER_COURSE);
    assert.ok(at(body, "round.archived") < perCourse && form < perCourse && perCourse < Infinity, "the order is: is it there, is it public, is it a form, is it a term");
    assert.match(
      body.slice(perCourse),
      /^isPerCourseTerm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*\{\s*throw new ApplyError\s*\(\s*MADE_ON_EACH_COURSE\s*,\s*APPLICATION_FORM_REFUSAL_STATUS\s*\)/,
    );
    assert.ok(perCourse < at(body, /\breturn\s+round\b/));
  });

  test("loadAppointmentRound answers null for one before it reads it as a round", () => {
    const body = bodyOf(SHARED_LOADERS.loadAppointmentRound.file, "loadAppointmentRound");
    assert.match(body, /if\s*\(\s*isPerCourseTerm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*return null/);
    assert.ok(at(body, ASKS_PER_COURSE) < at(body, /\bnormalizeAdmissionRound\s*\(/));
  });

  test("the status loader answers one as a round that is not there, before it reads it or its stages", () => {
    const bundle = bodyOf(STATUS_LOADER.file, "loadRoundBundle");
    assert.match(bundle, /if\s*\(\s*isPerCourseTerm\s*\(\s*snap\.data\s*\(\s*\)\s*\)\s*\)\s*return null\s*;/);
    assert.ok(at(bundle, ASKS_PER_COURSE) < at(bundle, /\bnormalizeAdmissionRound\s*\(/));
    assert.ok(at(bundle, ASKS_PER_COURSE) < at(bundle, "STAGES_SUBCOLLECTION"));
  });

  test("the apply page's older loader stops at one before it reads stages or an application", () => {
    const body = read(join(APP, "(public)", "apply", "[roundId]", "page.tsx")).scope.locals.get("loadRound")?.text ?? "";
    assert.match(body, /if\s*\(\s*isPerCourseTerm\s*\(\s*roundSnap\.data\s*\(\s*\)\s*\)\s*\)\s*return null\s*;/);
    const asks = at(body, ASKS_PER_COURSE);
    assert.ok(asks < at(body, "STAGES_SUBCOLLECTION") && asks < at(body, "admissionApplicationId("));
  });

  test("the older round page shows the notice for one only to somebody who may see the round, with no way on", () => {
    const reading = read(join(APP, "(app)", "admin", "admissions", "[roundId]", "page.tsx"));
    const body = reading.scope.locals.get("applicationFormHere")?.text ?? "";
    const asks = at(body, ASKS_PER_COURSE);
    assert.ok(asks < Infinity && asks < at(body, ASKS), "the page asks whether the round is a form before it asks whether it is a term");
    assert.match(body, /if\s*\(\s*!canSeeRound\s*\(\s*user\s*,\s*term\s*\)\s*\)\s*return null/);
    assert.match(body, /canOpen:\s*false,\s*perCourse:\s*true/);
    assert.match(reading.bare, /perCourse=\{form\.perCourse === true\}/);
    const notice = read(join(SRC, "features", "admissions", "ApplicationFormStaffNotice.tsx"));
    assert.ok(importsFrom(notice.scope, "NOT_EDITED_HERE_AS_A_TERM", FENCE_MODULE));
    assert.match(notice.bare, /\{\s*perCourse\s*\?\s*NOT_EDITED_HERE_AS_A_TERM\s*:\s*EDITED_IN_THE_APPLICATION_FORM\s*\}/);
  });

  test("the applicant's sentence about one is spoken where the form's is, and nowhere else", () => {
    const speakers = sourceFiles(SRC)
      .filter((file) => /\bMADE_ON_EACH_COURSE\b/.test(codeOf(file)))
      .map(rel)
      .sort();
    assert.deepEqual(speakers, ["src/lib/admissions/applyContext.ts", "src/lib/admissions/formFence.ts"]);
  });
});

/** A per-course term: the same round document, carrying the one field that says so, and its intakes. */
function perCourseTermDoc(overrides = {}) {
  return roundDoc({
    label: "Spring 2027",
    slug: "spring-2027",
    formVersion: 3,
    startsOn: "2027-01-25",
    endsOn: "2027-03-26",
    sharedLockedAt: null,
    programmeIds: ["agi-strategy-sp27"],
    programmes: {
      "agi-strategy-sp27": {
        kind: "fellowship",
        name: "AGI Strategy Fellowship",
        shortName: "AGI Strategy",
        leadUid: "lead-1",
        reviewerUids: ["reviewer-1"],
        runId: "agi-strategy-spring-2027__run00002",
        courseId: "agi-strategy-fellowship__c0urse01",
        applications: "open",
        joinMode: "form",
      },
    },
    questionSetIds: [],
    reviewerUids: ["lead-1", "reviewer-1"],
    ...overrides,
  });
}

const TERM_ID = "spring-2027__t3rm0001";

describe("the refusal, for a per-course term", () => {
  test("one is refused, in its own words for whoever is reading", () => {
    const staff = fence.refuseApplicationForm(perCourseTermDoc());
    assert.deepEqual([staff.status, staff.body], [409, { error: fence.NOT_EDITED_HERE_AS_A_TERM }]);
    const applicant = fence.refuseApplicationForm(perCourseTermDoc(), "applicant");
    assert.deepEqual([applicant.status, applicant.body], [409, { error: fence.MADE_ON_EACH_COURSE }]);
  });

  test("the two sentences, which use no word an applicant never reads and carry no dash", async () => {
    assert.equal(
      fence.NOT_EDITED_HERE_AS_A_TERM,
      "This round is a term whose courses each take their own applications, so it is not edited here.",
    );
    assert.equal(fence.MADE_ON_EACH_COURSE, "Applications for this term are made on each course's own page.");
    const { WORDS_APPLICANTS_NEVER_SEE } = await loadTs("lib/applications/words.ts");
    for (const sentence of [fence.NOT_EDITED_HERE_AS_A_TERM, fence.MADE_ON_EACH_COURSE]) {
      for (const word of WORDS_APPLICANTS_NEVER_SEE) assert.ok(!sentence.toLowerCase().includes(word));
      assert.ok(!/[–—]/.test(sentence));
    }
  });
});

describe("every older handler, called with a per-course term", () => {
  for (const entry of OLDER_HANDLERS) {
    const name = `${entry.key} ${entry.method}`;
    const sentence = () => (entry.reader === "applicant" ? fence.MADE_ON_EACH_COURSE : fence.NOT_EDITED_HERE_AS_A_TERM);

    test(`${name} refuses an open per-course term, writes nothing and sends nothing`, async () => {
      const seed = { [`admissionRounds/${TERM_ID}`]: perCourseTermDoc() };
      const db = stage({ user: entry.user, seed });
      const response = await call(entry, TERM_ID);
      assert.deepEqual([response.status, response.body], [409, { error: sentence() }]);
      assert.deepEqual(db.writes, [], "a refused request wrote something");
      assert.deepEqual(globalThis.__fence.sends, [], "a refused request sent something");
      assert.deepEqual(db.read(`admissionRounds/${TERM_ID}`), seed[`admissionRounds/${TERM_ID}`]);
    });

    if (entry.draftIsHidden) {
      test(`${name} reads a per-course term nobody has opened as a round that is not there`, async () => {
        for (const hidden of [{ status: "draft" }, { archived: true }]) {
          const db = stage({ user: entry.user, seed: { [`admissionRounds/${TERM_ID}`]: perCourseTermDoc(hidden) } });
          const response = await call(entry, TERM_ID);
          assert.deepEqual([response.status, response.body], [404, { error: "Round not found." }], JSON.stringify(hidden));
          assert.deepEqual(db.writes, []);
        }
      });
    }
  }

  for (const entry of OLDER_HANDLERS.filter((each) => each.reader !== "applicant")) {
    test(`${entry.key} ${entry.method} gives somebody with no role the answer it gives for nothing`, async () => {
      const db = stage({ user: MEMBER, seed: { [`admissionRounds/${TERM_ID}`]: perCourseTermDoc() } });
      const onTerm = await call(entry, TERM_ID);
      assert.ok(!isRefusal(onTerm), "somebody with no role was told the round is a term");
      assert.deepEqual(db.writes, []);
      stage({ user: MEMBER, seed: {} });
      const onNothing = await call(entry, "no-such-round");
      assert.deepEqual([onTerm.status, onTerm.body], [onNothing.status, onNothing.body]);
    });
  }
});

describe("the shared loaders and the combined form's own, run with a per-course term", () => {
  test("loadRound throws the per-course sentence for an open one, and not found for one nobody has opened", async () => {
    const { ApplyError, loadRound } = await loadTs("lib/admissions/applyContext.ts");
    const db = makeDb({
      [`admissionRounds/${TERM_ID}`]: perCourseTermDoc(),
      "admissionRounds/draft-term": perCourseTermDoc({ status: "draft" }),
    });
    await assert.rejects(loadRound(db, TERM_ID), (err) => {
      assert.ok(err instanceof ApplyError);
      assert.deepEqual([err.status, err.message], [409, fence.MADE_ON_EACH_COURSE]);
      return true;
    });
    await assert.rejects(loadRound(db, "draft-term"), (err) => {
      assert.deepEqual([err.status, err.message], [404, "Round not found."]);
      return true;
    });
  });

  test("loadAppointmentRound answers null for one, whatever kind its document carries", async () => {
    const { loadAppointmentRound } = await loadTs("lib/admissions/appointmentQueueData.ts");
    const db = makeDb({ [`admissionRounds/${TERM_ID}`]: perCourseTermDoc({ kind: "appointment" }) });
    assert.equal(await loadAppointmentRound(db, TERM_ID), null);
  });

  test("the status loader answers one as a round that is not there", async () => {
    const hub = await loadTs("lib/admissions/statusHubData.ts");
    const db = makeDb({ [`admissionRounds/${TERM_ID}`]: perCourseTermDoc() });
    assert.deepEqual(await hub.loadStatusRowForRound(db, "member-1", TERM_ID, new Date("2027-01-10T12:00:00Z")), {
      roundMissing: true,
    });
  });

  test("the combined form's loader answers null for one, and the hub's reads it as a term", async () => {
    const repo = await loadTs("lib/applications/repo.ts");
    const db = makeDb({ [`admissionRounds/${TERM_ID}`]: perCourseTermDoc(), [`admissionRounds/${FORM_ID}`]: formDoc() });
    assert.equal(await repo.loadForm(db, TERM_ID), null);
    const term = await repo.loadTermForHub(db, TERM_ID);
    assert.equal(term.formVersion, 3);
    assert.deepEqual(term.programmeIds, ["agi-strategy-sp27"]);
    // A combined form reads the same through either.
    assert.deepEqual(await repo.loadTermForHub(db, FORM_ID), await repo.loadForm(db, FORM_ID));
    assert.equal(await repo.loadTermForHub(db, OLDER_ID), null);
  });

  test("a course page's lookups leave one out", async () => {
    const NOW = new Date("2027-01-10T12:00:00.000Z");
    const { fetchLiveRoundForRuns, listLiveRoundsByCourse } = await loadTs("features/courses/fetchLiveRound.ts");
    const names = { outcomeRunIds: ["run-1"], status: "open" };
    stage({ user: null, seed: { [`admissionRounds/${TERM_ID}`]: perCourseTermDoc(names) } });
    assert.equal(await fetchLiveRoundForRuns(["run-1"], NOW), null);
    const known = new Map([["run-1", { id: "run-1", courseId: "course-1" }]]);
    assert.deepEqual([...(await listLiveRoundsByCourse(known, NOW)).rounds.keys()], []);
  });
});

describe("what the older round page returns for a per-course term", () => {
  test("the notice says it is not edited here, offers no way on, and gives an admin the danger zone", async () => {
    globalThis.__fence = { h: createElement };
    const { default: ApplicationFormStaffNotice } = await notices.loadTs("features/admissions/ApplicationFormStaffNotice.tsx");
    const html = renderToStaticMarkup(
      createElement(ApplicationFormStaffNotice, {
        roundId: TERM_ID,
        label: "Spring 2027",
        academicYear: "2026/27",
        isAdmin: true,
        canOpen: false,
        perCourse: true,
      }),
    );
    assert.ok(html.includes(`<p style="margin:0">${fence.NOT_EDITED_HERE_AS_A_TERM}</p>`), html);
    assert.ok(!html.includes(fence.EDITED_IN_THE_APPLICATION_FORM), html);
    assert.deepEqual([...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1]), ["/admin/admissions"]);
    assert.ok(html.includes('data-subtitle="Term · 2026/27"'), html);
  });
});
